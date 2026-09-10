export interface RemediationGuide {
  category: string;
  title: string;
  impact: string;
  steps: string[];
}

export const CATEGORY_REMEDIATIONS: Record<string, RemediationGuide> = {
  "Payment SaaS": {
    category: "Payment SaaS",
    title: "Payment Gateway Secret Key Exposure",
    impact:
      "Exposure of live payment gateway secret keys (e.g. Stripe `sk_live_*`) permits unauthorized balance transfers, customer card data access, fraudulent refunds, and financial manipulation.",
    steps: [
      "Immediately rotate and invalidate the exposed secret key in the provider dashboard (e.g. Stripe Dashboard > Developers > API Keys).",
      "Verify that client applications only communicate with payment providers through your authenticated backend API or use restricted publishable keys (`pk_live_*`).",
      "Audit recent transactional logs, webhooks, and payout destinations for unauthorized modifications or abnormal transaction volume.",
      "Ensure environment variables or secret vaults (AWS Secrets Manager, HashiCorp Vault) are used on the backend; never bundle live secret keys into client-facing JavaScript bundles.",
    ],
  },
  "Cloud Keys": {
    category: "Cloud Keys",
    title: "Cloud Infrastructure Access Key Exposure",
    impact:
      "Exposed cloud credentials (AWS Access Key ID, GCP API keys, Azure Storage keys) enable attackers to provision expensive compute resources, access private storage buckets (S3, Cloud Storage), and compromise internal infrastructure.",
    steps: [
      "Deactivate and delete the exposed access key immediately in your cloud identity management console (AWS IAM, GCP Service Accounts, Azure Entra ID).",
      "Create a dedicated IAM role or service account with the principle of least privilege, restricting access strictly to necessary services and resources.",
      "Review cloud audit logs (AWS CloudTrail, GCP Cloud Audit Logs, Azure Activity Log) for any unauthorized API calls made using the compromised key.",
      "Deploy automated CI/CD branch protection rules and secret pre-commit hooks (e.g. git-secrets, gitleaks) to block credential commits.",
    ],
  },
  "VCS SaaS": {
    category: "VCS SaaS",
    title: "Version Control System Personal Access Token Exposure",
    impact:
      "Compromised GitHub or GitLab tokens allow adversaries to clone private source repositories, inject malicious commits or dependencies into CI/CD pipelines, and leak proprietary intellectual property.",
    steps: [
      "Immediately revoke the personal access token in GitHub Settings > Developer Settings > Personal Access Tokens.",
      "Switch to GitHub Apps or fine-grained repository tokens with short lifespans and strictly scoped read/write permissions.",
      "Audit repository git commit logs, releases, and workflow execution history for unauthorized code pushes or secret tampering.",
      "Enable secret scanning and push protection across all organization repositories.",
    ],
  },
  "Chat SaaS": {
    category: "Chat SaaS",
    title: "Chat & Collaboration Webhook / Bot Token Exposure",
    impact:
      "Exposed Slack bot tokens or webhook URLs can be leveraged for internal phishing, social engineering attacks, and exfiltration of internal communication channels.",
    steps: [
      "Revoke the compromised Slack bot token or regenerate the Incoming Webhook URL in the Slack App Management console.",
      "Relocate the webhook URL to a server-side API proxy so client-side code never directly invokes third-party communication endpoints.",
      "Audit the bot's workspace permissions and restrict scope to only the channels strictly required for notification delivery.",
    ],
  },
  "Hidden Endpoint": {
    category: "Hidden Endpoint",
    title: "Privileged / Internal Route Exposure",
    impact:
      "Unlinked administrative endpoints, debug interfaces, and internal export paths exposed in client-side routing files can lead to broken object-level authorization (BOLA/IDOR) and unauthorized data leakage.",
    steps: [
      "Enforce strict server-side authentication and role-based access control (RBAC) on all discovered endpoints; never rely on URL obscurity for security.",
      "Strip out internal administrative routes, staging configurations, and development test harnesses from production JavaScript builds.",
      "Implement automated API gateway rate-limiting and centralized route authorization middleware.",
    ],
  },
  "High Entropy String": {
    category: "High Entropy String",
    title: "Suspicious High-Entropy Token Detected",
    impact:
      "High-entropy strings embedded in script code frequently represent unformatted API tokens, database connection strings, symmetric encryption keys, or authentication tokens.",
    steps: [
      "Inspect the identified code location and variable assignment to determine if the string is a live production secret or an application constant.",
      "If the token is a sensitive credential, immediately revoke, rotate, and migrate it to an environment variable or secure vault.",
      "If the string is an innocent hash, asset identifier, or mock fixture, mark the finding as 'Ignored' in WraithJS with the reason note 'Known False Positive'.",
    ],
  },
  "AssetCluster": {
    category: "AssetCluster",
    title: "Favicon Hash Asset Cluster & Infrastructure Exposure",
    impact:
      "Hosts sharing the same favicon hash (Shodan mmh3) indicate shared software stacks, internal administrative panels, or shadow-IT environments that may lack proper access controls.",
    steps: [
      "Review the clustered hostnames to identify whether any represent unmonitored, legacy, or staging environments.",
      "If the favicon matches a known administrative panel (e.g. cPanel, phpMyAdmin, Spring Boot Actuator), ensure it is shielded behind a VPN, corporate SSO, or IP whitelist.",
      "Use the generated Shodan dork string (http.favicon.hash:<hash>) to investigate potential external exposures across the public internet.",
      "Decommission obsolete hostnames and enforce uniform authentication across all clustered assets.",
    ],
  },
  "SubdomainTakeover": {
    category: "SubdomainTakeover",
    title: "Dangling CNAME Record & Subdomain Takeover Risk",
    impact:
      "A DNS CNAME record points to an unclaimed third-party cloud service (e.g. AWS S3, GitHub Pages, Heroku, Azure). An attacker can register the unclaimed resource on the provider and serve arbitrary malicious content, hijack authentication cookies, or perform credential harvesting on your domain.",
    steps: [
      "Immediately delete the dangling CNAME record from your authoritative DNS zone to terminate external routing.",
      "If the subdomain is actively needed, immediately register/claim the target resource name on the respective cloud provider.",
      "Audit your organization's DNS management lifecycle to ensure DNS records are decommissioned concurrently when third-party cloud services are terminated.",
      "Implement continuous attack-surface monitoring to detect orphaned DNS pointers before threat actors discover them.",
    ],
  },
  "DnsMisconfiguration": {
    category: "DnsMisconfiguration",
    title: "DNS Authoritative Zone Transfer (AXFR) Misconfiguration",
    impact:
      "The authoritative nameserver permits unrestricted AXFR zone transfers to arbitrary internet clients. Attackers can effortlessly download the complete DNS zone map, exposing internal hostnames, staging systems, mail servers, and hidden infrastructure.",
    steps: [
      "Reconfigure the authoritative DNS server (e.g. BIND, PowerDNS, NSD) to disable unauthenticated zone transfers globally.",
      "In BIND named.conf, configure 'allow-transfer { none; };' in options, or restrict transfers explicitly to authorized secondary nameserver IPs with TSIG transaction signatures: 'allow-transfer { <secondary_ip>; };'.",
      "Verify that cloud DNS providers (AWS Route53, Cloudflare, Google Cloud DNS) have secondary zone transfer permissions appropriately restricted.",
      "Audit the nameserver's exposed DNS record inventory to ensure internal-only hostnames are not publicly resolvable.",
    ],
  },
  "cloud-storage-exposure": {
    category: "cloud-storage-exposure",
    title: "Publicly Readable / Listable Cloud Storage Bucket",
    impact:
      "A cloud storage bucket (AWS S3, Google Cloud Storage, or Azure Blob Storage) permits anonymous unauthenticated object listing or read access. Threat actors can download sensitive backups, customer database dumps, logs, internal documents, and source artifacts.",
    steps: [
      "Immediately enforce 'Block Public Access' (e.g., AWS S3 Block Public Access, GCS Public Access Prevention, Azure Storage Account Disallow Blob Public Access).",
      "Remove wildcard permissions (e.g., Principal: '*', s3:GetObject, s3:ListBucket) from bucket policies and Access Control Lists (ACLs).",
      "Audit cloud access logs (AWS S3 Server Access Logs, CloudTrail Data Events, GCS Access Logs) to identify past unauthorized access or bulk downloads.",
      "Rotate any API keys, credentials, or sensitive secrets that were stored within the exposed bucket.",
    ],
  },
  "exposure-misconfiguration": {
    category: "exposure-misconfiguration",
    title: "Publicly Exposed Sensitive File / Management Endpoint",
    impact:
      "A sensitive server configuration file (.git, .env, database backup) or privileged administrative/debug interface (actuator, pprof, open directory) is publicly accessible without authentication. Threat actors can inspect source repositories, harvest credentials, view internal routing architectures, or reconstruct application state.",
    steps: [
      "Block public HTTP access to sensitive paths (.git, .env, backups, debug endpoints) via web server configuration (e.g. Nginx 'deny all' or Apache 'Require all denied').",
      "Ensure development tools, debug endpoints (pprof, actuators), and backup dumps are never deployed into production web roots.",
      "Disable directory browsing/indexing globally in web server settings (e.g. 'autoindex off' or 'Options -Indexes').",
      "Rotate any environment secrets or database passwords disclosed through exposed files.",
    ],
  },
  "application-map": {
    category: "application-map",
    title: "Application Map & Role-Based Access Control Review Guidance",
    impact:
      "Endpoints reachable under unexpected user roles or with unexpected status codes may indicate broken function level authorization (BFLA), broken object level authorization (BOLA/IDOR), or inconsistent access-control enforcement across application routes.",
    steps: [
      "Manually review the Application Map response-diff matrix to verify that administrative, management, and privileged routes strictly reject unprivileged or anonymous requests with 401/403.",
      "Ensure server-side authorization checks are enforced uniformly on every endpoint and cannot be bypassed by navigating directly to unlinked API routes.",
      "Compare response shapes across roles to verify that sensitive tenant data or administrative fields are not leaked to lower-privileged users.",
      "Ensure test session credentials/tokens are rotated and invalidated according to security lifecycle policies.",
    ],
  },
};

export const DEFAULT_REMEDIATION: RemediationGuide = {
  category: "Generic Security Finding",
  title: "Client-Side Sensitive Credential Exposure",
  impact:
    "Sensitive credentials or endpoints exposed in publicly accessible client-side code can be harvested by malicious actors to compromise downstream services and customer data.",
  steps: [
    "Audit the reported source file and remove the hardcoded credential or sensitive string from the client codebase.",
    "Invalidate the credential at the issuing service and re-issue a new key stored securely in a backend secret manager.",
    "Implement automated pre-commit scanning to catch secrets before code is pushed to production.",
  ],
};

export function getRemediationForCategory(category: string): RemediationGuide {
  return CATEGORY_REMEDIATIONS[category] || {
    ...DEFAULT_REMEDIATION,
    category,
    title: `${category} Remediation Guidance`,
  };
}
