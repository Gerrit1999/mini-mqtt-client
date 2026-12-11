<template>
  <el-dialog
    v-model="dialogVisible"
    :title="$t('settings.title')"
    width="800px"
    align-center
    :close-on-click-modal="false"
    class="settings-dialog"
    @open="loadSettings"
    @close="handleClose"
  >
    <nav class="settings-nav" :aria-label="$t('settings.title')">
      <button
        v-for="group in settingsGroups"
        :key="group.id"
        type="button"
        :aria-pressed="activeGroup === group.id"
        @click="activeGroup = group.id"
      >
        <el-icon aria-hidden="true"><component :is="group.icon" /></el-icon>
        {{ $t(`settings.groups.${group.id}`) }}
      </button>
    </nav>
    <div class="settings-content">
      <!-- 主题设置 -->
      <div v-show="activeGroup === 'general'" class="setting-section">
        <div class="setting-header">
          <div class="setting-title">{{ $t('settings.theme.title') }}</div>
          <div class="setting-desc">{{ $t('settings.theme.desc') }}</div>
        </div>
        <el-radio-group
          v-model="currentTheme"
          @change="(val: string | number | boolean | undefined) => handleThemeChange(val as Theme)"
          class="theme-radio-group"
        >
          <el-radio-button value="light">
            <el-icon><Sunny /></el-icon>
            {{ $t('settings.theme.light') }}
          </el-radio-button>
          <el-radio-button value="dark">
            <el-icon><Moon /></el-icon>
            {{ $t('settings.theme.dark') }}
          </el-radio-button>
          <el-radio-button value="auto">
            <el-icon><Platform /></el-icon>
            {{ $t('settings.theme.auto') }}
          </el-radio-button>
        </el-radio-group>
        <div class="accent-row">
          <label for="settings-accent">{{ $t('settings.theme.accent') }}</label>
          <input
            id="settings-accent"
            type="color"
            :value="currentAccent || '#1d5fd1'"
            @input="setAccent(($event.target as HTMLInputElement).value)"
          />
          <el-button size="small" text :disabled="!currentAccent" @click="setAccent('')">
            {{ $t('settings.theme.resetAccent') }}
          </el-button>
        </div>
      </div>

      <!-- 语言设置 -->
      <div v-show="activeGroup === 'general'" class="setting-section">
        <div class="setting-header">
          <div class="setting-title">{{ $t('settings.language.title') }}</div>
          <div class="setting-desc">{{ $t('settings.language.desc') }}</div>
        </div>
        <el-radio-group
          v-model="currentLocale"
          @change="(val: string | number | boolean | undefined) => handleLocaleChange(val as Locale)"
          class="theme-radio-group"
        >
          <el-radio-button value="zh-CN" @click="retryLocaleIfNeeded('zh-CN')">
            {{ $t('settings.language.zhCN') }}
          </el-radio-button>
          <el-radio-button value="en-US" @click="retryLocaleIfNeeded('en-US')">
            {{ $t('settings.language.enUS') }}
          </el-radio-button>
          <el-radio-button value="auto" @click="retryLocaleIfNeeded('auto')">
            <el-icon aria-hidden="true"><Platform /></el-icon>
            {{ $t('settings.language.auto') }}
          </el-radio-button>
        </el-radio-group>
      </div>

      <!-- 实时消息设置 -->
      <div v-show="activeGroup === 'messages'" class="setting-section">
        <div class="setting-header">
          <div class="setting-title">{{ $t('settings.messages.liveTitle') }}</div>
          <div class="setting-desc">{{ $t('settings.messages.liveDesc') }}</div>
        </div>
        <div class="setting-item">
          <div class="setting-item__meta">
            <span class="setting-item__label">{{ $t('settings.messages.limit') }}</span>
            <span class="setting-item__desc">{{ $t('settings.messages.limitDesc') }}</span>
          </div>
          <div class="setting-item__control">
            <el-input-number
              v-model="currentMessageLimit"
              :aria-label="$t('settings.messages.limit')"
              :min="MESSAGE_LIMIT_MIN"
              :max="MESSAGE_LIMIT_MAX"
              :step="100"
              :controls-position="'right'"
              size="small"
              class="limit-input"
            />
            <span class="setting-unit">{{ $t('settings.messages.itemsUnit') }}</span>
          </div>
        </div>
      </div>

      <!-- 本地历史记录设置 -->
      <div v-show="activeGroup === 'messages'" class="setting-section">
        <div class="setting-section-head">
          <div class="setting-header">
            <div class="setting-title">{{ $t('settings.messages.historyTitle') }}</div>
            <div class="setting-desc">{{ $t('settings.messages.historyDesc') }}</div>
          </div>
          <el-switch
            v-model="currentPersistMessageHistory"
            :aria-label="$t('settings.messages.persistHistory')"
          />
        </div>
        <div
          v-if="!currentPersistMessageHistory"
          class="history-paused-note"
          role="status"
        >
          {{ $t('settings.messages.historyPausedHint') }}
        </div>
        <div
          class="history-policy-group"
          :class="{ 'is-paused': !currentPersistMessageHistory }"
        >
          <div class="setting-item">
            <div class="setting-item__meta">
              <span class="setting-item__label">{{ $t('settings.messages.retentionDays') }}</span>
              <span class="setting-item__desc">{{ $t('settings.messages.retentionDaysDesc') }}</span>
            </div>
            <div class="setting-item__control">
              <el-input-number
                v-model="currentMessageRetentionDays"
                :aria-label="$t('settings.messages.retentionDays')"
                :min="MESSAGE_RETENTION_DAYS_MIN"
                :max="MESSAGE_RETENTION_DAYS_MAX"
                :step="1"
                :controls-position="'right'"
                size="small"
                class="limit-input"
              />
              <span class="setting-unit">{{ $t('settings.messages.daysUnit') }}</span>
            </div>
          </div>
          <div class="setting-item">
            <div class="setting-item__meta">
              <span class="setting-item__label">{{ $t('settings.messages.retentionCount') }}</span>
              <span class="setting-item__desc">{{ $t('settings.messages.retentionCountDesc') }}</span>
            </div>
            <div class="setting-item__control">
              <el-input-number
                v-model="currentMessageRetentionCount"
                :aria-label="$t('settings.messages.retentionCount')"
                :min="MESSAGE_RETENTION_COUNT_MIN"
                :max="MESSAGE_RETENTION_COUNT_MAX"
                :step="1000"
                :controls-position="'right'"
                size="small"
                class="limit-input"
              />
              <span class="setting-unit">{{ $t('settings.messages.itemsUnit') }}</span>
            </div>
          </div>
        </div>
        <div class="setting-item storage-maintenance-row">
          <div class="setting-item__meta">
            <span class="setting-item__label">{{ $t('settings.messages.storageMaintenance') }}</span>
            <span class="setting-item__desc">{{ $t('settings.messages.storageMaintenanceDesc') }}</span>
            <span v-if="historyStatsText" class="setting-item__desc tabular-nums history-storage-stats">
              {{ historyStatsText }}
            </span>
          </div>
          <div class="setting-item__control">
            <el-button
              size="small"
              :icon="Refresh"
              :loading="cleaningMessages"
              @click="handleCleanupMessages"
            >
              {{ $t('settings.messages.cleanupAndVacuum') }}
            </el-button>
          </div>
        </div>
      </div>

      <!-- MQTT 设置 -->
      <div v-show="activeGroup === 'messages'" class="setting-section">
        <div class="setting-header">
          <div class="setting-title">{{ $t('settings.mqtt.title') }}</div>
          <div class="setting-desc">{{ $t('settings.mqtt.desc') }}</div>
        </div>
        <div class="setting-item">
          <div class="setting-item__meta">
            <span class="setting-item__label">{{ $t('settings.mqtt.packetSizeLimit') }}</span>
            <span class="setting-item__desc">{{ $t('settings.mqtt.packetSizeLimitDesc') }}</span>
          </div>
          <div class="setting-item__control">
            <el-input-number
              v-model="currentMqttPacketSizeLimitKb"
              :aria-label="$t('settings.mqtt.packetSizeLimit')"
              :min="MQTT_PACKET_SIZE_LIMIT_MIN"
              :max="MQTT_PACKET_SIZE_LIMIT_MAX"
              :step="256"
              :controls-position="'right'"
              size="small"
              class="limit-input"
            />
            <span class="setting-unit">KB</span>
          </div>
        </div>
      </div>

      <!-- 数据存储设置 -->
      <div v-show="activeGroup === 'storage'" class="setting-section">
        <div class="setting-section-head">
          <div class="setting-header">
            <div class="setting-title">{{ $t('settings.storage.title') }}</div>
            <div class="setting-desc">{{ $t('settings.storage.desc') }}</div>
          </div>
          <div class="action-group">
            <el-button
              size="small"
              :icon="FolderOpened"
              @click="handleSelectFolder"
            >
              {{ $t('settings.storage.changeLocation') }}
            </el-button>
          </div>
        </div>
        <div class="path-chip">
          <code class="path-chip-text" :title="currentDataPath">{{ currentDataPath }}</code>
          <el-tooltip :content="$t('settings.storage.copyPath')" placement="top">
            <el-button
              size="small"
              text
              :icon="CopyDocument"
              :aria-label="$t('settings.storage.copyPath')"
              class="path-chip-copy"
              @click="handleCopyPath"
            />
          </el-tooltip>
        </div>
        <el-alert
          v-if="newDataPath"
          type="warning"
          :closable="false"
          show-icon
          class="migrate-alert"
        >
          <template #title>
            <span>{{ $t('settings.storage.migrateAlert') }}: {{ truncatePath(newDataPath) }}</span>
          </template>
        </el-alert>
      </div>

      <!-- 日志设置 -->
      <div v-show="activeGroup === 'storage'" class="setting-section">
        <div class="setting-section-head">
          <div class="setting-header">
            <div class="setting-title">{{ $t('settings.log.title') }}</div>
            <div class="setting-desc">{{ $t('settings.log.desc') }}</div>
          </div>
          <div class="action-group">
            <el-tooltip :content="logPath" :disabled="!logPath" placement="top">
              <el-button
                size="small"
                :icon="FolderOpened"
                @click="handleOpenLogFolder"
              >
                {{ $t('settings.log.openDir') }}
              </el-button>
            </el-tooltip>
            <el-button
              size="small"
              :icon="Delete"
              type="danger"
              plain
              @click="handleClearLogs"
            >
              {{ $t('settings.log.clear') }}
            </el-button>
          </div>
        </div>
      </div>

      <!-- 检查更新 -->
      <div v-show="activeGroup === 'updates'" class="setting-section">
        <div class="setting-header">
          <div class="setting-title">{{ $t('settings.update.title') }}</div>
          <div class="setting-desc">{{ $t('settings.update.currentVersion') }}: v{{ currentVersion }}</div>
        </div>
        <div class="update-row">
          <el-button
            size="small"
            :icon="Refresh"
            :loading="updater.phase === 'checking'"
            @click="handleCheckUpdate"
          >
            {{ $t('settings.update.check') }}
          </el-button>
          <div v-if="updater.info" class="update-status">
            <el-tag v-if="updater.info.hasUpdate" type="success" effect="plain">
              {{ $t('settings.update.newVersion') }}: {{ updater.info.latestVersion }}
            </el-tag>
            <el-tag v-else-if="updater.phase === 'skipped'" type="info" effect="plain">
              {{ $t('settings.update.skipped', { version: updater.info.latestVersion }) }}
            </el-tag>
            <el-tag v-else-if="updater.phase === 'up_to_date'" type="info" effect="plain">
              {{ $t('settings.update.upToDate') }}
            </el-tag>
          </div>
        </div>
        <div class="setting-row">
          <span>{{ $t('updater.autoCheck') }}</span>
          <el-switch v-model="currentAutoCheck" :aria-label="$t('updater.autoCheck')" />
        </div>
        <div class="setting-row">
          <span>{{ $t('updater.autoDownload') }}</span>
          <el-switch v-model="currentAutoDownload" :aria-label="$t('updater.autoDownload')" />
        </div>
        <UpdateStatus embedded />
      </div>
    </div>

    <template #footer>
      <el-button @click="handleClose">{{ $t('common.cancel') }}</el-button>
      <el-button 
        type="primary" 
        :loading="saving"
        :disabled="!hasChanges"
        @click="handleSave"
      >
        {{ $t('common.save') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Sunny, Moon, Platform, FolderOpened, CopyDocument, Delete, Refresh, Setting, ChatLineSquare } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { invoke } from '@tauri-apps/api/core'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { getVersion } from '@tauri-apps/api/app'
import { useAppStore, type Theme, type Locale } from '@/stores/app'
import { getActualLocale } from '@/i18n'
import { useMqttStore } from '@/stores/mqtt'
import { useUpdaterStore } from '@/stores/updater'
import { useUpdateProtection } from '@/composables/useUpdateProtection'
import UpdateStatus from './UpdateStatus.vue'

const MESSAGE_LIMIT_MIN = 100
const MESSAGE_LIMIT_MAX = 10000
const MQTT_PACKET_SIZE_LIMIT_MIN = 10
const MQTT_PACKET_SIZE_LIMIT_MAX = 102400
const MESSAGE_RETENTION_DAYS_MIN = 1
const MESSAGE_RETENTION_DAYS_MAX = 3650
const MESSAGE_RETENTION_COUNT_MIN = 1000
const MESSAGE_RETENTION_COUNT_MAX = 10000000

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const appStore = useAppStore()
const updater = useUpdaterStore()
const mqttStore = useMqttStore()
const { t } = useI18n()

const settingsGroups = [
  { id: 'general', icon: Setting },
  { id: 'messages', icon: ChatLineSquare },
  { id: 'storage', icon: FolderOpened },
  { id: 'updates', icon: Refresh },
] as const
const activeGroup = ref<(typeof settingsGroups)[number]['id']>('general')

const dialogVisible = computed({
  get: () => props.visible,
  set: (val) => emit('update:visible', val)
})

// 状态
const saving = ref(false)
const currentTheme = ref<Theme>('light')
const currentAccent = ref('')
const currentLocale = ref<Locale>('auto')
const localeUpdating = ref(false)
const currentMessageLimit = ref(1000)
const originalMessageLimit = ref(1000)
const currentMqttPacketSizeLimitKb = ref(1024)
const originalMqttPacketSizeLimitKb = ref(1024)
const currentMessageRetentionDays = ref(30)
const originalMessageRetentionDays = ref(30)
const currentMessageRetentionCount = ref(100000)
const originalMessageRetentionCount = ref(100000)
const currentPersistMessageHistory = ref(true)
const originalPersistMessageHistory = ref(true)
const historyStats = shallowRef<{ message_count: number; db_size_bytes: number } | null>(null)
const currentDataPath = ref('')
const newDataPath = ref('')
const logPath = ref('')
const currentVersion = ref('')
const currentAutoCheck = ref(updater.autoCheck)
const originalAutoCheck = ref(updater.autoCheck)
const currentAutoDownload = ref(updater.autoDownload)
const originalAutoDownload = ref(updater.autoDownload)
const cleaningMessages = ref(false)

function formatStorageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

const historyStatsText = computed(() => {
  const stats = historyStats.value
  if (!stats) return ''
  if (stats.message_count === 0) return t('settings.messages.storageStatsEmpty')
  return t('settings.messages.storageStats', {
    size: formatStorageBytes(stats.db_size_bytes),
    count: stats.message_count.toLocaleString(appStore.getDateLocale()),
  })
})

// 是否有更改（主题与语言切换立即生效，不依赖底部保存按钮）
const hasChanges = computed(() => {
  return currentAccent.value !== appStore.accentColor ||
         currentMessageLimit.value !== originalMessageLimit.value ||
         currentMqttPacketSizeLimitKb.value !== originalMqttPacketSizeLimitKb.value ||
         currentMessageRetentionDays.value !== originalMessageRetentionDays.value ||
         currentMessageRetentionCount.value !== originalMessageRetentionCount.value ||
         currentPersistMessageHistory.value !== originalPersistMessageHistory.value ||
         currentAutoCheck.value !== originalAutoCheck.value ||
         currentAutoDownload.value !== originalAutoDownload.value ||
         newDataPath.value !== ''
})
useUpdateProtection('settings', () => props.visible && hasChanges.value ? JSON.stringify([
  currentAccent.value, currentMessageLimit.value,
  currentMqttPacketSizeLimitKb.value, currentMessageRetentionDays.value, currentMessageRetentionCount.value,
  currentPersistMessageHistory.value, currentAutoCheck.value, currentAutoDownload.value, newDataPath.value,
]) : false)

async function loadHistoryStats() {
  try {
    const stats = await invoke<{ message_count?: unknown; db_size_bytes?: unknown }>(
      'get_message_history_stats'
    )
    if (
      stats &&
      typeof stats.message_count === 'number' &&
      Number.isFinite(stats.message_count) &&
      typeof stats.db_size_bytes === 'number' &&
      Number.isFinite(stats.db_size_bytes)
    ) {
      historyStats.value = {
        message_count: stats.message_count,
        db_size_bytes: stats.db_size_bytes,
      }
    } else {
      historyStats.value = null
    }
  } catch {
    historyStats.value = null
  }
}

// 加载设置
async function loadSettings() {
  activeGroup.value = 'general'
  currentTheme.value = appStore.theme
  currentAccent.value = appStore.accentColor
  currentLocale.value = appStore.locale
  currentMessageLimit.value = appStore.messageLimit
  originalMessageLimit.value = appStore.messageLimit
  currentMqttPacketSizeLimitKb.value = appStore.mqttPacketSizeLimitKb
  originalMqttPacketSizeLimitKb.value = appStore.mqttPacketSizeLimitKb
  currentMessageRetentionDays.value = appStore.messageRetentionDays
  originalMessageRetentionDays.value = appStore.messageRetentionDays
  currentMessageRetentionCount.value = appStore.messageRetentionCount
  originalMessageRetentionCount.value = appStore.messageRetentionCount
  currentPersistMessageHistory.value = appStore.persistMessageHistory
  originalPersistMessageHistory.value = appStore.persistMessageHistory
  newDataPath.value = ''
  currentAutoCheck.value = originalAutoCheck.value = updater.autoCheck
  currentAutoDownload.value = originalAutoDownload.value = updater.autoDownload
  
  try {
    currentVersion.value = await getVersion()
  } catch (e) {
    currentVersion.value = '1.0.0'
  }
  
  try {
    currentDataPath.value = await invoke<string>('get_data_path')
  } catch (e) {
    console.error('获取数据路径失败:', e)
  }

  try {
    const settings = await invoke<{
      message_limit: number;
      mqtt_packet_size_limit_kb: number;
      message_retention_days: number;
      message_retention_count: number;
      persist_message_history?: boolean;
    }>('get_app_settings')
    currentMessageLimit.value = settings.message_limit
    originalMessageLimit.value = settings.message_limit
    currentMqttPacketSizeLimitKb.value = settings.mqtt_packet_size_limit_kb
    originalMqttPacketSizeLimitKb.value = settings.mqtt_packet_size_limit_kb
    currentMessageRetentionDays.value = settings.message_retention_days
    originalMessageRetentionDays.value = settings.message_retention_days
    currentMessageRetentionCount.value = settings.message_retention_count
    originalMessageRetentionCount.value = settings.message_retention_count
    const persistHistory = settings.persist_message_history ?? true
    currentPersistMessageHistory.value = persistHistory
    originalPersistMessageHistory.value = persistHistory
    appStore.setMessageLimit(settings.message_limit)
    appStore.setMqttPacketSizeLimitKb(settings.mqtt_packet_size_limit_kb)
    appStore.setMessageCleanupPolicy(settings.message_retention_days, settings.message_retention_count)
    appStore.setPersistMessageHistory(persistHistory)
  } catch (e) {
    console.error('获取应用设置失败:', e)
  }

  await loadHistoryStats()
  
  try {
    logPath.value = await invoke<string>('get_log_dir')
  } catch (e) {
    console.error('获取日志路径失败:', e)
  }
}

// 主题变化
function handleThemeChange(theme: Theme) {
  appStore.setTheme(theme)
}

function setAccent(color: string) {
  currentAccent.value = color
  appStore.previewAccentColor(color)
}

// 语言变化（立即生效并持久化）
async function handleLocaleChange(locale: Locale) {
  localeUpdating.value = true
  try {
    await appStore.setLocale(locale)
    if (appStore.locale === locale && appStore.actualLocale !== getActualLocale(locale)) {
      ElMessage.error(t('errors.loadFailed'))
    }
  } finally {
    localeUpdating.value = false
  }
}

function retryLocaleIfNeeded(locale: Locale) {
  if (
    !localeUpdating.value &&
    currentLocale.value === locale &&
    appStore.locale === locale &&
    appStore.actualLocale !== getActualLocale(locale)
  ) {
    void handleLocaleChange(locale)
  }
}

// 选择文件夹
async function handleSelectFolder() {
  try {
    const path = await invoke<string | null>('select_data_folder')
    if (path) {
      newDataPath.value = path
    }
  } catch (e) {
    ElMessage.error(`${t('errors.selectFolderFailed')}: ${e}`)
  }
}

// 复制路径
async function handleCopyPath() {
  try {
    await navigator.clipboard.writeText(currentDataPath.value)
    ElMessage.success(t('success.copied'))
  } catch (e) {
    ElMessage.error(t('errors.copyFailed'))
  }
}

// 打开日志文件夹
async function handleOpenLogFolder() {
  try {
    await revealItemInDir(logPath.value)
  } catch (e) {
    ElMessage.error(`${t('errors.openFolderFailed')}: ${e}`)
  }
}

// 清空日志
async function handleClearLogs() {
  try {
    await ElMessageBox.confirm(
      t('settings.log.clearConfirm'),
      t('settings.log.clearTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning',
      }
    )
    
    await invoke('clear_logs')
    ElMessage.success(t('settings.log.clearSuccess'))
  } catch (e: any) {
    if (e !== 'cancel') {
      ElMessage.error(`${t('errors.deleteFailed')}: ${e}`)
    }
  }
}

async function handleCleanupMessages() {
  cleaningMessages.value = true
  try {
    const result = await invoke<{
      deleted_by_age: number;
      deleted_by_count: number;
      vacuumed: boolean;
    }>('cleanup_message_history', { vacuum: true })
    mqttStore.bumpAllHistoryRevisions?.()
    await loadHistoryStats()
    ElMessage.success(
      t('settings.messages.cleanupSuccess', {
        count: result.deleted_by_age + result.deleted_by_count,
      })
    )
  } catch (e) {
    ElMessage.error(`${t('errors.deleteFailed')}: ${e}`)
  } finally {
    cleaningMessages.value = false
  }
}

// 截断路径显示
function truncatePath(path: string): string {
  if (!path) return ''
  const maxLen = 40
  if (path.length <= maxLen) return path
  
  // 显示开头和结尾
  const start = path.substring(0, 15)
  const end = path.substring(path.length - 20)
  return `${start}…${end}`
}

// 保存设置
async function handleSave() {
  saving.value = true
  
  try {
    // 如果有新的数据路径
    if (newDataPath.value) {
      const action = await ElMessageBox.confirm(
        t('settings.storage.migrateConfirm'),
        t('settings.storage.migrateTitle'),
        {
          confirmButtonText: t('settings.storage.migrateBtn'),
          cancelButtonText: t('settings.storage.changeOnlyBtn'),
          distinguishCancelAndClose: true,
          type: 'info',
        }
      ).then(() => 'migrate').catch((action: string) => action)
      
      if (action === 'close') {
        saving.value = false
        return
      }
      
      const shouldMigrate = action === 'migrate'
      await invoke('migrate_data_path', { newPath: newDataPath.value, migrate: shouldMigrate })
      
      if (shouldMigrate) {
        ElMessage.success(t('settings.storage.migrateSuccess'))
      } else {
        ElMessage.success(t('settings.storage.changeSuccess'))
      }
    }

    if (currentMessageLimit.value !== originalMessageLimit.value) {
      const settings = await invoke<{ message_limit: number }>('update_message_limit', {
        messageLimit: currentMessageLimit.value,
      })
      appStore.setMessageLimit(settings.message_limit)
      mqttStore.applyMessageLimit()
      originalMessageLimit.value = settings.message_limit
    }

    if (currentPersistMessageHistory.value !== originalPersistMessageHistory.value) {
      const settings = await invoke<{ persist_message_history?: boolean }>(
        'update_persist_message_history',
        {
          persistMessageHistory: currentPersistMessageHistory.value,
        }
      )
      const persisted = settings.persist_message_history ?? currentPersistMessageHistory.value
      appStore.setPersistMessageHistory(persisted)
      currentPersistMessageHistory.value = persisted
      originalPersistMessageHistory.value = persisted
    }

    if (currentMqttPacketSizeLimitKb.value !== originalMqttPacketSizeLimitKb.value) {
      const settings = await invoke<{ message_limit: number; mqtt_packet_size_limit_kb: number }>(
        'update_mqtt_packet_size_limit',
        {
          mqttPacketSizeLimitKb: currentMqttPacketSizeLimitKb.value,
        }
      )
      appStore.setMqttPacketSizeLimitKb(settings.mqtt_packet_size_limit_kb)
      originalMqttPacketSizeLimitKb.value = settings.mqtt_packet_size_limit_kb
    }

    if (
      currentMessageRetentionDays.value !== originalMessageRetentionDays.value ||
      currentMessageRetentionCount.value !== originalMessageRetentionCount.value
    ) {
      const settings = await invoke<{
        message_retention_days: number;
        message_retention_count: number;
      }>('update_message_cleanup_policy', {
        messageRetentionDays: currentMessageRetentionDays.value,
        messageRetentionCount: currentMessageRetentionCount.value,
      })
      appStore.setMessageCleanupPolicy(
        settings.message_retention_days,
        settings.message_retention_count
      )
      originalMessageRetentionDays.value = settings.message_retention_days
      originalMessageRetentionCount.value = settings.message_retention_count
      await invoke('cleanup_message_history', { vacuum: false })
      mqttStore.bumpAllHistoryRevisions?.()
    }
    
    updater.setPreferences({ autoCheck: currentAutoCheck.value, autoDownload: currentAutoDownload.value })
    originalAutoCheck.value = currentAutoCheck.value
    originalAutoDownload.value = currentAutoDownload.value
    if (currentAccent.value !== appStore.accentColor) appStore.saveAccentColor(currentAccent.value)
    newDataPath.value = ''
    dialogVisible.value = false
  } catch (e: any) {
    if (e !== 'cancel') {
      ElMessage.error(`${t('errors.saveFailed')}: ${e}`)
    }
  } finally {
    saving.value = false
  }
}

// 关闭对话框
function handleClose() {
  if (currentAccent.value !== appStore.accentColor) setAccent(appStore.accentColor)
  currentPersistMessageHistory.value = originalPersistMessageHistory.value
  currentAutoCheck.value = originalAutoCheck.value
  currentAutoDownload.value = originalAutoDownload.value
  newDataPath.value = ''
  dialogVisible.value = false
}

// 检查更新
async function handleCheckUpdate() {
  try {
    await updater.check({ interactive: true })
  } catch { /* The updater reports interactive failures. */ }
}
</script>

<style scoped lang="scss">
:global(.settings-dialog) {
  height: min(530px, calc(100vh - 32px));
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  margin: max(16px, calc((100vh - 530px) / 2)) auto;
  padding: 0;
  background: var(--card-bg);
}

:global(.settings-dialog .el-dialog__header),
:global(.settings-dialog .el-dialog__footer) {
  padding: 14px 20px;
}

:global(.settings-dialog .el-dialog__body) {
  padding: 0;
  overflow: hidden;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 174px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}

.settings-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 8px;
  border-right: 1px solid var(--app-border-color);
  background: var(--sidebar-bg);
  overflow: auto;

  button {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 10px;
    border: 0;
    border-radius: var(--app-control-radius);
    background: transparent;
    color: var(--app-text-secondary);
    font: inherit;
    text-align: start;
    cursor: pointer;

    &:hover { background: var(--sidebar-hover); }
    &:focus-visible { outline: 2px solid var(--primary-color); }
    &[aria-pressed='true'] {
      color: var(--primary-color);
      background: var(--primary-light);
      font-weight: 600;
    }
  }
}

.settings-content {
  overflow: auto;
  padding: 0 22px;
}

.setting-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 0;
  border-bottom: 1px solid var(--app-border-color);
}

.setting-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.setting-title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--app-text-color);
}

.setting-desc {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  line-height: 1.45;
}

.setting-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: space-between;
}

.setting-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.setting-item__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.setting-item__label {
  font-size: var(--font-size-base);
  font-weight: 500;
  color: var(--app-text-color);
  line-height: 1.4;
}

.setting-item__desc {
  font-size: var(--font-size-sm);
  color: var(--app-text-muted);
  line-height: 1.45;
}

.setting-item__control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.history-paused-note {
  padding: 6px 10px;
  border-radius: var(--app-control-radius);
  border: 1px solid var(--status-connecting-border);
  background-color: var(--status-connecting-bg);
  color: var(--status-connecting);
  font-size: var(--font-size-sm);
  line-height: 1.4;
}

.history-policy-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: opacity 150ms ease;

  &.is-paused {
    opacity: 0.6;
  }
}

.storage-maintenance-row {
  padding-top: 10px;
  border-top: 1px solid var(--app-border-subtle);
}

.history-storage-stats {
  font-family: var(--app-font-mono);
  color: var(--app-text-secondary);
}

.limit-input {
  width: 118px;
}

.setting-unit {
  min-width: 32px;
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  text-align: left;
}

.setting-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;

  .setting-header {
    flex: 1;
    min-width: 180px;
  }
}

.path-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 4px 2px 10px;
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-control-radius);
  background: var(--hover-bg);
  min-height: 30px;
}

.path-chip-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
}

.path-chip-copy {
  flex-shrink: 0;
}

.action-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.migrate-alert {
  margin-top: 4px;
}

.update-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.update-status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.theme-radio-group {
  width: 100%;

  :deep(.el-radio-button__inner) {
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.accent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.accent-row input {
  width: 38px;
  height: 28px;
  padding: 2px;
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-control-radius);
  background: var(--card-bg);
  cursor: pointer;
}

@media (max-width: 768px) {
  :global(.settings-dialog .el-dialog__body) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .settings-nav {
    flex-direction: row;
    border-right: 0;
    border-bottom: 1px solid var(--app-border-color);
    padding: 6px;

    button { white-space: nowrap; }
  }

  .settings-content { padding: 0 14px; }

  .setting-item {
    flex-wrap: wrap;
    gap: 10px;
  }
}
</style>
