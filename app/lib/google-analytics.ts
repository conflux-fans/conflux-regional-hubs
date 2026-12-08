const scriptId = "regional-google-analytics";
const measurementIdPattern = /^G-[A-Z0-9]+$/i;

export type GoogleAnalyticsConfig = {
  measurementId: string;
  allowedOrigin: string;
};

type AnalyticsWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: (...parameters: unknown[]) => void;
};

export function parseMeasurementId(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value || !measurementIdPattern.test(value)) return null;
  return value.toUpperCase();
}

export function normalizeAnalyticsOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveGoogleAnalyticsConfig(
  env: Record<string, string | undefined> = process.env,
  fallbackOrigin?: string,
): GoogleAnalyticsConfig | null {
  const measurementId = parseMeasurementId(env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
  if (!measurementId) return null;

  const allowedOrigin = normalizeAnalyticsOrigin(env.NEXT_PUBLIC_SITE_URL || fallbackOrigin);
  if (!allowedOrigin) return null;

  return { measurementId, allowedOrigin };
}

export function initializeGoogleAnalytics(browser: AnalyticsWindow, config: GoogleAnalyticsConfig): boolean {
  const measurementId = parseMeasurementId(config.measurementId);
  const allowedOrigin = normalizeAnalyticsOrigin(config.allowedOrigin);
  if (!measurementId || !allowedOrigin) return false;
  if (browser.location.origin !== allowedOrigin) return false;
  if (browser.document.getElementById(scriptId)) return false;

  browser.dataLayer ??= [];
  browser.gtag = function () {
    // Google tag's command queue expects an Arguments object.
    // eslint-disable-next-line prefer-rest-params
    browser.dataLayer!.push(arguments);
  };
  browser.gtag("js", new Date());
  browser.gtag("config", measurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = browser.document.createElement("script");
  script.id = scriptId;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  browser.document.head.appendChild(script);
  return true;
}
