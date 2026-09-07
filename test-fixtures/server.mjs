import http from "node:http";

// Simple VLQ encoder helper for test source map generation
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function encodeVlq(values) {
  let res = "";
  for (let val of values) {
    let num = val < 0 ? (-val << 1) | 1 : val << 1;
    do {
      let clamped = num & 31;
      num >>>= 5;
      if (num > 0) {
        clamped |= 32;
      }
      res += B64[clamped];
    } while (num > 0);
  }
  return res;
}

const testSourceMap = JSON.stringify({
  version: 3,
  file: "app.bundle.js",
  sources: ["src/services/billing.ts", "src/admin/auth.ts"],
  sourcesContent: [
    "export const STRIPE_KEY = 'sk_live_51MTestStripeKeySecretLive998877';",
    "export const AWS_ACCESS_KEY = 'AKIA2TESTSECRETKEY99';",
  ],
  mappings: ";AAAA;ACAA",
});

const DIRTY_BUNDLE_V1 = `function init(){console.log("App ready v1");}
const stripeApiKey = "sk_live_51MTestStripeKeySecretLive998877";
const awsAccessId = "AKIA2TESTSECRETKEY99";
const googleApiKey = "AIzaSyDx1234567890abcdefghijklmnopqrstu";
const clientSecretKey = "4d8f9a2b7c1e6f5d8a0c3b2e1f4a9d8c7e6b5a4f3";
fetch("/internal/v2/admin/keys");
//# sourceMappingURL=app.bundle.js.map
`;

const DIRTY_BUNDLE_V2 = `function init(){console.log("App ready v2");}
const stripeApiKey = "sk_live_51MTestStripeKeySecretLive998877";
const awsAccessId = "AKIA2TESTSECRETKEY99";
const githubToken = "ghp_1234567890abcdefghijklmnopqrstuvwxyz";
const clientSecretKey = "4d8f9a2b7c1e6f5d8a0c3b2e1f4a9d8c7e6b5a4f3";
fetch("/internal/v2/admin/keys");
//# sourceMappingURL=app.bundle.js.map
`;

const DIRTY_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Vulnerable Fixture Target</title>
  <link rel="preload" as="script" href="/app.bundle.js">
</head>
<body>
  <h1>WraithJS Test Fixture Site</h1>
  <script src="/app.bundle.js"></script>
</body>
</html>`;

const CLEAN_BUNDLE = `// Clean Webpack & React boilerplate
(function(modules) {
  var installedModules = {};
  function __webpack_require__(moduleId) {
    if (installedModules[moduleId]) return installedModules[moduleId].exports;
    var module = installedModules[moduleId] = { i: moduleId, l: false, exports: {} };
    modules[moduleId].call(module.exports, module, module.exports, __webpack_require__);
    module.l = true;
    return module.exports;
  }
})([
  function(module, exports) {
    // Utility functions without any secrets
    var svgPath = "M0,0L10,10L20,0Z";
    var placeholder = "AKIAIOSFODNN7EXAMPLE"; // Known mock placeholder
    var dummyKey = "your_api_key_here"; // Placeholder
    console.log("Clean application loaded successfully");
  }
]);
`;

const CLEAN_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Clean Fixture Target</title>
</head>
<body>
  <h1>Clean Web Site</h1>
  <script src="/clean.bundle.js"></script>
</body>
</html>`;

export function createFixtureServer(port = 3099, host = "0.0.0.0", wafType = null) {
  let currentVersion = 1;

  const server = http.createServer((req, res) => {
    const url = req.url || "/";

    if (url.startsWith("/set-version")) {
      const vMatch = url.match(/v=(\d+)/);
      if (vMatch) currentVersion = parseInt(vMatch[1], 10);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ version: currentVersion }));
      return;
    }

    // Mock AI Provider Endpoints for Deterministic Offline Testing
    if (url === "/api/tags" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ models: [{ name: "llama3" }, { name: "mistral" }] }));
      return;
    }

    if (url === "/api/generate" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          if (parsed.prompt === "ping") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ response: "pong" }));
            return;
          }

          if (parsed.prompt && parsed.prompt.includes("Analyze this security finding")) {
            const resp = JSON.stringify({
              impact: "Critical exposure of payment credential permits fraudulent charges and unauthorized API calls.",
              exploitationPath: "An attacker scrapes the client JavaScript bundle, extracts the secret key, and invokes Stripe charge endpoints directly.",
              remediation: "1. Invalidate and rotate the active token immediately in the Stripe dashboard.\n2. Remove hardcoded secret from repository.\n3. Implement server-side proxy for payment intents.",
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ response: resp }));
            return;
          }

          if (parsed.prompt && (parsed.prompt.includes("rank these findings") || parsed.prompt.includes("Discovered Findings"))) {
            const resp = JSON.stringify({
              triageSummary: "Comprehensive assessment identified critical security exposures on target. Immediate remediation required.",
              rankings: [
                { findingId: "mock-1", rank: 1, priority: "critical", reasoning: "Full payment gateway access" },
                { findingId: "mock-2", rank: 2, priority: "high", reasoning: "Cloud infrastructure access" },
              ],
              deobfuscationNotes: "Target uses Webpack bundle with minified identifiers. Sensitive keys are stored in global configuration variables.",
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ response: resp }));
            return;
          }

          // Deobfuscate
          const resp = JSON.stringify({
            deobfuscated: "function add(firstNumber, secondNumber) { return firstNumber + secondNumber; }",
            explanation: "Standard arithmetic addition routine.",
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ response: resp }));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
      return;
    }

    if ((url.endsWith("/chat/completions") || url.includes("/chat/completions")) && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const firstMsg = parsed.messages?.[0]?.content || "";
          const secondMsg = parsed.messages?.[1]?.content || "";

          if (firstMsg === "ping" || secondMsg === "ping") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ choices: [{ message: { content: "pong" } }] }));
            return;
          }

          if (secondMsg.includes("Analyze this security finding")) {
            const resp = JSON.stringify({
              impact: "Critical exposure of credential permits unauthorized API interaction and resource access.",
              exploitationPath: "Attacker discovers key in client bundle and invokes authenticated cloud/service endpoints.",
              remediation: "1. Invalidate and rotate the active credential.\n2. Move secrets to server environment variables.\n3. Audit access logs for anomalous behavior.",
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ choices: [{ message: { content: resp } }] }));
            return;
          }

          if (secondMsg.includes("rank these findings") || secondMsg.includes("Discovered Findings")) {
            const resp = JSON.stringify({
              triageSummary: "Cloud model synthesized executive triage summary across all discovered attack surfaces.",
              rankings: [
                { findingId: "mock-1", rank: 1, priority: "critical", reasoning: "Direct privileged access" },
              ],
              deobfuscationNotes: "Client source contains embedded secrets.",
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ choices: [{ message: { content: resp } }] }));
            return;
          }

          const resp = JSON.stringify({
            deobfuscated: "function deobfuscatedCode() { return true; }",
            explanation: "Prettified code routine.",
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { content: resp } }] }));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
      return;
    }

    if ((url.endsWith("/messages") || url.includes("/messages")) && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const firstMsg = parsed.messages?.[0]?.content || "";

          if (firstMsg === "ping") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ content: [{ type: "text", text: "pong" }] }));
            return;
          }

          const resp = JSON.stringify({
            impact: "Critical exposure of credential permits unauthorized API interaction and resource access.",
            exploitationPath: "Attacker discovers key in client bundle and invokes authenticated cloud/service endpoints.",
            remediation: "1. Invalidate and rotate the active credential.\n2. Move secrets to server environment variables.\n3. Audit access logs for anomalous behavior.",
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ content: [{ type: "text", text: resp }] }));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
      return;
    }

    // WAF simulation headers
    const wafHeaders = {};
    if (wafType === "Cloudflare") {
      wafHeaders["cf-ray"] = "897654321-DFW";
      wafHeaders["cf-cache-status"] = "HIT";
      wafHeaders["server"] = "cloudflare";
    } else if (wafType === "AWS CloudFront / WAF") {
      wafHeaders["x-amz-cf-id"] = "ABCDE123456789==";
      wafHeaders["x-amzn-waf-action"] = "allow";
      wafHeaders["server"] = "CloudFront";
    } else if (wafType === "BlockPage") {
      res.writeHead(403, {
        "Content-Type": "text/html",
        "cf-ray": "897654321-BLOCK",
        "server": "cloudflare",
      });
      res.end("<html><body><h1>Attention Required! | Cloudflare</h1><p>Cloudflare Ray ID: 897654321-BLOCK</p></body></html>");
      return;
    }

    if (url === "/" || url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html", ...wafHeaders });
      res.end(DIRTY_HTML);
    } else if (url === "/deep-interactive" || url === "/deep-interactive.html") {
      // Interactive page that only requests the chunk on button click
      res.writeHead(200, { "Content-Type": "text/html", ...wafHeaders });
      res.end(`<!DOCTYPE html>
<html>
<head><title>Deep Interactive Fixture</title></head>
<body>
  <h1>Interactive Deep Crawl Target</h1>
  <p>Static sweep will not fetch unlinked chunks.</p>
  <button id="load-chunk-btn" onclick="triggerDynamicImport()">Load Secure Module</button>
  <script>
    function triggerDynamicImport() {
      import('/chunks/lazy-auth-module.chunk.js').then(m => {
        console.log('Lazy auth chunk loaded successfully');
      });
    }
  </script>
</body>
</html>`);
    } else if (url === "/chunks/lazy-auth-module.chunk.js") {
      res.writeHead(200, {
        "Content-Type": "application/javascript",
        ...wafHeaders,
      });
      res.end(`// Lazy-loaded auth chunk requested only via dynamic interaction
export const LAZY_STRIPE_SECRET = "sk_live_51MLazyChunkStripeKeySecretLive776655";
export const LAZY_ENDPOINT = "/api/v3/internal/super-admin/export";
fetch(LAZY_ENDPOINT);
`);
    } else if (url.startsWith("/app.bundle.js") && !url.endsWith(".map")) {
      const v = url.includes("v=2") ? 2 : currentVersion;
      res.writeHead(200, {
        "Content-Type": "application/javascript",
        "Server": "Wraith-Fixture-Server",
        ...wafHeaders,
      });
      res.end(v === 2 ? DIRTY_BUNDLE_V2 : DIRTY_BUNDLE_V1);
    } else if (url === "/app.bundle.js.map") {
      res.writeHead(200, { "Content-Type": "application/json", ...wafHeaders });
      res.end(testSourceMap);
    } else if (url === "/clean" || url === "/clean/") {
      res.writeHead(200, { "Content-Type": "text/html", ...wafHeaders });
      res.end(CLEAN_HTML);
    } else if (url === "/clean.bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript", ...wafHeaders });
      res.end(CLEAN_BUNDLE);
    } else {
      res.writeHead(404, { "Content-Type": "text/plain", ...wafHeaders });
      res.end("Not Found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      console.log(`[FixtureServer] Running on http://${host}:${port}${wafType ? ` (WAF: ${wafType})` : ""}`);
      resolve({
        server,
        port,
        host,
        setVersion: (v) => {
          currentVersion = v;
        },
        getVersion: () => currentVersion,
        close: () => new Promise((cb) => server.close(cb)),
      });
    });
  });
}

// Standalone execution
if (process.argv[1] && process.argv[1].includes("server.mjs")) {
  createFixtureServer(3099);
}
