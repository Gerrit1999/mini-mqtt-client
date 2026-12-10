import { describe, expect, it } from "vitest";
import {
  findPayloadTimestamps,
  formatReadableTimestamp,
  formatUtcOffset,
  parsePayloadTimestamp,
  renderAnnotatedPayloadHtml,
} from "./payloadTimestamp";

describe("parsePayloadTimestamp & formatReadableTimestamp", () => {
  it("parses and formats 10-digit Unix seconds", () => {
    // 1710000000 -> 2024-03-09 16:00:00 UTC -> 2024-03-10 00:00:00 UTC+8
    const parsed = parsePayloadTimestamp("1710000000");
    expect(parsed).toEqual({
      raw: "1710000000",
      unit: "s",
      epochMs: 1_710_000_000_000,
      fractionalDigits: "",
    });

    const formatted = formatReadableTimestamp(parsed!, 480);
    expect(formatted).toEqual({
      raw: "1710000000",
      unit: "s",
      unitLabel: "s",
      local: "2024-03-10 00:00:00",
      utc: "2024-03-09 16:00:00",
      offset: "UTC+8",
      isUtc: false,
    });
  });

  it("parses fractional Unix seconds", () => {
    const parsed = parsePayloadTimestamp("1710000000.5");
    expect(parsed).not.toBeNull();
    expect(formatReadableTimestamp(parsed!, 480)).toMatchObject({
      unit: "s",
      unitLabel: "s",
      local: "2024-03-10 00:00:00.500",
      utc: "2024-03-09 16:00:00.500",
    });

    const parsedMicro = parsePayloadTimestamp("1710000000.123456");
    expect(formatReadableTimestamp(parsedMicro!, 0)).toMatchObject({
      local: "2024-03-09 16:00:00.123456",
      utc: "2024-03-09 16:00:00.123456",
      offset: "UTC",
      isUtc: true,
    });
  });

  it("parses 13-digit Unix milliseconds", () => {
    const parsed = parsePayloadTimestamp("1710000000123");
    expect(parsed).toEqual({
      raw: "1710000000123",
      unit: "ms",
      epochMs: 1_710_000_000_123,
      fractionalDigits: "123",
    });
    expect(formatReadableTimestamp(parsed!, -300)).toMatchObject({
      unitLabel: "ms",
      local: "2024-03-09 11:00:00.123",
      utc: "2024-03-09 16:00:00.123",
      offset: "UTC-5",
      isUtc: false,
    });
  });

  it("parses 16-digit Unix microseconds and 19-digit Unix nanoseconds without precision loss", () => {
    const us = parsePayloadTimestamp("1710000000123456");
    expect(us).not.toBeNull();
    expect(formatReadableTimestamp(us!, 480)).toMatchObject({
      unit: "us",
      unitLabel: "µs",
      local: "2024-03-10 00:00:00.123456",
      utc: "2024-03-09 16:00:00.123456",
    });

    const ns = parsePayloadTimestamp("1710000000123456789");
    expect(ns).not.toBeNull();
    expect(formatReadableTimestamp(ns!, 480)).toMatchObject({
      unit: "ns",
      unitLabel: "ns",
      local: "2024-03-10 00:00:00.123456789",
      utc: "2024-03-09 16:00:00.123456789",
    });
  });

  it("parses ISO-8601 timestamps with explicit timezone", () => {
    const utcIso = parsePayloadTimestamp("2024-03-09T16:00:00.123Z");
    expect(utcIso).not.toBeNull();
    expect(formatReadableTimestamp(utcIso!, 480)).toMatchObject({
      unit: "iso",
      unitLabel: "ISO",
      local: "2024-03-10 00:00:00.123",
      utc: "2024-03-09 16:00:00.123",
      offset: "UTC+8",
    });

    const offsetIso = parsePayloadTimestamp("2024-03-09T11:00:00-05:00");
    expect(offsetIso).not.toBeNull();
    expect(formatReadableTimestamp(offsetIso!, 480)).toMatchObject({
      local: "2024-03-10 00:00:00",
      utc: "2024-03-09 16:00:00",
    });
  });

  it("formats fractional hour UTC offsets", () => {
    expect(formatUtcOffset(0)).toBe("UTC");
    expect(formatUtcOffset(480)).toBe("UTC+8");
    expect(formatUtcOffset(330)).toBe("UTC+05:30");
    expect(formatUtcOffset(-210)).toBe("UTC-03:30");
  });

  it("rejects out-of-range numeric values and invalid calendar dates", () => {
    expect(parsePayloadTimestamp("999999999")).toBeNull();
    expect(parsePayloadTimestamp("4102444801")).toBeNull();
    expect(parsePayloadTimestamp("4102444800001")).toBeNull();
    expect(parsePayloadTimestamp("9223372036854775807")).toBeNull();
    expect(parsePayloadTimestamp("0000000000")).toBeNull();
    expect(parsePayloadTimestamp("2026-02-30T00:00:00Z")).toBeNull();
    expect(parsePayloadTimestamp("2026-13-01T00:00:00Z")).toBeNull();
    expect(parsePayloadTimestamp("2026-01-01T25:00:00Z")).toBeNull();
    expect(parsePayloadTimestamp("2026-03-10 12:00:00")).toBeNull();
  });
});

describe("findPayloadTimestamps", () => {
  it("finds multiple Unix and ISO timestamps in JSON and text payloads", () => {
    const json =
      '{"ts":1710000000,"ms":"1710000000123","us":1710000000123456,"ns":1710000000123456789,"iso":"2024-03-09T16:00:00Z"}';
    const matches = findPayloadTimestamps(json);
    expect(matches.map((m) => [m.raw, m.unit])).toEqual([
      ["1710000000", "s"],
      ["1710000000123", "ms"],
      ["1710000000123456", "us"],
      ["1710000000123456789", "ns"],
      ["2024-03-09T16:00:00Z", "iso"],
    ]);
  });

  it("avoids false positives on phone numbers, negative numbers, identifiers, OIDs, and truncated previews", () => {
    const payload = [
      'phone=13800138000',
      'twelve=171000000012',
      'fourteen=17100000001234',
      'neg=-1710000000',
      'hex=a1710000000b',
      'id=dev_1710000000',
      'oid=1.3.1710000000.4',
      'big=9223372036854775807',
      'uuid=550e8400-e29b-41d4-a716-171000000000',
      'bare=2026-03-10 12:00:00',
      'truncated=1710000000…',
    ].join(" ");
    expect(findPayloadTimestamps(payload)).toEqual([]);
  });

  it("matches timestamps before detail newline marker ↵", () => {
    const matches = findPayloadTimestamps("ts=1710000000↵\n");
    expect(matches).toHaveLength(1);
    expect(matches[0].raw).toBe("1710000000");
  });

  it("respects scanLimit and maxMatches", () => {
    const payload = "1710000000 1710000001 1710000002 1710000003";
    expect(findPayloadTimestamps(payload, { maxMatches: 2 })).toHaveLength(2);
    expect(findPayloadTimestamps(payload, { scanLimit: 10 })).toHaveLength(1);
  });
});

describe("renderAnnotatedPayloadHtml", () => {
  it("reports hasAnnotations=false when neither highlights nor timestamps exist", () => {
    const result = renderAnnotatedPayloadHtml('{"temp":23.5}', {
      highlightRegex: null,
    });
    expect(result).toEqual({ html: "", hasAnnotations: false });
  });

  it("nests search highlights cleanly inside timestamp spans and escapes HTML", () => {
    const text = '{"msg":"<tag>","ts":1710000000}';
    const result = renderAnnotatedPayloadHtml(text, {
      highlightRegex: /1710/g,
    });
    expect(result.hasAnnotations).toBe(true);
    expect(result.html).toBe(
      '{&quot;msg&quot;:&quot;&lt;tag&gt;&quot;,&quot;ts&quot;:<span class="payload-timestamp" data-ts="1710000000"><mark class="search-highlight">1710</mark>000000</span>}'
    );
  });

  it("splits search highlights that cross a timestamp boundary without invalid nesting", () => {
    const text = "ts: 1710000000";
    const result = renderAnnotatedPayloadHtml(text, {
      highlightRegex: /ts: 1710/g,
    });
    expect(result.html).toBe(
      '<mark class="search-highlight">ts: </mark><span class="payload-timestamp" data-ts="1710000000"><mark class="search-highlight">1710</mark>000000</span>'
    );
  });

  it("can disable timestamp detection while preserving search highlighting", () => {
    const result = renderAnnotatedPayloadHtml("1710000000", {
      highlightRegex: /1710/g,
      detectTimestamps: false,
    });
    expect(result.html).toBe('<mark class="search-highlight">1710</mark>000000');
  });
});
