<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { CopyDocument, Minus, Plus, Promotion } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import MessagePayload, { type JsonFoldLabels } from "./MessagePayload.vue";
import { useAppStore } from "@/stores/app";
import type { MqttMessage, PayloadFormat } from "@/types/mqtt";
import type { MessageSearchQuery } from "@/utils/messageSearch";
import {
  encodeMessagePayload,
  formatFullTime,
  formatPayloadSize,
  getFormatLabel,
  getFormatTagType,
  getMessageFormat,
  getPublishStatusTagType,
} from "@/utils/messageFormat";

const props = defineProps<{
  message: MqttMessage | null;
  highlightQuery?: MessageSearchQuery;
}>();

const visible = defineModel<boolean>("visible", { default: false });

const { t } = useI18n();
const appStore = useAppStore();

const detailPayloadFormat = shallowRef<PayloadFormat>("text");
const detailFormatJson = shallowRef(true);
const payloadRef = useTemplateRef<InstanceType<typeof MessagePayload>>("payloadRef");

const jsonFoldLabels = computed<JsonFoldLabels>(() => ({
  expandBlock: t("messages.jsonFold.expandBlock"),
  collapseBlock: t("messages.jsonFold.collapseBlock"),
  formatKeys: (count) => t("messages.jsonFold.keys", { count }),
  formatItems: (count) => t("messages.jsonFold.items", { count }),
}));

const showJsonFoldControls = computed(
  () =>
    detailPayloadFormat.value === "json" &&
    detailFormatJson.value &&
    Boolean(payloadRef.value?.canFoldJson)
);

const detailPayloadFormatOptions = [
  { label: "TEXT", value: "text" },
  { label: "JSON", value: "json" },
  { label: "HEX", value: "hex" },
  { label: "Base64", value: "base64" },
] satisfies Array<{ label: string; value: PayloadFormat }>;

const dateLocale = computed(() =>
  typeof appStore.getDateLocale === "function" ? appStore.getDateLocale() : "en-US"
);

watch(
  () => props.message,
  (msg) => {
    if (msg) {
      detailPayloadFormat.value = getMessageFormat(msg);
    }
  },
  { immediate: true }
);

function getPublishStatusLabel(msg: MqttMessage): string {
  return t(`messages.publishStatus.${msg.publish_status ?? "untracked"}`);
}

function copyPayload() {
  if (!props.message) return;
  const payload = encodeMessagePayload(props.message, detailPayloadFormat.value);
  navigator.clipboard.writeText(payload);
  ElMessage.success(t("success.copied"));
}

async function copyTopic() {
  if (!props.message) return;
  try {
    await navigator.clipboard.writeText(props.message.topic);
    ElMessage.success(t("success.copied"));
  } catch {
    ElMessage.error(t("errors.copyFailed"));
  }
}

function copyToPublish() {
  if (!props.message) return;
  const format = detailPayloadFormat.value;
  const payload = encodeMessagePayload(props.message, format);
  appStore.setCopyToPublish({
    topic: props.message.topic,
    payload,
    qos: props.message.qos,
    retain: props.message.retain,
    payloadType: format,
  });
  ElMessage.success(t("messages.copied"));
  visible.value = false;
}

defineExpose({
  detailPayloadFormat,
  detailFormatJson,
  copyPayload,
  copyTopic,
  copyToPublish,
});
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="message?.topic || $t('messages.viewPayload')"
    width="760px"
    align-center
    class="message-detail-dialog"
  >
    <div v-if="message" class="message-detail">
      <el-descriptions :column="3" border size="small">
        <el-descriptions-item :label="$t('messages.direction.sent')">
          <span class="msg-direction" :class="message.direction">
            {{
              message.direction === "publish"
                ? $t("messages.direction.sent")
                : $t("messages.direction.received")
            }}
          </span>
        </el-descriptions-item>
        <el-descriptions-item :label="$t('publish.qos')">
          {{ message.qos }}
        </el-descriptions-item>
        <el-descriptions-item :label="$t('publish.retain')">
          {{ message.retain ? $t("common.yes") : $t("common.no") }}
        </el-descriptions-item>
        <el-descriptions-item :label="$t('publish.payloadType')">
          <el-tag
            size="small"
            :type="getFormatTagType(getMessageFormat(message))"
          >
            {{ getFormatLabel(getMessageFormat(message)) }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item
          v-if="message.direction === 'publish'"
          :label="$t('messages.publishStatus.label')"
        >
          <el-tag size="small" :type="getPublishStatusTagType(message)">
            {{ getPublishStatusLabel(message) }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item :label="$t('messages.payloadSize')">
          {{ formatPayloadSize(message.payload, dateLocale) }}
        </el-descriptions-item>
        <el-descriptions-item :label="$t('messages.time')" :span="2">
          {{ formatFullTime(message.timestamp, dateLocale) }}
        </el-descriptions-item>
        <el-descriptions-item :label="$t('publish.topic')" :span="3">
          <el-tooltip :content="$t('common.copy')" placement="top">
            <button
              type="button"
              class="topic-code topic-code--copyable"
              :aria-label="`${$t('common.copy')} ${message.topic}`"
              @click="copyTopic"
            >
              {{ message.topic }}
            </button>
          </el-tooltip>
        </el-descriptions-item>
        <el-descriptions-item
          v-if="message.publish_error"
          :label="$t('messages.publishStatus.error')"
          :span="3"
        >
          {{ message.publish_error }}
        </el-descriptions-item>
      </el-descriptions>

      <div class="payload-section">
        <div class="payload-header">
          <span class="section-title">{{ $t("publish.payload") }}</span>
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
            <el-button-group
              v-if="showJsonFoldControls"
              size="small"
              class="json-fold-actions"
            >
              <el-tooltip :content="$t('messages.jsonFold.collapseAll')" placement="top">
                <el-button
                  plain
                  :icon="Minus"
                  :disabled="Boolean(payloadRef?.allNestedCollapsed)"
                  :aria-label="$t('messages.jsonFold.collapseAll')"
                  @click="payloadRef?.collapseAll()"
                />
              </el-tooltip>
              <el-tooltip :content="$t('messages.jsonFold.expandAll')" placement="top">
                <el-button
                  plain
                  :icon="Plus"
                  :disabled="!payloadRef?.hasCollapsedJson"
                  :aria-label="$t('messages.jsonFold.expandAll')"
                  @click="payloadRef?.expandAll()"
                />
              </el-tooltip>
            </el-button-group>
            <el-button size="small" plain :icon="CopyDocument" @click="copyPayload">
              {{ $t("messages.copyPayload") }}
            </el-button>
            <el-button size="small" plain :icon="Promotion" @click="copyToPublish">
              {{ $t("messages.copyToPublish") }}
            </el-button>
          </div>
        </div>
        <MessagePayload
          ref="payloadRef"
          :payload="message.payload"
          :preview="false"
          :payload-type="detailPayloadFormat"
          :format-json="detailFormatJson"
          :foldable-json="detailFormatJson"
          :fold-labels="jsonFoldLabels"
          :highlight-keyword="highlightQuery?.keyword ?? ''"
          :search-match-case="highlightQuery?.matchCase ?? false"
          :search-whole-word="highlightQuery?.wholeWord ?? false"
          :search-use-regex="highlightQuery?.useRegex ?? false"
        />
      </div>
    </div>
  </el-dialog>
</template>

<style scoped lang="scss">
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

.json-fold-actions :deep(.el-button) {
  padding: 0 7px;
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
</style>
