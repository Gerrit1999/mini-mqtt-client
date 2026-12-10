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
  ChatDotRound,
  Connection,
  Delete,
  Download,
  Plus,
  Search,
  Top,
  WarningFilled,
} from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import MessagePayload from "./MessagePayload.vue";
import MessageDetailDialog from "./MessageDetailDialog.vue";
import { useMessageSearch } from "@/composables/useMessageSearch";
import { createMessageIdentity } from "@/utils/messageIdentity";
import { buildMessageSearchRegex, highlightMessageText } from "@/utils/messageSearch";
import { exportMessagesToFile, type ExportFormat } from "@/utils/messageExport";
import {
  formatMessageTime,
  getFormatLabel,
  getMessageFormat,
  getPublishStatusTagType,
} from "@/utils/messageFormat";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";
import { useAppStore } from "@/stores/app";
import { useSubscriptionStore } from "@/stores/subscription";
import type { MqttMessage } from "@/types/mqtt";

type DirectionFilter = "all" | "publish" | "receive";

const { t } = useI18n();

const emit = defineEmits<{
  addServer: [];
  addSubscription: [];
}>();

const serverStore = useServerStore();
const mqttStore = useMqttStore();
const appStore = useAppStore();
const subscriptionStore = useSubscriptionStore();
const messageIdentity = createMessageIdentity();

const listViewport = useTemplateRef<HTMLElement>("listViewport");
const quickConnecting = shallowRef(false);
const searchKeyword = shallowRef("");
const searchMatchCase = shallowRef(false);
const searchWholeWord = shallowRef(false);
const searchUseRegex = shallowRef(false);
const directionFilter = shallowRef<DirectionFilter>("all");
const selectedTopics = ref<string[]>([]);
const formatJsonPayload = shallowRef(false);
const showDetailDialog = shallowRef(false);
const selectedMessage = shallowRef<MqttMessage | null>(null);

let layoutGeneration = 0;
let scrollIntentGeneration = 0;
let resizeObserver: ResizeObserver | undefined;
let resizeFrame: number | null = null;
let viewportWidth: number | undefined;
let viewportAnchor: string | undefined;

const hasActiveServer = computed(() => Boolean(serverStore.activeServerId));
const hasServers = computed(
  () => Array.isArray(serverStore.servers) && serverStore.servers.length > 0
);
const isActiveConnected = computed(() => {
  const id = serverStore.activeServerId;
  if (!id || typeof mqttStore.getConnectionStatus !== "function") return false;
  return mqttStore.getConnectionStatus(id) === "connected";
});
const canQuickConnect = computed(() => typeof mqttStore.connect === "function");

const receivedCount = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return 0;
  return mqttStore.getReceivedCount(serverId);
});

// 纯内存实时消息流（最新消息在前）
const messages = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return [];
  return [...mqttStore.getServerMessages(serverId)].reverse();
});

// 从当前实时消息中提取唯一 Topic 并排序
const topics = computed(() => {
  const uniqueTopics = new Set<string>();
  for (const msg of messages.value) {
    if (msg.topic) {
      uniqueTopics.add(msg.topic);
    }
  }
  return Array.from(uniqueTopics).sort();
});

const selectedTopicSet = computed(() => new Set(selectedTopics.value));
const searchQuery = computed(() => ({
  keyword: searchKeyword.value.trim(),
  matchCase: searchMatchCase.value,
  wholeWord: searchWholeWord.value,
  useRegex: searchUseRegex.value,
}));
const isRegexInvalid = computed(() => {
  const query = searchQuery.value;
  return Boolean(query.keyword && query.useRegex && !buildMessageSearchRegex(query));
});

function filterByTopicAndDirection(source: MqttMessage[]): MqttMessage[] {
  const direction = directionFilter.value;
  const topicSet = selectedTopicSet.value;
  if (direction === "all" && !topicSet.size) return source;

  return source.filter(
    (message) =>
      (direction === "all" || message.direction === direction) &&
      (!topicSet.size || topicSet.has(message.topic))
  );
}

const { appliedQuery, matchingMessages } = useMessageSearch(
  messages,
  searchQuery,
  computed(() => serverStore.activeServerId)
);
const filteredMessages = computed(() =>
  filterByTopicAndDirection(matchingMessages.value)
);
const highlightRegex = computed(() => buildMessageSearchRegex(appliedQuery.value));

function getMessageKey(msg: MqttMessage): string {
  return messageIdentity.key(msg);
}

const virtualizer = useVirtualizer<HTMLElement, HTMLElement>(
  computed(() => {
    const keys = filteredMessages.value.map(getMessageKey);
    return {
      count: keys.length,
      getScrollElement: () => listViewport.value ?? null,
      getItemKey: (index: number) => keys[index],
      estimateSize: () => 88,
      overscan: 6,
    };
  })
);

const virtualMessages = computed(() =>
  virtualizer.value.getVirtualItems().map((row) => ({
    row,
    msg: filteredMessages.value[row.index],
  }))
);

const filterLabel = computed(() => {
  switch (directionFilter.value) {
    case "all":
      return t("template.allCategories");
    case "publish":
      return t("messages.direction.sent");
    case "receive":
      return t("messages.direction.received");
    default:
      return t("template.allCategories");
  }
});

const timeFormatter = computed(
  () =>
    new Intl.DateTimeFormat(appStore.getDateLocale(), {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
);

function measureRow(element: Element | ComponentPublicInstance | null) {
  virtualizer.value.measureElement(
    element instanceof HTMLElement ? element : null
  );
}

function getCurrentScrollOffset(): number {
  return listViewport.value?.scrollTop ?? virtualizer.value.scrollOffset ?? 0;
}

function cancelPendingReflow() {
  scrollIntentGeneration++;
}

function handleScrollKey(event: KeyboardEvent) {
  if (
    ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(
      event.key
    )
  ) {
    cancelPendingReflow();
  }
}

async function invalidateMeasurements(previousKey?: string) {
  const generation = ++layoutGeneration;
  const intent = scrollIntentGeneration;
  const instance = virtualizer.value;
  const currentOffset = getCurrentScrollOffset();
  const isAtTop = currentOffset <= 1;
  const anchor = isAtTop
    ? undefined
    : instance.getVirtualItemForOffset(currentOffset);
  instance.measure();
  if (isAtTop) return;

  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (
    generation !== layoutGeneration ||
    intent !== scrollIntentGeneration ||
    getCurrentScrollOffset() <= 1
  ) {
    return;
  }
  const anchorKey = previousKey ?? (anchor ? String(anchor.key) : undefined);
  if (anchorKey) {
    const index = filteredMessages.value.findIndex(
      (msg) => getMessageKey(msg) === anchorKey
    );
    if (index >= 0) {
      instance.scrollToIndex(index, { align: "start" });
    }
  }
}

onMounted(() => {
  virtualizer.value.shouldAdjustScrollPositionOnItemSizeChange = (
    item,
    _delta,
    instance
  ) => {
    const offset = getCurrentScrollOffset();
    if (offset <= 1) return false;
    return (
      item.start < offset + instance.scrollAdjustments &&
      instance.scrollDirection !== "backward"
    );
  };

  if (typeof ResizeObserver === "undefined") return;
  viewportWidth = listViewport.value?.clientWidth;
  resizeObserver = new ResizeObserver(() => {
    const run = () => {
      resizeFrame = null;
      const viewport = listViewport.value;
      // Ignore hidden tab transitions (v-show="false" sets offsetWidth/offsetHeight to 0).
      if (
        !viewport ||
        (viewport.offsetWidth === 0 && viewport.offsetHeight === 0)
      ) {
        return;
      }
      const width = viewport.clientWidth;
      if (width !== viewportWidth) {
        viewportWidth = width;
        invalidateMeasurements(viewportAnchor);
      }
    };
    if (typeof requestAnimationFrame === "function") {
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(run);
    } else {
      run();
    }
  });
  if (listViewport.value) resizeObserver.observe(listViewport.value);
});

onUpdated(() => {
  virtualizer.value._willUpdate();
  const viewport = listViewport.value;
  if (!viewport || viewport.clientWidth !== viewportWidth) {
    return;
  }
  const offset = getCurrentScrollOffset();
  if (offset <= 1) {
    viewportAnchor = undefined;
    return;
  }
  const row = virtualizer.value.getVirtualItemForOffset(offset + 1);
  viewportAnchor = row ? String(row.key) : undefined;
});

onUnmounted(() => {
  layoutGeneration++;
  if (resizeFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = null;
  }
  resizeObserver?.disconnect();
});

watch(formatJsonPayload, () => invalidateMeasurements(), { flush: "sync" });
watch(
  searchQuery,
  () => {
    layoutGeneration++;
  },
  { flush: "sync" }
);
watch(
  [appliedQuery, directionFilter, selectedTopics],
  async () => {
    const generation = ++layoutGeneration;
    viewportAnchor = undefined;
    await nextTick();
    if (generation !== layoutGeneration) return;
    virtualizer.value.scrollToOffset(0);
  },
  { deep: true }
);
watch(
  () => serverStore.activeServerId,
  async () => {
    const generation = ++layoutGeneration;
    viewportAnchor = undefined;
    selectedMessage.value = null;
    showDetailDialog.value = false;
    await nextTick();
    if (generation === layoutGeneration) {
      virtualizer.value.scrollToOffset(0);
    }
  },
  { immediate: true }
);

async function handleQuickConnect() {
  const id = serverStore.activeServerId;
  if (!id || typeof mqttStore.connect !== "function") return;
  quickConnecting.value = true;
  try {
    await mqttStore.connect(id);
  } catch (e) {
    ElMessage.error(`${t("errors.connectFailed")}: ${e}`);
  } finally {
    quickConnecting.value = false;
  }
}

function getTopicColor(msg: MqttMessage): string | undefined {
  const serverId = serverStore.activeServerId;
  if (!serverId) return undefined;
  if (msg.direction !== "receive") return undefined;

  const subscription = subscriptionStore.getSubscriptionByTopic(
    serverId,
    msg.topic
  );
  return subscription?.color;
}

function getPublishStatusLabel(msg: MqttMessage): string {
  return t(`messages.publishStatus.${msg.publish_status ?? "untracked"}`);
}

function highlightText(text: string): string {
  return highlightMessageText(text, highlightRegex.value);
}

function formatTime(timestamp?: string): string {
  return formatMessageTime(timestamp, timeFormatter.value);
}

function handleFilterCommand(command: string) {
  directionFilter.value = command as DirectionFilter;
}

function handleClear() {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  const hadMessages = messages.value.length > 0 || receivedCount.value > 0;
  layoutGeneration++;
  viewportAnchor = undefined;
  mqttStore.clearMessages(serverId);
  if (listViewport.value) {
    listViewport.value.scrollTop = 0;
  }
  virtualizer.value.scrollToOffset(0);
  if (hadMessages) {
    ElMessage.success(t("messages.clearedLive"));
  }
}

function showDetail(message: MqttMessage) {
  selectedMessage.value = message;
  showDetailDialog.value = true;
}

async function handleExportCommand(command: string): Promise<void> {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  const format = command as ExportFormat;
  if (filteredMessages.value.length === 0) {
    ElMessage.warning(t("messages.exportEmpty"));
    return;
  }

  try {
    const result = await exportMessagesToFile(
      filteredMessages.value,
      format,
      "mqtt-live-messages"
    );
    if (!result) return;
    ElMessage.success(
      t("messages.exportSuccess", { count: result.count, path: result.path })
    );
  } catch (error) {
    ElMessage.error(`${t("errors.saveFailed")}: ${error}`);
  }
}
</script>

<template>
  <div class="message-list">
    <div class="panel-header">
      <div class="panel-title-group">
        <slot name="mode-switch">
          <span class="panel-title">
            <el-icon aria-hidden="true"><ChatDotRound /></el-icon>
            <span>{{ $t("messages.title") }}</span>
          </span>
        </slot>
        <span
          v-if="messages.length > 0 || receivedCount > 0"
          class="message-count tabular-nums"
          :title="$t('messages.countSummary')"
        >
          {{ messages.length }} / {{ receivedCount }}
        </span>
      </div>

      <div class="header-actions">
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
          class="topic-filter"
        >
          <el-option
            v-for="topic in topics"
            :key="topic"
            v-memo="[topic]"
            :label="topic"
            :value="topic"
          />
        </el-select>

        <div
          class="message-search-wrap"
          :class="{ 'is-invalid-regex': isRegexInvalid }"
        >
          <el-input
            v-model="searchKeyword"
            size="small"
            class="message-search"
            spellcheck="false"
            :placeholder="$t('messages.search.placeholder')"
            :aria-label="$t('messages.search.placeholder')"
            :prefix-icon="Search"
            clearable
            :title="isRegexInvalid ? t('messages.search.invalidRegex') : ''"
          />
        </div>

        <el-popover placement="bottom" trigger="click" :width="210">
          <template #reference>
            <el-button
              size="small"
              class="toolbar-button search-options-button"
              :class="{
                'is-active':
                  searchMatchCase || searchWholeWord || searchUseRegex,
              }"
              :aria-label="$t('messages.search.options')"
              :title="$t('messages.search.options')"
            >
              .*
            </el-button>
          </template>
          <div class="search-options">
            <el-checkbox v-model="searchMatchCase">
              {{ t("messages.search.matchCase") }}
            </el-checkbox>
            <el-checkbox v-model="searchWholeWord">
              {{ t("messages.search.wholeWord") }}
            </el-checkbox>
            <el-checkbox v-model="searchUseRegex">
              {{ t("messages.search.useRegex") }}
            </el-checkbox>
          </div>
        </el-popover>

        <el-dropdown trigger="click" @command="handleFilterCommand">
          <el-button
            size="small"
            class="toolbar-button direction-filter-button"
            :class="{ 'is-active': directionFilter !== 'all' }"
          >
            {{ filterLabel }}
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

        <span class="toolbar-sep" aria-hidden="true" />

        <div class="toolbar-actions">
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

          <el-tooltip :content="$t('messages.clearLive')" placement="top">
            <el-button
              size="small"
              class="toolbar-icon-action"
              :icon="Delete"
              :aria-label="$t('messages.clearLive')"
              @click="handleClear"
            />
          </el-tooltip>
        </div>
      </div>
    </div>

    <div
      ref="listViewport"
      class="message-scroll-wrapper"
      @wheel.passive="cancelPendingReflow"
      @touchmove.passive="cancelPendingReflow"
      @pointerdown.self="cancelPendingReflow"
      @keydown="handleScrollKey"
    >
      <!-- 引导式空状态 -->
      <div v-if="filteredMessages.length === 0" class="empty-state">
        <div v-if="!hasActiveServer && hasServers" class="onboarding-card">
          <h2 class="onboarding-card__title">
            {{ $t("onboarding.selectServerTitle") }}
          </h2>
          <p class="onboarding-card__desc">
            {{ $t("onboarding.selectServerDesc") }}
          </p>
        </div>

        <div v-else-if="!hasActiveServer" class="onboarding-guide">
          <div class="onboarding-guide__head">
            <h2 class="onboarding-guide__title">
              {{ $t("onboarding.welcomeTitle") }}
            </h2>
            <p class="onboarding-guide__desc">
              {{ $t("onboarding.welcomeDesc") }}
            </p>
          </div>
          <ol class="onboarding-steps">
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">1</span>
              <div class="onboarding-step__body">
                <strong>{{ $t("onboarding.step1Title") }}</strong>
                <span>{{ $t("onboarding.step1Desc") }}</span>
              </div>
            </li>
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">2</span>
              <div class="onboarding-step__body">
                <strong>{{ $t("onboarding.step2Title") }}</strong>
                <span>{{ $t("onboarding.step2Desc") }}</span>
              </div>
            </li>
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">3</span>
              <div class="onboarding-step__body">
                <strong>{{ $t("onboarding.step3Title") }}</strong>
                <span>{{ $t("onboarding.step3Desc") }}</span>
              </div>
            </li>
          </ol>
          <el-button type="primary" :icon="Plus" @click="emit('addServer')">
            {{ $t("sidebar.addConnection") }}
          </el-button>
        </div>

        <div
          v-else-if="
            messages.length === 0 && !isActiveConnected && canQuickConnect
          "
          class="onboarding-card"
        >
          <h3 class="onboarding-card__title">
            {{ $t("onboarding.disconnectedTitle") }}
          </h3>
          <p class="onboarding-card__desc">
            {{ $t("onboarding.disconnectedDesc") }}
          </p>
          <el-button
            type="primary"
            :icon="Connection"
            :loading="quickConnecting"
            @click="handleQuickConnect"
          >
            {{ $t("onboarding.quickConnect") }}
          </el-button>
        </div>

        <div
          v-else-if="messages.length === 0 && isActiveConnected"
          class="onboarding-card"
        >
          <h3 class="onboarding-card__title">
            {{ $t("onboarding.connectedEmptyTitle") }}
          </h3>
          <p class="onboarding-card__desc">
            {{ $t("onboarding.connectedEmptyDesc") }}
          </p>
          <el-button
            type="primary"
            plain
            :icon="Plus"
            @click="emit('addSubscription')"
          >
            {{ $t("onboarding.addSubscription") }}
          </el-button>
        </div>

        <el-empty
          v-else
          :description="$t('messages.noMessages')"
          :image-size="56"
        />
      </div>

      <!-- Swiss DIN 垂直时间轴消息流 -->
      <div
        v-else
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
              { 'has-error': msg.scriptError || msg.publish_error },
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
                { 'has-error': msg.scriptError || msg.publish_error },
              ]"
              aria-hidden="true"
            />
            <div class="message-header">
              <span class="msg-time tabular-nums">{{
                formatTime(msg.timestamp)
              }}</span>
              <span
                class="msg-direction"
                :class="[
                  msg.direction,
                  { 'has-error': msg.scriptError || msg.publish_error },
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
                <span v-if="msg.scriptError" class="meta-status is-danger">
                  {{ $t("script.testError") }}
                </span>
                <span class="meta-token">{{
                  getFormatLabel(getMessageFormat(msg))
                }}</span>
                <span class="meta-token">Q{{ msg.qos }}</span>
                <span v-if="msg.retain" class="meta-token meta-token--retain">
                  R
                </span>
              </div>
            </div>
            <div v-if="msg.scriptError" class="message-error">
              <el-icon aria-hidden="true"><WarningFilled /></el-icon>
              <span>{{ msg.scriptError }}</span>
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
                :highlight-keyword="appliedQuery.keyword"
                :search-match-case="appliedQuery.matchCase"
                :search-whole-word="appliedQuery.wholeWord"
                :search-use-regex="appliedQuery.useRegex"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <MessageDetailDialog
      v-model:visible="showDetailDialog"
      :message="selectedMessage"
      :highlight-query="appliedQuery"
    />
  </div>
</template>

<style scoped lang="scss">
.message-list {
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
  row-gap: 8px;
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
  align-items: center;
  gap: 5px;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.topic-filter {
  flex: 0 1 132px;
  min-width: 82px;
  max-width: 140px;
}

.message-search-wrap {
  flex: 1 1 124px;
  min-width: 96px;
  max-width: 176px;
  border-radius: var(--app-control-radius);

  &.is-invalid-regex :deep(.el-input__wrapper) {
    box-shadow:
      0 0 0 1px var(--status-error) inset,
      0 0 0 2px var(--status-error-bg) !important;
  }
}

.message-search {
  width: 100%;
}

.toolbar-sep {
  width: 1px;
  height: 16px;
  background-color: var(--app-border-color);
  margin: 0 2px;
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

.toolbar-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.search-options-button {
  min-width: 34px;
  padding: 0 8px;
  font-family: var(--app-font-mono);
}

.format-json-button {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  padding: 0 9px;
}

.direction-filter-button {
  padding: 0 10px;
}

.search-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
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

// Swiss DIN vertical traffic timeline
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
  min-width: 78px;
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

// Guided onboarding & empty states
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 24px;
}

.onboarding-guide {
  width: min(460px, 100%);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  padding: 24px;
  border-radius: 8px;
  background-color: var(--app-bg-color);
  border: 1px solid var(--app-border-color);
}

.onboarding-guide__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.onboarding-guide__title {
  font-size: var(--font-size-lg);
  font-weight: 700;
  color: var(--app-text-color);
  letter-spacing: -0.01em;
  text-wrap: balance;
}

.onboarding-guide__desc {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
}

.onboarding-steps {
  list-style: none;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.onboarding-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.onboarding-step__num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background-color: var(--primary-light);
  color: var(--primary-color);
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.onboarding-step__body {
  display: flex;
  flex-direction: column;
  gap: 1px;

  strong {
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--app-text-color);
  }

  span {
    font-size: var(--font-size-sm);
    color: var(--app-text-secondary);
  }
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
  margin-bottom: 6px;
  line-height: 1.5;
}

@container (max-width: 780px) {
  .panel-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .header-actions {
    flex-wrap: wrap;
    justify-content: flex-start;
    width: 100%;
  }

  .topic-filter,
  .message-search-wrap {
    flex: 1 1 120px;
    max-width: none;
  }

  .toolbar-sep {
    display: none;
  }
}
</style>
