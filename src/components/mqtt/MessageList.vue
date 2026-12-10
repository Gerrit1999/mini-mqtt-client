<template>
  <div class="message-list">
    <div class="panel-header">
      <div class="panel-title-group">
        <span class="panel-title">
          <el-icon aria-hidden="true"><ChatDotRound /></el-icon>
          <span>{{ $t('messages.title') }}</span>
        </span>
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
              :class="{ 'is-active': searchMatchCase || searchWholeWord || searchUseRegex }"
              :aria-label="$t('messages.search.options')"
              :title="$t('messages.search.options')"
            >
              .*
            </el-button>
          </template>
          <div class="search-options">
            <el-checkbox v-model="searchMatchCase">{{ t('messages.search.matchCase') }}</el-checkbox>
            <el-checkbox v-model="searchWholeWord">{{ t('messages.search.wholeWord') }}</el-checkbox>
            <el-checkbox v-model="searchUseRegex">{{ t('messages.search.useRegex') }}</el-checkbox>
          </div>
        </el-popover>

        <el-dropdown trigger="click" @command="handleFilterCommand">
          <el-button
            size="small"
            class="toolbar-button direction-filter-button"
            :class="{ 'is-active': directionFilter !== 'all' }"
          >
            {{ filterLabel }}
            <el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="all">{{ $t('template.allCategories') }}</el-dropdown-item>
              <el-dropdown-item command="publish">{{ $t('messages.direction.sent') }}</el-dropdown-item>
              <el-dropdown-item command="receive">{{ $t('messages.direction.received') }}</el-dropdown-item>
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

          <el-tooltip :content="$t('messages.autoScroll')" placement="top">
            <el-button
              size="small"
              class="toolbar-icon-action"
              :class="{ 'is-active': appStore.autoScroll }"
              :icon="Bottom"
              :aria-pressed="appStore.autoScroll"
              :aria-label="$t('messages.autoScroll')"
              @click="appStore.setAutoScroll(!appStore.autoScroll)"
            />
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

          <el-tooltip :content="$t('messages.clear')" placement="top">
            <el-button
              size="small"
              class="toolbar-icon-action"
              :icon="Delete"
              :aria-label="$t('messages.clear')"
              @click="handleClear"
            />
          </el-tooltip>
        </div>
      </div>
    </div>

    <div
      class="message-scroll-wrapper"
      ref="listViewport"
      @wheel.passive="supersedeInitialAlignment"
      @touchmove.passive="supersedeInitialAlignment"
      @pointerdown.self="supersedeInitialAlignment"
      @keydown="handleScrollKey"
      @scroll.passive="rememberViewportEnd"
    >
      <div v-if="showLoadMore" ref="loadMoreRow" class="load-more-row">
        <el-button
          size="small"
          text
          :loading="messageStore.loadingMore"
          :disabled="messageStore.loading || messageStore.loadingMore"
          @click="handleLoadMore"
        >
          {{ messageStore.loading ? $t('messages.loadingHistory') : $t('messages.loadMore') }}
        </el-button>
      </div>

      <!-- 引导式空状态 -->
      <div v-if="filteredMessages.length === 0" class="empty-state">
        <!-- 已有服务器但未选中 -->
        <div v-if="!hasActiveServer && hasServers" class="onboarding-card">
          <h2 class="onboarding-card__title">{{ $t('onboarding.selectServerTitle') }}</h2>
          <p class="onboarding-card__desc">{{ $t('onboarding.selectServerDesc') }}</p>
        </div>

        <!-- 无任何服务器：三步上手引导 -->
        <div v-else-if="!hasActiveServer" class="onboarding-guide">
          <div class="onboarding-guide__head">
            <h2 class="onboarding-guide__title">{{ $t('onboarding.welcomeTitle') }}</h2>
            <p class="onboarding-guide__desc">{{ $t('onboarding.welcomeDesc') }}</p>
          </div>
          <ol class="onboarding-steps">
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">1</span>
              <div class="onboarding-step__body">
                <strong>{{ $t('onboarding.step1Title') }}</strong>
                <span>{{ $t('onboarding.step1Desc') }}</span>
              </div>
            </li>
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">2</span>
              <div class="onboarding-step__body">
                <strong>{{ $t('onboarding.step2Title') }}</strong>
                <span>{{ $t('onboarding.step2Desc') }}</span>
              </div>
            </li>
            <li class="onboarding-step">
              <span class="onboarding-step__num tabular-nums">3</span>
              <div class="onboarding-step__body">
                <strong>{{ $t('onboarding.step3Title') }}</strong>
                <span>{{ $t('onboarding.step3Desc') }}</span>
              </div>
            </li>
          </ol>
          <el-button type="primary" :icon="Plus" @click="emit('addServer')">
            {{ $t('sidebar.addConnection') }}
          </el-button>
        </div>

        <!-- 已选服务器但未连接且无历史消息 -->
        <div v-else-if="messages.length === 0 && !isActiveConnected && canQuickConnect" class="onboarding-card">
          <h3 class="onboarding-card__title">{{ $t('onboarding.disconnectedTitle') }}</h3>
          <p class="onboarding-card__desc">{{ $t('onboarding.disconnectedDesc') }}</p>
          <el-button
            type="primary"
            :icon="Connection"
            :loading="quickConnecting"
            @click="handleQuickConnect"
          >
            {{ $t('onboarding.quickConnect') }}
          </el-button>
        </div>

        <!-- 已连接但暂无消息 -->
        <div v-else-if="messages.length === 0 && isActiveConnected" class="onboarding-card">
          <h3 class="onboarding-card__title">{{ $t('onboarding.connectedEmptyTitle') }}</h3>
          <p class="onboarding-card__desc">{{ $t('onboarding.connectedEmptyDesc') }}</p>
          <el-button type="primary" plain :icon="Plus" @click="emit('addSubscription')">
            {{ $t('onboarding.addSubscription') }}
          </el-button>
        </div>

        <!-- 有消息但筛选为空，或默认空状态 -->
        <el-empty v-else :description="$t('messages.noMessages')" :image-size="56" />
      </div>

      <!-- Swiss DIN 垂直时间轴消息流 -->
      <div
        v-else
        class="message-items"
        :style="{ height: `${Math.max(0, virtualizer.getTotalSize() - historyControlHeight)}px` }"
      >
        <div
          v-for="{ row, msg } in virtualMessages"
          :key="String(row.key)"
          :ref="measureRow"
          :data-index="row.index"
          :data-message-key="row.key"
          class="message-row"
          :style="{ transform: `translateY(${row.start - historyControlHeight}px)` }"
        >
          <div
            class="message-item"
            :class="[msg.direction, { 'has-error': msg.scriptError || msg.publish_error }]"
            role="button"
            tabindex="0"
            @click="showDetail(msg)"
            @keydown.enter.prevent="showDetail(msg)"
            @keydown.space.prevent="showDetail(msg)"
          >
            <span
              class="timeline-node"
              :class="[msg.direction, { 'has-error': msg.scriptError || msg.publish_error }]"
              aria-hidden="true"
            />
            <div class="message-header">
              <span class="msg-time tabular-nums">{{ formatTime(msg.timestamp) }}</span>
              <span class="msg-direction" :class="[msg.direction, { 'has-error': msg.scriptError || msg.publish_error }]">
                <el-icon v-if="msg.direction === 'publish'" aria-hidden="true"><Top /></el-icon>
                <el-icon v-else aria-hidden="true"><Bottom /></el-icon>
                {{ msg.direction === "publish" ? "PUB" : "RCV" }}
              </span>
              <span
                class="msg-topic text-ellipsis"
                :style="getTopicColor(msg) ? { color: getTopicColor(msg) } : {}"
              >
                <span v-if="getTopicColor(msg)" class="topic-color-dot" :style="{ backgroundColor: getTopicColor(msg) }" aria-hidden="true" />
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
                  {{ $t('script.testError') }}
                </span>
                <span class="meta-token">{{ getFormatLabel(getMessageFormat(msg), msg) }}</span>
                <span class="meta-token">Q{{ msg.qos }}</span>
                <span v-if="msg.retain" class="meta-token meta-token--retain">R</span>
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
              :class="{ 'message-body--expanded': formatJsonPayload && getMessageFormat(msg) === 'json' }"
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

    <!-- 消息详情对话框 -->
    <el-dialog
      v-model="showDetailDialog"
      :title="selectedMessage?.topic || $t('messages.viewPayload')"
      width="700px"
      class="message-detail-dialog"
    >
      <div v-if="selectedMessage" class="message-detail">
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item :label="$t('messages.direction.sent')">
            <span class="msg-direction" :class="selectedMessage.direction">
              {{ selectedMessage.direction === "publish" ? $t('messages.direction.sent') : $t('messages.direction.received') }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item :label="$t('publish.qos')">
            {{ selectedMessage.qos }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('publish.retain')">
            {{ selectedMessage.retain ? $t('common.yes') : $t('common.no') }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('publish.payloadType')">
            <el-tag
              size="small"
              :type="getFormatTagType(getMessageFormat(selectedMessage))"
            >
              {{ getFormatLabel(getMessageFormat(selectedMessage), selectedMessage) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item
            v-if="selectedMessage.direction === 'publish'"
            :label="$t('messages.publishStatus.label')"
          >
            <el-tag size="small" :type="getPublishStatusTagType(selectedMessage)">
              {{ getPublishStatusLabel(selectedMessage) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item :label="$t('messages.payloadSize')">
            {{ formatPayloadSize(selectedMessage.payload) }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('messages.time')" :span="2">
            {{ formatFullTime(selectedMessage.timestamp) }}
          </el-descriptions-item>
          <el-descriptions-item :label="$t('publish.topic')" :span="3">
            <el-tooltip :content="$t('common.copy')" placement="top">
              <button
                type="button"
                class="topic-code topic-code--copyable"
                :aria-label="`${$t('common.copy')} ${selectedMessage.topic}`"
                @click="copyTopic"
              >
                {{ selectedMessage.topic }}
              </button>
            </el-tooltip>
          </el-descriptions-item>
          <el-descriptions-item
            v-if="selectedMessage.publish_error"
            :label="$t('messages.publishStatus.error')"
            :span="3"
          >
            {{ selectedMessage.publish_error }}
          </el-descriptions-item>
        </el-descriptions>

        <div class="payload-section">
          <div class="payload-header">
            <span class="section-title">{{ $t('publish.payload') }}</span>
            <div class="payload-actions">
              <el-radio-group
                v-model="detailPayloadFormat"
                class="payload-format-selector"
                size="small"
              >
                <el-radio-button
                  v-for="option in detailPayloadFormatOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </el-radio-button>
              </el-radio-group>
              <el-switch
                v-if="detailPayloadFormat === 'json'"
                v-model="detailFormatJson"
                size="small"
                :active-text="$t('messages.formatJson')"
                :aria-label="$t('messages.formatJson')"
              />
              <el-button size="small" plain :icon="CopyDocument" @click="copyPayload">
                {{ $t('messages.copyPayload') }}
              </el-button>
              <el-button
                size="small"
                plain
                :icon="Promotion"
                @click="copyToPublish"
              >
                {{ $t('messages.copyToPublish') }}
              </el-button>
            </div>
          </div>
          <MessagePayload
            :payload="selectedMessage.payload"
            :preview="false"
            :payload-type="detailPayloadFormat"
            :format-json="detailFormatJson"
            :highlight-keyword="appliedQuery.keyword"
            :search-match-case="appliedQuery.matchCase"
            :search-whole-word="appliedQuery.wholeWord"
            :search-use-regex="appliedQuery.useRegex"
          />
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch, onUpdated } from "vue";
import type { ComponentPublicInstance } from "vue";
import { useVirtualizer } from "@tanstack/vue-virtual";
import { useMessageSearch } from "@/composables/useMessageSearch";
import { createMessageIdentity } from "@/utils/messageIdentity";
import { buildMessageSearchRegex, createMessageMatcher, highlightMessageText } from "@/utils/messageSearch";
import { useI18n } from "vue-i18n";
import {
  ChatDotRound,
  Connection,
  Delete,
  Download,
  Plus,
  Top,
  Bottom,
  ArrowDown,
  Search,
  CopyDocument,
  Promotion,
  WarningFilled,
} from "@element-plus/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";
import { useMessageStore } from "@/stores/message";
import { useAppStore } from "@/stores/app";
import { useSubscriptionStore } from "@/stores/subscription";
import MessagePayload from "./MessagePayload.vue";
import type { MessageHistory, MqttMessage, PayloadFormat } from "@/types/mqtt";
import {
  decodePayload,
  detectPayloadFormat,
  encodePayload,
  isValidUtf8,
} from "@/utils/payloadCodec";

const { t } = useI18n();

const emit = defineEmits<{
  addServer: [];
  addSubscription: [];
}>();

const quickConnecting = ref(false);
const hasActiveServer = computed(() => Boolean(serverStore.activeServerId));
const hasServers = computed(() => Array.isArray(serverStore.servers) && serverStore.servers.length > 0);
const isActiveConnected = computed(() => {
  const id = serverStore.activeServerId;
  if (!id || typeof mqttStore.getConnectionStatus !== "function") return false;
  return mqttStore.getConnectionStatus(id) === "connected";
});
const canQuickConnect = computed(() => typeof mqttStore.connect === "function");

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

type DirectionFilter = "all" | "publish" | "receive";
type ExportFormat = "json" | "csv";
interface DerivedMessageMeta {
  payloadText: string;
  payloadHex?: string;
  payloadBase64?: string;
  format: PayloadFormat;
  timestampValue: number;
}

const serverStore = useServerStore();
const mqttStore = useMqttStore();
const messageStore = useMessageStore();
const appStore = useAppStore();
const subscriptionStore = useSubscriptionStore();
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const derivedMessageCache = new WeakMap<MqttMessage, DerivedMessageMeta>();
const messageIdentity = createMessageIdentity();
const historyConversionCache = new WeakMap<MessageHistory, MqttMessage>();

const listViewport = ref<HTMLElement>();
const HISTORY_PAGE_SIZE = 200;
const loadMoreRow = ref<HTMLElement>();
const historyControlHeight = ref(0);
let historyGeneration = 0;
let layoutGeneration = 0;
let scrollIntentGeneration = 0;
let resizeObserver: ResizeObserver | undefined;
let viewportWidth: number | undefined;
let viewportHeight: number | undefined;
let viewportOuterWidth: number | undefined;
let viewportOverflow = false;
let viewportMessages: MqttMessage[] | undefined;
let viewportAtEnd = false;
let viewportAnchor: string | undefined;

function rememberViewportEnd() {
  const viewport = listViewport.value;
  // Resize/row observers can notify before our viewport observer. Keep the
  // bottom state from the last committed viewport geometry until it catches up.
  if (viewport && viewport.clientWidth === viewportWidth && viewport.clientHeight === viewportHeight) {
    viewportAtEnd = virtualizer.value.isAtEnd();
    viewportOverflow = viewport.scrollHeight > viewport.clientHeight;
    viewportMessages = filteredMessages.value;
  }
}

function scrollToBottom() {
  virtualizer.value.scrollToEnd();
}

function supersedeInitialAlignment() {
  scrollIntentGeneration++;
  viewportAtEnd = false;
}

function handleScrollKey(event: KeyboardEvent) {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
    supersedeInitialAlignment();
  }
}

onMounted(() => {
  if (typeof ResizeObserver === "undefined") return;
  viewportWidth = listViewport.value?.clientWidth;
  viewportHeight = listViewport.value?.clientHeight;
  viewportOuterWidth = listViewport.value?.offsetWidth;
  rememberViewportEnd();
  resizeObserver = new ResizeObserver(() => {
    historyControlHeight.value = loadMoreRow.value?.offsetHeight ?? 0;
    const width = listViewport.value?.clientWidth;
    const height = listViewport.value?.clientHeight;
    const follow = viewportAtEnd && appStore.autoScroll;
    if (width !== viewportWidth) {
      const viewport = listViewport.value;
      // First arrivals can introduce a scrollbar at an unchanged outer width.
      // Empty/short content was at end, but disabled arrivals must keep its top.
      const firstOverflow = viewport && viewport.offsetWidth === viewportOuterWidth &&
        !viewportOverflow && viewport.scrollHeight > viewport.clientHeight &&
        filteredMessages.value !== viewportMessages;
      const atEnd = viewportAtEnd && (appStore.autoScroll || !firstOverflow);
      viewportWidth = width;
      viewportHeight = height;
      viewportOuterWidth = viewport?.offsetWidth;
      const anchor = firstOverflow && !appStore.autoScroll && !viewportAnchor
        ? filteredMessages.value[0] && getMessageKey(filteredMessages.value[0]) : viewportAnchor;
      invalidateMeasurements(anchor, atEnd);
    } else if (height !== viewportHeight) {
      viewportHeight = height;
      if (follow) scheduleBottomAlignment();
    }
  });
  if (listViewport.value) resizeObserver.observe(listViewport.value);
});

async function scheduleBottomAlignment() {
  const generation = ++layoutGeneration;
  const intent = scrollIntentGeneration;
  // A sync data watcher runs before Vue queues the adapter/render update.
  // Yield once so nextTick waits for that commit and newer control actions.
  await Promise.resolve();
  await nextTick();
  if (generation !== layoutGeneration || intent !== scrollIntentGeneration || !appStore.autoScroll) return;
  scrollToBottom();
}

onUnmounted(() => {
  historyGeneration++;
  layoutGeneration++;
  resizeObserver?.disconnect();
});

// 获取消息的 topic 颜色
function getTopicColor(msg: MqttMessage): string | undefined {
  const serverId = serverStore.activeServerId;
  if (!serverId) return undefined;
  
  // 只有接收的消息才显示订阅颜色
  if (msg.direction !== "receive") return undefined;
  
  const subscription = subscriptionStore.getSubscriptionByTopic(serverId, msg.topic);
  return subscription?.color;
}
const searchKeyword = ref("");
const searchMatchCase = ref(false);
const searchWholeWord = ref(false);
const searchUseRegex = ref(false);
const directionFilter = ref<DirectionFilter>("all");
const selectedTopics = ref<string[]>([]);
const formatJsonPayload = ref(false);
const showDetailDialog = ref(false);
const selectedMessage = ref<MqttMessage | null>(null);
const detailPayloadFormat = ref<PayloadFormat>("text");
const detailFormatJson = ref(true);
const detailPayloadFormatOptions = [
  { label: "TEXT", value: "text" },
  { label: "JSON", value: "json" },
  { label: "HEX", value: "hex" },
  { label: "Base64", value: "base64" },
] satisfies Array<{ label: string; value: PayloadFormat }>;

function mapPayloadType(
  payloadFormat?: MessageHistory["payload_format"]
): MqttMessage["payload_type"] | undefined {
  if (
    payloadFormat === "json" ||
    payloadFormat === "hex" ||
    payloadFormat === "base64" ||
    payloadFormat === "text"
  ) {
    return payloadFormat;
  }
  return undefined;
}

function decodeHistoryPayload(
  payload?: string,
  payloadFormat?: MessageHistory["payload_format"]
): Pick<MqttMessage, "payload" | "payload_type"> {
  if (payload === undefined) return {};

  const payloadType = mapPayloadType(payloadFormat);
  if (!payloadType) {
    return { payload: textEncoder.encode(payload) };
  }

  try {
    return {
      payload: decodePayload(payload, payloadType),
      payload_type: payloadType,
    };
  } catch {
    return {
      payload: textEncoder.encode(payload),
      payload_type: "text",
    };
  }
}

function historyToRealtimeMessage(message: MessageHistory): MqttMessage {
  const cached = historyConversionCache.get(message);
  if (cached) return cached;
  const decodedPayload = decodeHistoryPayload(message.payload, message.payload_format);
  const converted: MqttMessage = {
    id: message.id,
    server_id: message.server_id,
    direction: message.direction as "publish" | "receive",
    topic: message.topic,
    ...decodedPayload,
    qos: message.qos as 0 | 1 | 2,
    retain: message.retain,
    timestamp: message.created_at,
    operation_id: message.operation_id,
    publish_status: message.publish_status,
    packet_id: message.packet_id,
    publish_error: message.publish_error,
    sent_at: message.sent_at,
    confirmed_at: message.confirmed_at,
  };
  historyConversionCache.set(message, converted);
  return converted;
}

function getMessageKey(msg: MqttMessage): string {
  return messageIdentity.key(msg);
}

function getPublishStatusLabel(msg: MqttMessage): string {
  return t(`messages.publishStatus.${msg.publish_status ?? "untracked"}`);
}

function getPublishStatusTagType(
  msg: MqttMessage
): "info" | "warning" | "success" | "danger" {
  switch (msg.publish_status) {
    case "pending":
      return "info";
    case "sent":
      return "warning";
    case "confirmed":
      return "success";
    case "failed":
      return "danger";
    default:
      return "info";
  }
}

function payloadToBytes(payload: string | Uint8Array | undefined): Uint8Array {
  if (!payload) return new Uint8Array();
  return typeof payload === "string" ? textEncoder.encode(payload) : payload;
}

function formatNumberWithCommas(value: number): string {
  const locale = typeof appStore.getDateLocale === "function" ? appStore.getDateLocale() : "en-US";
  return value.toLocaleString(locale);
}

function formatPayloadSize(payload: string | Uint8Array | undefined): string {
  const size = payloadToBytes(payload).length;
  if (size < 1024) {
    return `${formatNumberWithCommas(size)} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(2)} KB (${formatNumberWithCommas(size)} B)`;
  }
  return `${(size / (1024 * 1024)).toFixed(2)} MB (${formatNumberWithCommas(size)} B)`;
}

function buildDerivedMessageMeta(msg: MqttMessage): DerivedMessageMeta {
  const payloadBytes = payloadToBytes(msg.payload);
  const payloadText = textDecoder.decode(payloadBytes);

  let format: PayloadFormat;
  if (msg.payload_type) {
    format = msg.payload_type;
  } else {
    format = detectPayloadFormat(payloadBytes);
  }

  return {
    payloadText,
    format,
    timestampValue: msg.timestamp ? Date.parse(msg.timestamp) : NaN,
  };
}

function getDerivedMessageMeta(msg: MqttMessage): DerivedMessageMeta {
  const cached = derivedMessageCache.get(msg);
  if (cached) return cached;

  const meta = buildDerivedMessageMeta(msg);
  derivedMessageCache.set(msg, meta);
  return meta;
}

function getDerivedPayloadHex(msg: MqttMessage): string {
  const meta = getDerivedMessageMeta(msg);
  if (meta.payloadHex !== undefined) {
    return meta.payloadHex;
  }

  const compactHex = encodePayload(payloadToBytes(msg.payload), "hex");
  meta.payloadHex = compactHex.match(/.{2}/g)?.join(" ") ?? "";
  return meta.payloadHex;
}

function getDerivedPayloadBase64(msg: MqttMessage): string {
  const meta = getDerivedMessageMeta(msg);
  if (meta.payloadBase64 !== undefined) {
    return meta.payloadBase64;
  }

  meta.payloadBase64 = encodePayload(payloadToBytes(msg.payload), "base64");
  return meta.payloadBase64;
}

function compareMessages(a: MqttMessage, b: MqttMessage): number {
  // SQLite rows have no session seq. Keep that historical prefix chronological,
  // followed by the live session in seq order (even if timestamps move backward).
  if (a.seq !== undefined || b.seq !== undefined) {
    if (a.seq === undefined) return -1;
    if (b.seq === undefined) return 1;
    if (a.seq !== b.seq) return a.seq - b.seq;
  }
  const timeA = getDerivedMessageMeta(a).timestampValue;
  const timeB = getDerivedMessageMeta(b).timestampValue;

  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }

  const idA = a.id ?? Number.MAX_SAFE_INTEGER;
  const idB = b.id ?? Number.MAX_SAFE_INTEGER;
  return idA - idB;
}

const historyMessages = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return [];
  return messageStore.getMessages(serverId).map(historyToRealtimeMessage);
});

const hasMoreHistory = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return false;
  return messageStore.getHasMoreHistory(serverId);
});

const showLoadMore = computed(
  () => messageStore.loading || messageStore.loadingMore || hasMoreHistory.value
);

const receivedCount = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return 0;
  return mqttStore.getReceivedCount(serverId);
});

function mergeMessages(history: MqttMessage[], realtime: MqttMessage[]): MqttMessage[] {
  return messageIdentity.merge(history, realtime).sort(compareMessages);
}

// 从历史 + 实时流合并消息
const messages = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return [];
  return mergeMessages(historyMessages.value, mqttStore.getServerMessages(serverId));
});

// 从消息中提取所有唯一 Topic 并排序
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
  const topics = selectedTopicSet.value;
  if (direction === "all" && !topics.size) return source;

  return source.filter((message) =>
    (direction === "all" || message.direction === direction) &&
    (!topics.size || topics.has(message.topic))
  );
}

const { appliedQuery, matchingMessages } = useMessageSearch(
  messages, searchQuery, computed(() => serverStore.activeServerId),
);
const filteredMessages = computed(() => filterByTopicAndDirection(matchingMessages.value));
const highlightRegex = computed(() => buildMessageSearchRegex(appliedQuery.value));

// Retained history can pin the first key while the capped live window trims
// rows from the middle. That is not TanStack's contiguous append-with-trim
// shape. Capture bottom intent before the adapter changes its options, and
// reconcile only a new live tail that did not grow the merged row count, or
// the first live rows (the adapter tries to follow before their cache exists).
watch(() => {
  const tail = filteredMessages.value.at(-1);
  return { server: serverStore.activeServerId, key: tail && getMessageKey(tail),
    seq: tail?.seq, count: filteredMessages.value.length };
}, (tail, previous) => {
  if (tail.server === previous.server && tail.key !== previous.key && tail.seq !== undefined &&
      (previous.count === 0 || (previous.seq !== undefined && tail.seq > previous.seq && tail.count <= previous.count)) &&
      appStore.autoScroll && virtualizer.value.isAtEnd()) {
    scheduleBottomAlignment();
  }
}, { flush: "sync" });

// Capture immutable keys in each options snapshot. The previous snapshot must
// still describe the old layout when the library detects prepend/append.
const virtualizer = useVirtualizer<HTMLElement, HTMLElement>(computed(() => {
  const keys = filteredMessages.value.map(getMessageKey);
  const serverId = serverStore.activeServerId;
  const liveTail = !!serverId && mqttStore.getServerMessages(serverId)
    .some((message) => getMessageKey(message) === keys[keys.length - 1]);
  return {
    count: keys.length,
    getScrollElement: () => listViewport.value ?? null,
    getItemKey: (index: number) => keys[index],
    estimateSize: () => 88,
    overscan: 6,
    paddingStart: historyControlHeight.value,
    anchorTo: "end" as const,
    followOnAppend: appStore.autoScroll && liveTail,
    scrollEndThreshold: 2,
  };
}));
const virtualMessages = computed(() => virtualizer.value.getVirtualItems().map((row) => ({
  row, msg: filteredMessages.value[row.index],
})));

function measureRow(element: Element | ComponentPublicInstance | null) {
  virtualizer.value.measureElement(element instanceof HTMLElement ? element : null);
}

// Vue's adapter updates before rendering. Finish the library's pending scroll
// reconciliation after the sizer has committed, including browser clamping.
onUpdated(() => {
  virtualizer.value._willUpdate();
  // Keep the reading item from the last committed width. Row ResizeObservers
  // can fire before the viewport observer during reflow. Check the content
  // width: the library's border-box width misses scrollbar/gutter changes.
  // This needs only one viewport read, rather than every row's rect.
  const instance = virtualizer.value;
  rememberViewportEnd();
  if (listViewport.value?.clientWidth !== viewportWidth || listViewport.value?.clientHeight !== viewportHeight) return;
  const row = instance.getVirtualItemForOffset((instance.scrollOffset ?? 0) + 1);
  viewportAnchor = row ? String(row.key) : undefined;
});

watch(loadMoreRow, (element, previous) => {
  if (previous) resizeObserver?.unobserve(previous);
  if (element) resizeObserver?.observe(element);
  const height = element?.offsetHeight ?? 0;
  const delta = height - historyControlHeight.value;
  historyControlHeight.value = height;
  if (delta && listViewport.value && listViewport.value.scrollTop > 0) {
    virtualizer.value.scrollBy(delta);
  }
}, { flush: "post" });

async function invalidateMeasurements(previousKey?: string, atEnd = virtualizer.value.isAtEnd()) {
  const generation = ++layoutGeneration;
  const intent = scrollIntentGeneration;
  const instance = virtualizer.value;
  const anchor = instance.getVirtualItemForOffset(instance.scrollOffset ?? 0);
  instance.measure();
  await nextTick();
  // Let row ResizeObservers and their pending scroll compensation finish
  // before issuing an absolute target against the rebuilt measurements.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (generation !== layoutGeneration || intent !== scrollIntentGeneration) return;
  if (anchor) {
    const index = filteredMessages.value.findIndex((msg) => getMessageKey(msg) === (previousKey ?? anchor.key));
    if (index >= 0) {
      // Reflow starts at the current item, with its full content visible. The
      // index command lets the library reconcile newly measured heights.
      instance.scrollToIndex(index, { align: "start" });
    }
  }
  if (atEnd) instance.scrollToEnd();
}

watch(formatJsonPayload, () => invalidateMeasurements(), { flush: "sync" });
watch(searchQuery, () => { layoutGeneration++; }, { flush: "sync" });
watch([appliedQuery, directionFilter, selectedTopics], async () => {
  const generation = ++layoutGeneration;
  // A new query starts at its first result; arrivals thereafter obey bottom follow.
  await nextTick();
  if (generation !== layoutGeneration) return;
  virtualizer.value.scrollToOffset(0);
}, { deep: true });
watch(() => appStore.autoScroll, (enabled) => {
  layoutGeneration++;
  if (enabled) scrollToBottom();
});

// 过滤标签
const filterLabel = computed(() => {
  switch (directionFilter.value) {
    case "all":
      return t('template.allCategories');
    case "publish":
      return t('messages.direction.sent');
    case "receive":
      return t('messages.direction.received');
    default:
      return t('template.allCategories');
  }
});

function highlightText(text: string): string {
  return highlightMessageText(text, highlightRegex.value);
}

// 获取消息的显示格式（优先使用保存的类型，否则自动检测）
function getMessageFormat(msg: MqttMessage): PayloadFormat {
  return getDerivedMessageMeta(msg).format;
}

// 获取格式标签类型
function getFormatTagType(
  format: PayloadFormat
): "info" | "success" | "warning" {
  const types: Record<PayloadFormat, "info" | "success" | "warning"> = {
    json: "success",
    hex: "warning",
    base64: "warning",
    text: "info",
  };
  return types[format];
}

// 获取格式标签文本
function getFormatLabel(format: PayloadFormat, _msg?: MqttMessage): string {
  const labels: Record<PayloadFormat, string> = {
    json: "JSON",
    hex: "HEX",
    base64: "BASE64",
    text: "TEXT",
  };
  return labels[format];
}

const timeFormatter = computed(() => new Intl.DateTimeFormat(appStore.getDateLocale(), {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
}));

const formatTime = (timestamp?: string) => {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const timeStr = Number.isNaN(date.getTime()) ? "Invalid Date" : timeFormatter.value.format(date);
  // 添加毫秒
  const ms = date.getMilliseconds().toString().padStart(3, "0");
  return `${timeStr}.${ms}`;
};

const formatFullTime = (timestamp?: string) => {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const locale = appStore.getDateLocale();
  return date.toLocaleString(locale);
};

function handleFilterCommand(command: string) {
  directionFilter.value = command as DirectionFilter;
}

async function loadInitialHistory(serverId: number) {
  const generation = ++historyGeneration;
  const layout = layoutGeneration;
  const scrollIntent = scrollIntentGeneration;
  await messageStore.fetchMessageHistory(serverId, HISTORY_PAGE_SIZE);
  await nextTick();
  if (generation !== historyGeneration || layout !== layoutGeneration || serverStore.activeServerId !== serverId) return;
  if (appStore.autoScroll && scrollIntent === scrollIntentGeneration) {
    scrollToBottom();
  }
}

async function handleLoadMore() {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  await messageStore.loadMoreMessageHistory(serverId, HISTORY_PAGE_SIZE);
}

const handleClear = async () => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  try {
    await ElMessageBox.confirm(t('messages.clearConfirm'), t('messages.clearTitle'), {
      type: "warning",
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
    });
    await messageStore.clearHistory(serverId);
    mqttStore.clearMessages(serverId);
    ElMessage.success(t('success.deleted'));
  } catch {
    // 用户取消
  }
};

function showDetail(message: MqttMessage) {
  selectedMessage.value = message;
  detailPayloadFormat.value = getMessageFormat(message);
  showDetailDialog.value = true;
}

function encodeMessagePayload(msg: MqttMessage, format: PayloadFormat): string {
  if (format === "hex") return getDerivedPayloadHex(msg);
  return encodePayload(payloadToBytes(msg.payload), format);
}

function copyPayload() {
  if (selectedMessage.value) {
    const payload = encodeMessagePayload(selectedMessage.value, detailPayloadFormat.value);
    navigator.clipboard.writeText(payload);
    ElMessage.success(t('success.copied'));
  }
}

async function copyTopic() {
  if (!selectedMessage.value) return;
  try {
    await navigator.clipboard.writeText(selectedMessage.value.topic);
    ElMessage.success(t('success.copied'));
  } catch {
    ElMessage.error(t('errors.copyFailed'));
  }
}

function copyToPublish() {
  if (selectedMessage.value) {
    const format = detailPayloadFormat.value;
    const payload = encodeMessagePayload(selectedMessage.value, format);
    appStore.setCopyToPublish({
      topic: selectedMessage.value.topic,
      payload: payload,
      qos: selectedMessage.value.qos,
      retain: selectedMessage.value.retain,
      payloadType: format,
    });
    ElMessage.success(t('messages.copied'));
    showDetailDialog.value = false;
  }
}

interface ExportMessageItem {
  timestamp: string;
  direction: "publish" | "receive";
  topic: string;
  qos: number;
  retain: boolean;
  payloadType: PayloadFormat;
  payloadText: string;
  payloadTextEncoding: "utf-8" | "utf-8-lossy";
  payloadBase64: string;
  payloadHex?: string;
  scriptError?: string;
}

function toExportMessage(msg: MqttMessage): ExportMessageItem {
  const meta = getDerivedMessageMeta(msg);
  const format = meta.format;
  const payloadBytes = payloadToBytes(msg.payload);
  const item: ExportMessageItem = {
    timestamp: msg.timestamp ?? "",
    direction: msg.direction,
    topic: msg.topic,
    qos: msg.qos,
    retain: msg.retain,
    payloadType: format,
    payloadText: meta.payloadText,
    payloadTextEncoding: isValidUtf8(payloadBytes) ? "utf-8" : "utf-8-lossy",
    payloadBase64: getDerivedPayloadBase64(msg),
    scriptError: msg.scriptError,
  };
  if (format === "hex") {
    item.payloadHex = getDerivedPayloadHex(msg);
  }
  return item;
}

function toCsvValue(value: string | number | boolean): string {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function buildExportFileName(format: ExportFormat): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(
    2,
    "0"
  )}${String(now.getSeconds()).padStart(2, "0")}`;
  return `mqtt-messages-${stamp}.${format}`;
}

async function saveContentToFile(content: string, format: ExportFormat): Promise<string | null> {
  const defaultPath = buildExportFileName(format);
  const filePath = await save({
    defaultPath,
    filters: [
      {
        name: format.toUpperCase(),
        extensions: [format],
      },
    ],
  });

  if (!filePath) return null;
  await writeTextFile(filePath, content);
  return filePath;
}

async function exportAsJson(items: ExportMessageItem[]): Promise<string | null> {
  const payload = JSON.stringify(items, null, 2);
  return saveContentToFile(payload, "json");
}

async function exportAsCsv(items: ExportMessageItem[]): Promise<string | null> {
  const header = [
    "timestamp",
    "direction",
    "topic",
    "qos",
    "retain",
    "payloadType",
    "payloadText",
    "payloadHex",
    "scriptError",
    "payloadTextEncoding",
    "payloadBase64",
  ].join(",");
  const rows = items.map((item) =>
    [
      toCsvValue(item.timestamp),
      toCsvValue(item.direction),
      toCsvValue(item.topic),
      toCsvValue(item.qos),
      toCsvValue(item.retain),
      toCsvValue(item.payloadType),
      toCsvValue(item.payloadText),
      toCsvValue(item.payloadHex ?? ""),
      toCsvValue(item.scriptError ?? ""),
      toCsvValue(item.payloadTextEncoding),
      toCsvValue(item.payloadBase64),
    ].join(",")
  );
  return saveContentToFile([header, ...rows].join("\n"), "csv");
}

async function handleExportCommand(command: string): Promise<void> {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  const format = command as ExportFormat;
  const fullHistory = await messageStore.fetchAllMessageHistory(serverId);
  const exportItems = filterByTopicAndDirection(fullHistory.map(historyToRealtimeMessage))
    .filter(createMessageMatcher(searchQuery.value))
    .map(toExportMessage);

  if (exportItems.length === 0) {
    ElMessage.warning(t("messages.exportEmpty"));
    return;
  }

  try {
    const savedPath =
      format === "csv" ? await exportAsCsv(exportItems) : await exportAsJson(exportItems);
    if (!savedPath) return;
    ElMessage.success(t("messages.exportSuccess", { count: exportItems.length, path: savedPath }));
  } catch (error) {
    ElMessage.error(`${t("errors.saveFailed")}: ${error}`);
  }
}

watch(
  () => serverStore.activeServerId,
  async (serverId) => {
    const request = ++historyGeneration;
    const generation = ++layoutGeneration;
    selectedMessage.value = null;
    showDetailDialog.value = false;
    await nextTick();
    if (request !== historyGeneration || serverStore.activeServerId !== serverId) return;
    if (generation === layoutGeneration) virtualizer.value.scrollToOffset(0);
    if (!serverId) return;
    await loadInitialHistory(serverId);
  },
  { immediate: true }
);

watch(
  () => appStore.messageLimit,
  async () => {
    const serverId = serverStore.activeServerId;
    if (!serverId) return;
    await loadInitialHistory(serverId);
  }
);

</script>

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
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  min-height: var(--panel-header-height);
  padding: 6px 14px;
  background-color: var(--app-bg-color);
  border-bottom: 1px solid var(--app-border-color);
  flex-shrink: 0;
}

.panel-title-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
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
  flex: 1;
  min-width: 0;
  flex-wrap: nowrap;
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

.load-more-row {
  display: flex;
  justify-content: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--app-border-subtle);
  flex-shrink: 0;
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

// Message Detail Dialog
.message-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.payload-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.payload-header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
}

.section-title {
  font-weight: 600;
  font-size: var(--font-size-base);
  color: var(--app-text-color);
}

.payload-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--app-control-gap);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.payload-format-selector :deep(.el-radio-button__inner) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.topic-code {
  border: 0;
  font-family: var(--app-font-mono);
  background-color: var(--surface-subtle);
  color: var(--app-text-color);
  padding: 2px 6px;
  border-radius: var(--app-badge-radius);
  font-size: var(--font-size-sm);
  text-align: left;
  word-break: break-all;
}

.topic-code--copyable {
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;

  &:hover {
    background-color: var(--surface-hover);
  }
}

@container (max-width: 520px) {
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
