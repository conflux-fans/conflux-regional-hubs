import type { MetadataRoute } from "next";
import { getLocalArticles } from "./lib/content";
import { deploymentRegion, siteOrigin } from "./lib/page-metadata";
import { buildSitemapEntries } from "./lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const region = deploymentRegion();
  const articles = await getLocalArticles(region.key);
  return buildSitemapEntries(siteOrigin(region), articles);
}
