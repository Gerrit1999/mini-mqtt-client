import { describe, expect, it } from "vitest";
import {
  buildVisibleJsonLines,
  getCollapseAllLines,
  parseJsonFoldDocument,
} from "./jsonFold";

describe("jsonFold", () => {
  const sampleJson = JSON.stringify(
    {
      deviceId: "2101",
      deviceType: 1,
      emptyObj: {},
      emptyArr: [],
      textWithBraces: "{not a block} [also not]",
      objects: [
        {
          altitude: 111.98,
          extension: {
            angle: 136.01205,
            uavId: "Unknown",
          },
        },
      ],
    },
    null,
    2
  );

  it("parses nested objects and arrays with accurate line ranges and direct child counts", () => {
    const doc = parseJsonFoldDocument(sampleJson);
    expect(doc).not.toBeNull();
    expect(doc!.blocks).toHaveLength(4);

    // Root object: 6 top-level keys
    expect(doc!.blocks[0]).toMatchObject({
      startLine: 0,
      kind: "object",
      depth: 0,
      childCount: 6,
      closingText: "}",
    });

    // "objects": [ ... ] -> 1 item
    const objectsBlock = doc!.blocks.find((b) => doc!.lines[b.startLine].includes('"objects"'));
    expect(objectsBlock).toMatchObject({
      kind: "array",
      depth: 1,
      childCount: 1,
      closingText: "]",
    });

    // "extension": { ... } -> 2 keys
    const extensionBlock = doc!.blocks.find((b) => doc!.lines[b.startLine].includes('"extension"'));
    expect(extensionBlock).toMatchObject({
      kind: "object",
      depth: 3,
      childCount: 2,
      closingText: "}",
    });
  });

  it("skips hidden lines when collapsed and preserves nested collapse state", () => {
    const doc = parseJsonFoldDocument(sampleJson)!;
    const objectsBlock = doc.blocks.find((b) => doc.lines[b.startLine].includes('"objects"'))!;
    const extensionBlock = doc.blocks.find((b) => doc.lines[b.startLine].includes('"extension"'))!;

    const collapsed = new Set([objectsBlock.startLine, extensionBlock.startLine]);
    const hiddenParent = buildVisibleJsonLines(doc, collapsed);
    expect(hiddenParent.some((line) => line.text.includes('"altitude"'))).toBe(false);
    expect(hiddenParent.some((line) => line.text.includes('"angle"'))).toBe(false);
    expect(hiddenParent.find((line) => line.lineIndex === objectsBlock.startLine)?.collapsed).toBe(true);

    // Expanding parent reveals altitude while keeping extension collapsed
    collapsed.delete(objectsBlock.startLine);
    const expandedParent = buildVisibleJsonLines(doc, collapsed);
    expect(expandedParent.some((line) => line.text.includes('"altitude"'))).toBe(true);
    expect(expandedParent.some((line) => line.text.includes('"angle"'))).toBe(false);
    expect(
      expandedParent.find((line) => line.lineIndex === extensionBlock.startLine)?.collapsed
    ).toBe(true);
  });

  it("collapses nested blocks on getCollapseAllLines and falls back to root for flat JSON", () => {
    const nestedDoc = parseJsonFoldDocument(sampleJson)!;
    const collapseNested = getCollapseAllLines(nestedDoc);
    expect(collapseNested).not.toContain(0);
    expect(collapseNested).toHaveLength(3);

    const flatDoc = parseJsonFoldDocument('{\n  "a": 1,\n  "b": 2\n}')!;
    expect(getCollapseAllLines(flatDoc)).toEqual([0]);
  });

  it("returns null for primitives, empty containers, invalid nesting, or oversized JSON", () => {
    expect(parseJsonFoldDocument("{}")).toBeNull();
    expect(parseJsonFoldDocument("[]")).toBeNull();
    expect(parseJsonFoldDocument('"hello"')).toBeNull();
    expect(parseJsonFoldDocument('{\n  "a": 1\n]')).toBeNull();
    expect(parseJsonFoldDocument(sampleJson, 5)).toBeNull();
  });
});
