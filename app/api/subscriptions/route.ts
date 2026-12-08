import { NextResponse } from "next/server";
import { normalizeSubscriberEmail, subscribeEmail } from "../../lib/subscriptions";
import { resolveRegion } from "../../regional";

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT = 15;
const rateBuckets = new Map<string, number[]>();

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter((timestamp) => now - timestamp < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    rateBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return false;
}

export async function POST(request: Request) {
  let payload: Record<string, unknown>;
  try {
    payload = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  // Honeypot field: silently succeed for automated bots without writing to DB.
  if (typeof payload.website === "string" && payload.website.trim().length > 0) {
    return NextResponse.json({ ok: true, outcome: "subscribed" });
  }

  if (isRateLimited(clientKey(request))) {
    return NextResponse.json({ error: "Too many subscription requests. Please try again later." }, { status: 429 });
  }

  const email = normalizeSubscriberEmail(payload.email);
  if (!email) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const region = resolveRegion(typeof payload.region === "string" ? payload.region : undefined);
  const result = await subscribeEmail(region, email);
  if (!result) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  return NextResponse.json({ ok: true, outcome: result.outcome });
}
