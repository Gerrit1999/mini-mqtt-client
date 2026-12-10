<template>
  <div
    ref="mainContentRef"
    class="main-content is-horizontal"
    :class="{
      resizing: isResizing,
      'panel-size-transitioning': panelSizeTransitioning,
      'is-mobile-publish': mobileActivePane === 'publish',
    }"
  >
    <!-- 窄屏视图切换条 -->
    <div class="mobile-pane-tabs" role="tablist" :aria-label="$t('messages.title')">
      <button
        type="button"
        role="tab"
        class="mobile-pane-tab"
        :class="{ active: mobileActivePane === 'messages' }"
        :aria-selected="mobileActivePane === 'messages'"
        @click="mobileActivePane = 'messages'"
      >
        {{ $t('messages.title') }}
      </button>
      <button
        type="button"
        role="tab"
        class="mobile-pane-tab"
        :class="{ active: mobileActivePane === 'publish' }"
        :aria-selected="mobileActivePane === 'publish'"
        @click="mobileActivePane = 'publish'"
      >
        {{ $t('publish.title') }}
      </button>
    </div>

    <div class="workspace-panes">
      <!-- 实时与历史消息面板 -->
      <MessagePanel
        class="message-list"
        @add-server="emit('addServer')"
        @add-subscription="emit('addSubscription')"
      />

      <!-- 拖拽与键盘可调分栏器 -->
      <div
        v-show="!publishPanelCollapsed"
        class="panel-resizer"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="$t('publish.title')"
        :aria-valuemin="MIN_PUBLISH_PANEL_WIDTH"
        :aria-valuemax="Math.round(getMaxPublishPanelSize())"
        :aria-valuenow="Math.round(publishPanelWidth)"
        @mousedown="handleResizeStart"
        @keydown="handleResizerKeydown"
      />

      <!-- 右侧发布面板 -->
      <PublishPanel
        class="publish-panel"
        :style="publishPanelStyle"
        :collapsed="publishPanelCollapsed"
        layout="horizontal"
        :scheduled-publish-running="scheduledPublishRunning"
        :timed-message-running="timedMessageRunning"
        @save-template="emit('saveTemplate', $event)"
        @open-templates="emit('openTemplates')"
        @scheduled-publish="emit('scheduledPublish')"
        @toggle-collapse="handleTogglePublishPanel"
        @update:timed-message-running="emit('update:timedMessageRunning', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, type CSSProperties } from "vue";
import MessagePanel from "./MessagePanel.vue";
import PublishPanel from "./PublishPanel.vue";
import type { PayloadFormat } from "@/types/mqtt";

interface SaveTemplateData {
  topic: string;
  payload: string;
  qos: number;
  retain: boolean;
  payloadType: PayloadFormat;
}

defineProps<{
  scheduledPublishRunning: boolean;
  timedMessageRunning: boolean;
}>();

const emit = defineEmits<{
  saveTemplate: [data: SaveTemplateData];
  openTemplates: [];
  scheduledPublish: [];
  "update:timedMessageRunning": [value: boolean];
  addServer: [];
  addSubscription: [];
}>();

const mainContentRef = ref<HTMLElement | null>(null);
const isResizing = shallowRef(false);
const publishPanelWidth = shallowRef(420);
const containerWidth = shallowRef(1160);
const publishPanelCollapsed = shallowRef(false);
const panelSizeTransitioning = shallowRef(false);
const mobileActivePane = shallowRef<"messages" | "publish">("messages");

const MIN_MESSAGE_LIST_WIDTH = 320;
const MIN_PUBLISH_PANEL_WIDTH = 340;
const COLLAPSED_PUBLISH_PANEL_SIZE = 48;
const AUTO_COLLAPSE_DRAG_THRESHOLD = 48;
const AUTO_EXPAND_DRAG_THRESHOLD = 32;
const PANEL_SIZE_TRANSITION_DURATION = 160;
const RESIZER_SIZE = 1;

let resizeStartPosition = 0;
let resizeStartPublishSize = 0;
let panelSizeTransitionTimer: ReturnType<typeof setTimeout> | null = null;

const effectivePublishPanelWidth = computed(() => {
  const maxWidth = Math.max(
    MIN_PUBLISH_PANEL_WIDTH,
    containerWidth.value - MIN_MESSAGE_LIST_WIDTH - RESIZER_SIZE
  );
  return clamp(publishPanelWidth.value, MIN_PUBLISH_PANEL_WIDTH, maxWidth);
});

const publishPanelStyle = computed<CSSProperties>(() => {
  const width = publishPanelCollapsed.value
    ? COLLAPSED_PUBLISH_PANEL_SIZE
    : effectivePublishPanelWidth.value;
  return {
    width: `${width}px`,
    minWidth: `${publishPanelCollapsed.value ? width : MIN_PUBLISH_PANEL_WIDTH}px`,
    height: "100%",
    minHeight: "0",
  };
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getMaxPublishPanelSize(): number {
  const container = mainContentRef.value;
  const availableSize = container ? container.clientWidth : containerWidth.value;
  return Math.max(
    MIN_PUBLISH_PANEL_WIDTH,
    availableSize - MIN_MESSAGE_LIST_WIDTH - RESIZER_SIZE
  );
}

function normalizePublishPanelSize(): void {
  const container = mainContentRef.value;
  if (container && container.clientWidth > 0) {
    containerWidth.value = container.clientWidth;
  }
}

function animatePanelSizeChange(): void {
  if (panelSizeTransitionTimer) {
    clearTimeout(panelSizeTransitionTimer);
  }
  panelSizeTransitioning.value = true;
  panelSizeTransitionTimer = setTimeout(() => {
    panelSizeTransitioning.value = false;
    panelSizeTransitionTimer = null;
  }, PANEL_SIZE_TRANSITION_DURATION);
}

function handleResizeMove(event: MouseEvent): void {
  if (!isResizing.value) return;
  const nextSize = resizeStartPublishSize - (event.clientX - resizeStartPosition);

  if (publishPanelCollapsed.value) {
    if (nextSize < MIN_PUBLISH_PANEL_WIDTH - AUTO_EXPAND_DRAG_THRESHOLD) {
      return;
    }
    publishPanelCollapsed.value = false;
    animatePanelSizeChange();
  }

  if (nextSize <= MIN_PUBLISH_PANEL_WIDTH - AUTO_COLLAPSE_DRAG_THRESHOLD) {
    publishPanelCollapsed.value = true;
    animatePanelSizeChange();
    return;
  }

  publishPanelWidth.value = clamp(
    nextSize,
    MIN_PUBLISH_PANEL_WIDTH,
    getMaxPublishPanelSize()
  );
}

function stopResize(): void {
  if (!isResizing.value) return;
  isResizing.value = false;
  document.body.style.cursor = "";
  document.body.style.userSelect = "";
  window.removeEventListener("mousemove", handleResizeMove);
  window.removeEventListener("mouseup", stopResize);
}

function handleResizeStart(event: MouseEvent): void {
  event.preventDefault();
  resizeStartPosition = event.clientX;
  resizeStartPublishSize = publishPanelWidth.value;
  isResizing.value = true;
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
  window.addEventListener("mousemove", handleResizeMove);
  window.addEventListener("mouseup", stopResize);
}

function handleResizerKeydown(event: KeyboardEvent): void {
  const step = event.shiftKey ? 48 : 16;
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    publishPanelWidth.value = clamp(
      publishPanelWidth.value + step,
      MIN_PUBLISH_PANEL_WIDTH,
      getMaxPublishPanelSize()
    );
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    publishPanelWidth.value = clamp(
      publishPanelWidth.value - step,
      MIN_PUBLISH_PANEL_WIDTH,
      getMaxPublishPanelSize()
    );
  }
}

function handleTogglePublishPanel(): void {
  stopResize();
  animatePanelSizeChange();
  publishPanelCollapsed.value = !publishPanelCollapsed.value;
}

onMounted(() => {
  normalizePublishPanelSize();
  window.addEventListener("resize", normalizePublishPanelSize);
});

onBeforeUnmount(() => {
  stopResize();
  if (panelSizeTransitionTimer) {
    clearTimeout(panelSizeTransitionTimer);
  }
  window.removeEventListener("resize", normalizePublishPanelSize);
});
</script>

<style scoped lang="scss">
.main-content {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background-color: var(--card-bg);
}

.mobile-pane-tabs {
  display: none;
  flex-shrink: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 6px 12px;
  background-color: var(--app-bg-color);
  border-bottom: 1px solid var(--app-border-color);
}

.mobile-pane-tab {
  height: 28px;
  border-radius: var(--app-control-radius);
  border: 1px solid var(--app-border-color);
  background-color: var(--card-bg);
  color: var(--app-text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;

  &.active {
    background-color: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--primary-button-text);
  }
}

.workspace-panes {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: row;
  overflow: hidden;
}

.message-list {
  flex: 1;
  min-width: 320px;
  min-height: 0;
}

.panel-resizer {
  position: relative;
  width: 7px;
  margin: 0 -3px;
  flex-shrink: 0;
  cursor: col-resize;
  z-index: 4;
  background-color: transparent;

  &::before {
    content: "";
    position: absolute;
    left: 3px;
    top: 0;
    bottom: 0;
    width: 1px;
    background-color: var(--app-border-color);
    transition: background-color 150ms ease, width 150ms ease;
  }

  &:hover::before,
  &:focus-visible::before,
  .main-content.resizing &::before {
    width: 2px;
    left: 2.5px;
    background-color: var(--primary-color);
  }
}

.publish-panel {
  flex-shrink: 0;
  will-change: width;
}

.main-content.panel-size-transitioning .publish-panel {
  transition:
    width 160ms cubic-bezier(0.2, 0, 0, 1),
    min-width 160ms cubic-bezier(0.2, 0, 0, 1);
}

@media (max-width: 768px) {
  .mobile-pane-tabs {
    display: grid;
  }

  .message-list {
    min-width: 0;
  }

  .panel-resizer {
    display: none;
  }

  .publish-panel {
    display: none;
    width: 100% !important;
    min-width: 0 !important;
  }

  .main-content.is-mobile-publish {
    .message-list {
      display: none;
    }

    .publish-panel {
      display: block;
    }
  }
}
</style>
