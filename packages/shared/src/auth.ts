import { hash, verify } from "@node-rs/argon2";
import type { SessionPayload } from "./types.js";

const DEFAULT_SESSION_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days

/**
 * Hash a password using Argon2id.
 */
export async function hashPassword(plainText: string): Promise<string> {
  return await hash(plainText, {
    memoryCost: 19456,
    timeCost: 2,
    outputLen: 32,
    parallelism: 1,
  });
}

/**
 * Verify a plaintext password against an Argon2id hash.
 */
export async function verifyPassword(plainText: string, hashed: string): Promise<boolean> {
  try {
    return await verify(hashed, plainText);
  } catch {
    return false;
  }
}

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const buf = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Sign a session payload into a secure cookie value using Web Crypto:
 * `<base64url-payload>.<hmac-sha256-hex>`
 */
export async function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  secret: string,
  expiresInSeconds: number = DEFAULT_SESSION_EXPIRY_SECONDS
): Promise<string> {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  };

  const jsonStr = JSON.stringify(fullPayload);
  const encodedPayload = Buffer.from(jsonStr).toString("base64url");

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(encodedPayload)
  );

  const signatureHex = bufferToHex(signatureBuffer);
  return `${encodedPayload}.${signatureHex}`;
}

/**
 * Verify and unpack a session cookie token using standard Web Crypto.
 * Universal across Node.js and Next.js Middleware.
 */
export async function verifySessionToken(
  token: string,
  secret: string
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature || providedSignature.length !== 64) {
    return null;
  }

  const enc = new TextEncoder();
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      hexToBytes(providedSignature) as unknown as BufferSource,
      enc.encode(encodedPayload)
    );

    if (!isValid) {
      return null;
    }

    const rawJson = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed = JSON.parse(rawJson) as SessionPayload;

    if (!parsed.exp || typeof parsed.exp !== "number") {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) {
      return null; // Expired
    }

    return parsed;
  } catch {
    return null;
  }
}
