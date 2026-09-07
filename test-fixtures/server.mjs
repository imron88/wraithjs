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

export function createFixtureServer(port = 3099, host = "0.0.0.0") {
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

    if (url === "/" || url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(DIRTY_HTML);
    } else if (url.startsWith("/app.bundle.js") && !url.endsWith(".map")) {
      const v = url.includes("v=2") ? 2 : currentVersion;
      res.writeHead(200, {
        "Content-Type": "application/javascript",
        "Server": "Wraith-Fixture-Server",
      });
      res.end(v === 2 ? DIRTY_BUNDLE_V2 : DIRTY_BUNDLE_V1);
    } else if (url === "/app.bundle.js.map") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(testSourceMap);
    } else if (url === "/clean" || url === "/clean/") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(CLEAN_HTML);
    } else if (url === "/clean.bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(CLEAN_BUNDLE);
    } else {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      console.log(`[FixtureServer] Running on http://${host}:${port}`);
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
