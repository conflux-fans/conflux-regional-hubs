import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { closeDatabase } from "../db/index.ts";
import { regions } from "../app/regional.ts";
import { buildArticleEmail, resolveEmailProvider, sendEmail } from "../app/lib/email.ts";
import {
  buildRssFeed,
  exportSubscribersCsv,
  getRegionSubscribers,
  normalizeSubscriberEmail,
  notifySubscribersForArticle,
  removeSubscriber,
  subscribeEmail,
  unsubscribeByToken,
} from "../app/lib/subscriptions.ts";

async function withTempDb(run) {
  const dir = await mkdtemp(join(tmpdir(), "hub-subs-"));
  const prev = process.env.SQLITE_PATH;
  process.env.SQLITE_PATH = join(dir, "test.db");
  await closeDatabase();
  try {
    await run();
  } finally {
    await closeDatabase();
    if (prev === undefined) delete process.env.SQLITE_PATH;
    else process.env.SQLITE_PATH = prev;
    await rm(dir, { recursive: true, force: true });
  }
}

test("subscriber lifecycle: subscribe, dedupe, unsubscribe by token, resubscribe, CSV export, and regional isolation", async () => {
  await withTempDb(async () => {
    assert.equal(normalizeSubscriberEmail("not-an-email"), null);
    assert.equal(normalizeSubscriberEmail("  Reader@Example.COM "), "reader@example.com");

    const first = await subscribeEmail("africa", "Reader@Example.com");
    assert.equal(first.outcome, "subscribed");
    assert.equal(first.subscriber.status, "active");

    const dup = await subscribeEmail("africa", "reader@example.com");
    assert.equal(dup.outcome, "already_subscribed");

    // Different region keeps separate list
    const hkSub = await subscribeEmail("hk", "reader@example.com");
    assert.equal(hkSub.outcome, "subscribed");

    const unsub = await unsubscribeByToken(first.subscriber.unsubscribeToken);
    assert.deepEqual(unsub, { region: "africa", email: "reader@example.com" });

    const listAfterUnsub = await getRegionSubscribers("africa");
    assert.equal(listAfterUnsub[0].status, "unsubscribed");

    const resub = await subscribeEmail("africa", "reader@example.com");
    assert.equal(resub.outcome, "resubscribed");
    assert.equal(resub.subscriber.status, "active");

    const csv = exportSubscribersCsv(await getRegionSubscribers("africa"));
    assert.match(csv, /^email,status,created_at,unsubscribed_at\nreader@example\.com,active,/);

    // Region-scoped removal cannot delete another region's subscriber
    assert.equal(await removeSubscriber("latam", first.subscriber.id), false);
    assert.equal(await removeSubscriber("africa", first.subscriber.id), true);
    assert.equal((await getRegionSubscribers("africa")).length, 0);
    assert.equal((await getRegionSubscribers("hk")).length, 1);
  });
});

test("email provider resolution and HTTP payloads support both Resend and Brevo with List-Unsubscribe", async () => {
  assert.equal(resolveEmailProvider({}), null);
  assert.equal(resolveEmailProvider({ RESEND_API_KEY: "re_123" }), null);

  const resendCfg = resolveEmailProvider({
    EMAIL_FROM: "Kudi Hub <news@kudihub.xyz>",
    RESEND_API_KEY: "re_test_key",
  });
  assert.equal(resendCfg.provider, "resend");

  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: "msg_1", messageId: "brevo_1" }), { status: 200 });
  };

  const mail = buildArticleEmail({
    region: regions.africa,
    origin: "https://kudihub.xyz",
    article: { slug: "cfx-update", title: "CFX Update", excerpt: "Latest ecosystem news." },
    unsubscribeUrl: "https://kudihub.xyz/api/subscriptions/unsubscribe?token=abc",
  });

  const resendResult = await sendEmail({ ...mail, to: "alice@example.com" }, resendCfg, fakeFetch);
  assert.equal(resendResult.ok, true);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].headers.authorization, "Bearer re_test_key");
  assert.equal(calls[0].body.headers["List-Unsubscribe"], "<https://kudihub.xyz/api/subscriptions/unsubscribe?token=abc>");

  const brevoCfg = resolveEmailProvider({
    EMAIL_FROM: "Caudal <news@caudalhub.xyz>",
    BREVO_API_KEY: "xkeysib_test",
  });
  assert.equal(brevoCfg.provider, "brevo");

  const brevoResult = await sendEmail({ ...mail, to: "bob@example.com" }, brevoCfg, fakeFetch);
  assert.equal(brevoResult.ok, true);
  assert.equal(calls[1].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(calls[1].headers["api-key"], "xkeysib_test");
  assert.equal(calls[1].body.sender.email, "news@caudalhub.xyz");
});

test("notifySubscribersForArticle sends only to active subscribers and is idempotent per article", async () => {
  await withTempDb(async () => {
    const active = await subscribeEmail("latam", "active@example.com");
    const unsubbed = await subscribeEmail("latam", "gone@example.com");
    await unsubscribeByToken(unsubbed.subscriber.unsubscribeToken);

    // Without provider env configured
    const unconfigured = await notifySubscribersForArticle(
      regions.latam,
      { slug: "hola", title: "Hola", excerpt: "Resumen" },
      { env: {}, origin: "https://caudalhub.xyz" },
    );
    assert.equal(unconfigured.configured, false);
    assert.equal(unconfigured.sent, 0);

    // With Resend configured
    const sentTo = [];
    const fakeFetch = async (_url, init) => {
      const payload = JSON.parse(init.body);
      sentTo.push(payload.to[0]);
      return new Response(JSON.stringify({ id: `msg_${sentTo.length}` }), { status: 200 });
    };

    const env = { EMAIL_FROM: "news@caudalhub.xyz", RESEND_API_KEY: "re_key" };
    const firstRun = await notifySubscribersForArticle(
      regions.latam,
      { slug: "hola", title: "Hola", excerpt: "Resumen" },
      { env, origin: "https://caudalhub.xyz", fetchImpl: fakeFetch },
    );
    assert.equal(firstRun.configured, true);
    assert.equal(firstRun.sent, 1);
    assert.equal(firstRun.skipped, 0);
    assert.deepEqual(sentTo, [active.subscriber.email]);

    // Second run for same article must skip already-notified subscriber
    const secondRun = await notifySubscribersForArticle(
      regions.latam,
      { slug: "hola", title: "Hola", excerpt: "Resumen" },
      { env, origin: "https://caudalhub.xyz", fetchImpl: fakeFetch },
    );
    assert.equal(secondRun.sent, 0);
    assert.equal(secondRun.skipped, 1);
    assert.equal(sentTo.length, 1);
  });
});

test("buildRssFeed outputs valid RSS 2.0 XML with escaped text and clean article links", () => {
  const xml = buildRssFeed(regions.hk, "https://lionrockhub.xyz/", [
    {
      slug: "hk-web3",
      title: "Conflux & HK Web3 <2026>",
      excerpt: "香港最新動向 & 生態更新。",
      publishedAt: Date.UTC(2026, 11, 8, 10, 0, 0),
    },
  ]);

  assert.match(xml, /<rss version="2\.0" xmlns:atom="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.match(xml, /<atom:link href="https:\/\/lionrockhub\.xyz\/rss\.xml" rel="self" type="application\/rss\+xml" \/>/);
  assert.match(xml, /<language>zh-Hant<\/language>/);
  assert.match(xml, /<title>Conflux &amp; HK Web3 &lt;2026&gt;<\/title>/);
  assert.match(xml, /<link>https:\/\/lionrockhub\.xyz\/journal\/hk-web3<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/lionrockhub\.xyz\/journal\/hk-web3<\/guid>/);
});
