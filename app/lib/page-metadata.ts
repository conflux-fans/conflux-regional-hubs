import type { Metadata } from "next";
import { regions, resolveRegion, type RegionalConfig } from "../regional.ts";

const shareImages: Partial<Record<RegionalConfig["key"], string>> = {
  africa: "/brand/kudi-hub/kudi-hub-symbol-1024.png",
  latam: "/brand/caudal/logo-blue.png",
  slovo: "/brand/slovo/logo-og.png",
  hk: "/brand/hk/hk-logo-og.png",
};

const htmlLanguages: Partial<Record<RegionalConfig["key"], string>> = {
  africa: "en",
  korea: "ko",
  latam: "es",
  hk: "zh-Hant",
};

const ogLocales: Partial<Record<RegionalConfig["key"], string>> = {
  africa: "en_US",
  korea: "ko_KR",
  latam: "es_ES",
  hk: "zh_HK",
};

const journalDescriptions: Partial<Record<RegionalConfig["key"], string>> = {
  africa: "Stories, ecosystem updates, and perspectives from Kudi Hub — Conflux Africa.",
  hk: "香港 Conflux 社區資訊、研究觀點與生態動態。",
  latam: "Artículos, novedades y análisis sobre Conflux y Web3 en Latinoamérica.",
  slovo: "Материалы, аналитика и новости экосистемы Conflux от сообщества Слово.",
  korea: "Conflux Korea 커뮤니티 소식과 생태계 인사이트.",
};

export function regionShareImage(region: RegionalConfig) {
  return shareImages[region.key] ?? "/favicon.svg";
}

export function regionHtmlLang(region: RegionalConfig) {
  if (region.key === "slovo") return region.locale === "uk" ? "uk" : "ru";
  return htmlLanguages[region.key] ?? "en";
}

export function regionOgLocale(region: RegionalConfig) {
  if (region.key === "slovo") return region.locale === "uk" ? "uk_UA" : "ru_RU";
  return ogLocales[region.key] ?? "en_US";
}

export function regionJournalDescription(region: RegionalConfig) {
  return journalDescriptions[region.key] ?? `${region.journalLabel} — ${region.wordmark}`;
}

export function siteOrigin(region: RegionalConfig) {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || `https://${region.domain}`).trim().replace(/\/+$/, "");
  try {
    return new URL(raw).origin;
  } catch {
    return raw;
  }
}

/** The region this deployment serves, used by the root layout where no `?region=` query is available. */
export function deploymentRegion() {
  return regions[resolveRegion(undefined)];
}

export function isCrossRegionPreview(region: RegionalConfig) {
  return region.key !== deploymentRegion().key;
}

type PageMetadataInput = {
  title: string;
  description: string;
  path?: string;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  image?: string;
  noindex?: boolean;
};

/** Per-region favicon, resolved per request by page metadata so one deployment can preview other regions safely. */
function regionIcons(region: RegionalConfig) {
  if (region.key === "slovo")
    return { icon: "/brand/slovo/mark-32.png", shortcut: "/brand/slovo/mark-32.png", apple: "/brand/slovo/mark-128.png" };
  if (region.key === "hk")
    return { icon: "/brand/hk/hk-mark-32.png", shortcut: "/brand/hk/hk-mark-32.png", apple: "/brand/hk/hk-mark-180.png" };
  return { icon: "/favicon.svg", shortcut: "/favicon.svg" };
}

export function regionalMetadata(
  region: RegionalConfig,
  { title, description, path = "/", type = "website", publishedTime, modifiedTime, image, noindex }: PageMetadataInput,
): Metadata {
  const shareImage = image || regionShareImage(region);
  const origin = siteOrigin(region);
  const url = `${origin}${path}`;
  const shouldNoindex = Boolean(noindex || isCrossRegionPreview(region));
  return {
    metadataBase: new URL(origin),
    title,
    description,
    alternates: { canonical: url, types: { "application/rss+xml": `${origin}/rss.xml` } },
    ...(shouldNoindex ? { robots: { index: false, follow: false } } : {}),
    icons: regionIcons(region),
    openGraph: {
      title,
      description,
      url,
      type,
      locale: regionOgLocale(region),
      siteName: region.wordmark,
      images: [{ url: shareImage, alt: title }],
      ...(publishedTime ? { publishedTime } : {}),
      ...(modifiedTime ? { modifiedTime } : {}),
    },
    twitter: { card: "summary_large_image", title, description, images: [shareImage] },
  };
}

export function siteMetadata(region: RegionalConfig): Metadata {
  return regionalMetadata(region, { title: region.seo.title, description: region.seo.description });
}
