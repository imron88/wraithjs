export interface CandidateHost {
  hostname: string;
  source: string;
}

export interface LiveHost {
  hostname: string;
  ip: string;
  port: number;
  protocol: "http" | "https";
  alive: boolean;
  wafFingerprint?: string;
}

export interface EnumerationResult {
  candidates: string[];
  liveHosts: LiveHost[];
}
