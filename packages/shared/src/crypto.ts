import crypto from "node:crypto";

/**
 * Standardizes a 32-byte key buffer from environment key string (hex, base64, or utf8).
 */
function normalizeKey(keyInput?: string): Buffer {
  const envKey = keyInput || process.env.APP_ENCRYPTION_KEY || "";
  if (!envKey) {
    throw new Error("APP_ENCRYPTION_KEY is required for encryption/decryption");
  }

  // If 64-char hex string, parse as hex (32 bytes)
  if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
    return Buffer.from(envKey, "hex");
  }

  // Otherwise SHA-256 hash the string to guarantee 32 bytes
  return crypto.createHash("sha256").update(envKey).digest();
}

/**
 * Encrypt plaintext using AES-256-GCM.
 * Output format: `<ivHex>:<authTagHex>:<ciphertextHex>`
 */
export function encryptData(plaintext: string, keyInput?: string): string {
  const key = normalizeKey(keyInput);
  const iv = crypto.randomBytes(12); // Standard 96-bit IV for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");
  return `${iv.toString("hex")}:${authTag}:${encrypted}`;
}

/**
 * Decrypt payload encrypted with encryptData.
 */
export function decryptData(encryptedPayload: string, keyInput?: string): string {
  const key = normalizeKey(keyInput);
  const parts = encryptedPayload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format. Expected iv:authTag:ciphertext");
  }

  const [ivHex, authTagHex, ciphertextHex] = parts;
  if (!ivHex || !authTagHex || !ciphertextHex) {
    throw new Error("Invalid encrypted payload components");
  }

  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertextHex, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

/**
 * Redacts a secret value conforming to Rule 4.
 * Keeps prefix and suffix, replaces middle with asterisks.
 * Example: `AKIA1234567890ABCDEF` -> `AKIA****************CDEF`
 */
export function redactSecret(secret: string): string {
  if (!secret) return "";
  const len = secret.length;

  if (len <= 4) {
    return "*".repeat(len);
  }

  if (len <= 8) {
    return secret.slice(0, 2) + "*".repeat(len - 2);
  }

  const prefixLen = 4;
  const suffixLen = 4;
  const maskLen = Math.max(8, len - prefixLen - suffixLen);

  return secret.slice(0, prefixLen) + "*".repeat(maskLen) + secret.slice(-suffixLen);
}

/**
 * Hash an API key with SHA-256 for secure DB storage.
 */
export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

/**
 * Generate a new random API key: `wrth_` + 32 random hex chars.
 */
export function generateApiKey(): { key: string; prefix: string } {
  const randomPart = crypto.randomBytes(24).toString("base64url");
  const key = `wrth_${randomPart}`;
  const prefix = key.slice(0, 10);
  return { key, prefix };
}

/**
 * Generate a cryptographically secure random secret for webhooks (64 hex characters).
 */
export function generateWebhookSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}
