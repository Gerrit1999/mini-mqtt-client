<template>
  <el-dialog
    v-model="dialogVisible"
    :title="isRunning ? `${$t('scheduled.title')} - ${$t('scheduled.running')}` : (isCompleted ? `${$t('scheduled.title')}` : $t('scheduled.title'))"
    width="700px"
    align-center
    :close-on-click-modal="false"
    :close-on-press-escape="!isRunning"
    @close="handleClose"
  >
    <!-- 配置视图 -->
    <div v-if="!isRunning && !isCompleted" class="config-view">
      <!-- 命令列表 -->
      <div class="section">
        <div class="section-header">
          <span class="section-title">{{ $t('scheduled.selectTemplate') }}</span>
          <div class="section-actions">
            <el-select v-model="scopeFilter" size="small" class="scheduled-scope-select">
              <el-option :label="$t('template.scopeFilterAll')" value="all" />
              <el-option :label="$t('template.global')" value="global" />
              <el-option :label="$t('template.connectionOnly')" value="connection" />
            </el-select>
            <el-checkbox
              :model-value="selectAll"
              :indeterminate="isIndeterminate"
              @change="(val: boolean | string | number) => handleSelectAll(Boolean(val))"
            >
              {{ $t('common.selectAll') }}
            </el-checkbox>
            <span class="selected-count">{{ $t('scheduled.selectedTemplates', { count: selectedIds.length }) }}</span>
          </div>
        </div>
        <VirtualList
          v-loading="loading"
          class="command-list"
          :items="templates"
          :row-height="74"
          :reset-key="`${serverId}:${scopeFilter}`"
          :aria-label="$t('scheduled.selectTemplate')"
        >
          <template #default="{ item: cmd }">
            <div
              class="command-item"
              :class="{ selected: cmd.id != null && selectedIdSet.has(cmd.id) }"
              @click="toggleSelect(cmd.id)"
            >
              <el-checkbox
                :model-value="cmd.id != null && selectedIdSet.has(cmd.id)"
                :disabled="cmd.id == null"
                @change="toggleSelect(cmd.id)"
                @click.stop
              >
                {{ cmd.name }}
              </el-checkbox>
              <div class="command-info">
                <div class="command-name-row">
                  <span class="command-name" :title="cmd.name">{{ cmd.name }}</span>
                  <el-tag
                    v-if="cmd.server_id === GLOBAL_TEMPLATE_SERVER_ID"
                    size="small"
                    type="success"
                    effect="plain"
                    class="command-scope-tag"
                  >
                    {{ $t('template.global') }}
                  </el-tag>
                  <el-tag
                    v-else
                    size="small"
                    type="info"
                    effect="plain"
                    class="command-scope-tag"
                  >
                    {{ $t('template.connectionOnly') }}
                  </el-tag>
                </div>
                <div class="command-meta">
                  <span class="topic">
                    <el-icon><Position /></el-icon>
                    <span :title="cmd.topic">{{ cmd.topic }}</span>
                  </span>
                  <span class="payload">{{ truncatePayload(cmd.payload) }}</span>
                  <el-tag size="small" :type="getPayloadTypeTag(cmd.payload_type)">
                    {{ cmd.payload_type.toUpperCase() }}
                  </el-tag>
                  <el-tag size="small" type="info">QoS {{ cmd.qos }}</el-tag>
                </div>
              </div>
            </div>
          </template>
          <template #empty>
            <el-empty v-if="!loading" :description="$t('template.noTemplate')" :image-size="60" />
          </template>
        </VirtualList>
      </div>

      <!-- 发送配置 -->
      <div class="section">
        <div class="section-header">
          <span class="section-title">{{ $t('scheduled.mode') }}</span>
        </div>
        <el-form :model="config" label-width="100px" class="config-form">
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item :label="$t('scheduled.intervalMs')">
                <el-input-number
                  v-model="config.interval"
                  :min="100"
                  :max="60000"
                  :step="100"
                  style="width: 140px"
                />
                <span class="unit">ms</span>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item :label="$t('scheduled.roundInterval')">
                <el-input-number
                  v-model="config.roundInterval"
                  :min="0"
                  :max="60000"
                  :step="100"
                  style="width: 140px"
                />
                <span class="unit">ms</span>
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item :label="$t('scheduled.order')">
            <el-radio-group v-model="config.order">
              <el-radio value="selection">{{ $t('scheduled.selectionOrder') }}</el-radio>
              <el-radio value="name">{{ $t('scheduled.nameOrder') }}</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item :label="$t('scheduled.loopMode')">
            <el-radio-group v-model="config.loopMode">
              <el-radio value="infinite">{{ $t('scheduled.infinite') }}</el-radio>
              <el-radio value="count">{{ $t('scheduled.count') }}</el-radio>
            </el-radio-group>
            <el-input-number
              v-if="config.loopMode === 'count'"
              v-model="config.loopCount"
              :min="1"
              :max="9999"
              style="margin-left: 12px; width: 100px"
            />
          </el-form-item>
        </el-form>
      </div>
    </div>

    <!-- 运行视图（运行中或已完成时显示） -->
    <div v-else class="running-view">
      <!-- 发送状态 -->
      <div class="section">
        <div class="section-header">
          <span class="section-title">{{ $t('scheduled.status') }}</span>
        </div>
        <div class="status-panel">
          <div class="status-indicator" :class="{ running: isRunning, completed: isCompleted }">
            <el-icon v-if="isRunning" class="spinning"><Loading /></el-icon>
            <el-icon v-else><SuccessFilled /></el-icon>
            <span>{{ isRunning ? $t('scheduled.running') : $t('scheduled.completed') }}</span>
          </div>
          <div class="status-info">
            <div class="info-row">
              <span class="label">{{ $t('scheduled.topic') }}:</span>
              <code class="value">{{ currentCommand?.topic || '-' }}</code>
            </div>
            <div class="info-row">
              <span class="label">{{ $t('scheduled.round') }}:</span>
              <span class="value">{{ currentRound }}</span>
            </div>
            <div class="info-row">
              <span class="label">{{ $t('scheduled.sent') }}:</span>
              <span class="value">{{ sentCount }}</span>
            </div>
            <div class="info-row">
              <span class="label">{{ $t('scheduled.successFail') }}:</span>
              <span class="value success">{{ successCount }}</span>
              <span> / </span>
              <span class="value error">{{ failCount }}</span>
            </div>
          </div>
          <el-progress
            :percentage="progressPercentage"
            :format="formatProgress"
            :stroke-width="10"
          />
        </div>
      </div>

      <!-- 发送日志 -->
      <div class="section">
        <div class="section-header">
          <span class="section-title">{{ $t('scheduled.logs') }}</span>
          <el-button text size="small" @click="logs = []">{{ $t('messages.clear') }}</el-button>
        </div>
        <VirtualList
          ref="logList"
          class="log-list"
          :items="logs"
          :row-height="64"
          :aria-label="$t('scheduled.logs')"
        >
          <template #default="{ item: log }">
            <div
              class="log-item"
              :class="log.status"
            >
              <div class="log-header">
                <span class="log-time">[{{ log.time }}]</span>
                <span class="log-topic" :title="log.topic">{{ log.topic }}</span>
                <el-tag :type="log.status === 'success' ? 'success' : 'danger'" size="small">
                  {{ log.status === 'success' ? 'OK' : 'Fail' }}
                </el-tag>
              </div>
              <div class="log-payload">
                <code :title="truncatePayload(log.payload)">{{ truncatePayload(log.payload) }}</code>
              </div>
            </div>
          </template>
          <template #empty>
            <div class="empty-log">{{ $t('messages.noMessages') }}</div>
          </template>
        </VirtualList>
      </div>
    </div>

    <template #footer>
      <!-- 配置视图按钮 -->
      <template v-if="!isRunning && !isCompleted">
        <el-button @click="handleClose">{{ $t('common.cancel') }}</el-button>
        <el-button
          type="primary"
          :disabled="selectedIds.length === 0"
          @click="handleStart"
        >
          {{ $t('scheduled.start') }}
        </el-button>
      </template>
      <!-- 运行中按钮 -->
      <template v-else-if="isRunning">
        <el-button @click="handleMinimize">{{ $t('scheduled.minimize') }}</el-button>
        <el-button type="danger" @click="handleStop">
          {{ $t('scheduled.stop') }}
        </el-button>
      </template>
      <!-- 完成后按钮 -->
      <template v-else>
        <el-button @click="handleBackToConfig">{{ $t('scheduled.back') }}</el-button>
        <el-button type="primary" @click="handleClose">{{ $t('common.close') }}</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { ElMessage } from 'element-plus'
import { Position, Loading, SuccessFilled } from '@element-plus/icons-vue'
import {
  useTemplateStore,
  type CommandTemplate,
  GLOBAL_TEMPLATE_SERVER_ID
} from '@/stores/template'
import { usePublishPipeline } from '@/composables/usePublishPipeline'
import VirtualList from '@/components/common/VirtualList.vue'

const { t } = useI18n()
const appStore = useAppStore()

const props = defineProps<{
  visible: boolean
  serverId: number
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
  'running-change': [isRunning: boolean]
}>()

const templateStore = useTemplateStore()
const { scopeFilter } = storeToRefs(templateStore)
const { publish } = usePublishPipeline()

// 对话框可见性
const dialogVisible = computed({
  get: () => props.visible,
  set: (val) => emit('update:visible', val)
})

// 加载状态
const loading = computed(() => templateStore.loading)
const templates = computed(() => {
  let list = templateStore.templates
  if (scopeFilter.value === 'global') {
    list = list.filter((t) => t.server_id === GLOBAL_TEMPLATE_SERVER_ID)
  } else if (scopeFilter.value === 'connection') {
    list = list.filter((t) => t.server_id !== GLOBAL_TEMPLATE_SERVER_ID)
  }
  return list
})

/** 开始发布后固定，避免运行期间其他界面改动 scopeFilter 导致队列错乱 */
const publishQueue = ref<CommandTemplate[]>([])
let publishServerId = 0

// 运行状态（须在 templates watch 之前声明，供回调使用）
const isRunning = ref(false)
const isCompleted = ref(false) // 是否已完成（用于保持在发布视图）
const isMinimized = ref(false) // 是否已最小化（用于区分最小化和关闭）

// 选择状态
const selectedIds = ref<number[]>([])
const selectedIdSet = computed(() => new Set(selectedIds.value))
const templatesById = computed(() => {
  const byId = new Map<number, CommandTemplate>()
  for (const template of templates.value) {
    if (template.id != null) byId.set(template.id, template)
  }
  return byId
})
const selectAll = computed(() =>
  selectedIds.value.length > 0 && selectedIds.value.length === templatesById.value.size
)
const isIndeterminate = computed(() => {
  return selectedIds.value.length > 0 && !selectAll.value
})

// 发送配置
const config = ref({
  interval: 1000,
  roundInterval: 0,
  order: 'selection' as 'selection' | 'name',
  loopMode: 'infinite' as 'infinite' | 'count',
  loopCount: 10
})
const currentCommand = ref<CommandTemplate | null>(null)
const currentIndex = ref(0)
const currentRound = ref(1)
const sentCount = ref(0)
const successCount = ref(0)
const failCount = ref(0)

// 日志
interface LogEntry {
  id: number
  time: string
  topic: string
  payload: string
  status: 'success' | 'error'
  message?: string
}
const logs = ref<LogEntry[]>([])
const logList = ref<{ scrollToEnd: () => void } | null>(null)
let nextLogId = 0

// 定时器
let publishTimeout: ReturnType<typeof setTimeout> | null = null
const MAX_IN_FLIGHT_PUBLISHES = 10
const inFlightPublishes = new Set<Promise<void>>()
let publishRunId = 0
let completionRequested = false

// 监听对话框打开
watch(() => props.visible, (visible) => {
  if (visible && props.serverId) {
    templateStore.loadTemplates(props.serverId)
    // 如果不是运行中（从最小化恢复），则重置状态
    if (!isRunning.value) {
      resetState()
    }
  }
})

// 组件卸载时停止
onUnmounted(() => {
  stopPublishing()
})

// 进度百分比
const progressTotal = computed(() =>
  publishQueue.value.length > 0 ? publishQueue.value.length : selectedIds.value.length
)

const progressPercentage = computed(() => {
  const total = progressTotal.value
  if (total === 0) return 0
  return Math.round((currentIndex.value / total) * 100)
})

// 格式化进度
function formatProgress(_percentage: number) {
  return `${currentIndex.value}/${progressTotal.value}`
}

// 重置状态
function resetState() {
  selectedIds.value = []
  publishQueue.value = []
  isRunning.value = false
  isCompleted.value = false
  isMinimized.value = false
  currentCommand.value = null
  currentIndex.value = 0
  currentRound.value = 1
  sentCount.value = 0
  successCount.value = 0
  failCount.value = 0
  logs.value = []
}

// 获取payload类型标签颜色
function getPayloadTypeTag(type: string) {
  switch (type) {
    case 'json': return 'primary'
    case 'hex': return 'warning'
    default: return 'info'
  }
}

// 截断payload
function truncatePayload(payload: string): string {
  const maxLen = 50
  if (payload.length > maxLen) {
    return payload.substring(0, maxLen) + '...'
  }
  return payload
}

// 切换选择
function toggleSelect(id: number | undefined) {
  if (id == null) return
  const index = selectedIds.value.indexOf(id)
  if (index === -1) {
    selectedIds.value.push(id)
  } else {
    selectedIds.value.splice(index, 1)
  }
}

function pruneSelection() {
  selectedIds.value = selectedIds.value.filter((id) => templatesById.value.has(id))
}

watch(templatesById, () => {
  if (!isRunning.value) pruneSelection()
})

// 全选处理
function handleSelectAll(val: boolean) {
  selectedIds.value = val ? [...templatesById.value.keys()] : []
}

// 获取排序后的命令
function getOrderedCommands(): CommandTemplate[] {
  if (config.value.order === 'name') {
    return [...templatesById.value.values()]
      .filter(template => selectedIdSet.value.has(template.id!))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  return selectedIds.value
    .map(id => templatesById.value.get(id))
    .filter((template): template is CommandTemplate => template != null)
}

// 添加日志
function addLog(topic: string, payload: string, status: 'success' | 'error', message?: string) {
  const now = new Date()
  const locale = typeof appStore.getDateLocale === 'function' ? appStore.getDateLocale() : 'en-US'
  const time = now.toLocaleTimeString(locale, { hour12: false })
  logs.value = [...logs.value.slice(-99), { id: ++nextLogId, time, topic, payload, status, message }]
  
  // 滚动到底部
  nextTick(() => logList.value?.scrollToEnd())
}

// 开始发布
async function handleStart() {
  if (selectedIds.value.length === 0) {
    ElMessage.warning(t('scheduled.noTemplateSelected'))
    return
  }

  const ordered = getOrderedCommands()
  if (ordered.length === 0) {
    ElMessage.warning(t('scheduled.noTemplateSelected'))
    return
  }

  publishQueue.value = ordered.map(command => ({ ...command }))
  publishServerId = props.serverId

  isRunning.value = true
  currentIndex.value = 0
  currentRound.value = 1
  sentCount.value = 0
  successCount.value = 0
  failCount.value = 0
  logs.value = []
  inFlightPublishes.clear()
  completionRequested = false
  const runId = ++publishRunId

  // 通知父组件运行状态变化
  emit('running-change', true)

  await publishNext(runId)
}

// 发布下一条
async function publishNext(runId: number = publishRunId) {
  if (!isRunning.value || runId !== publishRunId) return

  if (inFlightPublishes.size >= MAX_IN_FLIGHT_PUBLISHES) {
    publishTimeout = setTimeout(() => void publishNext(runId), config.value.interval)
    return
  }

  const commands = publishQueue.value
  if (commands.length === 0) {
    stopPublishing()
    return
  }

  const command = commands[currentIndex.value]
  if (!command) {
    stopPublishing()
    return
  }
  currentCommand.value = command
  const serverId = publishServerId

  if (!isRunning.value || runId !== publishRunId) return

  let trackedPublish!: Promise<void>
  trackedPublish = Promise.resolve()
    .then(() => publish({
      serverId,
      topic: command.topic,
      payload: command.payload,
      qos: command.qos,
      retain: command.retain,
      format: command.payload_type,
    }, () => !isRunning.value || runId !== publishRunId))
    .then((result) => {
      if (runId !== publishRunId) return
      if (result.success) {
        successCount.value++
        addLog(result.topic, result.payload, 'success')
      } else {
        failCount.value++
        addLog(result.topic, result.payload, 'error', result.error)
      }
    })
    .catch((error: any) => {
      if (runId !== publishRunId) return
      failCount.value++
      addLog(command.topic, command.payload, 'error', error?.message ?? String(error))
    })
    .finally(() => {
      inFlightPublishes.delete(trackedPublish)
      if (
        runId === publishRunId &&
        completionRequested &&
        inFlightPublishes.size === 0
      ) {
        completePublishing(runId)
      }
    })
  inFlightPublishes.add(trackedPublish)
  sentCount.value++
  advancePublishQueue(runId, commands.length)
}

function advancePublishQueue(runId: number, commandCount: number) {
  if (!isRunning.value || runId !== publishRunId) return

  currentIndex.value++

  // 检查是否完成一轮
  if (currentIndex.value >= commandCount) {
    // 检查是否达到循环次数（先检查，保留 currentIndex 用于显示 100%）
    if (config.value.loopMode === 'count' && currentRound.value >= config.value.loopCount) {
      completionRequested = true
      if (inFlightPublishes.size === 0) {
        completePublishing(runId)
      }
      return
    }

    currentIndex.value = 0
    currentRound.value++
    
    // 每轮间隔
    if (config.value.roundInterval > 0) {
      publishTimeout = setTimeout(() => void publishNext(runId), config.value.roundInterval)
      return
    }
  }
  
  // 继续下一条
  if (isRunning.value) {
    publishTimeout = setTimeout(() => void publishNext(runId), config.value.interval)
  }
}

function completePublishing(runId: number) {
  if (runId !== publishRunId || !isRunning.value) return
  isRunning.value = false
  isCompleted.value = true
  completionRequested = false
  emit('running-change', false)
  ElMessage.success(t('success.published'))
}

// 停止发布
function handleStop() {
  stopPublishing(true)
  ElMessage.info(t('scheduled.stop'))
}

function stopPublishing(keepView: boolean = false) {
  publishRunId++
  completionRequested = false
  inFlightPublishes.clear()
  isRunning.value = false
  if (keepView) {
    isCompleted.value = true
  } else {
    publishQueue.value = []
  }
  if (publishTimeout) {
    clearTimeout(publishTimeout)
    publishTimeout = null
  }
  // 通知父组件运行状态变化
  emit('running-change', false)
}

// 返回配置界面
function handleBackToConfig() {
  isCompleted.value = false
  pruneSelection()
  publishQueue.value = []
  currentIndex.value = 0
  currentRound.value = 1
  sentCount.value = 0
  successCount.value = 0
  failCount.value = 0
  logs.value = []
}

// 最小化对话框
function handleMinimize() {
  isMinimized.value = true
  dialogVisible.value = false
  // 通知父组件运行状态
  emit('running-change', true)
}

// 对话框关闭事件（由 el-dialog 的 @close 触发或取消按钮调用）
function handleClose() {
  // 如果是最小化操作，不停止发布
  if (isMinimized.value) {
    isMinimized.value = false
    return
  }
  // 正常关闭时停止发布
  if (isRunning.value) {
    stopPublishing()
  }
  dialogVisible.value = false
  emit('running-change', false)
}
</script>

<style scoped lang="scss">
.config-view,
.running-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.section {
  background-color: var(--sidebar-bg);
  border: 1px solid var(--app-border-color);
  border-radius: 8px;
  overflow: hidden;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background-color: var(--card-bg);
  border-bottom: 1px solid var(--app-border-color);
}

.section-title {
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--app-text-color);
}

.section-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.scheduled-scope-select {
  min-width: 90px;
}

.selected-count {
  font-size: 12px;
  color: var(--app-text-secondary);
  white-space: nowrap;
  min-width: 96px;
  text-align: right;
}

.command-list {
  max-height: 240px;
}

.command-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  height: 100%;
  box-sizing: border-box;
  border-bottom: 1px solid var(--app-border-color);
  cursor: pointer;
  transition: background-color 0.2s;

  &:hover {
    background-color: var(--sidebar-hover);
  }

  &.selected {
    background-color: var(--primary-light);
  }
}

.command-info {
  flex: 1;
  min-width: 0;
}

.command-item :deep(.el-checkbox__label) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.command-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.command-name {
  font-size: var(--font-size-base);
  font-weight: 500;
  color: var(--app-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-scope-tag {
  flex-shrink: 0;
}

.command-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--app-text-secondary);

  :deep(.el-tag) {
    flex-shrink: 0;
  }

  .topic {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .topic > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .payload {
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--app-font-mono);
  }
}

.config-form {
  padding: 16px;
}

.unit {
  margin-left: 8px;
  font-size: 12px;
  color: var(--app-text-secondary);
}

// 运行视图
.status-panel {
  padding: 20px;
}

.status-indicator {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--status-connected);
  margin-bottom: 16px;
  white-space: nowrap;

  .spinning {
    animation: spin 1s linear infinite;
    flex-shrink: 0;
  }

  &.completed {
    color: var(--el-color-success);
  }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.status-info {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}

.info-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  white-space: nowrap;

  .label {
    font-size: 13px;
    color: var(--app-text-secondary);
    flex-shrink: 0;
  }

  .value {
    font-size: 13px;
    font-weight: 500;
    color: var(--app-text-color);

    &.success {
      color: var(--status-connected);
    }

    &.error {
      color: var(--status-error);
    }
  }

  code {
    font-family: var(--app-font-mono);
    font-size: var(--font-size-sm);
    background-color: var(--surface-subtle);
    padding: 2px 6px;
    border-radius: var(--app-badge-radius);
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.log-list {
  max-height: 200px;
}

.log-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: 100%;
  box-sizing: border-box;
  padding: 8px 16px;
  font-size: 12px;
  border-bottom: 1px dashed var(--app-border-color);
}

.log-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.log-time {
  color: var(--app-text-secondary);
  font-family: var(--app-font-mono);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.log-topic {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--app-text-color);
}

.log-payload {
  margin-left: 8px;
  padding: 4px 8px;
  background-color: var(--surface-subtle);
  border-radius: var(--app-badge-radius);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  code {
    font-family: var(--app-font-mono);
    font-size: var(--font-size-xs);
    color: var(--app-text-secondary);
  }
}

.empty-log {
  text-align: center;
  padding: 20px;
  color: var(--app-text-secondary);
  font-size: 13px;
}
</style>
