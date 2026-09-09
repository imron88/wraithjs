import { loadExposureTemplates, matchExposure, ExposureTemplate } from "@wraithjs/rules";
import { redactSecret } from "@wraithjs/shared";

export interface HostCandidate {
  hostname: string;
  port: number;
  protocol: string;
}

export interface ExposureFinding {
  templateId: string;
  templateName: string;
  path: string;
  url: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  statusCode: number;
  description: string;
  remediation: string;
  redactedValue: string;
  rawSnippet: string;
  techStack?: string;
}

/**
 * Redacts potentially sensitive values from file contents or evidence snippets (Rule #4).
 * Masks credentials, passwords, access keys, and API tokens.
 */
export function sanitizeExposureSnippet(content: string): string {
  if (!content) return "";

  // Mask key-value patterns like DB_PASSWORD=foobar, SECRET_KEY=12345
  let sanitized = content.replace(
    /((?:password|passwd|secret|key|token|auth|credential|access_key)[a-z0-9_]*\s*[:=]\s*["']?)([^"'\r\n\s]{3,})/gi,
    (_match, prefix, val) => {
      return `${prefix}${redactSecret(val)}`;
    }
  );

  // Mask AWS keys
  sanitized = sanitized.replace(
    /(AKIA[0-9A-Z]{16})/g,
    (val) => redactSecret(val)
  );

  return sanitized.slice(0, 500);
}

/**
 * Scans a single live host against scoped exposure templates.
 * Enforces Hard Gate Rule #21 (strictly misconfigurations, zero exploits).
 * Enforces Hard Gate Rule #4 (redact sensitive values by default).
 */
export async function scanHostExposures(
  host: HostCandidate,
  techStack?: string,
  customTemplates?: ExposureTemplate[]
): Promise<ExposureFinding[]> {
  const templates = customTemplates || loadExposureTemplates();
  const findings: ExposureFinding[] = [];

  const hostForUrl = host.hostname.includes(":") && !host.hostname.startsWith("[")
    ? `[${host.hostname}]`
    : host.hostname;
  const baseUrl = `${host.protocol}://${hostForUrl}:${host.port}`;

  for (const template of templates) {
    // Only permit non-destructive GET and HEAD methods
    const method = (template.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      continue;
    }

    const targetUrl = `${baseUrl}${template.path}`;

    try {
      const res = await fetch(targetUrl, {
        method,
        signal: AbortSignal.timeout(4000),
        headers: {
          "User-Agent": "Mozilla/5.0 WraithJS/2.0 (Exposure Scanner)",
          Accept: "*/*",
        },
      });

      const bodyText = await res.text().catch(() => "");

      if (matchExposure(template, res.status, bodyText)) {
        const sanitizedSnippet = sanitizeExposureSnippet(bodyText);
        const redactedDisplay = `${template.name} at ${template.path} (HTTP ${res.status})`;

        findings.push({
          templateId: template.id,
          templateName: template.name,
          path: template.path,
          url: targetUrl,
          severity: template.severity,
          statusCode: res.status,
          description: template.description,
          remediation: template.remediation,
          redactedValue: redactedDisplay,
          rawSnippet: sanitizedSnippet,
          techStack,
        });
      }
    } catch {
      // Host connection error or timeout; continue to next template
    }
  }

  return findings;
}
