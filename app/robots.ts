import type { MetadataRoute } from "next";
import { deploymentRegion, siteOrigin } from "./lib/page-metadata";
import { buildRobotsConfig } from "./lib/seo";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const region = deploymentRegion();
  return buildRobotsConfig(siteOrigin(region));
}
