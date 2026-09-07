export type ScanMode = "domain" | "deep" | "smart";
export type ScanStatus = "queued" | "running" | "completed" | "failed";
export type TargetKind = "domain" | "bulk" | "file" | "url-list";
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Confidence = "high" | "medium" | "low";
export type FindingStatus = "active" | "ignored";
export type JobStatus = "pending" | "processing" | "completed" | "failed";

export interface WraithConfig {
  app: {
    name: string;
    version: string;
    port: number;
    host: string;
  };
  scanning: {
    caps: {
      maxSubdomains: number;
      maxJsUrls: number;
      maxBulkTargets: number;
      crawlDepth: number;
      timeoutMs: number;
    };
    modes: Record<
      ScanMode,
      {
        name: string;
        description: string;
        maxJsUrls: number;
        deepCrawl: boolean;
      }
    >;
    waf: {
      requestDelayMs: number;
      headerRotation: boolean;
    };
  };
  rateLimits: {
    apiV1: {
      requestsPerMinute: number;
      requestsPerDay: number;
    };
  };
  ai?: {
    defaultProvider: string;
    ollama?: {
      baseUrl: string;
      model: string;
    };
  };
}

export interface SessionPayload {
  userId: string;
  email: string;
  exp: number; // Unix timestamp in seconds
}

export interface JobPayload {
  scanId: string;
  targetId: string;
  targetValue: string;
  mode: ScanMode;
  ports?: string;
  ipv6Enabled?: boolean;
}
