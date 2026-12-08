"use client";

import { useState, type FormEvent } from "react";
import type { RegionalConfig, RegionKey } from "../regional";

type SubscribeCopy = {
  eyebrow: string;
  heading: string;
  description: string;
  placeholder: string;
  button: string;
  submitting: string;
  subscribed: string;
  resubscribed: string;
  alreadySubscribed: string;
  errorFallback: string;
  rssLabel: string;
};

const copyByRegion: Record<RegionKey, SubscribeCopy> = {
  africa: {
    eyebrow: "SUBSCRIBE",
    heading: "Get new stories in your inbox",
    description: "Receive new Journal articles directly by email, or follow via RSS. Unsubscribe anytime.",
    placeholder: "you@example.com",
    button: "Subscribe",
    submitting: "Subscribing…",
    subscribed: "You’re subscribed. New articles will be sent to your inbox.",
    resubscribed: "Welcome back — your subscription is active again.",
    alreadySubscribed: "This email is already subscribed.",
    errorFallback: "Could not subscribe right now. Please try again.",
    rssLabel: "RSS feed",
  },
  hk: {
    eyebrow: "文章訂閱",
    heading: "第一時間接收最新文章",
    description: "填寫電郵即可訂閱最新社區文章，或透過 RSS 追蹤，隨時可一鍵退訂。",
    placeholder: "you@example.com",
    button: "訂閱",
    submitting: "提交中…",
    subscribed: "訂閱成功！新文章發布後將發送至你的電郵。",
    resubscribed: "歡迎回來，你的電郵訂閱已重新啟用。",
    alreadySubscribed: "此電郵已在訂閱名單中。",
    errorFallback: "暫時無法完成訂閱，請稍後再試。",
    rssLabel: "RSS 訂閱",
  },
  latam: {
    eyebrow: "SUSCRIPCIÓN",
    heading: "Recibe los nuevos artículos por correo",
    description: "Suscríbete para recibir las nuevas publicaciones en tu correo o síguenos por RSS. Puedes darte de baja en cualquier momento.",
    placeholder: "tu@correo.com",
    button: "Suscribirme",
    submitting: "Enviando…",
    subscribed: "¡Suscripción activada! Recibirás los próximos artículos en tu correo.",
    resubscribed: "¡Bienvenido de nuevo! Tu suscripción vuelve a estar activa.",
    alreadySubscribed: "Este correo ya está suscrito.",
    errorFallback: "No pudimos completar la suscripción. Intenta de nuevo.",
    rssLabel: "Feed RSS",
  },
  slovo: {
    eyebrow: "ПОДПИСКА / ПІДПИСКА",
    heading: "Получайте новые статьи на почту",
    description: "Подпишитесь на новые публикации по email или через RSS. Отписаться можно в один клик.",
    placeholder: "you@example.com",
    button: "Подписаться",
    submitting: "Отправка…",
    subscribed: "Подписка оформлена! Новые статьи будут приходить на вашу почту.",
    resubscribed: "С возвращением — подписка снова активна.",
    alreadySubscribed: "Этот адрес уже подписан.",
    errorFallback: "Не удалось оформить подписку. Попробуйте позже.",
    rssLabel: "RSS-лента",
  },
  korea: {
    eyebrow: "구독",
    heading: "새 글을 이메일로 받아보세요",
    description: "이메일 또는 RSS로 최신 아티클을 받아볼 수 있습니다. 언제든 구독을 취소할 수 있습니다.",
    placeholder: "you@example.com",
    button: "구독하기",
    submitting: "처리 중…",
    subscribed: "구독이 완료되었습니다. 새 글이 올라오면 이메일로 알려드립니다.",
    resubscribed: "구독이 다시 활성화되었습니다.",
    alreadySubscribed: "이미 구독 중인 이메일입니다.",
    errorFallback: "구독을 처리하지 못했습니다. 다시 시도해주세요.",
    rssLabel: "RSS 피드",
  },
};

export function ArticleSubscribe({ regionKey }: { regionKey: RegionKey; locale?: RegionalConfig["locale"] }) {
  const copy = copyByRegion[regionKey] ?? copyByRegion.africa;
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, region: regionKey, website }),
      });
      const data = await response.json().catch(() => ({})) as {
        ok?: boolean;
        outcome?: "subscribed" | "resubscribed" | "already_subscribed";
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setStatus({ tone: "error", text: data.error || copy.errorFallback });
        return;
      }
      if (data.outcome === "already_subscribed") {
        setStatus({ tone: "ok", text: copy.alreadySubscribed });
      } else if (data.outcome === "resubscribed") {
        setStatus({ tone: "ok", text: copy.resubscribed });
        setEmail("");
      } else {
        setStatus({ tone: "ok", text: copy.subscribed });
        setEmail("");
      }
    } catch {
      setStatus({ tone: "error", text: copy.errorFallback });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="article-subscribe" aria-label={copy.heading}>
      <div className="article-subscribe-copy">
        <p className="v2-kicker">{copy.eyebrow}</p>
        <h2>{copy.heading}</h2>
        <p>{copy.description}</p>
      </div>
      <form className="article-subscribe-form" onSubmit={onSubmit}>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={copy.placeholder}
          aria-label={copy.placeholder}
          disabled={busy}
        />
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="article-subscribe-hp"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
        <button type="submit" disabled={busy}>
          {busy ? copy.submitting : copy.button}
        </button>
        <a className="article-subscribe-rss" href="/rss.xml" target="_blank" rel="noreferrer">
          {copy.rssLabel} ↗
        </a>
      </form>
      {status && (
        <output className={`article-subscribe-status ${status.tone}`} role="status">
          {status.text}
        </output>
      )}
    </section>
  );
}
