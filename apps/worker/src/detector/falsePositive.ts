const KNOWN_PLACEHOLDERS = new Set([
  "AKIAIOSFODNN7EXAMPLE",
  "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  "AIzaSyDummyKeyForTestingPurposes12345678",
  "sk_live_000000000000000000000000",
  "12345678901234567890123456789012",
  "abcdefghijklmnopqrstuvwxyz123456",
  "00000000000000000000000000000000",
  "YOUR_API_KEY_HERE",
  "YOUR_SECRET_KEY_HERE",
]);

const PLACEHOLDER_SUBSTRINGS = [
  "example",
  "placeholder",
  "dummy",
  "changeme",
  "your_key",
  "your_token",
  "test_key",
  "sample",
  "fake",
  "xxxxxx",
  "000000",
];

export function isFalsePositive(
  secret: string,
  category: string,
  contextSnippet: string = ""
): boolean {
  const trimmed = secret.trim();

  // 1. Direct known placeholder lookup
  if (KNOWN_PLACEHOLDERS.has(trimmed)) {
    return true;
  }

  // 2. Check for common placeholder substrings in secret
  const lower = trimmed.toLowerCase();
  for (const ph of PLACEHOLDER_SUBSTRINGS) {
    if (lower.includes(ph)) {
      return true;
    }
  }

  // 3. Low character variety (e.g. "aaaaaa", "111111")
  const uniqueChars = new Set(trimmed).size;
  if (uniqueChars <= 3 && trimmed.length > 10) {
    return true;
  }

  // 4. SVG path data check (starts with M... or contains SVG commands)
  if (/^M[0-9.-]+,[0-9.-]+[A-Za-z0-9,.-]+/.test(trimmed)) {
    return true;
  }

  // 5. Data URI check (e.g. data:image/png;base64,...)
  if (trimmed.startsWith("data:") || contextSnippet.includes("data:image/")) {
    return true;
  }

  // 6. Webpack / minified runtime boilerplate check
  if (
    contextSnippet.includes("__webpack_require__") ||
    contextSnippet.includes("node_modules/core-js") ||
    contextSnippet.includes("/* webpackChunkName")
  ) {
    // If it's pure boilerplate without an explicit key assignment
    if (!/['"`](AKIA|sk_live_|AIza|ghp_|xoxb-)/.test(contextSnippet)) {
      return true;
    }
  }

  // 7. Category-specific validations
  if (category.toLowerCase().includes("aws")) {
    // AWS Access Key ID must be exactly 20 uppercase alphanumeric chars
    if (trimmed.startsWith("AKIA") || trimmed.startsWith("ASIA")) {
      if (trimmed.length !== 20 || !/^[A-Z0-9]{20}$/.test(trimmed)) {
        return true;
      }
    }
  }

  if (category.toLowerCase().includes("payment") || category.toLowerCase().includes("stripe")) {
    if (trimmed.startsWith("sk_live_")) {
      if (trimmed.length < 24) {
        return true;
      }
    }
  }

  return false;
}
