import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "../../lib/markdown";
import { ShareActions } from "../../components/share-actions";
import { ArticleSubscribe } from "../../components/article-subscribe";
import { RegionalShell } from "../../components/regional-shell";
import { getLocalArticle, getRegionalConfig } from "../../lib/content";
import { regionalMetadata, siteOrigin } from "../../lib/page-metadata";
import { buildArticleJsonLd, extractFirstMarkdownImage, serializeJsonLd } from "../../lib/seo";
import { resolveRegion } from "../../regional";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const region = await getRegionalConfig(resolveRegion(query.region));
  const article = await getLocalArticle(region.key, slug);
  if (!article) {
    return {
      title: `Article not found — ${region.wordmark}`,
      robots: { index: false, follow: false },
    };
  }
  const origin = siteOrigin(region);
  const publishedIso = new Date(article.publishedAt).toISOString();
  const articleImage = extractFirstMarkdownImage(article.body, origin) ?? undefined;
  return regionalMetadata(region, {
    title: `${article.title} — ${region.wordmark}`,
    description: article.excerpt,
    path: `/journal/${encodeURIComponent(slug)}`,
    type: "article",
    publishedTime: publishedIso,
    modifiedTime: publishedIso,
    image: articleImage,
  });
}

export default async function ArticlePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const region = await getRegionalConfig(resolveRegion(query.region));
  const article = await getLocalArticle(region.key, slug);

  if (!article) notFound();

  const origin = siteOrigin(region);
  const canonicalUrl = `${origin}/journal/${encodeURIComponent(slug)}`;
  const publishedDate = new Date(article.publishedAt);
  const publishedIso = publishedDate.toISOString();
  const jsonLd = serializeJsonLd(buildArticleJsonLd(region, origin, article));

  return (
    <RegionalShell region={region}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <article className="article-page v2-wrap">
        <header><p className="v2-kicker">{region.journalLabel} / <time dateTime={publishedIso}>{publishedDate.toLocaleDateString(region.key === "korea" ? "ko-KR" : "en-GB")}</time></p><h1>{article.title}</h1><p>{article.excerpt}</p></header>
        <div className="article-body"><Markdown source={article.body} /></div>
        <ShareActions title={article.title} canonicalUrl={canonicalUrl} />
        <ArticleSubscribe regionKey={region.key} locale={region.locale} />
        <footer><span>Published by the {region.name} regional team</span><Link href={`/journal?region=${region.key}`}>← {region.journalLabel}</Link></footer>
      </article>
    </RegionalShell>
  );
}
