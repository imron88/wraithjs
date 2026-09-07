import { decodeVlqSegment } from "./vlq.js";

export interface OriginalPosition {
  sourceFile: string;
  originalLine: number; // 1-indexed
  originalColumn: number; // 1-indexed
  snippet?: string;
}

interface MappingSegment {
  generatedColumn: number;
  sourceIndex: number;
  originalLine: number; // 0-indexed
  originalColumn: number; // 0-indexed
}

export class SourceMapResolver {
  private sources: string[] = [];
  private sourcesContent?: string[];
  // lineMappings[lineIndex] = array of segments sorted by generatedColumn
  private lineMappings: MappingSegment[][] = [];

  constructor(rawMapJson: string) {
    try {
      const parsed = JSON.parse(rawMapJson);
      this.sources = parsed.sources || [];
      this.sourcesContent = parsed.sourcesContent || undefined;
      this.parseMappings(parsed.mappings || "");
    } catch (err) {
      console.warn("[SourceMapResolver] Failed to parse source map JSON:", err);
    }
  }

  private parseMappings(mappings: string) {
    const lines = mappings.split(";");
    let sourceIndex = 0;
    let originalLine = 0;
    let originalColumn = 0;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineStr = lines[lineIdx];
      const segmentsForLine: MappingSegment[] = [];
      let generatedColumn = 0;

      if (lineStr) {
        const segTokens = lineStr.split(",");
        for (const token of segTokens) {
          if (!token) continue;
          const fields = decodeVlqSegment(token);
          if (fields.length >= 4) {
            generatedColumn += fields[0] ?? 0;
            sourceIndex += fields[1] ?? 0;
            originalLine += fields[2] ?? 0;
            originalColumn += fields[3] ?? 0;

            segmentsForLine.push({
              generatedColumn,
              sourceIndex,
              originalLine,
              originalColumn,
            });
          } else if (fields.length === 1) {
            generatedColumn += fields[0] ?? 0;
          }
        }
      }

      this.lineMappings.push(segmentsForLine);
    }
  }

  /**
   * Resolves a generated line & column (1-indexed) back to original file & line (1-indexed).
   */
  public resolveLocation(genLine: number, genCol: number = 1): OriginalPosition | null {
    const lineIdx = genLine - 1;
    if (lineIdx < 0 || lineIdx >= this.lineMappings.length) {
      return null;
    }

    const segments = this.lineMappings[lineIdx];
    if (!segments || segments.length === 0) {
      return null;
    }

    const targetCol = genCol - 1;
    let bestSeg: MappingSegment = segments[0]!;
    for (const seg of segments) {
      if (seg.generatedColumn <= targetCol) {
        bestSeg = seg;
      } else {
        break;
      }
    }

    const sourceFile = this.sources[bestSeg.sourceIndex];
    if (!sourceFile) {
      return null;
    }

    const originalLine1 = bestSeg.originalLine + 1;
    const originalCol1 = bestSeg.originalColumn + 1;

    let snippet: string | undefined;
    if (this.sourcesContent && this.sourcesContent[bestSeg.sourceIndex]) {
      const content = this.sourcesContent[bestSeg.sourceIndex];
      if (content) {
        const sourceLines = content.split("\n");
        const lineContent = sourceLines[bestSeg.originalLine];
        if (lineContent) {
          snippet = lineContent.trim();
        }
      }
    }

    return {
      sourceFile,
      originalLine: originalLine1,
      originalColumn: originalCol1,
      snippet,
    };
  }
}
