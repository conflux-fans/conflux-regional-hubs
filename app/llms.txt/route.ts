import { getLocalArticles, getRegionalConfig } from "../lib/content";
import { deploymentRegion, siteOrigin } from "../lib/page-metadata";
import { buildLlmsTxt } from "../lib/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const baseRegion = deploymentRegion();
  const [region, articles] = await Promise.all([
    getRegionalConfig(baseRegion.key),
    getLocalArticles(baseRegion.key, 20),
  ]);
  const body = buildLlmsTxt(region, siteOrigin(region), articles);
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
