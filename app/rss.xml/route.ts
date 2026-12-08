import { getLocalArticles, getRegionalConfig } from "../lib/content";
import { deploymentRegion, siteOrigin } from "../lib/page-metadata";
import { buildRssFeed } from "../lib/subscriptions";

export const dynamic = "force-dynamic";

export async function GET() {
  const baseRegion = deploymentRegion();
  const [region, articles] = await Promise.all([
    getRegionalConfig(baseRegion.key),
    getLocalArticles(baseRegion.key, 50),
  ]);
  const xml = buildRssFeed(region, siteOrigin(region), articles);
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
