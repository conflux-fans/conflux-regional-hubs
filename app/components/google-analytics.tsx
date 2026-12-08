"use client";

import { useEffect } from "react";
import { initializeGoogleAnalytics, type GoogleAnalyticsConfig } from "../lib/google-analytics";

export function GoogleAnalytics({ measurementId, allowedOrigin }: GoogleAnalyticsConfig) {
  useEffect(() => {
    initializeGoogleAnalytics(window, { measurementId, allowedOrigin });
  }, [measurementId, allowedOrigin]);

  return null;
}
