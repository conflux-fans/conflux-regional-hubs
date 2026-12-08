import { randomBytes } from "node:crypto";
import { getDatabase } from "../../db/index.ts";
import type { RegionalConfig, RegionKey } from "../regional.ts";
import { buildArticleEmail, resolveEmailProvider, sendEmail, type EmailProviderKind } from "./email.ts";
import { regionHtmlLang, siteOrigin } from "./page-metadata.ts";

export type ArticleSubscriber = {
  id: number;
  region: RegionKey;
  email: string;
  status: "active" | "unsubscribed";
  unsubscribeToken: string;
  createdAt: number;
  unsubscribedAt: number | null;
};

export type SubscribeResult = {
  outcome: "subscribed" | "resubscribed" | "already_subscribed";
  subscriber: ArticleSubscriber;
};

export type DeliverySummary = {
  configured: boolean;
  provider?: EmailProviderKind;
  attempted: number;
  sent: number;
  skipped: number;
  failed: number;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeSubscriberEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized.length > 180 || !emailPattern.test(normalized)) return null;
  return normalized;
}

export async function subscribeEmail(region: RegionKey, rawEmail: string): Promise<SubscribeResult | null> {
  const email = normalizeSubscriberEmail(rawEmail);
  if (!email) return null;

  const db = await getDatabase();
  const existing = await db.prepare(
    `SELECT id, region, email, status, unsubscribe_token AS unsubscribeToken, created_at AS createdAt, unsubscribed_at AS unsubscribedAt
     FROM article_subscribers WHERE region = ? AND email = ?`,
  ).bind(region, email).first<ArticleSubscriber>();

  if (existing) {
    if (existing.status === "active") {
      return { outcome: "already_subscribed", subscriber: existing };
    }
    await db.prepare(
      "UPDATE article_subscribers SET status = 'active', unsubscribed_at = NULL WHERE id = ?",
    ).bind(existing.id).run();
    return {
      outcome: "resubscribed",
      subscriber: { ...existing, status: "active", unsubscribedAt: null },
    };
  }

  const now = Date.now();
  const token = randomBytes(24).toString("hex");
  const inserted = await db.prepare(
    `INSERT INTO article_subscribers (region, email, status, unsubscribe_token, created_at, unsubscribed_at)
     VALUES (?, ?, 'active', ?, ?, NULL)`,
  ).bind(region, email, token, now).run();

  return {
    outcome: "subscribed",
    subscriber: {
      id: Number(inserted.meta.last_row_id),
      region,
      email,
      status: "active",
      unsubscribeToken: token,
      createdAt: now,
      unsubscribedAt: null,
    },
  };
}

export async function unsubscribeByToken(rawToken: string): Promise<{ region: RegionKey; email: string } | null> {
  const token = rawToken.trim();
  if (!/^[a-f0-9]{32,128}$/i.test(token)) return null;

  const db = await getDatabase();
  const row = await db.prepare(
    "SELECT id, region, email, status FROM article_subscribers WHERE unsubscribe_token = ?",
  ).bind(token).first<{ id: number; region: RegionKey; email: string; status: string }>();

  if (!row) return null;
  if (row.status !== "unsubscribed") {
    await db.prepare(
      "UPDATE article_subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?",
    ).bind(Date.now(), row.id).run();
  }
  return { region: row.region, email: row.email };
}

export async function getRegionSubscribers(region: RegionKey): Promise<ArticleSubscriber[]> {
  try {
    const db = await getDatabase();
    const result = await db.prepare(
      `SELECT id, region, email, status, unsubscribe_token AS unsubscribeToken, created_at AS createdAt, unsubscribed_at AS unsubscribedAt
       FROM article_subscribers WHERE region = ? ORDER BY created_at DESC`,
    ).bind(region).all<ArticleSubscriber>();
    return result.results ?? [];
  } catch {
    return [];
  }
}

export async function removeSubscriber(region: RegionKey, id: number): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.prepare("DELETE FROM article_subscribers WHERE region = ? AND id = ?").bind(region, id).run();
  return Number(result.meta.changes) > 0;
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportSubscribersCsv(subscribers: ArticleSubscriber[]): string {
  const rows = [
    ["email", "status", "created_at", "unsubscribed_at"].join(","),
    ...subscribers.map((item) => [
      escapeCsvCell(item.email),
      escapeCsvCell(item.status),
      escapeCsvCell(new Date(item.createdAt).toISOString()),
      escapeCsvCell(item.unsubscribedAt ? new Date(item.unsubscribedAt).toISOString() : ""),
    ].join(",")),
  ];
  return `${rows.join("\n")}\n`;
}

export async function notifySubscribersForArticle(
  region: RegionalConfig,
  article: { slug: string; title: string; excerpt: string },
  options: {
    origin?: string;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<DeliverySummary> {
  const providerConfig = resolveEmailProvider(options.env ?? process.env);
  if (!providerConfig) {
    return { configured: false, attempted: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const db = await getDatabase();
  const activeSubscribers = (await db.prepare(
    `SELECT id, region, email, status, unsubscribe_token AS unsubscribeToken, created_at AS createdAt, unsubscribed_at AS unsubscribedAt
     FROM article_subscribers WHERE region = ? AND status = 'active' ORDER BY id ASC`,
  ).bind(region.key).all<ArticleSubscriber>()).results ?? [];

  if (!activeSubscribers.length) {
    return { configured: true, provider: providerConfig.provider, attempted: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const alreadySentRows = (await db.prepare(
    "SELECT subscriber_id AS subscriberId FROM article_deliveries WHERE region = ? AND article_slug = ? AND status = 'sent'",
  ).bind(region.key, article.slug).all<{ subscriberId: number }>()).results ?? [];
  const sentIds = new Set(alreadySentRows.map((row) => row.subscriberId));

  const origin = (options.origin ?? siteOrigin(region)).replace(/\/+$/, "");
  let attempted = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const subscriber of activeSubscribers) {
    if (sentIds.has(subscriber.id)) {
      skipped += 1;
      continue;
    }

    attempted += 1;
    const unsubscribeUrl = `${origin}/api/subscriptions/unsubscribe?token=${encodeURIComponent(subscriber.unsubscribeToken)}`;
    const content = buildArticleEmail({ region, origin, article, unsubscribeUrl });
    const result = await sendEmail({ ...content, to: subscriber.email }, providerConfig, options.fetchImpl);
    const now = Date.now();

    if (result.ok) {
      sent += 1;
      await db.prepare(
        `INSERT INTO article_deliveries (region, article_slug, subscriber_id, provider, status, provider_message_id, error_message, sent_at)
         VALUES (?, ?, ?, ?, 'sent', ?, '', ?)
         ON CONFLICT(region, article_slug, subscriber_id) DO UPDATE SET
           provider = excluded.provider,
           status = 'sent',
           provider_message_id = excluded.provider_message_id,
           error_message = '',
           sent_at = excluded.sent_at`,
      ).bind(region.key, article.slug, subscriber.id, result.provider, result.messageId, now).run();
    } else {
      failed += 1;
      await db.prepare(
        `INSERT INTO article_deliveries (region, article_slug, subscriber_id, provider, status, provider_message_id, error_message, sent_at)
         VALUES (?, ?, ?, ?, 'failed', '', ?, ?)
         ON CONFLICT(region, article_slug, subscriber_id) DO UPDATE SET
           provider = excluded.provider,
           status = 'failed',
           error_message = excluded.error_message,
           sent_at = excluded.sent_at`,
      ).bind(region.key, article.slug, subscriber.id, result.provider, result.error.slice(0, 500), now).run();
    }
  }

  return { configured: true, provider: providerConfig.provider, attempted, sent, skipped, failed };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildRssFeed(
  region: RegionalConfig,
  origin: string,
  articles: Array<{ slug: string; title: string; excerpt: string; publishedAt: number }>,
): string {
  const normalized = origin.replace(/\/+$/, "");
  const selfUrl = `${normalized}/rss.xml`;
  const language = regionHtmlLang(region);
  const lastBuildDate = articles.length > 0
    ? new Date(Math.max(...articles.map((article) => article.publishedAt))).toUTCString()
    : new Date().toUTCString();

  const items = articles.map((article) => {
    const link = `${normalized}/journal/${encodeURIComponent(article.slug)}`;
    return [
      "    <item>",
      `      <title>${escapeXml(article.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <description>${escapeXml(article.excerpt)}</description>`,
      `      <pubDate>${new Date(article.publishedAt).toUTCString()}</pubDate>`,
      "    </item>",
    ].join("\n");
  }).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(`${region.wordmark} — ${region.journalLabel}`)}</title>`,
    `    <link>${escapeXml(`${normalized}/journal`)}</link>`,
    `    <description>${escapeXml(region.seo.description)}</description>`,
    `    <language>${escapeXml(language)}</language>`,
    `    <lastBuildDate>${lastBuildDate}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />`,
    ...(items ? [items] : []),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
