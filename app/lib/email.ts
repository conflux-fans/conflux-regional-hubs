import type { RegionalConfig } from "../regional.ts";

export type EmailProviderKind = "resend" | "brevo";

export type EmailProviderConfig = {
  provider: EmailProviderKind;
  apiKey: string;
  fromEmail: string;
  fromName?: string;
};

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl?: string;
};

export type SendEmailResult =
  | { ok: true; provider: EmailProviderKind; messageId: string }
  | { ok: false; provider: EmailProviderKind; error: string };

function parseFromField(raw: string): { email: string; name?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const bracketed = trimmed.match(/^(.*)<([^<>\s]+@[^<>\s]+)>$/);
  if (bracketed) {
    const name = bracketed[1].trim().replace(/^["']|["']$/g, "");
    const email = bracketed[2].trim();
    return { email, ...(name ? { name } : {}) };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { email: trimmed };
  }
  return null;
}

export function resolveEmailProvider(env: Record<string, string | undefined> = process.env): EmailProviderConfig | null {
  const from = parseFromField(env.EMAIL_FROM ?? "");
  if (!from) return null;

  const resendKey = env.RESEND_API_KEY?.trim();
  if (resendKey) {
    return { provider: "resend", apiKey: resendKey, fromEmail: from.email, fromName: from.name };
  }

  const brevoKey = env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    return { provider: "brevo", apiKey: brevoKey, fromEmail: from.email, fromName: from.name };
  }

  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildArticleEmail({
  region,
  origin,
  article,
  unsubscribeUrl,
}: {
  region: RegionalConfig;
  origin: string;
  article: { slug: string; title: string; excerpt: string };
  unsubscribeUrl: string;
}): Omit<EmailMessage, "to"> {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const articleUrl = `${normalizedOrigin}/journal/${encodeURIComponent(article.slug)}`;
  const subject = `${article.title} — ${region.wordmark}`;

  const text = [
    `${region.wordmark} · ${region.journalLabel}`,
    "",
    article.title,
    "",
    article.excerpt,
    "",
    `Read full article: ${articleUrl}`,
    "",
    `---`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f6f5f1;color:#111617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e0d8;">
      <tr>
        <td style="padding:28px 32px;">
          <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#5a6366;">${escapeHtml(region.wordmark)} / ${escapeHtml(region.journalLabel)}</p>
          <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#111617;">${escapeHtml(article.title)}</h1>
          <p style="margin:0 0 24px;font-size:15px;color:#353d40;">${escapeHtml(article.excerpt)}</p>
          <p style="margin:0 0 28px;">
            <a href="${escapeHtml(articleUrl)}" style="display:inline-block;padding:12px 20px;background:#111617;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;">Read article →</a>
          </p>
          <hr style="border:0;border-top:1px solid #e6e4dc;margin:24px 0 16px;" />
          <p style="margin:0;font-size:12px;color:#6c7578;">
            You received this email because you subscribed to ${escapeHtml(region.wordmark)}.
            <a href="${escapeHtml(unsubscribeUrl)}" style="color:#111617;">Unsubscribe</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text, unsubscribeUrl };
}

export async function sendEmail(
  message: EmailMessage,
  config: EmailProviderConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SendEmailResult> {
  const headers: Record<string, string> = {};
  if (message.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${message.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  try {
    if (config.provider === "resend") {
      const from = config.fromName ? `${config.fromName} <${config.fromEmail}>` : config.fromEmail;
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(Object.keys(headers).length ? { headers } : {}),
        }),
      });
      const data = await response.json().catch(() => ({})) as { id?: string; message?: string; error?: { message?: string } };
      if (!response.ok) {
        return { ok: false, provider: "resend", error: data.message || data.error?.message || `HTTP ${response.status}` };
      }
      return { ok: true, provider: "resend", messageId: data.id ?? "" };
    }

    const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "api-key": config.apiKey,
      },
      body: JSON.stringify({
        sender: { email: config.fromEmail, ...(config.fromName ? { name: config.fromName } : {}) },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
        ...(Object.keys(headers).length ? { headers } : {}),
      }),
    });
    const data = await response.json().catch(() => ({})) as { messageId?: string; message?: string };
    if (!response.ok) {
      return { ok: false, provider: "brevo", error: data.message || `HTTP ${response.status}` };
    }
    return { ok: true, provider: "brevo", messageId: data.messageId ?? "" };
  } catch (error) {
    return {
      ok: false,
      provider: config.provider,
      error: error instanceof Error ? error.message : "Network error",
    };
  }
}
