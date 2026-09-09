import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  detectTechStack,
  extractGeneratorMeta,
} from "./tech.js";

describe("tech: tech stack fingerprinting", () => {
  test("extracts generator meta tags from HTML", () => {
    const html1 = `<html><head><meta name="generator" content="WordPress 6.4.2"></head><body>Hello</body></html>`;
    assert.equal(extractGeneratorMeta(html1), "WordPress 6.4.2");

    const html2 = `<html><head><meta content="Hugo 0.111.3" name="generator"></head><body>Hello</body></html>`;
    assert.equal(extractGeneratorMeta(html2), "Hugo 0.111.3");

    const htmlNone = `<html><head><title>No Generator</title></head><body>Hello</body></html>`;
    assert.equal(extractGeneratorMeta(htmlNone), null);
  });

  test("detects Next.js and React from HTML markers and headers", () => {
    const headers = { "x-powered-by": "Next.js", server: "nginx/1.24.0" };
    const body = `<html><body><div id="__next" data-reactroot=""><script id="__NEXT_DATA__">{}</script></div></body></html>`;

    const info = detectTechStack(headers, body);
    assert.ok(info.technologies.includes("Next.js"));
    assert.ok(info.technologies.includes("React"));
    assert.ok(info.technologies.includes("Nginx"));
    assert.equal(info.server, "nginx/1.24.0");
    assert.ok(info.summary.includes("Next.js"));
  });

  test("detects Spring Boot actuator and server headers", () => {
    const headers = { "x-application-context": "application:production" };
    const body = `{"timestamp":"2026-09-10","status":500,"error":"Internal Server Error","message":"Whitelabel Error Page"}`;

    const info = detectTechStack(headers, body);
    assert.ok(info.technologies.includes("Spring Boot"));
    assert.ok(info.frameworks.includes("Spring Boot"));
  });

  test("detects WordPress from generator tag and wp-content URLs", () => {
    const headers = { server: "Apache/2.4.52 (Ubuntu)" };
    const body = `<html><head><meta name="generator" content="WordPress 6.4"></head><body><link rel="stylesheet" href="/wp-content/themes/twentytwentyfour/style.css"></body></html>`;

    const info = detectTechStack(headers, body);
    assert.ok(info.technologies.includes("WordPress 6.4") || info.technologies.includes("WordPress"));
    assert.equal(info.generator, "WordPress 6.4");
  });

  test("gracefully handles unknown servers and empty bodies", () => {
    const info = detectTechStack({}, "");
    assert.equal(info.technologies.length, 0);
    assert.equal(info.summary, "Standard Web Server");
  });
});
