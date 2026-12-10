<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  onUpdated,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
} from "vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { useI18n } from "vue-i18n";
import {
  ArrowDown,
  Bottom,
  Clock,
  Delete,
  Download,
  Refresh,
  Search,
  Top,
  WarningFilled,
} from "@element-plus/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import MessagePayload from "./MessagePayload.vue";
import MessageDetailDialog from "./MessageDetailDialog.vue";
import { buildMessageSearchRegex, highlightMessageText } from "@/utils/messageSearch";
import { exportMessagesToFile, type ExportFormat } from "@/utils/messageExport";
import {
  formatHistoryTimestamp,
  getFormatLabel,
  getMessageFormat,
  getPublishStatusTagType,
  historyToRealtimeMessage,
} from "@/utils/messageFormat";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";
import { useMessageStore } from "@/stores/message";
import { useAppStore } from "@/stores/app";
import { useSubscriptionStore } from "@/stores/subscription";
import type {
  MessageHistory,
  MessageHistoryCursor,
  MqttMessage,
  SearchMessageHistoryRequest,
} from "@/types/mqtt";

type DirectionFilter = "all" | "publish" | "receive";
type TimePreset = "all" | "1h" | "today" | "7d" | "30d" | "custom";

const HISTORY_PAGE_SIZE = 100;
const SEARCH_DEBOUNCE_MS = 250;

const { active } = defineProps<{
  active: boolean;
}>();

const { t } = useI18n();
const serverStore = useServerStore();
const mqttStore = useMqttStore();
const messageStore = useMessageStore();
const appStore = useAppStore();
const subscriptionStore = useSubscriptionStore();

const historyViewport = useTemplateRef<HTMLElement>("historyViewport");

const keyword = shallowRef("");
const matchCase = shallowRef(false);
const wholeWord = shallowRef(false);
const useRegex = shallowRef(false);
const selectedTopics = ref<string[]>([]);
const directionFilter = shallowRef<DirectionFilter>("all");
const timePreset = shallowRef<TimePreset>("all");
const customTimeRange = ref<[Date, Date] | null>(null);
const formatJsonPayload = shallowRef(false);

const historyItems = shallowRef<MessageHistory[]>([]);
const historyTopics = shallowRef<string[]>([]);
const loading = shallowRef(false);
const loadingMore = shallowRef(false);
const hasMore = shallowRef(false);
const truncated = shallowRef(false);
const totalCount = shallowRef<number | null>(null);
const nextCursor = shallowRef<MessageHistoryCursor | null>(null);
const errorMessage = shallowRef<string | null>(null);
const hasNewHistory = shallowRef(false);
const exporting = shallowRef(false);
const clearing = shallowRef(false);
const showDetailDialog = shallowRef(false);
const selectedMessage = shallowRef<MqttMessage | null>(null);

let requestGeneration = 0;
let layoutGeneration = 0;
let lastLoadedServerId: number | null = null;
let lastLoadedRevision = -1;
let suppressNextFilterSearch = false;
let resizeObserver: ResizeObserver | undefined;
let resizeFrame: number | null = null;
let viewportWidth: number | undefined;

const isPersistencePaused = computed(() => appStore.persistMessageHistory === false);
const serverId = computed(() => serverStore.activeServerId ?? null);
const trimmedKeyword = computed(() => keyword.value.trim());

const searchQuery = computed(() => ({
  keyword: trimmedKeyword.value,
  matchCase: matchCase.value,
  wholeWord: wholeWord.value,
  useRegex: useRegex.value,
}));

const highlightRegex = computed(() => buildMessageSearchRegex(searchQuery.value));
const isRegexInvalid = computed(() =>
  Boolean(trimmedKeyword.value && useRegex.value && !highlightRegex.value)
);

const hasActiveFilters = computed(() =>
  Boolean(
    trimmedKeyword.value ||
      selectedTopics.value.length > 0 ||
      directionFilter.value !== "all" ||
      timePreset.value !== "all" ||
      matchCase.value ||
      wholeWord.value ||
      useRegex.value
  )
);

const messages = computed(() => historyItems.value.map(historyToRealtimeMessage));

const countLabel = computed(() => {
  if (!serverId.value) return "";
  if (totalCount.value !== null && totalCount.value !== undefined) {
    return `${historyItems.value.length} / ${totalCount.value}`;
  }
  return `${historyItems.value.length}${hasMore.value ? "+" : ""}`;
});

const directionLabel = computed(() => {
  switch (directionFilter.value) {
    case "publish":
      return t("messages.direction.sent");
    case "receive":
      return t("messages.direction.received");
    default:
      return t("template.allCategories");
  }
});

const timePresetOptions = computed(() => [
  { value: "all" as const, label: t("messages.history.timeRange.all") },
  { value: "1h" as const, label: t("messages.history.timeRange.last1h") },
  { value: "today" as const, label: t("messages.history.timeRange.today") },
  { value: "7d" as const, label: t("messages.history.timeRange.last7d") },
  { value: "30d" as const, label: t("messages.history.timeRange.last30d") },
  { value: "custom" as const, label: t("messages.history.timeRange.custom") },
]);

const virtualizer = useVirtualizer<HTMLElement, HTMLElement>(
  computed(() => ({
    count: messages.value.length,
    getScrollElement: () => historyViewport.value ?? null,
    getItemKey: (index: number) => historyItems.value[index]?.id ?? index,
    estimateSize: () => 88,
    overscan: 6,
  }))
);

const virtualMessages = computed(() =>
  virtualizer.value.getVirtualItems().map((row) => ({
    row,
    msg: messages.value[row.index],
  }))
);

function measureRow(element: Element | ComponentPublicInstance | null) {
  virtualizer.value.measureElement(
    element instanceof HTMLElement ? element : null
  );
}

async function invalidateMeasurements() {
  const generation = ++layoutGeneration;
  virtualizer.value.measure();
  await nextTick();
  if (generation !== layoutGeneration) return;
}

function resetResults() {
  historyItems.value = [];
  hasMore.value = false;
  truncated.value = false;
  totalCount.value = null;
  nextCursor.value = null;
  errorMessage.value = null;
}

function resolveTimeBounds(): { start_time?: string; end_time?: string } {
  const now = new Date();
  switch (timePreset.value) {
    case "1h":
      return { start_time: new Date(now.getTime() - 60 * 60 * 1000).toISOString() };
    case "today": {
      const startOfDay = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
        0
      );
      return { start_time: startOfDay.toISOString() };
    }
    case "7d":
      return {
        start_time: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      };
    case "30d":
      return {
        start_time: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      };
    case "custom": {
      const range = customTimeRange.value;
      if (!range || range.length !== 2) return {};
      return {
        start_time: range[0].toISOString(),
        end_time: range[1].toISOString(),
      };
    }
    default:
      return {};
  }
}

function buildSearchRequest(
  currentServerId: number,
  cursor?: MessageHistoryCursor
): SearchMessageHistoryRequest {
  const timeBounds = resolveTimeBounds();
  return {
    server_id: currentServerId,
    keyword: trimmedKeyword.value || undefined,
    match_case: matchCase.value,
    whole_word: wholeWord.value,
    use_regex: useRegex.value,
    direction: directionFilter.value,
    topics: selectedTopics.value.length > 0 ? [...selectedTopics.value] : undefined,
    ...timeBounds,
    limit: HISTORY_PAGE_SIZE,
    cursor,
  };
}

async function loadTopics(currentServerId: number) {
  try {
    const topics = await messageStore.fetchHistoryTopics(currentServerId);
    if (serverId.value === currentServerId) {
      historyTopics.value = topics;
    }
  } catch (error) {
    console.warn("Failed to fetch history topics:", error);
  }
}

async function runSearch(append = false) {
  const currentServerId = serverId.value;
  if (!currentServerId) {
    resetResults();
    return;
  }

  if (isRegexInvalid.value) {
    requestGeneration++;
    loading.value = false;
    loadingMore.value = false;
    historyItems.value = [];
    hasMore.value = false;
    truncated.value = false;
    totalCount.value = 0;
    nextCursor.value = null;
    errorMessage.value = null;
    return;
  }

  const cursor = append ? nextCursor.value ?? undefined : undefined;
  if (append && !cursor) return;

  const generation = ++requestGeneration;
  const revision = mqttStore.getHistoryRevision?.(currentServerId) ?? 0;

  if (append) {
    loadingMore.value = true;
  } else {
    loading.value = true;
    errorMessage.value = null;
  }

  try {
    const response = await messageStore.searchMessageHistory(
      buildSearchRequest(currentServerId, cursor)
    );
    if (generation !== requestGeneration || serverId.value !== currentServerId) {
      return;
    }

    historyItems.value = append
      ? historyItems.value.concat(response.items)
      : response.items;
    hasMore.value = response.has_more;
    truncated.value = response.truncated;
    nextCursor.value = response.next_cursor ?? null;
    if (!append) {
      totalCount.value = response.total_count ?? null;
      lastLoadedServerId = currentServerId;
      lastLoadedRevision = revision;
      hasNewHistory.value = false;
      await nextTick();
      if (generation === requestGeneration) {
        virtualizer.value.scrollToOffset(0);
      }
    }
  } catch (error) {
    if (generation !== requestGeneration || serverId.value !== currentServerId) {
      return;
    }
    errorMessage.value = error instanceof Error ? error.message : String(error);
  } finally {
    if (generation === requestGeneration) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

async function refreshHistory() {
  const currentServerId = serverId.value;
  if (!currentServerId) return;
  await Promise.all([loadTopics(currentServerId), runSearch(false)]);
}

function triggerImmediateSearch() {
  if (!active || !serverId.value) return;
  void runSearch(false);
}

function handleLoadMore() {
  if (loading.value || loadingMore.value || !hasMore.value) return;
  void runSearch(true);
}

function resetFilters() {
  keyword.value = "";
  matchCase.value = false;
  wholeWord.value = false;
  useRegex.value = false;
  selectedTopics.value = [];
  directionFilter.value = "all";
  timePreset.value = "all";
  customTimeRange.value = null;
}

function handleDirectionCommand(command: string) {
  directionFilter.value = command as DirectionFilter;
}

async function handleExportCommand(command: string) {
  const currentServerId = serverId.value;
  if (!currentServerId) return;
  if (isRegexInvalid.value) {
    ElMessage.warning(t("messages.search.invalidRegex"));
    return;
  }

  exporting.value = true;
  try {
    const request = buildSearchRequest(currentServerId);
    const { limit: _limit, cursor: _cursor, ...filterRequest } = request;
    const matched = await messageStore.fetchAllMatchingHistory(filterRequest);
    const converted = matched.map(historyToRealtimeMessage);
    if (converted.length === 0) {
      ElMessage.warning(t("messages.exportEmpty"));
      return;
    }

    const result = await exportMessagesToFile(
      converted,
      command as ExportFormat,
      "mqtt-history"
    );
    if (!result) return;
    ElMessage.success(
      t("messages.exportSuccess", { count: result.count, path: result.path })
    );
  } catch (error) {
    ElMessage.error(`${t("errors.saveFailed")}: ${error}`);
  } finally {
    exporting.value = false;
  }
}

async function handleClearHistory() {
  const currentServerId = serverId.value;
  if (!currentServerId) return;

  try {
    await ElMessageBox.confirm(
      t("messages.history.clearConfirm"),
      t("messages.history.clearTitle"),
      {
        type: "warning",
        confirmButtonText: t("common.confirm"),
        cancelButtonText: t("common.cancel"),
      }
    );
    clearing.value = true;
    await messageStore.clearHistory(currentServerId);
    requestGeneration++;
    resetResults();
    historyTopics.value = [];
    if (selectedTopics.value.length > 0) {
      suppressNextFilterSearch = true;
      selectedTopics.value = [];
    }
    totalCount.value = 0;
    hasNewHistory.value = false;
    lastLoadedServerId = currentServerId;
    lastLoadedRevision = mqttStore.getHistoryRevision?.(currentServerId) ?? 0;
    ElMessage.success(t("success.deleted"));
  } catch (error) {
    if (error !== "cancel" && error !== "close") {
      ElMessage.error(`${t("errors.deleteFailed")}: ${error}`);
    }
  } finally {
    clearing.value = false;
  }
}

function showDetail(message: MqttMessage) {
  selectedMessage.value = message;
  showDetailDialog.value = true;
}

function getTopicColor(msg: MqttMessage): string | undefined {
  const currentServerId = serverId.value;
  if (!currentServerId || msg.direction !== "receive") return undefined;
  return subscriptionStore.getSubscriptionByTopic(currentServerId, msg.topic)
    ?.color;
}

function getPublishStatusLabel(msg: MqttMessage): string {
  return t(`messages.publishStatus.${msg.publish_status ?? "untracked"}`);
}

function highlightText(text: string): string {
  return highlightMessageText(text, highlightRegex.value);
}

watch(
  serverId,
  (nextServerId, prevServerId) => {
    if (nextServerId !== prevServerId) {
      requestGeneration++;
      selectedMessage.value = null;
      showDetailDialog.value = false;
      selectedTopics.value = [];
      historyTopics.value = [];
      resetResults();
      hasNewHistory.value = false;
      lastLoadedServerId = null;
      lastLoadedRevision = -1;
    }
  }
);

watch(
  [() => active, serverId],
  ([isActive, currentServerId]) => {
    if (!isActive || !currentServerId) return;
    const currentRevision = mqttStore.getHistoryRevision?.(currentServerId) ?? 0;
    if (
      lastLoadedServerId !== currentServerId ||
      lastLoadedRevision !== currentRevision
    ) {
      void refreshHistory();
    }
  },
  { immediate: true }
);

watch(
  () =>
    serverId.value ? (mqttStore.getHistoryRevision?.(serverId.value) ?? 0) : 0,
  (revision) => {
    const currentServerId = serverId.value;
    if (!active || !currentServerId) return;
    if (
      lastLoadedServerId === currentServerId &&
      revision !== lastLoadedRevision
    ) {
      hasNewHistory.value = true;
    }
  }
);

watch([keyword, matchCase, wholeWord, useRegex], (_next, _prev, onCleanup) => {
  if (!active || !serverId.value) return;
  const timer = setTimeout(() => {
    void runSearch(false);
  }, SEARCH_DEBOUNCE_MS);
  onCleanup(() => clearTimeout(timer));
});

watch(
  [selectedTopics, directionFilter, timePreset, customTimeRange],
  () => {
    if (suppressNextFilterSearch) {
      suppressNextFilterSearch = false;
      return;
    }
    if (!active || !serverId.value) return;
    if (timePreset.value === "custom" && !customTimeRange.value) return;
    void runSearch(false);
  },
  { deep: true }
);

watch(formatJsonPayload, () => void invalidateMeasurements(), {
  flush: "sync",
});

onMounted(() => {
  if (typeof ResizeObserver === "undefined") return;
  viewportWidth = historyViewport.value?.clientWidth;
  resizeObserver = new ResizeObserver(() => {
    const run = () => {
      resizeFrame = null;
      const viewport = historyViewport.value;
      if (
        !viewport ||
        (viewport.offsetWidth === 0 && viewport.offsetHeight === 0)
      ) {
        return;
      }
      const width = viewport.clientWidth;
      if (width !== viewportWidth) {
        viewportWidth = width;
        void invalidateMeasurements();
      }
    };
    if (typeof requestAnimationFrame === "function") {
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(run);
    } else {
      run();
    }
  });
  if (historyViewport.value) resizeObserver.observe(historyViewport.value);
});

onUpdated(() => {
  virtualizer.value._willUpdate();
});

onUnmounted(() => {
  requestGeneration++;
  layoutGeneration++;
  if (resizeFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = null;
  }
  resizeObserver?.disconnect();
});

defineExpose({
  keyword,
  matchCase,
  wholeWord,
  useRegex,
  selectedTopics,
  directionFilter,
  timePreset,
  customTimeRange,
  historyItems,
  historyTopics,
  hasMore,
  truncated,
  totalCount,
  hasNewHistory,
  loading,
  loadingMore,
  errorMessage,
  isRegexInvalid,
  refreshHistory,
  handleLoadMore,
  handleExportCommand,
  handleClearHistory,
  resetFilters,
  showDetail,
});
</script>

<template>
  <div class="message-history-panel">
    <div class="panel-header">
      <div class="panel-title-group">
        <slot name="mode-switch">
          <span class="panel-title">
            <el-icon aria-hidden="true"><Clock /></el-icon>
            <span>{{ $t("messages.tabs.history") }}</span>
          </span>
        </slot>
        <span v-if="countLabel" class="message-count tabular-nums">
          {{ countLabel }}
        </span>
      </div>

      <div class="header-actions">
        <el-tooltip
          :content="
            hasNewHistory
              ? $t('messages.history.newMessagesAvailable')
              : $t('messages.history.refresh')
          "
          placement="top"
        >
          <el-button
            size="small"
            class="toolbar-icon-action history-refresh-button"
            :class="{ 'has-new': hasNewHistory }"
            :icon="Refresh"
            :loading="loading && historyItems.length === 0"
            :disabled="!serverId"
            :aria-label="$t('messages.history.refresh')"
            @click="refreshHistory"
          />
        </el-tooltip>

        <el-tooltip :content="$t('messages.formatJson')" placement="top">
          <el-button
            size="small"
            class="toolbar-button format-json-button"
            :class="{ 'is-active': formatJsonPayload }"
            :aria-pressed="formatJsonPayload"
            :aria-label="$t('messages.formatJson')"
            @click="formatJsonPayload = !formatJsonPayload"
          >
            JSON
          </el-button>
        </el-tooltip>

        <el-dropdown trigger="click" @command="handleExportCommand">
          <el-button
            size="small"
            class="toolbar-icon-action"
            :icon="Download"
            :loading="exporting"
            :disabled="!serverId"
            :aria-label="$t('messages.export')"
            :title="$t('messages.export')"
          />
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="json">JSON</el-dropdown-item>
              <el-dropdown-item command="csv">CSV</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>

        <el-tooltip :content="$t('messages.history.clear')" placement="top">
          <el-button
            size="small"
            class="toolbar-icon-action history-clear-button"
            :icon="Delete"
            :loading="clearing"
            :disabled="!serverId"
            :aria-label="$t('messages.history.clear')"
            @click="handleClearHistory"
          />
        </el-tooltip>
      </div>
    </div>

    <div class="history-filter-bar">
      <div
        class="history-search-wrap"
        :class="{ 'is-invalid-regex': isRegexInvalid }"
      >
        <el-input
          v-model="keyword"
          size="small"
          class="history-search-input"
          spellcheck="false"
          :placeholder="$t('messages.history.searchPlaceholder')"
          :aria-label="$t('messages.history.searchPlaceholder')"
          :prefix-icon="Search"
          clearable
          :title="isRegexInvalid ? t('messages.search.invalidRegex') : ''"
          @keydown.enter="triggerImmediateSearch"
        />
      </div>

      <el-popover placement="bottom" trigger="click" :width="210">
        <template #reference>
          <el-button
            size="small"
            class="toolbar-button search-options-button"
            :class="{ 'is-active': matchCase || wholeWord || useRegex }"
            :aria-label="$t('messages.search.options')"
            :title="$t('messages.search.options')"
          >
            .*
          </el-button>
        </template>
        <div class="search-options">
          <el-checkbox v-model="matchCase">
            {{ t("messages.search.matchCase") }}
          </el-checkbox>
          <el-checkbox v-model="wholeWord">
            {{ t("messages.search.wholeWord") }}
          </el-checkbox>
          <el-checkbox v-model="useRegex">
            {{ t("messages.search.useRegex") }}
          </el-checkbox>
        </div>
      </el-popover>

      <el-select
        v-model="selectedTopics"
        size="small"
        :placeholder="$t('publish.topic')"
        :aria-label="$t('publish.topic')"
        multiple
        filterable
        clearable
        collapse-tags
        collapse-tags-tooltip
        class="history-topic-filter"
      >
        <el-option
          v-for="topic in historyTopics"
          :key="topic"
          :label="topic"
          :value="topic"
        />
      </el-select>

      <el-dropdown trigger="click" @command="handleDirectionCommand">
        <el-button
          size="small"
          class="toolbar-button direction-filter-button"
          :class="{ 'is-active': directionFilter !== 'all' }"
        >
          {{ directionLabel }}
          <el-icon class="el-icon--right" aria-hidden="true">
            <ArrowDown />
          </el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="all">
              {{ $t("template.allCategories") }}
            </el-dropdown-item>
            <el-dropdown-item command="publish">
              {{ $t("messages.direction.sent") }}
            </el-dropdown-item>
            <el-dropdown-item command="receive">
              {{ $t("messages.direction.received") }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-select
        v-model="timePreset"
        size="small"
        class="history-time-select"
        :aria-label="$t('messages.history.timeRange.label')"
      >
        <el-option
          v-for="option in timePresetOptions"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </el-select>

      <el-date-picker
        v-if="timePreset === 'custom'"
        v-model="customTimeRange"
        type="datetimerange"
        size="small"
        class="history-date-picker"
        :start-placeholder="$t('messages.history.timeRange.startPlaceholder')"
        :end-placeholder="$t('messages.history.timeRange.endPlaceholder')"
        range-separator="-"
      />

      <el-button
        v-if="hasActiveFilters"
        size="small"
        text
        class="reset-filters-button"
        @click="resetFilters"
      >
        {{ $t("messages.history.resetFilters") }}
      </el-button>
    </div>

    <div
      v-if="isPersistencePaused"
      class="persistence-paused-banner"
      role="status"
    >
      <span>{{ $t("messages.history.persistencePaused") }}</span>
    </div>

    <div
      v-if="hasNewHistory"
      class="new-history-banner"
      role="status"
    >
      <span>{{ $t("messages.history.newMessagesAvailable") }}</span>
      <el-button size="small" link type="primary" @click="refreshHistory">
        {{ $t("messages.history.refresh") }}
      </el-button>
    </div>

    <div
      v-if="errorMessage"
      class="history-error-banner"
      role="alert"
    >
      <el-icon aria-hidden="true"><WarningFilled /></el-icon>
      <span>{{ errorMessage }}</span>
    </div>

    <div ref="historyViewport" class="message-scroll-wrapper">
      <div
        v-if="loading && historyItems.length === 0"
        class="empty-state"
      >
        <span class="loading-text">{{ $t("messages.loadingHistory") }}</span>
      </div>

      <div v-else-if="messages.length === 0" class="empty-state">
        <div v-if="!serverId" class="onboarding-card">
          <h2 class="onboarding-card__title">
            {{ $t("onboarding.selectServerTitle") }}
          </h2>
          <p class="onboarding-card__desc">
            {{ $t("onboarding.selectServerDesc") }}
          </p>
        </div>
        <el-empty
          v-else
          :description="
            hasActiveFilters
              ? $t('messages.history.noMatchingHistory')
              : $t('messages.history.emptyHistory')
          "
          :image-size="56"
        />
      </div>

      <template v-else>
        <div
          class="message-items"
          :style="{ height: `${virtualizer.getTotalSize()}px` }"
        >
          <div
            v-for="{ row, msg } in virtualMessages"
            :key="String(row.key)"
            :ref="measureRow"
            :data-index="row.index"
            :data-message-key="row.key"
            class="message-row"
            :style="{ transform: `translateY(${row.start}px)` }"
          >
            <div
              class="message-item"
              :class="[
                msg.direction,
                { 'has-error': Boolean(msg.publish_error) },
              ]"
              role="button"
              tabindex="0"
              @click="showDetail(msg)"
              @keydown.enter.prevent="showDetail(msg)"
              @keydown.space.prevent="showDetail(msg)"
            >
              <span
                class="timeline-node"
                :class="[
                  msg.direction,
                  { 'has-error': Boolean(msg.publish_error) },
                ]"
                aria-hidden="true"
              />
              <div class="message-header">
                <span class="msg-time msg-time--full tabular-nums">
                  {{ formatHistoryTimestamp(msg.timestamp) }}
                </span>
                <span
                  class="msg-direction"
                  :class="[
                    msg.direction,
                    { 'has-error': Boolean(msg.publish_error) },
                  ]"
                >
                  <el-icon v-if="msg.direction === 'publish'" aria-hidden="true">
                    <Top />
                  </el-icon>
                  <el-icon v-else aria-hidden="true"><Bottom /></el-icon>
                  {{ msg.direction === "publish" ? "PUB" : "RCV" }}
                </span>
                <span
                  class="msg-topic text-ellipsis"
                  :style="
                    getTopicColor(msg) ? { color: getTopicColor(msg) } : {}
                  "
                >
                  <span
                    v-if="getTopicColor(msg)"
                    class="topic-color-dot"
                    :style="{ backgroundColor: getTopicColor(msg) }"
                    aria-hidden="true"
                  />
                  <span class="topic-text" v-html="highlightText(msg.topic)" />
                </span>
                <div class="msg-meta tabular-nums">
                  <span
                    v-if="msg.direction === 'publish'"
                    class="meta-status"
                    :class="`is-${getPublishStatusTagType(msg)}`"
                  >
                    {{ getPublishStatusLabel(msg) }}
                  </span>
                  <span class="meta-token">
                    {{ getFormatLabel(getMessageFormat(msg)) }}
                  </span>
                  <span class="meta-token">Q{{ msg.qos }}</span>
                  <span v-if="msg.retain" class="meta-token meta-token--retain">
                    R
                  </span>
                </div>
              </div>
              <div v-if="msg.publish_error" class="message-error publish-error">
                <el-icon aria-hidden="true"><WarningFilled /></el-icon>
                <span>{{ msg.publish_error }}</span>
              </div>
              <div
                class="message-body"
                :class="{
                  'message-body--expanded':
                    formatJsonPayload && getMessageFormat(msg) === 'json',
                }"
              >
                <MessagePayload
                  :payload="msg.payload"
                  :preview="true"
                  :payload-type="msg.payload_type"
                  :format-json="formatJsonPayload"
                  :highlight-keyword="searchQuery.keyword"
                  :search-match-case="searchQuery.matchCase"
                  :search-whole-word="searchQuery.wholeWord"
                  :search-use-regex="searchQuery.useRegex"
                />
              </div>
            </div>
          </div>
        </div>

        <div v-if="hasMore" class="load-more-row">
          <span v-if="truncated" class="truncated-hint">
            {{ $t("messages.history.truncatedHint") }}
          </span>
          <el-button
            size="small"
            text
            :loading="loadingMore"
            :disabled="loading || loadingMore"
            @click="handleLoadMore"
          >
            {{ $t("messages.loadMore") }}
          </el-button>
        </div>
      </template>
    </div>

    <MessageDetailDialog
      v-model:visible="showDetailDialog"
      :message="selectedMessage"
      :highlight-query="searchQuery"
    />
  </div>
</template>

<style scoped lang="scss">
.message-history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background-color: var(--card-bg);
  container-type: inline-size;
}

.panel-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  row-gap: 6px;
  column-gap: 10px;
  min-height: var(--panel-header-height);
  padding: 6px 14px;
  background-color: var(--app-bg-color);
  border-bottom: 1px solid var(--app-border-color);
  flex-shrink: 0;
}

.panel-title-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex-shrink: 0;
  max-width: 100%;
}

.panel-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-base);
  font-weight: 700;
  color: var(--app-text-color);
  white-space: nowrap;

  .el-icon {
    color: var(--primary-color);
  }
}

.message-count {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  color: var(--app-text-secondary);
  padding: 1px 6px;
  border-radius: var(--app-badge-radius);
  background-color: var(--surface-subtle);
  border: 1px solid var(--app-border-color);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.toolbar-button,
.toolbar-icon-action {
  margin-left: 0 !important;
  color: var(--app-text-secondary);

  &.is-active {
    border-color: var(--primary-color);
    color: var(--primary-color);
    background-color: var(--primary-light);
    font-weight: 600;
  }
}

.history-refresh-button.has-new {
  position: relative;
  border-color: var(--primary-color);
  color: var(--primary-color);
  background-color: var(--primary-light);
}

.history-clear-button:hover:not(:disabled) {
  color: var(--status-error);
  border-color: var(--status-error-border);
  background-color: var(--status-error-bg);
}

.format-json-button {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  padding: 0 9px;
}

.history-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background-color: var(--app-bg-color);
  border-bottom: 1px solid var(--app-border-subtle);
  flex-shrink: 0;
}

.history-search-wrap {
  flex: 1 1 180px;
  min-width: 140px;
  max-width: 280px;
  border-radius: var(--app-control-radius);

  &.is-invalid-regex :deep(.el-input__wrapper) {
    box-shadow:
      0 0 0 1px var(--status-error) inset,
      0 0 0 2px var(--status-error-bg) !important;
  }
}

.history-search-input {
  width: 100%;
}

.search-options-button {
  min-width: 34px;
  padding: 0 8px;
  font-family: var(--app-font-mono);
}

.search-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.history-topic-filter {
  flex: 0 1 160px;
  min-width: 110px;
}

.direction-filter-button {
  padding: 0 10px;
}

.history-time-select {
  width: 120px;
  flex-shrink: 0;
}

.history-date-picker {
  max-width: 320px;
}

.reset-filters-button {
  margin-left: auto;
  color: var(--app-text-secondary);
}

.persistence-paused-banner {
  display: flex;
  align-items: center;
  padding: 5px 14px;
  background-color: var(--status-connecting-bg);
  border-bottom: 1px solid var(--status-connecting-border);
  font-size: var(--font-size-sm);
  color: var(--status-connecting);
  flex-shrink: 0;
}

.new-history-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 14px;
  background-color: var(--primary-light);
  border-bottom: 1px solid var(--app-border-subtle);
  font-size: var(--font-size-sm);
  color: var(--primary-color);
  flex-shrink: 0;
}

.history-error-banner {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background-color: var(--status-error-bg);
  border-bottom: 1px solid var(--status-error-border);
  font-size: var(--font-size-sm);
  color: var(--status-error);
  flex-shrink: 0;
}

.message-scroll-wrapper {
  flex: 1;
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overflow-anchor: none;
  background-color: var(--card-bg);
}

.message-items {
  position: relative;
  flex-shrink: 0;

  &::before {
    content: "";
    position: absolute;
    left: 20px;
    top: 0;
    bottom: 0;
    width: 2px;
    background-color: var(--timeline-rail);
    pointer-events: none;
  }
}

.message-row {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  box-sizing: border-box;
}

.message-item {
  position: relative;
  padding: 9px 16px 9px 36px;
  border-bottom: 1px solid var(--app-border-subtle);
  background-color: var(--card-bg);
  cursor: pointer;
  transition: background-color 140ms ease;

  &:hover {
    background-color: var(--surface-subtle);
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--primary-color);
  }

  &.publish {
    background-color: color-mix(in srgb, var(--msg-publish) 3%, var(--card-bg));

    &:hover {
      background-color: color-mix(in srgb, var(--msg-publish) 7%, var(--card-bg));
    }
  }

  &.has-error {
    background-color: color-mix(in srgb, var(--status-error) 5%, var(--card-bg));
  }
}

.timeline-node {
  position: absolute;
  left: 16px;
  top: 14px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid var(--card-bg);
  background-color: var(--status-disconnected);
  z-index: 1;

  &.receive {
    background-color: var(--msg-receive);
  }

  &.publish {
    background-color: var(--msg-publish);
  }

  &.has-error {
    background-color: var(--status-error);
  }
}

.message-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  min-width: 0;
}

.msg-time {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--app-text-secondary);
  flex-shrink: 0;
}

.msg-time--full {
  min-width: 152px;
}

.msg-direction {
  flex-shrink: 0;

  .el-icon {
    font-size: 10px;
  }

  &.has-error {
    background-color: var(--status-error-bg);
    color: var(--status-error);
  }
}

.msg-topic {
  flex: 1;
  font-size: var(--font-size-sm);
  font-family: var(--app-font-mono);
  font-weight: 600;
  color: var(--app-text-color);
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}

.topic-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(mark.search-highlight) {
  background: rgba(250, 204, 21, 0.38);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.topic-color-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.msg-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  color: var(--app-text-secondary);
}

.meta-token {
  padding: 1px 5px;
  border-radius: 3px;
  background-color: var(--surface-subtle);
  color: var(--app-text-secondary);
  font-weight: 600;

  &--retain {
    background-color: var(--status-connecting-bg);
    color: var(--status-connecting);
  }
}

.meta-status {
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 600;

  &.is-success {
    background-color: var(--status-connected-bg);
    color: var(--status-connected);
  }

  &.is-warning {
    background-color: var(--status-connecting-bg);
    color: var(--status-connecting);
  }

  &.is-danger {
    background-color: var(--status-error-bg);
    color: var(--status-error);
  }

  &.is-info {
    background-color: var(--surface-subtle);
    color: var(--app-text-secondary);
  }
}

.message-body {
  margin-top: 3px;
  max-height: 44px;
  overflow: hidden;
}

.message-body--expanded {
  max-height: none;
  overflow: visible;
}

.message-error {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  margin-top: 4px;
  margin-bottom: 4px;
  background-color: var(--status-error-bg);
  border-radius: var(--app-badge-radius);
  font-size: var(--font-size-sm);
  color: var(--status-error);

  .el-icon {
    flex-shrink: 0;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.load-more-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--app-border-subtle);
  flex-shrink: 0;
}

.truncated-hint {
  font-size: var(--font-size-xs);
  color: var(--app-text-muted);
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 24px;
}

.loading-text {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
}

.onboarding-card {
  width: min(380px, 100%);
  padding: 24px;
  border-radius: 8px;
  background-color: var(--app-bg-color);
  border: 1px solid var(--app-border-color);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
}

.onboarding-card__title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--app-text-color);
  text-wrap: balance;
}

.onboarding-card__desc {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  line-height: 1.5;
}

@container (max-width: 560px) {
  .history-search-wrap,
  .history-topic-filter {
    flex: 1 1 140px;
    max-width: none;
  }
}
</style>
