<template>
  <div class="publish-panel-wrapper">
    <div
      class="publish-panel"
      :class="[
        `is-${props.layout}`,
        { 'is-collapsed': props.collapsed },
      ]"
    >
      <div class="panel-header">
        <span class="panel-title">
          <el-icon aria-hidden="true"><Promotion /></el-icon>
          <span class="panel-title-label">{{ $t('publish.title') }}</span>
        </span>
        <div class="panel-header-actions">
          <template v-if="!props.collapsed">
            <el-tooltip :content="$t('publish.openTemplates')" placement="top">
              <el-button
                size="small"
                class="panel-header-chip"
                :icon="FolderOpened"
                :aria-label="$t('publish.openTemplates')"
                @click="handleOpenTemplates"
              >
                {{ $t('sidebar.tools.templates') }}
              </el-button>
            </el-tooltip>
            <el-tooltip :content="$t('publish.saveTemplate')" placement="top">
              <el-button
                size="small"
                class="panel-header-chip"
                :icon="Star"
                :aria-label="$t('publish.saveTemplate')"
                @click="handleSaveTemplate"
              >
                {{ $t('common.save') }}
              </el-button>
            </el-tooltip>
          </template>
          <el-tooltip
            :content="props.collapsed ? $t('publish.expandPanel') : $t('publish.collapsePanel')"
            placement="top"
          >
            <el-button
              size="small"
              text
              class="collapse-button"
              :icon="collapseIcon"
              :aria-label="props.collapsed ? $t('publish.expandPanel') : $t('publish.collapsePanel')"
              :aria-expanded="!props.collapsed"
              @click="emit('toggleCollapse')"
            />
          </el-tooltip>
        </div>
      </div>

      <div v-if="!props.collapsed" class="publish-form">
        <!-- Topic 字段 -->
        <div class="form-block">
          <label class="field-label" for="publish-topic-input">{{ $t('publish.topic') }}</label>
          <el-input
            id="publish-topic-input"
            v-model="publishData.topic"
            class="topic-input"
            spellcheck="false"
            autocomplete="off"
            :placeholder="$t('publish.topicPlaceholder')"
          />
        </div>

        <!-- 格式、QoS、Retain 一步直达分段控件行 -->
        <div class="header-actions publish-options-bar">
          <el-radio-group
            v-model="payloadFormat"
            size="small"
            class="segmented-strip"
            :aria-label="$t('publish.payloadType')"
          >
            <el-radio-button
              v-for="opt in formatOptions"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </el-radio-button>
          </el-radio-group>

          <div class="qos-retain-group">
            <el-radio-group
              v-model="publishData.qos"
              size="small"
              class="segmented-strip"
              :aria-label="$t('publish.qos')"
            >
              <el-radio-button :value="0">Q0</el-radio-button>
              <el-radio-button :value="1">Q1</el-radio-button>
              <el-radio-button :value="2">Q2</el-radio-button>
            </el-radio-group>

            <el-checkbox v-model="publishData.retain" class="retain-checkbox">
              {{ $t('publish.retain') }}
            </el-checkbox>
          </div>
        </div>

        <!-- Payload 编辑器 -->
        <div class="form-block form-block--payload">
          <div class="field-label-row">
            <label class="field-label" for="publish-payload-input">{{ $t('publish.payload') }}</label>
            <el-tooltip
              v-if="payloadFormat === 'json'"
              :content="$t('publish.formatJson')"
              placement="top"
            >
              <el-button
                size="small"
                text
                class="payload-format-button"
                :icon="MagicStick"
                :aria-label="$t('publish.formatJson')"
                @click="formatJsonPayload"
              >
                {{ $t('publish.formatJson') }}
              </el-button>
            </el-tooltip>
          </div>
          <div class="payload-input-wrapper">
            <el-input
              id="publish-payload-input"
              v-model="publishData.payload"
              type="textarea"
              spellcheck="false"
              :placeholder="payloadPlaceholder"
              resize="none"
              class="payload-input"
            />
          </div>
        </div>

        <!-- 无服务器 / 未选中 / 未连接精准提示 -->
        <div v-if="!isConnected" class="disconnected-banner" role="status">
          <el-icon aria-hidden="true"><InfoFilled /></el-icon>
          <span>
            {{
              hasActiveServer
                ? $t('publish.disconnectedHint')
                : hasServers
                  ? $t('publish.selectServerHint')
                  : $t('publish.noServerHint')
            }}
          </span>
        </div>

        <!-- 底部动作栏 -->
        <div class="action-row-bottom">
          <div class="secondary-send-actions">
            <el-tooltip :content="$t('publish.timedMessageHint')" placement="top">
              <el-button
                size="small"
                text
                class="btn-timed-message"
                :icon="props.timedMessageRunning ? Loading : Refresh"
                :type="props.timedMessageRunning ? 'danger' : 'default'"
                :class="{ 'is-running': props.timedMessageRunning }"
                @click="handleTimedMessage"
              >
                {{ props.timedMessageRunning ? $t('timedMessage.stop') : $t('publish.timedMessage') }}
              </el-button>
            </el-tooltip>

            <el-tooltip :content="$t('publish.scheduledPublishHint')" placement="top">
              <el-button
                size="small"
                text
                class="btn-scheduled-publish"
                :icon="props.scheduledPublishRunning ? Loading : Tickets"
                :type="props.scheduledPublishRunning ? 'primary' : 'default'"
                :class="{ 'is-running': props.scheduledPublishRunning }"
                @click="handleScheduledPublish"
              >
                {{ props.scheduledPublishRunning ? $t('scheduled.running') : $t('publish.scheduledPublish') }}
              </el-button>
            </el-tooltip>
          </div>

          <el-button
            type="primary"
            class="send-button"
            :icon="Promotion"
            :loading="publishing"
            :disabled="!isConnected"
            @click="handlePublish"
          >
            {{ $t('publish.send') }}
          </el-button>
        </div>
      </div>
    </div>

    <!-- 定时消息配置对话框 -->
    <el-dialog
      v-model="timedMessageDialogVisible"
      :title="$t('timedMessage.title')"
      width="400px"
      align-center
      :close-on-click-modal="false"
      :append-to-body="false"
    >
      <el-form label-width="100px">
        <el-form-item :label="$t('timedMessage.frequency')">
          <el-input-number
            v-model="timedMessageInterval"
            :min="0.1"
            :max="3600"
            :step="0.1"
            :precision="1"
            style="width: 140px"
          />
          <span class="unit">{{ $t('timedMessage.frequencyUnit') }}</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="timedMessageDialogVisible = false">{{ $t('common.cancel') }}</el-button>
        <el-button type="primary" @click="startTimedMessage">{{ $t('timedMessage.start') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Promotion,
  Star,
  FolderOpened,
  Refresh,
  Tickets,
  Loading,
  MagicStick,
  InfoFilled,
} from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";
import { useAppStore } from "@/stores/app";
import { validatePublishTopic, handleMqttError } from "@/utils/mqttErrorHandler";
import { decodePayload } from "@/utils/payloadCodec";
import type { PayloadFormat } from "@/types/mqtt";
import type { ContentLayout } from "@/stores/app";
import { usePublishPipeline } from "@/composables/usePublishPipeline";
import { useUpdateDraft } from "@/composables/useUpdateProtection";

const { t } = useI18n();

const props = withDefaults(defineProps<{
  collapsed: boolean;
  layout?: ContentLayout;
  scheduledPublishRunning: boolean;
  timedMessageRunning: boolean;
}>(), {
  layout: "horizontal",
});

const collapseIcon = computed(() => {
  if (props.layout === "horizontal") {
    return props.collapsed ? ArrowLeft : ArrowRight;
  }
  return props.collapsed ? ArrowUp : ArrowDown;
});

const formatOptions = [
  { label: "JSON", value: "json" },
  { label: "HEX", value: "hex" },
  { label: "Base64", value: "base64" },
  { label: "Text", value: "text" },
] satisfies Array<{ label: string; value: PayloadFormat }>;

const serverStore = useServerStore();
const mqttStore = useMqttStore();
const appStore = useAppStore();
const { publish } = usePublishPipeline();

const publishing = ref(false);

const timedMessageDialogVisible = ref(false);
const timedMessageInterval = ref(1);
const timedMessageCount = ref(0);
let timedMessageTimer: ReturnType<typeof setTimeout> | null = null;
let timedMessageActive = false;

const emit = defineEmits<{
  saveTemplate: [data: { topic: string; payload: string; qos: number; retain: boolean; payloadType: PayloadFormat }];
  openTemplates: [];
  scheduledPublish: [];
  toggleCollapse: [];
  "update:timedMessageRunning": [value: boolean];
}>();

watch(
  () => appStore.copyToPublishData,
  (data) => {
    if (data) {
      publishData.topic = data.topic;
      publishData.payload = data.payload;
      publishData.qos = data.qos;
      publishData.retain = data.retain;

      if (data.payloadType) {
        payloadFormat.value = data.payloadType;
      } else if (data.payload.trim()) {
        try {
          JSON.parse(data.payload.trim());
          payloadFormat.value = "json";
        } catch {
          payloadFormat.value = "text";
        }
      }

      appStore.clearCopyToPublish();
    }
  }
);

const publishData = reactive({
  topic: "",
  payload: "",
  qos: 0,
  retain: false,
});

const payloadFormat = ref<PayloadFormat>("json");
useUpdateDraft("publish", () => ({ ...publishData, format: payloadFormat.value }), () => true);

const hasActiveServer = computed(() => Boolean(serverStore.activeServerId));
const hasServers = computed(() => Array.isArray(serverStore.servers) && serverStore.servers.length > 0);

const isConnected = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return false;
  return mqttStore.getConnectionStatus(serverId) === "connected";
});

watch(
  isConnected,
  (connected) => {
    if (!connected && props.timedMessageRunning) {
      stopTimedMessage();
    }
  }
);

const payloadPlaceholder = computed(() => {
  return t("publish.payloadPlaceholder");
});

function formatJsonPayload() {
  if (!publishData.payload.trim()) return;

  try {
    publishData.payload = JSON.stringify(JSON.parse(publishData.payload), null, 2);
  } catch {
    ElMessage.warning(t("errors.jsonInvalid"));
  }
}

function validatePayload(): boolean {
  try {
    decodePayload(publishData.payload, payloadFormat.value);
    return true;
  } catch {
    const errorKey = payloadFormat.value === "json"
      ? "errors.jsonInvalid"
      : payloadFormat.value === "hex"
        ? "errors.hexInvalid"
        : "errors.base64Invalid";
    ElMessage.warning(t(errorKey));
    return false;
  }
}

const handleOpenTemplates = () => {
  emit("openTemplates");
};

const handleScheduledPublish = () => {
  emit("scheduledPublish");
};

const handleTimedMessage = () => {
  if (props.timedMessageRunning) {
    stopTimedMessage();
  } else {
    const topicValidation = validatePublishTopic(publishData.topic);
    if (!topicValidation.valid) {
      ElMessage.warning(topicValidation.error || t("errors.inputTopic"));
      return;
    }
    const serverId = serverStore.activeServerId;
    if (!serverId) {
      ElMessage.warning(t("errors.selectServer"));
      return;
    }
    if (!isConnected.value) {
      ElMessage.warning(t("errors.connectFailed"));
      return;
    }
    timedMessageDialogVisible.value = true;
  }
};

const startTimedMessage = () => {
  if (timedMessageInterval.value < 0.1) {
    ElMessage.warning(t("timedMessage.frequencyMin"));
    return;
  }
  if (timedMessageInterval.value > 3600) {
    ElMessage.warning(t("timedMessage.frequencyMax"));
    return;
  }

  if (!validatePayload()) return;

  timedMessageDialogVisible.value = false;
  timedMessageCount.value = 0;
  timedMessageActive = true;
  emit("update:timedMessageRunning", true);

  void runTimedMessageCycle();
};

async function runTimedMessageCycle() {
  await sendOneTimedMessage();
  if (!timedMessageActive) return;

  const intervalMs = Math.round(timedMessageInterval.value * 1000);
  timedMessageTimer = setTimeout(() => {
    timedMessageTimer = null;
    void runTimedMessageCycle();
  }, intervalMs);
}

const stopTimedMessage = () => {
  timedMessageActive = false;
  if (timedMessageTimer) {
    clearTimeout(timedMessageTimer);
    timedMessageTimer = null;
  }
  emit("update:timedMessageRunning", false);
  ElMessage.info(t("timedMessage.stop"));
};

const sendOneTimedMessage = async () => {
  const serverId = serverStore.activeServerId;
  if (!serverId || !isConnected.value) {
    stopTimedMessage();
    return;
  }

  try {
    const result = await doPublishCore();
    if (result.success) {
      timedMessageCount.value++;
    } else {
      console.error("Timed message failed:", result.error);
    }
  } catch (error: any) {
    console.error("Timed message failed:", error);
  }
};

async function doPublishCore() {
  const serverId = serverStore.activeServerId;
  if (!serverId) {
    throw new Error(t("errors.selectServer"));
  }

  return await publish({
    serverId,
    topic: publishData.topic,
    payload: publishData.payload,
    qos: publishData.qos as 0 | 1 | 2,
    retain: publishData.retain,
    format: payloadFormat.value,
  });
}

const handleSaveTemplate = () => {
  if (!publishData.topic.trim()) {
    ElMessage.warning(t("errors.inputTopic"));
    return;
  }
  emit("saveTemplate", {
    topic: publishData.topic,
    payload: publishData.payload,
    qos: publishData.qos,
    retain: publishData.retain,
    payloadType: payloadFormat.value,
  });
};

const handlePublish = async () => {
  const topicValidation = validatePublishTopic(publishData.topic);
  if (!topicValidation.valid) {
    ElMessage.warning(topicValidation.error || t("errors.inputTopic"));
    return;
  }

  const serverId = serverStore.activeServerId;
  if (!serverId) {
    ElMessage.warning(t("errors.selectServer"));
    return;
  }

  if (!validatePayload()) return;

  publishing.value = true;
  const errorContext = { serverId, topic: publishData.topic, command: "publish_message" };
  try {
    const result = await doPublishCore();
    if (!result.success) {
      if (result.scriptError) {
        ElMessage.error(`${t("script.testError")}: ${result.scriptError}`);
      } else {
        handleMqttError(result.error || "", false, { ...errorContext, topic: result.topic });
      }
      return;
    }
    ElMessage.success(t("success.published"));
  } catch (error: any) {
    handleMqttError(error?.message || String(error), false, errorContext);
  } finally {
    publishing.value = false;
  }
};
</script>

<style scoped lang="scss">
.publish-panel-wrapper {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

.publish-panel {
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
  gap: 8px;
  min-height: var(--panel-header-height);
  padding: 6px 14px;
  background-color: var(--app-bg-color);
  border-bottom: 1px solid var(--app-border-color);
  flex-shrink: 0;
}

.panel-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: var(--font-size-base);
  font-weight: 700;
  color: var(--app-text-color);

  .el-icon {
    color: var(--primary-color);
  }
}

.panel-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.panel-header-chip {
  margin-left: 0 !important;
  height: 26px;
  min-height: 26px;
  padding: 0 8px;
  font-size: var(--font-size-xs);
  color: var(--app-text-secondary);

  &:hover {
    color: var(--app-text-color);
  }
}

.collapse-button {
  margin-left: 0 !important;
  color: var(--app-text-secondary);
  flex-shrink: 0;

  &:hover {
    color: var(--app-text-color);
  }
}

.publish-panel.is-collapsed .panel-header {
  border-bottom: 0;
}

.publish-panel.is-horizontal.is-collapsed .panel-header {
  flex-direction: column;
  justify-content: flex-start;
  gap: 8px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10px 8px;
}

.publish-panel.is-horizontal.is-collapsed .panel-title {
  justify-content: center;
  width: 28px;
  height: 28px;
}

.publish-panel.is-horizontal.is-collapsed .panel-title-label {
  display: none;
}

.publish-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.form-block {
  display: flex;
  flex-direction: column;
  gap: 5px;

  &--payload {
    flex: 1;
    min-height: 120px;
  }
}

.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.field-label {
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--app-text-secondary);
}

.topic-input :deep(.el-input__inner) {
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
}

.publish-options-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.qos-retain-group {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.segmented-strip {
  display: inline-flex;
  gap: 0;
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-control-radius);
  overflow: hidden;
  background-color: var(--surface-subtle);

  :deep(.el-radio-button__inner) {
    height: 26px;
    min-height: 26px;
    padding: 0 9px;
    border: 0 !important;
    border-right: 1px solid var(--app-border-color) !important;
    border-radius: 0 !important;
    background-color: transparent;
    font-size: var(--font-size-xs);
    font-family: var(--app-font-mono);
    font-weight: 600;
  }

  :deep(.el-radio-button:last-child .el-radio-button__inner) {
    border-right: 0 !important;
  }

  :deep(.el-radio-button.is-active .el-radio-button__inner) {
    background-color: var(--primary-fill, var(--primary-color));
    color: var(--primary-button-text);
  }
}

.retain-checkbox {
  margin-left: 0;

  :deep(.el-checkbox__label) {
    font-size: var(--font-size-sm);
    color: var(--app-text-color);
  }
}

.payload-format-button {
  height: 24px;
  min-height: 24px;
  padding: 0 6px;
  font-size: var(--font-size-xs);
  color: var(--primary-color);
}

.payload-input-wrapper {
  position: relative;
  flex: 1;
  min-height: 96px;
}

.payload-input {
  height: 100%;
}

.payload-input :deep(.el-textarea),
.payload-input :deep(.el-textarea__inner) {
  height: 100%;
  min-height: 96px;
  padding: 10px 12px;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  line-height: 1.6;
  background-color: var(--surface-subtle);
}

.disconnected-banner {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 10px;
  border-radius: var(--app-control-radius);
  background-color: var(--status-connecting-bg);
  border: 1px solid var(--status-connecting-border);
  color: var(--status-connecting);
  font-size: var(--font-size-sm);
  line-height: 1.4;

  .el-icon {
    flex-shrink: 0;
  }
}

.action-row-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: nowrap;
  padding-top: 10px;
  border-top: 1px solid var(--app-border-color);
}

.secondary-send-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex-shrink: 1;

  .el-button {
    margin-left: 0 !important;
    padding: 0 6px;
    font-size: var(--font-size-xs);
    color: var(--app-text-secondary);
    white-space: nowrap;
  }
}

.send-button {
  min-width: 82px;
  flex-shrink: 0;
}

.is-running {
  :deep(.el-icon) {
    animation: spin 1s linear infinite;
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.unit {
  margin-left: 8px;
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
}

@container (max-width: 350px) {
  .panel-header-chip :deep(span),
  .secondary-send-actions :deep(.el-button > span) {
    display: none;
  }
}
</style>
