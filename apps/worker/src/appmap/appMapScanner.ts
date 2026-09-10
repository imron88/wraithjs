import crypto from "node:crypto";
import { encryptData, decryptData } from "@wraithjs/shared";

export interface RoleCredential {
  roleName: string;
  headerName: string;  // e.g. "Cookie", "Authorization"
  headerValue: string; // plaintext credential value (only held in memory during scan)
}

export interface EncryptedRoleCredential {
  roleName: string;
  headerName: string;
  encryptedHeaderValue: string;
}

export interface AppMapEndpointResult {
  endpoint: string;
  method: string;
  role: string;
  statusCode: number;
  reachable: boolean;
  responseShapeHash: string; // SHA-256 of sorted top-level JSON keys or content-type
}

export interface AppMapMatrix {
  endpoints: string[];
  roles: string[];
  results: AppMapEndpointResult[];
}

/**
 * Encrypts role credentials for at-rest storage (Rule #22 / Rule #8).
 * Uses AES-256-GCM encryption per Hard Gate Rule #8.
 */
export function encryptRoleCredentials(
  credentials: RoleCredential[],
  encryptionKey: string
): EncryptedRoleCredential[] {
  return credentials.map((cred) => ({
    roleName: cred.roleName,
    headerName: cred.headerName,
    encryptedHeaderValue: encryptData(cred.headerValue, encryptionKey),
  }));
}

/**
 * Decrypts role credentials from at-rest storage (transient, in-memory only).
 * Never logs plaintext values.
 */
export function decryptRoleCredentials(
  encrypted: EncryptedRoleCredential[],
  encryptionKey: string
): RoleCredential[] {
  return encrypted.map((cred) => ({
    roleName: cred.roleName,
    headerName: cred.headerName,
    headerValue: decryptData(cred.encryptedHeaderValue, encryptionKey),
  }));
}

/**
 * Computes a SHA-256 hash of the response shape (sorted top-level JSON keys,
 * or content-type + length for non-JSON) — never the full response body.
 */
export function computeResponseShapeHash(
  contentType: string,
  body: string
): string {
  const hasher = crypto.createHash("sha256");

  if (contentType.includes("json")) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const keys = Object.keys(parsed).sort();
        hasher.update(`json-keys:${keys.join(",")}`);
      } else if (Array.isArray(parsed)) {
        hasher.update(`json-array:length=${parsed.length}`);
      } else {
        hasher.update(`json-scalar:${typeof parsed}`);
      }
    } catch {
      hasher.update(`json-parse-error:${body.length}`);
    }
  } else if (contentType.includes("html")) {
    hasher.update(`html:${body.length}`);
  } else {
    hasher.update(`${contentType}:${body.length}`);
  }

  return hasher.digest("hex").slice(0, 16);
}

/**
 * Replays a single endpoint under a single role's credential.
 * Returns the endpoint result with reachability, status code, and response shape.
 * Strictly read-only: only GET requests are used for mapping.
 */
export async function probeEndpointWithRole(
  baseUrl: string,
  endpointPath: string,
  role: RoleCredential,
  timeoutMs = 4000
): Promise<AppMapEndpointResult> {
  const url = endpointPath.startsWith("http") ? endpointPath : `${baseUrl}${endpointPath}`;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 WraithJS/2.0 (AppMap Scanner)",
        Accept: "application/json, text/html, */*",
        [role.headerName]: role.headerValue,
      },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });

    const bodyText = await res.text().catch(() => "");
    const ct = res.headers.get("content-type") || "";
    const shapeHash = computeResponseShapeHash(ct, bodyText);

    // 2xx and 3xx = reachable, 4xx/5xx = not reachable for this role
    const reachable = res.status >= 200 && res.status < 400;

    return {
      endpoint: endpointPath,
      method: "GET",
      role: role.roleName,
      statusCode: res.status,
      reachable,
      responseShapeHash: shapeHash,
    };
  } catch {
    return {
      endpoint: endpointPath,
      method: "GET",
      role: role.roleName,
      statusCode: 0,
      reachable: false,
      responseShapeHash: "unreachable",
    };
  }
}

/**
 * Builds the full Application Map by replaying all discovered endpoints
 * under each supplied role credential.
 *
 * Rule #22 enforced: This function produces ONLY an inventory matrix.
 * It does NOT emit any automated "vulnerability found" verdict.
 */
export async function buildApplicationMap(
  baseUrl: string,
  endpoints: string[],
  roleCredentials: RoleCredential[],
  onProgress?: (msg: string) => Promise<void>
): Promise<AppMapMatrix> {
  const results: AppMapEndpointResult[] = [];

  // Always include an "anonymous" probe (no credential) for baseline
  const allRoles: RoleCredential[] = [
    { roleName: "anonymous", headerName: "X-No-Auth", headerValue: "" },
    ...roleCredentials,
  ];

  for (const endpoint of endpoints) {
    for (const role of allRoles) {
      const result = await probeEndpointWithRole(baseUrl, endpoint, role);
      results.push(result);

      if (onProgress && result.reachable) {
        await onProgress(
          `[AppMap] ${endpoint} → ${role.roleName}: ${result.statusCode} (${result.reachable ? "reachable" : "blocked"})`
        );
      }
    }
  }

  return {
    endpoints: [...new Set(endpoints)],
    roles: allRoles.map((r) => r.roleName),
    results,
  };
}

export interface AppMapRouteSummary {
  endpoint: string;
  method: string;
  area: string;
  rolesReachable: string[];
  rolesBlocked: string[];
  shapeDiffers: boolean;
  roleResults: {
    role: string;
    statusCode: number;
    reachable: boolean;
    responseShapeHash: string;
  }[];
}

export function getRouteArea(endpoint: string): string {
  const clean = endpoint.startsWith("/") ? endpoint.slice(1) : endpoint;
  const parts = clean.split("/");
  if (parts.length > 0 && parts[0]) {
    return parts[0].toLowerCase();
  }
  return "root";
}

export function groupAppMapByRoute(matrix: AppMapMatrix): AppMapRouteSummary[] {
  const summaries: AppMapRouteSummary[] = [];

  for (const ep of matrix.endpoints) {
    const epResults = matrix.results.filter((r) => r.endpoint === ep);
    const rolesReachable = epResults.filter((r) => r.reachable).map((r) => r.role);
    const rolesBlocked = epResults.filter((r) => !r.reachable).map((r) => r.role);

    // Check if shapes differ across roles that succeeded
    const reachableShapes = epResults
      .filter((r) => r.reachable)
      .map((r) => r.responseShapeHash);
    const uniqueShapes = new Set(reachableShapes);
    const shapeDiffers = uniqueShapes.size > 1;

    summaries.push({
      endpoint: ep,
      method: "GET",
      area: getRouteArea(ep),
      rolesReachable,
      rolesBlocked,
      shapeDiffers,
      roleResults: epResults.map((r) => ({
        role: r.role,
        statusCode: r.statusCode,
        reachable: r.reachable,
        responseShapeHash: r.responseShapeHash,
      })),
    });
  }

  return summaries;
}
