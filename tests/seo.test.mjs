import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { regions } from "../app/regional.ts";
import { regionalMetadata, regionOgLocale, siteOrigin } from "../app/lib/page-metadata.ts";
import {
  AI_SEARCH_USER_AGENTS,
  PRIVATE_ROBOTS_PATHS,
  buildArticleJsonLd,
  buildHomeJsonLd,
  buildJournalJsonLd,
  buildLlmsTxt,
  buildRobotsConfig,
  buildSitemapEntries,
  extractFirstMarkdownImage,
  serializeJsonLd,
} from "../app/lib/seo.ts";

test("robots config allows public pages for search and AI crawlers while blocking internal routes", () => {
  const robots = buildRobotsConfig("https://kudihub.xyz/");
  assert.equal(robots.sitemap, "https://kudihub.xyz/sitemap.xml");
  assert.equal(robots.host, "https://kudihub.xyz");
  assert.ok(Array.isArray(robots.rules));

  const agents = robots.rules.map((rule) => rule.userAgent);
  assert.ok(agents.includes("*"));
  for (const bot of AI_SEARCH_USER_AGENTS) {
    assert.ok(agents.includes(bot), `expected AI search crawler rule for ${bot}`);
  }
  for (const rule of robots.rules) {
    assert.equal(rule.allow, "/");
    for (const path of PRIVATE_ROBOTS_PATHS) {
      assert.ok(rule.disallow.includes(path), `expected ${path} to be disallowed`);
    }
  }
});

test("sitemap includes core routes and published articles with clean URLs", () => {
  const publishedAt = Date.UTC(2026, 10, 15, 12, 0, 0);
  const entries = buildSitemapEntries("https://slovohub.xyz", [
    { slug: "hello-conflux", publishedAt },
  ]);

  assert.deepEqual(
    entries.map((entry) => entry.url),
    [
      "https://slovohub.xyz/",
      "https://slovohub.xyz/journal",
      "https://slovohub.xyz/stake",
      "https://slovohub.xyz/journal/hello-conflux",
    ],
  );
  assert.equal(entries[3].lastModified.toISOString(), new Date(publishedAt).toISOString());
});

test("llms.txt exposes hub overview, core pages, community links, and latest articles", () => {
  const publishedAt = Date.UTC(2026, 11, 1, 8, 0, 0);
  const text = buildLlmsTxt(regions.latam, "https://caudalhub.xyz", [
    {
      slug: "intro-conflux-latam",
      title: "Introducción a Conflux",
      excerpt: "Guía práctica para la comunidad.",
      publishedAt,
    },
  ]);

  assert.match(text, /^# Caudal\n/);
  assert.match(text, /https:\/\/caudalhub\.xyz\//);
  assert.match(text, /https:\/\/caudalhub\.xyz\/journal/);
  assert.match(text, /https:\/\/caudalhub\.xyz\/stake/);
  assert.match(text, /https:\/\/t\.me\/Conflux_LATAM/);
  assert.match(text, /\[Introducción a Conflux\]\(https:\/\/caudalhub\.xyz\/journal\/intro-conflux-latam\) \(2026-12-01\): Guía práctica para la comunidad\./);
});

test("JSON-LD builders emit valid Organization, WebSite, CollectionPage, Article, and BreadcrumbList graphs", () => {
  const home = buildHomeJsonLd(regions.africa, "https://kudihub.xyz");
  assert.equal(home["@context"], "https://schema.org");
  assert.equal(home["@graph"][0]["@type"], "Organization");
  assert.equal(home["@graph"][0].parentOrganization.name, "Conflux Network");
  assert.equal(home["@graph"][1]["@type"], "WebSite");
  assert.equal(home["@graph"][1].inLanguage, "en");

  const journal = buildJournalJsonLd(regions.hk, "https://lionrockhub.xyz", 2);
  assert.equal(journal["@graph"][0]["@type"], "CollectionPage");
  assert.equal(journal["@graph"][0].url, "https://lionrockhub.xyz/journal?page=2");
  assert.equal(journal["@graph"][1]["@type"], "BreadcrumbList");

  const article = buildArticleJsonLd(regions.latam, "https://caudalhub.xyz", {
    slug: "staking-guide",
    title: "Guía de Staking",
    excerpt: "Cómo participar en PoS.",
    body: "Texto ![Diagrama](/api/media/abc123.png) más texto",
    publishedAt: Date.UTC(2026, 11, 5),
  });
  assert.equal(article["@graph"][0]["@type"], "Article");
  assert.deepEqual(article["@graph"][0].image, ["https://caudalhub.xyz/api/media/abc123.png"]);
  assert.equal(article["@graph"][1]["@type"], "BreadcrumbList");
  assert.equal(article["@graph"][1].itemListElement.length, 3);

  assert.doesNotMatch(serializeJsonLd({ text: "</script><script>" }), /</);
});

test("extractFirstMarkdownImage resolves local media and HTTPS images while rejecting unsafe URLs", () => {
  assert.equal(
    extractFirstMarkdownImage("Hello ![cover](/api/media/a1b2.webp)", "https://kudihub.xyz/"),
    "https://kudihub.xyz/api/media/a1b2.webp",
  );
  assert.equal(
    extractFirstMarkdownImage("![ext](https://cdn.example.com/pic.png)", "https://kudihub.xyz"),
    "https://cdn.example.com/pic.png",
  );
  assert.equal(
    extractFirstMarkdownImage("![insecure](http://example.com/pic.png)", "https://kudihub.xyz"),
    null,
  );
});

test("siteOrigin normalizes URL casing and regionalMetadata sets locale and cross-region noindex", () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const prevRegion = process.env.NEXT_PUBLIC_REGION_SLUG;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = "https://caudalHub.xyz/";
    process.env.NEXT_PUBLIC_REGION_SLUG = "latam";

    assert.equal(siteOrigin(regions.latam), "https://caudalhub.xyz");
    assert.equal(regionOgLocale(regions.latam), "es_ES");
    assert.equal(regionOgLocale(regions.hk), "zh_HK");
    assert.equal(regionOgLocale(regions.slovo), "ru_RU");

    const nativeMeta = regionalMetadata(regions.latam, {
      title: "Artículos — Caudal",
      description: "Artículos de Caudal",
      path: "/journal",
    });
    assert.equal(nativeMeta.alternates.canonical, "https://caudalhub.xyz/journal");
    assert.equal(nativeMeta.openGraph.locale, "es_ES");
    assert.equal(nativeMeta.robots, undefined);

    const previewMeta = regionalMetadata(regions.africa, {
      title: "Journal — Kudi Hub",
      description: "Preview",
      path: "/journal",
    });
    assert.deepEqual(previewMeta.robots, { index: false, follow: false });
  } finally {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
    if (prevRegion === undefined) delete process.env.NEXT_PUBLIC_REGION_SLUG;
    else process.env.NEXT_PUBLIC_REGION_SLUG = prevRegion;
  }
});

test("internal routes declare noindex and article route uses real notFound() + semantic time", async () => {
  const internalRoutes = [
    "../app/login/page.tsx",
    "../app/studio/page.tsx",
    "../app/studio/submissions/page.tsx",
    "../app/demo/page.tsx",
    "../app/handoff/page.tsx",
    "../app/caudal-handoff/page.tsx",
    "../app/questionnaire/page.tsx",
  ];
  for (const route of internalRoutes) {
    const source = await readFile(new URL(route, import.meta.url), "utf8");
    assert.match(source, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/, `${route} must declare noindex`);
  }

  const articleRoute = await readFile(new URL("../app/journal/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(articleRoute, /if \(!article\) notFound\(\);/);
  assert.match(articleRoute, /<time dateTime=\{publishedIso\}>/);
});
