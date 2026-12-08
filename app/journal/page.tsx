import Link from "next/link";
import { ArticleFeed, ArticlePager } from "../components/article-feed";
import { ArticleSubscribe } from "../components/article-subscribe";
import { RegionalShell } from "../components/regional-shell";
import { getRegionalArticles, journalPagination } from "../lib/articles";
import { getRegionalConfig } from "../lib/content";
import { regionalMetadata, regionJournalDescription, siteOrigin } from "../lib/page-metadata";
import { buildJournalJsonLd, serializeJsonLd } from "../lib/seo";
import { resolveRegion } from "../regional";

export const dynamic = "force-dynamic";

function requestedPageValue(params: Record<string, string | string[] | undefined>) {
  const raw = Number.parseInt(Array.isArray(params.page) ? params.page[0] ?? "" : params.page ?? "", 10);
  return Number.isNaN(raw) ? 1 : raw;
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const region = await getRegionalConfig(resolveRegion(params.region));
  const rawPage = requestedPageValue(params);
  return regionalMetadata(region, {
    title: `${region.journalTitle} — ${region.wordmark}`,
    description: regionJournalDescription(region),
    path: rawPage >= 2 ? `/journal?page=${rawPage}` : "/journal",
  });
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const region = await getRegionalConfig(resolveRegion(params.region));
  const { page, pageCount, articles } = journalPagination(await getRegionalArticles(region), params.page);
  const jsonLd = serializeJsonLd(buildJournalJsonLd(region, siteOrigin(region), page));

  return (
    <RegionalShell region={region}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <main className="v2-subpage v2-wrap">
        <header className="v2-subhead"><p className="v2-kicker">{region.code} / {region.journalLabel}</p><h1>{region.journalTitle}</h1><Link href={`/?region=${region.key}`}>← Home</Link></header>
        <ArticleFeed articles={articles} region={region} />
        {pageCount > 1 && <ArticlePager region={region} page={page} pageCount={pageCount} />}
        <ArticleSubscribe regionKey={region.key} locale={region.locale} />
      </main>
    </RegionalShell>
  );
}
