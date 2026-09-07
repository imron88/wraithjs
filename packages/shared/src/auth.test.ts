import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken } from "./auth.js";

test("auth: Argon2id password hashing and verification", async () => {
  const password = "super_secret_test_password_123!";
  const hash = await hashPassword(password);

  assert.ok(hash.startsWith("$argon2id$"), "Hash should use argon2id scheme");

  const valid = await verifyPassword(password, hash);
  assert.equal(valid, true, "Password should verify successfully against correct hash");

  const invalid = await verifyPassword("wrong_password", hash);
  assert.equal(invalid, false, "Wrong password must fail verification");
});

test("auth: Session token creation and verification", async () => {
  const secret = "test_session_secret_at_least_32_chars_long_12345";
  const user = { userId: "usr_123", email: "admin@wraithjs.local" };

  const token = await createSessionToken(user, secret, 3600);
  assert.ok(token.includes("."), "Token should contain dot-separated payload and signature");

  const verified = await verifySessionToken(token, secret);
  assert.ok(verified, "Token should verify with correct secret");
  assert.equal(verified?.userId, user.userId);
  assert.equal(verified?.email, user.email);

  // Test tampered token
  const tamperedToken = token.slice(0, -4) + "abcd";
  const tamperedResult = await verifySessionToken(tamperedToken, secret);
  assert.equal(tamperedResult, null, "Tampered token signature must fail");

  // Test wrong secret
  const wrongSecretResult = await verifySessionToken(token, "different_secret_key_678901234567890");
  assert.equal(wrongSecretResult, null, "Token verified with wrong secret must fail");

  // Test expired token
  const expiredToken = await createSessionToken(user, secret, -10);
  const expiredResult = await verifySessionToken(expiredToken, secret);
  assert.equal(expiredResult, null, "Expired token must fail");
});
