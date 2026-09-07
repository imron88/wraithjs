import test from "node:test";
import assert from "node:assert/strict";
import {
  encryptData,
  decryptData,
  redactSecret,
  hashApiKey,
  generateApiKey,
  generateWebhookSecret,
} from "./crypto.js";

const TEST_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("crypto: AES-256-GCM encryption and decryption", () => {
  const plaintext = "sk_live_test_api_key_secret_value_123456789";
  const encrypted = encryptData(plaintext, TEST_KEY);

  assert.notEqual(encrypted, plaintext, "Encrypted text should not equal plaintext");
  assert.equal(encrypted.split(":").length, 3, "Payload should be iv:authTag:ciphertext");

  const decrypted = decryptData(encrypted, TEST_KEY);
  assert.equal(decrypted, plaintext, "Decrypted text must match original plaintext");

  // Verify tampering fails
  const parts = encrypted.split(":");
  const tampered = `${parts[0]}:${parts[1]}:${parts[2]?.slice(0, -2)}ff`;
  assert.throws(() => {
    decryptData(tampered, TEST_KEY);
  }, "Tampered ciphertext must fail auth tag check");
});

test("crypto: Redact secret conforms to Rule 4", () => {
  const awsKey = "AKIAIOSFODNN7EXAMPLE";
  const redactedAws = redactSecret(awsKey);
  assert.equal(redactedAws.startsWith("AKIA"), true, "Should retain 4-char prefix");
  assert.equal(redactedAws.endsWith("MPLE"), true, "Should retain 4-char suffix");
  assert.ok(redactedAws.includes("********"), "Should mask middle with asterisks");
  assert.equal(redactedAws.includes("IOSFODNN7"), false, "Must not reveal middle characters");

  const shortKey = "123456";
  const redactedShort = redactSecret(shortKey);
  assert.equal(redactedShort, "12****", "Short keys should mask appropriately");
});

test("crypto: API key hashing and generation", () => {
  const { key, prefix } = generateApiKey();
  assert.ok(key.startsWith("wrth_"), "API key should start with wrth_ prefix");
  assert.equal(prefix, key.slice(0, 10));

  const hash1 = hashApiKey(key);
  const hash2 = hashApiKey(key);
  assert.equal(hash1, hash2, "Hashing same key should produce identical hash");
  assert.equal(hash1.length, 64, "SHA-256 hash should be 64 hex characters");
});

test("crypto: Webhook secret generation", () => {
  const secret1 = generateWebhookSecret();
  const secret2 = generateWebhookSecret();
  assert.equal(secret1.length, 64, "Webhook secret should be 32 bytes (64 hex chars)");
  assert.notEqual(secret1, secret2, "Generated secrets must be random and unique");
});
