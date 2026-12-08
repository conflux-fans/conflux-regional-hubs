import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
  initializeGoogleAnalytics,
  normalizeAnalyticsOrigin,
  parseMeasurementId,
  resolveGoogleAnalyticsConfig,
} from "../app/lib/google-analytics.ts";

test("analytics stays disabled when NEXT_PUBLIC_GA_MEASUREMENT_ID is unset, blank, or malformed", () => {
  for (const raw of [undefined, "", "   ", "UA-12345-1", "G-", "G-123?foo=bar", "javascript:alert(1)"]) {
    assert.equal(parseMeasurementId(raw), null, String(raw));
    assert.equal(
      resolveGoogleAnalyticsConfig({
        NEXT_PUBLIC_GA_MEASUREMENT_ID: raw,
        NEXT_PUBLIC_SITE_URL: "https://kudihub.xyz",
      }),
      null,
      String(raw),
    );
  }
});

test("analytics resolves cleanly for all four regional deployments and normalizes origin casing", () => {
  const deployments = [
    { region: "africa", siteUrl: "https://kudihub.xyz", expectedOrigin: "https://kudihub.xyz", id: "G-1CYWE8YPL2" },
    { region: "hk", siteUrl: "https://lionrockhub.xyz/", expectedOrigin: "https://lionrockhub.xyz", id: "G-HKTEST1234" },
    { region: "latam", siteUrl: "https://caudalHub.xyz", expectedOrigin: "https://caudalhub.xyz", id: " g-latam5678 " },
    { region: "slovo", siteUrl: "https://slovohub.xyz:443", expectedOrigin: "https://slovohub.xyz", id: "G-SLOVO9999" },
  ];

  for (const deployment of deployments) {
    const config = resolveGoogleAnalyticsConfig({
      NEXT_PUBLIC_GA_MEASUREMENT_ID: deployment.id,
      NEXT_PUBLIC_SITE_URL: deployment.siteUrl,
    });
    assert.deepEqual(config, {
      measurementId: deployment.id.trim().toUpperCase(),
      allowedOrigin: deployment.expectedOrigin,
    }, deployment.region);

    const dom = new JSDOM("<!doctype html><title>Hub</title>", { url: `${deployment.expectedOrigin}/` });
    const { window } = dom;
    try {
      assert.equal(initializeGoogleAnalytics(window, config), true, deployment.region);
      assert.equal(initializeGoogleAnalytics(window, config), false, `${deployment.region} idempotent`);
      window.history.pushState({}, "", `/journal?region=${deployment.region}&page=2`);
      assert.equal(initializeGoogleAnalytics(window, config), false, `${deployment.region} navigation`);

      assert.equal(window.document.querySelectorAll("script").length, 1);
      const script = window.document.querySelector("script");
      assert.equal(script.src, `https://www.googletagmanager.com/gtag/js?id=${config.measurementId}`);
      assert.equal(script.async, true);

      const commands = window.dataLayer.map(command => Array.from(command));
      assert.equal(commands.length, 2, "initialization is idempotent and navigation adds no manual page view");
      assert.equal(commands[0][0], "js");
      assert.equal(commands[1][0], "config");
      assert.equal(commands[1][1], config.measurementId);
      assert.notEqual(commands[1][2].send_page_view, false);
      assert.equal(commands[1][2].allow_google_signals, false);
      assert.equal(commands[1][2].allow_ad_personalization_signals, false);
    } finally {
      window.close();
    }
  }
});

test("other regional domains, lookalike hosts, HTTP, local and preview domains never load the tag", () => {
  const config = { measurementId: "G-1CYWE8YPL2", allowedOrigin: "https://kudihub.xyz" };
  for (const url of [
    "https://caudalhub.xyz/",
    "https://slovohub.xyz/",
    "https://lionrockhub.xyz/",
    "http://localhost:3000/",
    "https://localhost:3000/",
    "https://preview.example.com/",
    "https://kudihub.xyz.example.com/",
    "http://kudihub.xyz/",
    "https://kudihub.xyz:8443/",
  ]) {
    const dom = new JSDOM("<!doctype html>", { url });
    try {
      assert.equal(initializeGoogleAnalytics(dom.window, config), false, url);
      assert.equal(dom.window.document.querySelector("script"), null, url);
      assert.equal(dom.window.dataLayer, undefined, url);
    } finally {
      dom.window.close();
    }
  }

  for (const badOrigin of ["http://kudihub.xyz", "https://localhost:3000", "https://127.0.0.1", "not-a-url", ""]) {
    assert.equal(normalizeAnalyticsOrigin(badOrigin), null, badOrigin);
  }
});
