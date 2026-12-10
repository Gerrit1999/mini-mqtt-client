export type TimestampUnit = "s" | "ms" | "us" | "ns" | "iso";

export interface ParsedTimestamp {
  raw: string;
  unit: TimestampUnit;
  epochMs: number;
  /**
   * Exact fractional second digits to display (e.g. "" for integer seconds,
   * "123" for ms, "123456" for us, "123456789" for ns).
   */
  fractionalDigits: string;
}

export interface TimestampMatch extends ParsedTimestamp {
  start: number;
  end: number;
}

export interface FormattedTimestamp {
  raw: string;
  unit: TimestampUnit;
  unitLabel: string;
  local: string;
  utc: string;
  offset: string;
  isUtc: boolean;
}

export interface FindTimestampOptions {
  scanLimit?: number;
  maxMatches?: number;
}

export interface RenderAnnotatedPayloadOptions {
  highlightRegex: RegExp | null;
  scanLimit?: number;
  maxHighlights?: number;
  maxTimestamps?: number;
  detectTimestamps?: boolean;
}

export interface RenderedPayloadHtml {
  html: string;
  hasAnnotations: boolean;
}

// 2001-09-09T01:46:40Z .. 2100-01-01T00:00:00Z
const MIN_UNIX_SECONDS = 1_000_000_000;
const MAX_UNIX_SECONDS = 4_102_444_800;

const DEFAULT_MAX_HIGHLIGHTS = 96;
const DEFAULT_MAX_TIMESTAMPS = 256;

const ISO_PATTERN =
  "\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?(?:[Zz]|[+-]\\d{2}:?\\d{2})";
// Longest numeric suffix first because JS regex alternation is left-to-right.
const UNIX_PATTERN = "\\d{10}(?:\\.\\d{1,9}|\\d{9}|\\d{6}|\\d{3})?";

// Match ISO-8601 first so numeric parts inside an ISO string are never matched separately.
const CANDIDATE_REGEX = new RegExp(`(${ISO_PATTERN})|(${UNIX_PATTERN})`, "g");

const ISO_EXACT_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?([Zz]|([+-])(\d{2}):?(\d{2}))$/;
const UNIX_EXACT_REGEX = /^(\d{10})(?:\.(\d{1,9})|(\d{9})|(\d{6})|(\d{3}))?$/;

const PREV_NUMERIC_BOUNDARY = /[0-9a-zA-Z_.+-]/;
const NEXT_NUMERIC_BOUNDARY = /[0-9a-zA-Z_.\-\u2026]/;
const PREV_ISO_BOUNDARY = /[0-9a-zA-Z_-]/;
const NEXT_ISO_BOUNDARY = /[0-9a-zA-Z_.\-\u2026]/;

const UNIT_LABELS: Record<TimestampUnit, string> = {
  s: "s",
  ms: "ms",
  us: "µs",
  ns: "ns",
  iso: "ISO",
};

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function parseIsoTimestamp(raw: string): ParsedTimestamp | null {
  const match = ISO_EXACT_REGEX.exec(raw);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const frac = match[7] ?? "";
  const tzToken = match[8];

  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  let tzOffsetMinutes = 0;
  if (tzToken !== "Z" && tzToken !== "z") {
    const sign = match[9] === "-" ? -1 : 1;
    const tzHour = Number(match[10]);
    const tzMinute = Number(match[11]);
    if (tzHour > 23 || tzMinute > 59) return null;
    tzOffsetMinutes = sign * (tzHour * 60 + tzMinute);
  }

  const ms = frac ? Number(frac.padEnd(3, "0").slice(0, 3)) : 0;
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  if (!Number.isFinite(utcMs)) return null;

  const epochMs = utcMs - tzOffsetMinutes * 60_000;
  const fractionalDigits = frac
    ? frac.length <= 3
      ? frac.padEnd(3, "0")
      : frac
    : "";

  return {
    raw,
    unit: "iso",
    epochMs,
    fractionalDigits,
  };
}

function parseUnixTimestamp(raw: string): ParsedTimestamp | null {
  const match = UNIX_EXACT_REGEX.exec(raw);
  if (!match) return null;

  const sec = Number(match[1]);
  if (sec < MIN_UNIX_SECONDS || sec > MAX_UNIX_SECONDS) return null;

  const decimalFrac = match[2];
  const nsDigits = match[3];
  const usDigits = match[4];
  const msDigits = match[5];

  if (decimalFrac !== undefined) {
    // Reject values strictly above MAX_UNIX_SECONDS (e.g. 4102444800.1)
    if (sec === MAX_UNIX_SECONDS && /[1-9]/.test(decimalFrac)) return null;
    const ms = Number(decimalFrac.padEnd(3, "0").slice(0, 3));
    const fractionalDigits =
      decimalFrac.length <= 3 ? decimalFrac.padEnd(3, "0") : decimalFrac;
    return {
      raw,
      unit: "s",
      epochMs: sec * 1000 + ms,
      fractionalDigits,
    };
  }

  if (msDigits !== undefined) {
    if (sec === MAX_UNIX_SECONDS && msDigits !== "000") return null;
    return {
      raw,
      unit: "ms",
      epochMs: sec * 1000 + Number(msDigits),
      fractionalDigits: msDigits,
    };
  }

  if (usDigits !== undefined) {
    if (sec === MAX_UNIX_SECONDS && /[1-9]/.test(usDigits)) return null;
    return {
      raw,
      unit: "us",
      epochMs: sec * 1000 + Number(usDigits.slice(0, 3)),
      fractionalDigits: usDigits,
    };
  }

  if (nsDigits !== undefined) {
    if (sec === MAX_UNIX_SECONDS && /[1-9]/.test(nsDigits)) return null;
    return {
      raw,
      unit: "ns",
      epochMs: sec * 1000 + Number(nsDigits.slice(0, 3)),
      fractionalDigits: nsDigits,
    };
  }

  return {
    raw,
    unit: "s",
    epochMs: sec * 1000,
    fractionalDigits: "",
  };
}

export function parsePayloadTimestamp(raw: string): ParsedTimestamp | null {
  if (!raw) return null;
  if (raw.includes("-")) {
    return parseIsoTimestamp(raw);
  }
  return parseUnixTimestamp(raw);
}

export function findPayloadTimestamps(
  text: string,
  options: FindTimestampOptions = {}
): TimestampMatch[] {
  if (!text) return [];
  const scanLimit = options.scanLimit ?? text.length;
  const maxMatches = options.maxMatches ?? DEFAULT_MAX_TIMESTAMPS;
  if (scanLimit <= 0 || maxMatches <= 0) return [];

  const source = scanLimit < text.length ? text.slice(0, scanLimit) : text;
  const matches: TimestampMatch[] = [];
  const regex = new RegExp(CANDIDATE_REGEX.source, "g");

  let execMatch: RegExpExecArray | null;
  while (matches.length < maxMatches && (execMatch = regex.exec(source)) !== null) {
    const raw = execMatch[0];
    const start = execMatch.index;
    const end = start + raw.length;
    const isIso = execMatch[1] !== undefined;

    const prevChar = start > 0 ? text[start - 1] : "";
    const nextChar = end < text.length ? text[end] : "";

    if (isIso) {
      if (prevChar && PREV_ISO_BOUNDARY.test(prevChar)) continue;
      if (nextChar && NEXT_ISO_BOUNDARY.test(nextChar)) continue;
    } else {
      if (prevChar && PREV_NUMERIC_BOUNDARY.test(prevChar)) continue;
      if (nextChar && NEXT_NUMERIC_BOUNDARY.test(nextChar)) continue;
    }

    const parsed = isIso ? parseIsoTimestamp(raw) : parseUnixTimestamp(raw);
    if (!parsed) continue;

    matches.push({
      ...parsed,
      start,
      end,
    });
  }

  return matches;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function formatUtcDateParts(epochMs: number, fractionalDigits: string): string {
  const d = new Date(epochMs);
  const datePart = `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  const timePart = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
  return fractionalDigits ? `${datePart} ${timePart}.${fractionalDigits}` : `${datePart} ${timePart}`;
}

export function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return minutes === 0
    ? `UTC${sign}${hours}`
    : `UTC${sign}${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Formats a parsed timestamp into human-readable local and UTC strings.
 *
 * @param parsed Parsed timestamp metadata.
 * @param utcOffsetMinutes Optional local timezone offset in minutes east of UTC
 *   (e.g. +480 for UTC+8, -300 for UTC-5). Defaults to the runtime local offset
 *   at the timestamp's instant.
 */
export function formatReadableTimestamp(
  parsed: ParsedTimestamp,
  utcOffsetMinutes?: number
): FormattedTimestamp {
  const offsetMinutes =
    utcOffsetMinutes ?? -new Date(parsed.epochMs).getTimezoneOffset();

  const localEpochMs = parsed.epochMs + offsetMinutes * 60_000;

  return {
    raw: parsed.raw,
    unit: parsed.unit,
    unitLabel: UNIT_LABELS[parsed.unit],
    local: formatUtcDateParts(localEpochMs, parsed.fractionalDigits),
    utc: formatUtcDateParts(parsed.epochMs, parsed.fractionalDigits),
    offset: formatUtcOffset(offsetMinutes),
    isUtc: offsetMinutes === 0,
  };
}

interface TextRange {
  start: number;
  end: number;
}

function findHighlightRanges(
  text: string,
  regex: RegExp | null,
  scanLimit: number,
  maxHighlights: number
): TextRange[] {
  if (!regex || scanLimit <= 0 || maxHighlights <= 0) return [];
  const source = scanLimit < text.length ? text.slice(0, scanLimit) : text;
  const ranges: TextRange[] = [];
  let match: RegExpExecArray | null;
  regex.lastIndex = 0;

  while (ranges.length < maxHighlights && (match = regex.exec(source)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex++;
      continue;
    }
    ranges.push({
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  return ranges;
}

function renderSegmentWithHighlights(
  text: string,
  segStart: number,
  segEnd: number,
  highlights: TextRange[],
  hlCursor: { index: number }
): string {
  let html = "";
  let pos = segStart;

  while (hlCursor.index < highlights.length) {
    const hl = highlights[hlCursor.index];
    if (hl.end <= segStart) {
      hlCursor.index++;
      continue;
    }
    if (hl.start >= segEnd) {
      break;
    }

    const overlapStart = Math.max(pos, hl.start);
    const overlapEnd = Math.min(segEnd, hl.end);

    if (overlapStart > pos) {
      html += escapeHtml(text.slice(pos, overlapStart));
    }
    if (overlapEnd > overlapStart) {
      html += `<mark class="search-highlight">${escapeHtml(text.slice(overlapStart, overlapEnd))}</mark>`;
      pos = overlapEnd;
    }

    if (hl.end <= segEnd) {
      hlCursor.index++;
    } else {
      break;
    }
  }

  if (pos < segEnd) {
    html += escapeHtml(text.slice(pos, segEnd));
  }

  return html;
}

export function renderAnnotatedPayloadHtml(
  text: string,
  options: RenderAnnotatedPayloadOptions
): RenderedPayloadHtml {
  const scanLimit = options.scanLimit ?? text.length;
  const maxHighlights = options.maxHighlights ?? DEFAULT_MAX_HIGHLIGHTS;
  const maxTimestamps = options.maxTimestamps ?? DEFAULT_MAX_TIMESTAMPS;
  const detectTimestamps = options.detectTimestamps ?? true;

  const highlights = findHighlightRanges(
    text,
    options.highlightRegex,
    scanLimit,
    maxHighlights
  );
  const timestamps = detectTimestamps
    ? findPayloadTimestamps(text, { scanLimit, maxMatches: maxTimestamps })
    : [];

  if (highlights.length === 0 && timestamps.length === 0) {
    return { html: "", hasAnnotations: false };
  }

  let html = "";
  let cursor = 0;
  const hlCursor = { index: 0 };

  for (const ts of timestamps) {
    if (ts.start > cursor) {
      html += renderSegmentWithHighlights(text, cursor, ts.start, highlights, hlCursor);
    }
    const inner = renderSegmentWithHighlights(text, ts.start, ts.end, highlights, hlCursor);
    html += `<span class="payload-timestamp" data-ts="${escapeHtml(ts.raw)}">${inner}</span>`;
    cursor = ts.end;
  }

  if (cursor < text.length) {
    html += renderSegmentWithHighlights(text, cursor, text.length, highlights, hlCursor);
  }

  return { html, hasAnnotations: true };
}
