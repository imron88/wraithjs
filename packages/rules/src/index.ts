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
    return [];
  }

  const allRules: DetectionRule[] = [];
  const files = fs.readdirSync(targetDir).filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"));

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

  return allRules;
}
