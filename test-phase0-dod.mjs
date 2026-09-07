import assert from "node:assert/strict";

const BASE_URL = "http://localhost:3007";

async function runDodVerification() {
  console.log("=== Phase 0 Definition of Done Verification ===");

  // 1. Unauthenticated request to dashboard root /
  console.log("[1/6] Testing unauthenticated GET / (expect redirect to /login)...");
  const rootRes = await fetch(`${BASE_URL}/`, { redirect: "manual" });
  console.log(`     Status: ${rootRes.status}, Location: ${rootRes.headers.get("location")}`);
  assert.ok(
    rootRes.status === 307 || rootRes.status === 302 || rootRes.status === 308,
    `Expected redirect status (302/307/308), got ${rootRes.status}`
  );
  assert.ok(
    rootRes.headers.get("location")?.includes("/login"),
    `Expected redirect to /login, got ${rootRes.headers.get("location")}`
  );
  console.log("     ✓ Gated correctly: unauthenticated user redirected to /login");

  // 2. Unauthenticated request to protected API
  console.log("[2/6] Testing unauthenticated GET /api/internal/health (expect 401 Unauthorized)...");
  const apiRes = await fetch(`${BASE_URL}/api/internal/health`);
  console.log(`     Status: ${apiRes.status}`);
  assert.equal(apiRes.status, 401, `Expected 401, got ${apiRes.status}`);
  const apiJson = await apiRes.json();
  assert.equal(apiJson.error, "Unauthorized");
  console.log("     ✓ Gated correctly: unauthenticated API call returned 401 Unauthorized");

  // 3. Invalid login credentials
  console.log("[3/6] Testing POST /api/auth/login with bad password (expect 401)...");
  const badLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "admin@wraithjs.local",
      password: "incorrect_password_attempt",
    }),
  });
  console.log(`     Status: ${badLoginRes.status}`);
  assert.equal(badLoginRes.status, 401, `Expected 401, got ${badLoginRes.status}`);
  console.log("     ✓ Auth security verified: bad password rejected");

  // 4. Valid login with seeded admin credentials
  console.log("[4/6] Testing POST /api/auth/login with seeded admin credentials...");
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "admin@wraithjs.local",
      password: "wraithjs_admin_password_change_me",
    }),
  });
  console.log(`     Status: ${loginRes.status}`);
  assert.equal(loginRes.status, 200, `Expected 200, got ${loginRes.status}`);
  const loginData = await loginRes.json();
  assert.equal(loginData.success, true);
  assert.equal(loginData.user.email, "admin@wraithjs.local");

  const setCookie = loginRes.headers.get("set-cookie");
  assert.ok(setCookie?.includes("wraith_session="), "Expected wraith_session cookie");
  assert.ok(setCookie?.includes("HttpOnly"), "Cookie must be HttpOnly");
  assert.ok(/SameSite=Lax/i.test(setCookie || ""), "Cookie must have SameSite=lax");

  const sessionCookie = setCookie.split(";")[0];
  console.log("     ✓ Login successful! Received HttpOnly signed session cookie.");

  // 5. Authenticated request to /
  console.log("[5/6] Testing authenticated GET / with session cookie (expect 200 OK & Overview page)...");
  const authRootRes = await fetch(`${BASE_URL}/`, {
    headers: { Cookie: sessionCookie },
  });
  console.log(`     Status: ${authRootRes.status}`);
  assert.equal(authRootRes.status, 200, `Expected 200, got ${authRootRes.status}`);
  const pageHtml = await authRootRes.text();
  assert.ok(pageHtml.includes("Security Overview"), "Overview page content should render");
  assert.ok(
    pageHtml.includes("No scans recorded yet") || pageHtml.includes("Recent Scans") || pageHtml.includes("Active Scans"),
    "Overview page must render either fresh install empty state or recent scans"
  );
  console.log("     ✓ Overview page rendered successfully!");

  // 6. Authenticated request to /api/internal/health
  console.log("[6/6] Testing authenticated GET /api/internal/health (expect 200 OK)...");
  const authHealthRes = await fetch(`${BASE_URL}/api/internal/health`, {
    headers: { Cookie: sessionCookie },
  });
  console.log(`     Status: ${authHealthRes.status}`);
  assert.equal(authHealthRes.status, 200, `Expected 200, got ${authHealthRes.status}`);
  const healthData = await authHealthRes.json();
  console.log("     Health Data:", healthData);
  assert.equal(healthData.database, "connected");
  console.log("     ✓ Internal health check returned connected database status!");

  console.log("\n>>> ALL PHASE 0 DEFINITION OF DONE CHECKS PASSED! <<<");
}

runDodVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
