export interface TechStackInfo {
  technologies: string[];
  server?: string;
  frameworks: string[];
  generator?: string;
  summary: string;
}

interface TechSignature {
  name: string;
  type: "framework" | "server" | "cms" | "language";
  headerMatches?: Array<{ header: string; pattern?: RegExp }>;
  bodyPatterns?: RegExp[];
}

export const KNOWN_TECH_SIGNATURES: TechSignature[] = [
  // Frameworks & Libraries
  {
    name: "Next.js",
    type: "framework",
    headerMatches: [
      { header: "x-powered-by", pattern: /next\.?js/i },
    ],
    bodyPatterns: [/__NEXT_DATA__/i, /id=["']__next["']/i, /<script[^>]+_next\/static/i],
  },
  {
    name: "Nuxt.js",
    type: "framework",
    headerMatches: [
      { header: "x-powered-by", pattern: /nuxt/i },
    ],
    bodyPatterns: [/__NUXT__/i, /id=["']__nuxt["']/i],
  },
  {
    name: "React",
    type: "framework",
    bodyPatterns: [/data-reactroot/i, /_reactListening/i, /react-dom/i],
  },
  {
    name: "Vue.js",
    type: "framework",
    bodyPatterns: [/data-v-[0-9a-fA-F]+/i, /__vue_app__/i, /v-bind:/i],
  },
  {
    name: "Angular",
    type: "framework",
    bodyPatterns: [/ng-version=/i, /ng-app/i, /_ngcontent/i],
  },
  {
    name: "Svelte",
    type: "framework",
    bodyPatterns: [/class=["'][^"']*svelte-[0-9a-z]+/i],
  },
  {
    name: "Spring Boot",
    type: "framework",
    headerMatches: [
      { header: "x-application-context" },
    ],
    bodyPatterns: [/whitelabel error page/i, /org\.springframework/i],
  },
  {
    name: "Express",
    type: "framework",
    headerMatches: [
      { header: "x-powered-by", pattern: /^express/i },
    ],
  },
  {
    name: "Laravel",
    type: "framework",
    headerMatches: [
      { header: "set-cookie", pattern: /laravel_session|XSRF-TOKEN/i },
    ],
    bodyPatterns: [/<input[^>]+name=["']_token["']/i],
  },
  {
    name: "Django",
    type: "framework",
    headerMatches: [
      { header: "set-cookie", pattern: /csrftoken/i },
    ],
    bodyPatterns: [/name=["']csrfmiddlewaretoken["']/i],
  },
  {
    name: "Ruby on Rails",
    type: "framework",
    headerMatches: [
      { header: "x-powered-by", pattern: /phusion_passenger/i },
    ],
    bodyPatterns: [/content=["']authenticity_token["']/i, /csrf-param=["']authenticity_token["']/i],
  },

  // Web Servers
  {
    name: "Nginx",
    type: "server",
    headerMatches: [
      { header: "server", pattern: /^nginx/i },
    ],
  },
  {
    name: "Apache",
    type: "server",
    headerMatches: [
      { header: "server", pattern: /^apache/i },
    ],
  },
  {
    name: "Caddy",
    type: "server",
    headerMatches: [
      { header: "server", pattern: /^caddy/i },
    ],
  },
  {
    name: "Microsoft-IIS",
    type: "server",
    headerMatches: [
      { header: "server", pattern: /microsoft-iis/i },
      { header: "x-powered-by", pattern: /asp\.net/i },
    ],
  },
  {
    name: "Cloudflare",
    type: "server",
    headerMatches: [
      { header: "server", pattern: /^cloudflare/i },
    ],
  },

  // CMS
  {
    name: "WordPress",
    type: "cms",
    bodyPatterns: [/\/wp-content\//i, /\/wp-includes\//i, /<meta[^>]+name=["']generator["'][^>]+content=["']WordPress/i],
  },
  {
    name: "Drupal",
    type: "cms",
    headerMatches: [
      { header: "x-drupal-cache" },
      { header: "x-generator", pattern: /drupal/i },
    ],
    bodyPatterns: [/<meta[^>]+name=["']generator["'][^>]+content=["']Drupal/i],
  },
];

/**
 * Extracts the generator meta tag from HTML body if present.
 */
export function extractGeneratorMeta(htmlBody?: string): string | null {
  if (!htmlBody) return null;
  const match = htmlBody.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i)
    || htmlBody.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']generator["']/i);
  return (match && match[1]) ? match[1].trim() : null;
}

/**
 * Detects the technologies, server, frameworks, and generator meta tags
 * for a target host based on response headers and HTML body.
 */
export function detectTechStack(
  headers: Headers | Record<string, string>,
  htmlBody?: string
): TechStackInfo {
  const getHeader = (name: string): string | null => {
    if ("get" in headers && typeof headers.get === "function") {
      return headers.get(name);
    }
    const record = headers as Record<string, string>;
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(record)) {
      if (k.toLowerCase() === lower) return v;
    }
    return null;
  };

  const detected = new Set<string>();
  const frameworks: string[] = [];
  let detectedServer: string | undefined;

  // 1. Check Generator Meta Tag
  const generator = extractGeneratorMeta(htmlBody);
  if (generator) {
    detected.add(generator);
  }

  // 2. Direct Server Header
  const serverHeader = getHeader("server");
  if (serverHeader) {
    detectedServer = serverHeader.trim();
  }

  // 3. Direct X-Powered-By Header
  const poweredBy = getHeader("x-powered-by");
  if (poweredBy) {
    detected.add(poweredBy.trim());
  }

  // 4. Match Known Signatures
  for (const sig of KNOWN_TECH_SIGNATURES) {
    let matched = false;

    if (sig.headerMatches) {
      for (const hm of sig.headerMatches) {
        const val = getHeader(hm.header);
        if (val !== null && val !== undefined) {
          if (!hm.pattern || hm.pattern.test(val)) {
            matched = true;
            break;
          }
        }
      }
    }

    if (!matched && sig.bodyPatterns && htmlBody) {
      for (const bp of sig.bodyPatterns) {
        if (bp.test(htmlBody)) {
          matched = true;
          break;
        }
      }
    }

    if (matched) {
      detected.add(sig.name);
      if (sig.type === "framework") {
        frameworks.push(sig.name);
      } else if (sig.type === "server" && !detectedServer) {
        detectedServer = sig.name;
      }
    }
  }

  const techList = Array.from(detected);
  const summary = techList.length > 0 ? techList.join(", ") : (detectedServer || "Standard Web Server");

  return {
    technologies: techList,
    server: detectedServer,
    frameworks,
    generator: generator || undefined,
    summary,
  };
}
