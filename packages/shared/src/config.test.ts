import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.js";

test("config: Loads default configuration safely", () => {
  const config = loadConfig();
  assert.ok(config, "Config should load successfully");
  assert.equal(config.app.name, "WraithJS");
  assert.equal(config.scanning.caps.maxSubdomains, 200);
  assert.equal(config.scanning.caps.maxJsUrls, 5000);
  assert.equal(config.rateLimits.apiV1.requestsPerMinute, 60);
  assert.equal(config.rateLimits.apiV1.requestsPerDay, 1000);
  assert.ok(config.scanning.modes.deep.deepCrawl, "Deep mode should enable deepCrawl");
});
