import { NextResponse } from "next/server";
import { unsubscribeByToken } from "../../../lib/subscriptions";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function tokenFromRequest(request: Request): string {
  const url = new URL(request.url);
  return url.searchParams.get("token")?.trim() ?? "";
}

export async function POST(request: Request) {
  const token = tokenFromRequest(request);
  const result = token ? await unsubscribeByToken(token) : null;
  if (!result) {
    return NextResponse.json({ error: "Invalid or expired unsubscribe link." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const token = tokenFromRequest(request);
  const result = token ? await unsubscribeByToken(token) : null;
  const title = result ? "Unsubscribed" : "Link not found";
  const body = result
    ? `<h1>You have been unsubscribed</h1><p><strong>${escapeHtml(result.email)}</strong> will no longer receive article emails from this hub.</p><p><a href="/">Return to homepage →</a></p>`
    : `<h1>Invalid unsubscribe link</h1><p>This unsubscribe link is invalid or has already been removed.</p><p><a href="/">Return to homepage →</a></p>`;

  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="robots" content="noindex,nofollow" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${title}</title><style>body{margin:0;padding:48px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f6f5f1;color:#111617;}main{max-width:520px;margin:0 auto;padding:32px;background:#fff;border:1px solid #d9d6cc;}h1{margin:0 0 12px;font-size:24px;}p{margin:0 0 16px;line-height:1.6;color:#3d4649;}a{color:#111617;font-weight:700;}</style></head><body><main>${body}</main></body></html>`,
    {
      status: result ? 200 : 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
