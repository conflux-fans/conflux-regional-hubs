import type { Metadata } from "next";
import Link from "next/link";
import { CaudalCopyEditor } from "../components/caudal-copy-editor";
import { EditorLoginScreen } from "../components/editor-login-screen";
import { SignOutButton } from "../components/sign-out-button";
import { loadCaudalCopy } from "../lib/caudal-copy";
import { getAuthorizedEditor } from "../lib/editor-auth";
import { resolveEmailProvider } from "../lib/email";
import { getManagedArticles, getRegionalConfig, getRegionalContent, getRegionalContributors, getRegionalModules } from "../lib/content";
import { getRegionSubscribers } from "../lib/subscriptions";
import { resolveRegion, type RegionKey } from "../regional";
import { StudioClient } from "./studio-client";

export const metadata: Metadata = {
  title: "Website Studio",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

async function ProtectedStudio({ regionKey }: { regionKey: RegionKey }) {
  const returnTo = `/studio?region=${regionKey}`;
  const user = await getAuthorizedEditor();
  if (!user) return <EditorLoginScreen returnTo={returnTo} />;
  const region = await getRegionalConfig(regionKey);
  const [content, modules, contributors, articles, subscribers] = await Promise.all([
    getRegionalContent(regionKey),
    getRegionalModules(regionKey),
    getRegionalContributors(regionKey),
    getManagedArticles(regionKey),
    getRegionSubscribers(regionKey),
  ]);
  const emailProvider = resolveEmailProvider()?.provider ?? null;

  return (
    <main className={`studio-page region-${region.key}`} style={{ "--region-accent": region.accent, "--region-secondary": region.secondary, "--region-tertiary": region.tertiary, "--region-on-accent": region.onAccent, "--region-surface": region.surface } as React.CSSProperties}>
      <header className="studio-header"><div><p className="v2-kicker">REGIONAL WEBSITE STUDIO / {region.code}</p><h1>Create once.<br />Manage easily.</h1><p>Signed in as {user.displayName}</p></div><nav><Link href="/studio/submissions">Questionnaire submissions</Link><Link href={`/?region=${region.key}`}>View current website ↗</Link><Link href={`/studio?region=${region.key === "africa" ? "korea" : "africa"}`}>Switch region</Link><SignOutButton /></nav></header>
      <section className="studio-scope"><span>BEFORE LAUNCH</span><strong>Regional leader creates the identity · developer builds and connects</strong><span>AFTER LAUNCH</span><strong>Managers publish · edit text · add modules · manage feeds</strong></section>
      {region.key === "latam" && <CaudalCopyEditor initial={await loadCaudalCopy()} />}
      <StudioClient region={region} initialContent={content} initialModules={modules} initialContributors={contributors} initialArticles={articles} initialSubscribers={subscribers} emailProvider={emailProvider} />
    </main>
  );
}

export default async function StudioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <ProtectedStudio regionKey={resolveRegion(params.region)} />;
}
