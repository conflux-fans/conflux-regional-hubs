import type { Metadata, MetadataRoute } from "next";
import type { RegionalConfig } from "../regional.ts";
import { regionHtmlLang, regionShareImage } from "./page-metadata.ts";

export const PRIVATE_ROBOTS_PATHS = [
  "/api/",
  "/studio",
  "/studio/",
  "/login",
  "/demo",
  "/handoff",
  "/caudal-handoff",
  "/questionnaire",
  "/insights",
] as const;

export const AI_SEARCH_USER_AGENTS = [
  "OAI-SearchBot",
  "PerplexityBot",
  "Claude-SearchBot",
  "Googlebot",
] as const;

export const NOINDEX_ROBOTS: NonNullable<Metadata["robots"]> = {
  index: false,
  follow: false,
};

export type SeoArticleRecord = {
  slug: string;
  title: string;
  excerpt: string;
  body?: string;
  publishedAt: number;
};

export function buildRobotsConfig(origin: string): MetadataRoute.Robots {
  const normalized = origin.replace(/\/+$/, "");
  const disallow = [...PRIVATE_ROBOTS_PATHS];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      ...AI_SEARCH_USER_AGENTS.map((userAgent) => ({ userAgent, allow: "/", disallow })),
    ],
    sitemap: `${normalized}/sitemap.xml`,
    host: normalized,
  };
}

export function buildSitemapEntries(
  origin: string,
  articles: Array<Pick<SeoArticleRecord, "slug" | "publishedAt">>,
): MetadataRoute.Sitemap {
  const normalized = origin.replace(/\/+$/, "");
  const latestArticleDate = articles.length > 0 ? new Date(Math.max(...articles.map((item) => item.publishedAt))) : undefined;

  const coreEntries: MetadataRoute.Sitemap = [
    {
      url: `${normalized}/`,
      ...(latestArticleDate ? { lastModified: latestArticleDate } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${normalized}/journal`,
      ...(latestArticleDate ? { lastModified: latestArticleDate } : {}),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${normalized}/stake`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];

  const articleEntries: MetadataRoute.Sitemap = articles.map((article) => ({
    url: `${normalized}/journal/${encodeURIComponent(article.slug)}`,
    lastModified: new Date(article.publishedAt),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...coreEntries, ...articleEntries];
}

export function buildLlmsTxt(
  region: RegionalConfig,
  origin: string,
  articles: Array<Pick<SeoArticleRecord, "slug" | "title" | "excerpt" | "publishedAt">>,
): string {
  const normalized = origin.replace(/\/+$/, "");
  const lines: string[] = [
    `# ${region.wordmark}`,
    "",
    `> ${region.seo.description}`,
    "",
    `${region.wordmark} is the official ${region.name} regional community hub for Conflux Network (${region.language}).`,
    "",
    "## Core Pages",
    `- [Home](${normalized}/): ${region.headline}`,
    `- [${region.journalLabel}](${normalized}/journal): ${region.journalTitle}`,
    `- [${region.stakeLabel}](${normalized}/stake): ${region.stakeIntro}`,
  ];

  if (region.communityLinks.length > 0) {
    lines.push("", "## Community");
    for (const link of region.communityLinks) {
      lines.push(`- [${link.label}](${link.url})`);
    }
  }

  if (articles.length > 0) {
    lines.push("", `## Latest ${region.journalLabel}`);
    for (const article of articles.slice(0, 20)) {
      const date = new Date(article.publishedAt).toISOString().slice(0, 10);
      const url = `${normalized}/journal/${encodeURIComponent(article.slug)}`;
      const summary = article.excerpt.replace(/\s+/g, " ").trim();
      lines.push(`- [${article.title}](${url}) (${date})${summary ? `: ${summary}` : ""}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function extractFirstMarkdownImage(markdown: string, origin: string): string | null {
  const normalized = origin.replace(/\/+$/, "");
  const match = markdown.match(/!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/);
  const raw = match?.[1]?.trim();
  if (!raw) return null;
  if (raw.startsWith("/")) return `${normalized}${raw}`;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function absoluteAssetUrl(origin: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${origin.replace(/\/+$/, "")}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function buildHomeJsonLd(region: RegionalConfig, origin: string) {
  const normalized = origin.replace(/\/+$/, "");
  const logoUrl = absoluteAssetUrl(normalized, regionShareImage(region));
  const sameAs = region.communityLinks
    .map((link) => link.url)
    .filter((url) => /^https:\/\//i.test(url));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${normalized}/#organization`,
        name: region.wordmark,
        url: normalized,
        logo: logoUrl,
        description: region.seo.description,
        areaServed: region.name,
        parentOrganization: {
          "@type": "Organization",
          name: "Conflux Network",
          url: "https://confluxnetwork.org",
        },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${normalized}/#website`,
        name: region.wordmark,
        url: normalized,
        description: region.seo.description,
        inLanguage: regionHtmlLang(region),
        publisher: { "@id": `${normalized}/#organization` },
      },
    ],
  };
}

export function buildJournalJsonLd(region: RegionalConfig, origin: string, page: number) {
  const normalized = origin.replace(/\/+$/, "");
  const journalUrl = page >= 2 ? `${normalized}/journal?page=${page}` : `${normalized}/journal`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${journalUrl}#collection`,
        name: `${region.journalTitle} — ${region.wordmark}`,
        url: journalUrl,
        inLanguage: regionHtmlLang(region),
        isPartOf: { "@id": `${normalized}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: region.wordmark, item: `${normalized}/` },
          { "@type": "ListItem", position: 2, name: region.journalLabel, item: `${normalized}/journal` },
        ],
      },
    ],
  };
}

export function buildArticleJsonLd(region: RegionalConfig, origin: string, article: SeoArticleRecord) {
  const normalized = origin.replace(/\/+$/, "");
  const articleUrl = `${normalized}/journal/${encodeURIComponent(article.slug)}`;
  const publishedIso = new Date(article.publishedAt).toISOString();
  const logoUrl = absoluteAssetUrl(normalized, regionShareImage(region));
  const imageUrl = (article.body ? extractFirstMarkdownImage(article.body, normalized) : null) ?? logoUrl;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${articleUrl}#article`,
        headline: article.title,
        description: article.excerpt,
        url: articleUrl,
        mainEntityOfPage: { "@type": "WebPage", "@id": articleUrl },
        datePublished: publishedIso,
        dateModified: publishedIso,
        inLanguage: regionHtmlLang(region),
        image: [imageUrl],
        author: {
          "@type": "Organization",
          name: region.wordmark,
          url: normalized,
        },
        publisher: {
          "@type": "Organization",
          name: region.wordmark,
          url: normalized,
          logo: {
            "@type": "ImageObject",
            url: logoUrl,
          },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: region.wordmark, item: `${normalized}/` },
          { "@type": "ListItem", position: 2, name: region.journalLabel, item: `${normalized}/journal` },
          { "@type": "ListItem", position: 3, name: article.title, item: articleUrl },
        ],
      },
    ],
  };
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
