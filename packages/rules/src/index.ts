import fs from "node:fs";
import path from "node:path";
import yaml from "yaml";

export interface DetectionRule {
  id: string;
  name: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  confidence: "high" | "medium" | "low";
  pattern: string;
  description: string;
  compiledRegex?: RegExp;
}

export const OPTIMIZED_SECRET_KEY_PATTERN =
  '(?i)(?:(?:access_key|access_token|admin_pass|admin_user|algolia_admin_key|algolia_api_key|alias_pass|alicloud_access_key|amazon_secret_access_key|amazonaws|ansible_vault_password|aos_key|api_key|api_key_secret|api_key_sid|api_secret|api.googlemaps AIza|apidocs|apikey|apiSecret|app_debug|app_id|app_key|app_log_level|app_secret|appkey|appkeysecret|application_key|appsecret|appspot|auth_token|authorizationToken|authsecret|aws_access|aws_access_key_id|aws_bucket|aws_key|aws_secret|aws_secret_key|aws_token|AWSSecretKey|b2_app_key|bashrc password|bintray_apikey|bintray_gpg_password|bintray_key|bintraykey|bluemix_api_key|bluemix_pass|browserstack_access_key|bucket_password|bucketeer_aws_access_key_id|bucketeer_aws_secret_access_key|built_branch_deploy_key|bx_password|cache_driver|cache_s3_secret_key|cattle_access_key|cattle_secret_key|certificate_password|ci_deploy_password|client_secret|client_zpk_secret_key|clojars_password|cloud_api_key|cloud_watch_aws_access_key|cloudant_password|cloudflare_api_key|cloudflare_auth_key|cloudinary_api_secret|cloudinary_name|codecov_token|config|conn.login|connectionstring|consumer_key|consumer_secret|credentials|cypress_record_key|database_password|database_schema_test|datadog_api_key|datadog_app_key|db_password|db_server|db_username|dbpasswd|dbpassword|dbuser|deploy_password|digitalocean_ssh_key_body|digitalocean_ssh_key_ids|docker_hub_password|docker_key|docker_pass|docker_passwd|docker_password|dockerhub_password|dockerhubpassword|dot-files|dotfiles|droplet_travis_password|dynamoaccesskeyid|dynamosecretaccesskey|elastica_host|elastica_port|elasticsearch_password|encryption_key|encryption_password|env.heroku_api_key|env.sonatype_password|eureka.awssecretkey)[a-z0-9_.\\-,\\s]{0,25})[:<>=|]{1,2}.{0,5}[\'"]([0-9a-zA-Z\\-_=]{8,64})[\'"]';

export const DEFAULT_RULES: DetectionRule[] = [
  {
    id: "generic-leaked-secret-key",
    name: "Generic Leaked Secret / API Key",
    category: "Leaked Secrets",
    severity: "high",
    confidence: "medium",
    pattern: OPTIMIZED_SECRET_KEY_PATTERN,
    description: "Optimized regex for detecting leaked keys, credentials, and API secrets assigned in JavaScript",
    compiledRegex: new RegExp(
      OPTIMIZED_SECRET_KEY_PATTERN.replace(/\(\?i\)/g, ""),
      "gi"
    ),
  },
];

export function loadDetectionRules(rulesDir?: string): DetectionRule[] {
  const candidateDirs = [
    rulesDir,
    path.resolve(process.cwd(), "packages/rules/rules"),
    path.resolve(process.cwd(), "../rules/rules"),
    path.resolve(process.cwd(), "../../packages/rules/rules"),
    path.resolve(import.meta.dirname, "../rules"),
  ].filter(Boolean) as string[];

  let targetDir = "";
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      targetDir = dir;
      break;
    }
  }

  if (!targetDir) {
    return DEFAULT_RULES;
  }

  const allRules: DetectionRule[] = [];
  const files = fs
    .readdirSync(targetDir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort((a, b) => (a.includes("generic") ? 1 : b.includes("generic") ? -1 : a.localeCompare(b)));

  for (const file of files) {
    try {
      const fullPath = path.join(targetDir, file);
      const content = fs.readFileSync(fullPath, "utf8");
      const parsed = yaml.parse(content) as { rules?: DetectionRule[] };
      if (Array.isArray(parsed?.rules)) {
        for (const rule of parsed.rules) {
          try {
            let pattern = rule.pattern;
            let flags = "g";
            if (pattern.startsWith("(?i)")) {
              pattern = pattern.slice(4);
              flags = "gi";
            } else if (pattern.includes("(?i)")) {
              pattern = pattern.replace(/\(\?i\)/g, "");
              flags = "gi";
            }
            allRules.push({
              ...rule,
              compiledRegex: new RegExp(pattern, flags),
            });
          } catch (err) {
            console.warn(`[Rules] Failed to compile regex for rule ${rule.id}:`, err);
          }
        }
      }
    } catch (err) {
      console.warn(`[Rules] Failed to read rule file ${file}:`, err);
    }
  }

  return allRules.length > 0 ? allRules : DEFAULT_RULES;
}

export interface FaviconFingerprint {
  hash: number;
  name: string;
  category: string;
  description?: string;
}

let cachedFaviconFingerprints: FaviconFingerprint[] | null = null;

export function loadFaviconFingerprints(rulesDir?: string): FaviconFingerprint[] {
  if (cachedFaviconFingerprints) {
    return cachedFaviconFingerprints;
  }

  const candidateDirs = [
    rulesDir,
    path.resolve(process.cwd(), "packages/rules/rules"),
    path.resolve(process.cwd(), "../rules/rules"),
    path.resolve(process.cwd(), "../../packages/rules/rules"),
    path.resolve(import.meta.dirname, "../rules"),
  ].filter(Boolean) as string[];

  let targetDir = "";
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      targetDir = dir;
      break;
    }
  }

  if (!targetDir) {
    return [];
  }

  const faviconFile = path.join(targetDir, "favicons.yaml");
  if (!fs.existsSync(faviconFile)) {
    return [];
  }

  try {
    const content = fs.readFileSync(faviconFile, "utf8");
    const parsed = yaml.parse(content) as { fingerprints?: FaviconFingerprint[] };
    if (Array.isArray(parsed?.fingerprints)) {
      cachedFaviconFingerprints = parsed.fingerprints;
      return cachedFaviconFingerprints;
    }
  } catch (err) {
    console.warn("[Rules] Failed to parse favicons.yaml:", err);
  }

  return [];
}

export function lookupFaviconFingerprint(
  hash: number,
  rulesDir?: string
): FaviconFingerprint | null {
  const list = loadFaviconFingerprints(rulesDir);
  return list.find((f) => f.hash === hash) || null;
}

export interface TakeoverFingerprint {
  service: string;
  cnamePatterns: string[];
  responseSignatures: string[];
  statusCodes?: number[];
  severity: string;
  documentation?: string;
}

let cachedTakeoverFingerprints: TakeoverFingerprint[] | null = null;

export function loadTakeoverFingerprints(rulesDir?: string): TakeoverFingerprint[] {
  if (cachedTakeoverFingerprints) {
    return cachedTakeoverFingerprints;
  }

  const candidateDirs = [
    rulesDir,
    path.resolve(process.cwd(), "packages/rules/rules"),
    path.resolve(process.cwd(), "../rules/rules"),
    path.resolve(process.cwd(), "../../packages/rules/rules"),
    path.resolve(import.meta.dirname, "../rules"),
  ].filter(Boolean) as string[];

  let targetDir = "";
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      targetDir = dir;
      break;
    }
  }

  if (!targetDir) {
    return [];
  }

  const takeoverFile = path.join(targetDir, "takeovers.yaml");
  if (!fs.existsSync(takeoverFile)) {
    return [];
  }

  try {
    const content = fs.readFileSync(takeoverFile, "utf8");
    const parsed = yaml.parse(content);
    if (Array.isArray(parsed)) {
      cachedTakeoverFingerprints = parsed as TakeoverFingerprint[];
      return cachedTakeoverFingerprints;
    }
  } catch (err) {
    console.warn("[Rules] Failed to parse takeovers.yaml:", err);
  }

  return [];
}

export function matchTakeover(
  cname: string,
  responseBody: string,
  statusCode: number,
  rulesDir?: string
): TakeoverFingerprint | null {
  const fingerprints = loadTakeoverFingerprints(rulesDir);
  const cleanCname = cname.toLowerCase();

  for (const fp of fingerprints) {
    const cnameMatches = fp.cnamePatterns.some((pat) =>
      cleanCname.includes(pat.toLowerCase())
    );
    if (!cnameMatches) continue;

    if (fp.statusCodes && fp.statusCodes.length > 0) {
      if (!fp.statusCodes.includes(statusCode)) {
        continue;
      }
    }

    const bodyMatches = fp.responseSignatures.some((sig) =>
      responseBody.includes(sig)
    );
    if (bodyMatches) {
      return fp;
    }
  }

  return null;
}

export interface ExposureTemplate {
  id: string;
  name: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  path: string;
  method?: "GET" | "HEAD";
  statusCodes?: number[];
  bodyPatterns?: string[];
  description: string;
  remediation: string;
}

let cachedExposureTemplates: ExposureTemplate[] | null = null;

export function loadExposureTemplates(rulesDir?: string): ExposureTemplate[] {
  if (cachedExposureTemplates) {
    return cachedExposureTemplates;
  }

  const candidateDirs = [
    rulesDir,
    path.resolve(process.cwd(), "packages/rules/rules"),
    path.resolve(process.cwd(), "../rules/rules"),
    path.resolve(process.cwd(), "../../packages/rules/rules"),
    path.resolve(import.meta.dirname, "../rules"),
  ].filter(Boolean) as string[];

  let targetDir = "";
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      targetDir = dir;
      break;
    }
  }

  if (!targetDir) {
    return [];
  }

  const exposuresFile = path.join(targetDir, "exposures.yaml");
  if (!fs.existsSync(exposuresFile)) {
    return [];
  }

  try {
    const content = fs.readFileSync(exposuresFile, "utf8");
    const parsed = yaml.parse(content);
    if (Array.isArray(parsed)) {
      cachedExposureTemplates = parsed as ExposureTemplate[];
      return cachedExposureTemplates;
    }
  } catch (err) {
    console.warn("[Rules] Failed to parse exposures.yaml:", err);
  }

  return [];
}

export function matchExposure(
  template: ExposureTemplate,
  statusCode: number,
  body: string
): boolean {
  if (template.statusCodes && template.statusCodes.length > 0) {
    if (!template.statusCodes.includes(statusCode)) {
      return false;
    }
  }

  if (template.bodyPatterns && template.bodyPatterns.length > 0) {
    const matched = template.bodyPatterns.some((pat) => body.includes(pat));
    if (!matched) {
      return false;
    }
  }

  return true;
}


