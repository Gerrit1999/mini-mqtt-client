<template>
  <div
    class="message-payload"
    :class="{ preview, expanded: !preview, 'full-preview': isFormattedJsonPreview }"
    @click="handlePayloadClick"
  >
    <!-- JSON 格式 -->
    <div v-if="effectiveFormat === 'json'" class="payload-content json-content">
      <div v-if="foldDocument" class="json-fold-view">
        <div
          v-for="row in visibleJsonRows"
          :key="row.lineIndex"
          class="json-fold-line"
          :class="{ 'is-foldable': Boolean(row.block), 'is-collapsed': row.collapsed }"
        >
          <button
            v-if="row.block"
            type="button"
            class="json-fold-toggle"
            :aria-expanded="!row.collapsed"
            :aria-label="row.collapsed ? resolvedFoldLabels.expandBlock : resolvedFoldLabels.collapseBlock"
            :title="row.collapsed ? resolvedFoldLabels.expandBlock : resolvedFoldLabels.collapseBlock"
            @click.stop="toggleFold(row.lineIndex)"
          >
            <svg
              class="json-fold-chevron"
              :class="{ 'is-collapsed': row.collapsed }"
              viewBox="0 0 12 12"
              width="10"
              height="10"
              aria-hidden="true"
            >
              <path
                d="M3 4.25L6 7.5L9 4.25"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
          <span v-else class="json-fold-spacer" aria-hidden="true" />
          <span class="json-fold-code">
            <span
              v-if="row.rendered.hasAnnotations"
              class="json-fold-text"
              v-html="row.rendered.html"
            /><span v-else class="json-fold-text">{{ row.text }}</span><template
              v-if="row.collapsed && row.block"
            ><button
                type="button"
                class="json-fold-placeholder tabular-nums"
                :aria-label="resolvedFoldLabels.expandBlock"
                @click.stop="toggleFold(row.lineIndex)"
              >… {{ formatFoldSummary(row.block) }}</button><span class="json-fold-closing">{{ row.block.closingText }}</span></template>
          </span>
        </div>
      </div>
      <pre v-else-if="renderedJson.hasAnnotations" v-html="renderedJson.html" />
      <pre v-else>{{ displayJson }}</pre>
    </div>

    <!-- 二进制/HEX 格式 -->
    <div v-else-if="effectiveFormat === 'hex'" class="payload-content hex-content">
      <!-- 预览模式：只显示简单的 HEX 字符串 -->
      <div v-if="preview" class="hex-preview-simple">
        <span v-if="highlightRegex" v-html="highlightText(simpleHexPreview)" />
        <span v-else>{{ simpleHexPreview }}</span>
      </div>
      <!-- 详情模式：显示完整的 HEX + ASCII 展示 -->
      <div v-else class="hex-display">
        <div class="hex-row" v-for="(row, index) in hexRows" :key="index">
          <span class="offset">{{ formatOffset(index * 16) }}</span>
          <span class="hex-bytes">
            <span
              v-for="(byte, i) in row.bytes"
              :key="i"
              class="byte"
              :class="{ separator: i === 7 }"
            >{{ byte }}</span>
          </span>
          <span class="ascii">{{ row.ascii }}</span>
        </div>
      </div>
    </div>

    <!-- Base64 格式 -->
    <div v-else-if="effectiveFormat === 'base64'" class="payload-content base64-content">
      <pre v-if="highlightRegex" v-html="highlightText(base64Payload)" />
      <pre v-else>{{ base64Payload }}</pre>
    </div>

    <!-- 纯文本格式 -->
    <div v-else class="payload-content text-content">
      <pre v-if="renderedText.hasAnnotations" v-html="renderedText.html" />
      <pre v-else>{{ displayText }}</pre>
    </div>

    <Teleport to="body">
      <div
        v-if="timestampTooltip"
        ref="tooltipEl"
        role="tooltip"
        class="payload-timestamp-tooltip"
        :class="`is-${timestampTooltip.placement}`"
        :style="tooltipStyle"
        @click.stop
      >
        <div class="payload-timestamp-tooltip__primary">
          <span class="payload-timestamp-tooltip__time">{{ timestampTooltip.formatted.local }}</span>
          <span class="payload-timestamp-tooltip__offset">{{ timestampTooltip.formatted.offset }}</span>
          <span class="payload-timestamp-tooltip__unit">{{ timestampTooltip.formatted.unitLabel }}</span>
        </div>
        <div
          v-if="!timestampTooltip.formatted.isUtc"
          class="payload-timestamp-tooltip__secondary"
        >
          <span class="payload-timestamp-tooltip__utc-label">UTC</span>
          <span>{{ timestampTooltip.formatted.utc }}</span>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { parse as parseLosslessJson, stringify as stringifyLosslessJson } from "lossless-json";
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { PayloadFormat } from "@/types/mqtt";
import {
  buildVisibleJsonLines,
  getCollapseAllLines,
  parseJsonFoldDocument,
  type JsonFoldBlock,
} from "@/utils/jsonFold";
import { buildMessageSearchRegex, highlightMessageText } from "@/utils/messageSearch";
import { detectPayloadFormat, encodePayload } from "@/utils/payloadCodec";
import {
  formatReadableTimestamp,
  parsePayloadTimestamp,
  renderAnnotatedPayloadHtml,
  type FormattedTimestamp,
} from "@/utils/payloadTimestamp";

export interface JsonFoldLabels {
  expandBlock: string;
  collapseBlock: string;
  formatKeys: (count: number) => string;
  formatItems: (count: number) => string;
}

const props = defineProps<{
  payload: string | Uint8Array | undefined;
  preview?: boolean;
  payloadType?: PayloadFormat;
  formatJson?: boolean;
  foldableJson?: boolean;
  foldLabels?: JsonFoldLabels;
  highlightKeyword?: string;
  searchMatchCase?: boolean;
  searchWholeWord?: boolean;
  searchUseRegex?: boolean;
}>();

const resolvedFoldLabels = computed<JsonFoldLabels>(
  () =>
    props.foldLabels ?? {
      expandBlock: "Expand block",
      collapseBlock: "Collapse block",
      formatKeys: (count) => `${count} keys`,
      formatItems: (count) => `${count} items`,
    }
);

const PREVIEW_LENGTH = 2048;
const textDecoder = new TextDecoder();
const highlightRegex = computed(() => buildMessageSearchRegex({
  keyword: props.highlightKeyword?.trim() ?? "",
  matchCase: Boolean(props.searchMatchCase),
  wholeWord: Boolean(props.searchWholeWord),
  useRegex: Boolean(props.searchUseRegex),
}));

function truncatePreview(text: string): string {
  if (text.length <= PREVIEW_LENGTH) return text;
  const last = text.charCodeAt(PREVIEW_LENGTH - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? PREVIEW_LENGTH - 1 : PREVIEW_LENGTH;
  return text.slice(0, end) + "…";
}

// 将 payload 转换为字符串
const payloadString = computed(() => {
  if (!props.payload) return "";
  return typeof props.payload === "string"
    ? props.payload
    : textDecoder.decode(props.payload);
});

// 将 payload 转换为字节数组
const payloadBytes = computed(() => {
  if (!props.payload) return new Uint8Array();
  return typeof props.payload === "string"
    ? new TextEncoder().encode(props.payload)
    : props.payload;
});

// 自动检测格式
const detectedFormat = computed<PayloadFormat>(() => {
  return detectPayloadFormat(payloadBytes.value);
});

// 有效格式（优先使用指定的 payloadType，否则使用自动检测）
const effectiveFormat = computed<PayloadFormat>(() => {
  return props.payloadType ?? detectedFormat.value;
});

const base64Payload = computed(() => {
  const bytes = payloadBytes.value;
  const previewBytes = PREVIEW_LENGTH / 4 * 3;
  if (!props.preview || bytes.length <= previewBytes) return encodePayload(bytes, "base64");
  return encodePayload(bytes.subarray(0, previewBytes), "base64") + "…";
});

// 简单的 HEX 预览（用于列表预览，不包含 offset 和 ASCII）
const simpleHexPreview = computed(() => {
  const bytes = payloadBytes.value;
  const prefix = bytes.subarray(0, Math.floor((PREVIEW_LENGTH + 1) / 3));
  const text = encodePayload(prefix, "hex").match(/.{2}/g)?.join(" ") ?? "";
  return prefix.length < bytes.length ? text + "…" : text;
});

// JSON 格式化（失败时回退原始文本，避免破坏现有行为）
const formattedJsonState = computed(() => {
  if (!props.formatJson || effectiveFormat.value !== "json") {
    return { text: payloadString.value, valid: false };
  }
  try {
    const parsed = parseLosslessJson(payloadString.value, undefined, {
      // Match JSON.parse behavior when object keys are repeated.
      onDuplicateKey: ({ newValue }) => newValue,
    });
    const text = stringifyLosslessJson(parsed, undefined, 2);
    return text !== undefined
      ? { text, valid: true }
      : { text: payloadString.value, valid: false };
  } catch {
    return { text: payloadString.value, valid: false };
  }
});

const formattedJsonPayload = computed(() => formattedJsonState.value.text);

const foldDocument = computed(() => {
  if (
    !props.foldableJson ||
    props.preview ||
    effectiveFormat.value !== "json" ||
    !props.formatJson ||
    !formattedJsonState.value.valid
  ) {
    return null;
  }
  return parseJsonFoldDocument(formattedJsonState.value.text);
});

const collapsedLines = shallowRef<ReadonlySet<number>>(new Set());

watch(
  () => [props.payload, props.payloadType, props.formatJson, props.foldableJson],
  () => {
    if (collapsedLines.value.size > 0) {
      collapsedLines.value = new Set();
    }
  }
);

const canFoldJson = computed(() => Boolean(foldDocument.value));
const hasCollapsedJson = computed(() => collapsedLines.value.size > 0);
const allNestedCollapsed = computed(() => {
  const doc = foldDocument.value;
  if (!doc) return false;
  const targets = getCollapseAllLines(doc);
  return targets.length > 0 && targets.every((line) => collapsedLines.value.has(line));
});

function toggleFold(lineIndex: number) {
  const doc = foldDocument.value;
  if (!doc || !doc.blocksByStartLine.has(lineIndex)) return;
  hideTimestampTooltip();
  const next = new Set(collapsedLines.value);
  if (next.has(lineIndex)) {
    next.delete(lineIndex);
  } else {
    next.add(lineIndex);
  }
  collapsedLines.value = next;
}

function collapseAll() {
  const doc = foldDocument.value;
  if (!doc) return;
  hideTimestampTooltip();
  collapsedLines.value = new Set(getCollapseAllLines(doc));
}

function expandAll() {
  if (collapsedLines.value.size === 0) return;
  hideTimestampTooltip();
  collapsedLines.value = new Set();
}

function formatFoldSummary(block: JsonFoldBlock): string {
  return block.kind === "array"
    ? resolvedFoldLabels.value.formatItems(block.childCount)
    : resolvedFoldLabels.value.formatKeys(block.childCount);
}

const visibleJsonRows = computed(() => {
  const doc = foldDocument.value;
  if (!doc) return [];
  const visible = buildVisibleJsonLines(doc, collapsedLines.value);
  return visible.map((row) => ({
    ...row,
    rendered: renderAnnotatedPayloadHtml(row.text, {
      highlightRegex: highlightRegex.value,
      maxTimestamps: 32,
      detectTimestamps: true,
    }),
  }));
});

// 显示的 payload（用于预览或文本显示）
const displayPayload = computed(() => {
  return formattedJsonPayload.value;
});

const isFormattedJsonPreview = computed(
  () => Boolean(props.preview) && effectiveFormat.value === "json" && Boolean(props.formatJson)
);

const previewDisplayPayload = computed(() => {
  const payload = props.payload;
  const text = typeof payload === "string"
    ? payload
    : textDecoder.decode(payload?.subarray(0, PREVIEW_LENGTH * 4));
  return truncatePreview(text);
});
const displayJson = computed(() => props.preview && !isFormattedJsonPreview.value
  ? previewDisplayPayload.value : formattedJsonPayload.value);

// 带换行符标记的 payload（用于详情展示）
const detailDisplayPayload = computed(() => {
  const str = displayPayload.value;
  // 在换行符前添加 ↵ 符号标记原始换行位置
  return str.replace(/\r?\n/g, '↵$&');
});

const displayText = computed(() =>
  props.preview ? previewDisplayPayload.value : detailDisplayPayload.value
);

const renderedJson = computed(() =>
  renderAnnotatedPayloadHtml(displayJson.value, {
    highlightRegex: highlightRegex.value,
    scanLimit: props.preview ? PREVIEW_LENGTH : undefined,
    maxTimestamps: props.preview ? 64 : 512,
    detectTimestamps: true,
  })
);

const renderedText = computed(() =>
  renderAnnotatedPayloadHtml(displayText.value, {
    highlightRegex: highlightRegex.value,
    scanLimit: props.preview ? PREVIEW_LENGTH : undefined,
    maxTimestamps: props.preview ? 64 : 512,
    detectTimestamps: true,
  })
);

interface ActiveTimestampTooltip {
  formatted: FormattedTimestamp;
  left: number;
  top: number;
  placement: "top" | "bottom";
}

const tooltipEl = ref<HTMLElement | null>(null);
const timestampTooltip = ref<ActiveTimestampTooltip | null>(null);
let activeTimestampEl: HTMLElement | null = null;
let dismissListenersAttached = false;
let tooltipPositionGeneration = 0;

const tooltipStyle = computed(() => {
  const tip = timestampTooltip.value;
  if (!tip) return {};
  return {
    left: `${tip.left}px`,
    top: `${tip.top}px`,
  };
});

function handleOutsideMouseDown(event: MouseEvent) {
  const target = event.target as Node | null;
  if (!target) return;
  if (activeTimestampEl?.contains(target) || tooltipEl.value?.contains(target)) {
    return;
  }
  hideTimestampTooltip();
}

function handleWindowKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    hideTimestampTooltip();
  }
}

function attachDismissListeners() {
  if (dismissListenersAttached || typeof window === "undefined") return;
  dismissListenersAttached = true;
  document.addEventListener("mousedown", handleOutsideMouseDown, true);
  window.addEventListener("keydown", handleWindowKeyDown);
  window.addEventListener("scroll", hideTimestampTooltip, true);
  window.addEventListener("resize", hideTimestampTooltip);
}

function detachDismissListeners() {
  if (!dismissListenersAttached || typeof window === "undefined") return;
  dismissListenersAttached = false;
  document.removeEventListener("mousedown", handleOutsideMouseDown, true);
  window.removeEventListener("keydown", handleWindowKeyDown);
  window.removeEventListener("scroll", hideTimestampTooltip, true);
  window.removeEventListener("resize", hideTimestampTooltip);
}

function hideTimestampTooltip() {
  tooltipPositionGeneration++;
  activeTimestampEl?.classList.remove("is-active");
  activeTimestampEl = null;
  timestampTooltip.value = null;
  detachDismissListeners();
}

async function adjustTooltipPosition(anchorRect: DOMRect) {
  const generation = ++tooltipPositionGeneration;
  await nextTick();
  if (
    generation !== tooltipPositionGeneration ||
    !timestampTooltip.value ||
    !tooltipEl.value ||
    typeof window === "undefined"
  ) {
    return;
  }

  const tipRect = tooltipEl.value.getBoundingClientRect();
  if (tipRect.width <= 0 || tipRect.height <= 0) return;

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const padding = 8;

  let placement = timestampTooltip.value.placement;
  if (
    placement === "top" &&
    anchorRect.top - tipRect.height - 8 < padding &&
    anchorRect.bottom + tipRect.height + 8 <= viewportHeight - padding
  ) {
    placement = "bottom";
  }

  const halfWidth = tipRect.width / 2;
  const minLeft = padding + halfWidth;
  const maxLeft = Math.max(minLeft, viewportWidth - padding - halfWidth);
  const clampedLeft = Math.min(
    Math.max(anchorRect.left + anchorRect.width / 2, minLeft),
    maxLeft
  );

  timestampTooltip.value = {
    ...timestampTooltip.value,
    placement,
    left: clampedLeft,
    top: placement === "top" ? anchorRect.top - 8 : anchorRect.bottom + 8,
  };
}

function handlePayloadClick(event: MouseEvent) {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
    ".payload-timestamp"
  );
  if (!target) {
    if (activeTimestampEl) hideTimestampTooltip();
    return;
  }

  const selection = typeof window !== "undefined" ? window.getSelection() : null;
  if (selection && !selection.isCollapsed) {
    return;
  }

  event.stopPropagation();

  if (target === activeTimestampEl && timestampTooltip.value) {
    hideTimestampTooltip();
    return;
  }

  const raw = target.dataset.ts;
  if (!raw) return;
  const parsed = parsePayloadTimestamp(raw);
  if (!parsed) return;

  activeTimestampEl?.classList.remove("is-active");
  activeTimestampEl = target;
  activeTimestampEl.classList.add("is-active");

  const formatted = formatReadableTimestamp(parsed);
  const rect = target.getBoundingClientRect();
  const placement: "top" | "bottom" = rect.top < 72 ? "bottom" : "top";
  timestampTooltip.value = {
    formatted,
    left: rect.left + rect.width / 2,
    top: placement === "top" ? rect.top - 8 : rect.bottom + 8,
    placement,
  };
  attachDismissListeners();
  void adjustTooltipPosition(rect);
}

watch(
  () => [props.payload, props.payloadType, props.formatJson, props.preview],
  hideTimestampTooltip
);

onBeforeUnmount(hideTimestampTooltip);

function highlightText(text: string): string {
  return highlightMessageText(text, highlightRegex.value, props.preview ? PREVIEW_LENGTH : undefined);
}

// HEX 行数据
const hexRows = computed(() => {
  const bytes = payloadBytes.value;
  const rows: { bytes: string[]; ascii: string }[] = [];

  for (let i = 0; i < bytes.length; i += 16) {
    const rowBytes = Array.from(bytes.slice(i, i + 16));
    const hexBytes = rowBytes.map((b) =>
      b.toString(16).padStart(2, "0").toUpperCase()
    );

    // 填充到 16 字节
    while (hexBytes.length < 16) {
      hexBytes.push("  ");
    }

    const ascii = rowBytes
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
      .join("");

    rows.push({ bytes: hexBytes, ascii });
  }

  return rows;
});

// 格式化偏移量
function formatOffset(offset: number) {
  return offset.toString(16).toUpperCase().padStart(8, "0");
}

// 暴露格式类型与 JSON 折叠控制供外部使用
defineExpose({
  detectedFormat,
  effectiveFormat,
  canFoldJson,
  hasCollapsedJson,
  allNestedCollapsed,
  toggleFold,
  collapseAll,
  expandAll,
});
</script>

<style scoped lang="scss">
.message-payload {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  line-height: 1.5;
}

.message-payload.preview {
  .payload-content {
    max-height: 100%;
    overflow: hidden;
  }

  pre,
  .hex-preview-simple {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
}

.message-payload.preview.full-preview {
  .payload-content {
    overflow: visible;
  }

  pre {
    display: block;
    overflow: visible;
    -webkit-line-clamp: unset;
  }
}

.message-payload.expanded {
  .payload-content {
    max-height: 400px;
    overflow-y: auto;
  }
}

.payload-content {
  padding: 5px 9px;
  background-color: var(--surface-subtle);
  border: 1px solid var(--app-border-subtle);
  border-radius: var(--app-badge-radius);

  pre {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-all;
  }
}

.json-content {
  pre {
    color: var(--msg-publish);
  }
}

.json-fold-view {
  color: var(--msg-publish);
}

.json-fold-line {
  display: flex;
  align-items: flex-start;
  min-height: 1.5em;
  border-radius: 3px;

  &:hover {
    background-color: color-mix(in srgb, var(--surface-hover) 55%, transparent);
  }
}

.json-fold-toggle,
.json-fold-spacer {
  flex-shrink: 0;
  width: 18px;
  height: 20px;
  margin-right: 2px;
  user-select: none;
}

.json-fold-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--app-text-secondary);
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;

  &:hover {
    background-color: var(--surface-hover);
    color: var(--app-text-color);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--app-control-focus-ring);
  }
}

.json-fold-chevron {
  transition: transform 140ms ease;

  &.is-collapsed {
    transform: rotate(-90deg);
  }
}

.json-fold-code {
  flex: 1;
  min-width: 0;
}

.json-fold-text {
  white-space: pre-wrap;
  word-break: break-all;
}

.json-fold-placeholder {
  display: inline-flex;
  align-items: center;
  margin: 0 4px;
  padding: 0 6px;
  height: 17px;
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-badge-radius);
  background-color: var(--card-bg);
  color: var(--app-text-secondary);
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  line-height: 1;
  vertical-align: middle;
  cursor: pointer;
  user-select: none;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;

  &:hover {
    background-color: var(--surface-hover);
    border-color: var(--primary-color);
    color: var(--app-text-color);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--app-control-focus-ring);
  }
}

.json-fold-closing {
  white-space: pre;
}

.hex-content {
  .hex-preview {
    color: var(--app-text-secondary);
    font-size: 12px;
  }
  
  .hex-preview-simple {
    color: var(--msg-publish);
    font-size: 12px;
    word-break: break-all;
  }
}

.hex-display {
  overflow-x: auto;
}

.hex-row {
  display: flex;
  gap: 12px;
  white-space: nowrap;

  &:hover {
    background-color: var(--sidebar-hover);
  }
}

.offset {
  color: var(--app-text-secondary);
  min-width: 72px;
  user-select: none;
}

.hex-bytes {
  color: var(--msg-publish);
  display: flex;
  gap: 4px;

  .byte {
    min-width: 18px;
    text-align: center;

    &.separator {
      margin-right: 8px;
    }
  }
}

.ascii {
  color: var(--status-connected);
  min-width: 140px;
  padding-left: 12px;
  border-left: 1px solid var(--app-border-color);
}

.text-content {
  pre {
    color: var(--app-text-color);
  }
}

.base64-content {
  pre {
    color: var(--msg-publish);
  }
}

:deep(mark.search-highlight) {
  background: rgba(250, 204, 21, 0.35);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

:deep(.payload-timestamp) {
  border-bottom: 1px dashed color-mix(in srgb, currentColor 75%, transparent);
  border-radius: 2px;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover,
  &.is-active {
    background-color: var(--primary-light);
    border-bottom-color: currentColor;
  }
}

.raw-text {
  color: var(--app-text-secondary);
}
</style>

<style lang="scss">
.payload-timestamp-tooltip {
  position: fixed;
  z-index: 9999;
  user-select: text;
  padding: 6px 10px;
  border-radius: 6px;
  background-color: var(--card-bg, #ffffff);
  color: var(--app-text-color, #27272a);
  border: 1px solid var(--app-border-color, #e1e1e6);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
  font-family: var(--app-font-mono);
  font-size: 12px;
  line-height: 1.45;
  white-space: nowrap;

  &.is-top {
    transform: translate(-50%, -100%);
  }

  &.is-bottom {
    transform: translate(-50%, 0);
  }
}

html.dark .payload-timestamp-tooltip {
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
}

.payload-timestamp-tooltip__primary {
  display: flex;
  align-items: center;
  gap: 6px;
}

.payload-timestamp-tooltip__time {
  font-weight: 600;
}

.payload-timestamp-tooltip__offset {
  font-size: var(--font-size-xs);
  color: var(--app-text-secondary, #4b5563);
}

.payload-timestamp-tooltip__unit {
  font-size: var(--font-size-xs);
  font-weight: 600;
  padding: 0 5px;
  border-radius: var(--app-badge-radius);
  background-color: var(--primary-light, #eaf1fd);
  color: var(--primary-color, #1d5fd1);
}

.payload-timestamp-tooltip__secondary {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  font-size: var(--font-size-xs);
  color: var(--app-text-secondary, #4b5563);
}

.payload-timestamp-tooltip__utc-label {
  font-weight: 600;
}
</style>
