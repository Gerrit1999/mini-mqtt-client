export type JsonFoldKind = "object" | "array";

export interface JsonFoldBlock {
  startLine: number;
  endLine: number;
  kind: JsonFoldKind;
  depth: number;
  childCount: number;
  closingText: string;
}

export interface JsonFoldDocument {
  lines: string[];
  blocks: JsonFoldBlock[];
  blocksByStartLine: Map<number, JsonFoldBlock>;
}

export interface VisibleJsonLine {
  lineIndex: number;
  text: string;
  block?: JsonFoldBlock;
  collapsed: boolean;
}

export const MAX_FOLDABLE_LINES = 5000;

interface OpenFrame {
  startLine: number;
  kind: JsonFoldKind;
  depth: number;
  childCount: number;
}

function getClosingKind(trimmed: string): JsonFoldKind | null {
  if (trimmed === "}" || trimmed === "},") return "object";
  if (trimmed === "]" || trimmed === "],") return "array";
  return null;
}

function getOpeningKind(trimmed: string): JsonFoldKind | null {
  // Pretty-printed JSON only opens a multi-line container when a line ends with bare `{` or `[`.
  // Strings always end with `"` or `",`, and empty containers end with `{}` / `[]` (with optional `,`).
  if (trimmed.endsWith("{")) return "object";
  if (trimmed.endsWith("[")) return "array";
  return null;
}

/**
 * Parses pretty-printed lossless JSON (2-space indentation) into foldable line ranges.
 * Returns null if the input is too large, invalidly nested, or has no multi-line containers.
 */
export function parseJsonFoldDocument(
  formattedJson: string,
  maxLines = MAX_FOLDABLE_LINES
): JsonFoldDocument | null {
  if (!formattedJson) return null;

  const lines = formattedJson.split(/\r?\n/);
  if (lines.length < 3 || lines.length > maxLines) {
    return null;
  }

  const stack: OpenFrame[] = [];
  const blocks: JsonFoldBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const closingKind = getClosingKind(trimmed);
    if (closingKind) {
      const top = stack.pop();
      if (!top || top.kind !== closingKind) {
        return null;
      }
      if (i > top.startLine) {
        blocks.push({
          startLine: top.startLine,
          endLine: i,
          kind: top.kind,
          depth: top.depth,
          childCount: top.childCount,
          closingText: trimmed,
        });
      }
      continue;
    }

    if (stack.length > 0) {
      stack[stack.length - 1].childCount += 1;
    }

    const openingKind = getOpeningKind(trimmed);
    if (openingKind) {
      stack.push({
        startLine: i,
        kind: openingKind,
        depth: stack.length,
        childCount: 0,
      });
    }
  }

  if (stack.length > 0 || blocks.length === 0) {
    return null;
  }

  blocks.sort((a, b) => a.startLine - b.startLine);
  const blocksByStartLine = new Map<number, JsonFoldBlock>();
  for (const block of blocks) {
    blocksByStartLine.set(block.startLine, block);
  }

  return {
    lines,
    blocks,
    blocksByStartLine,
  };
}

/**
 * Builds the visible line list for the current collapsed start lines.
 * Collapsed inner blocks remain in `collapsedLines` so expanding a parent restores their state.
 */
export function buildVisibleJsonLines(
  doc: JsonFoldDocument,
  collapsedLines: ReadonlySet<number>
): VisibleJsonLine[] {
  const visible: VisibleJsonLine[] = [];

  for (let i = 0; i < doc.lines.length; i++) {
    const block = doc.blocksByStartLine.get(i);
    if (block && collapsedLines.has(i)) {
      visible.push({
        lineIndex: i,
        text: doc.lines[i],
        block,
        collapsed: true,
      });
      i = block.endLine;
      continue;
    }

    visible.push({
      lineIndex: i,
      text: doc.lines[i],
      block,
      collapsed: false,
    });
  }

  return visible;
}

/**
 * Returns block start lines to collapse on "Collapse All":
 * collapses all nested blocks (`depth >= 1`) so top-level structure stays readable,
 * or falls back to root (`depth === 0`) when the JSON has no nested blocks.
 */
export function getCollapseAllLines(doc: JsonFoldDocument): number[] {
  const nested = doc.blocks.filter((block) => block.depth >= 1).map((block) => block.startLine);
  if (nested.length > 0) {
    return nested;
  }
  return doc.blocks.map((block) => block.startLine);
}
