<template>
  <header class="header" data-tauri-drag-region>
    <button
      type="button"
      class="mobile-menu-btn"
      :aria-label="$t('sidebar.server')"
      :aria-expanded="props.sidebarOpen"
      @click="emit('toggleSidebar')"
    >
      <el-icon aria-hidden="true"><Expand /></el-icon>
    </button>
    <template v-if="activeServer">
      <div class="header-left" data-tauri-drag-region>
        <span class="status-pill" :class="`status-pill--${connectionStatus}`" data-tauri-drag-region>
          <span class="status-indicator" :class="connectionStatus" aria-hidden="true" data-tauri-drag-region />
          <span class="status-pill__text" data-tauri-drag-region>{{ statusText }}</span>
        </span>
        <div class="server-details" data-tauri-drag-region>
          <div class="server-primary-row" data-tauri-drag-region>
            <h1 class="server-name text-ellipsis" data-tauri-drag-region>{{ activeServer.server.name }}</h1>
            <span class="server-specs tabular-nums" data-tauri-drag-region>
              <span class="server-address" data-tauri-drag-region>{{ formatServerAddress(activeServer.server) }}</span>
              <span class="spec-sep" aria-hidden="true" data-tauri-drag-region>·</span>
              <span data-tauri-drag-region>MQTT {{ displayedProtocolVersion }}</span>
              <template v-if="activeServer.server.use_tls">
                <span class="spec-sep" aria-hidden="true" data-tauri-drag-region>·</span>
                <span class="spec-tls" data-tauri-drag-region>TLS</span>
              </template>
              <span class="spec-sep" aria-hidden="true" data-tauri-drag-region>·</span>
              <span data-tauri-drag-region>{{ activeServer.server.keep_alive }}s</span>
            </span>
          </div>
          <span
            v-if="connectionStatus === 'reconnecting' && reconnectDetail"
            class="reconnect-detail"
            :title="localizedConnectionError"
            data-tauri-drag-region
          >
            {{ reconnectDetail }}
          </span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="header-empty" data-tauri-drag-region>
        <h1 class="header-empty__title" data-tauri-drag-region>
          {{ hasServers ? $t('header.selectServerTitle') : $t('header.noServerTitle') }}
        </h1>
        <span class="header-empty__hint" data-tauri-drag-region>
          {{ hasServers ? $t('header.selectServerHint') : $t('header.noServerHint') }}
        </span>
      </div>
    </template>

    <div class="header-right" data-tauri-drag-region>
      <div v-if="hasHeaderActions" class="header-controls">
        <el-tooltip
          v-if="showUpdateButton"
          :content="updateButtonTooltip"
          placement="bottom"
        >
          <el-button
            size="small"
            class="header-update-btn tabular-nums"
            :type="updateButtonType"
            plain
            :icon="updateButtonIcon"
            :loading="isUpdateBusy"
            :disabled="updaterStore.phase === 'installing'"
            @click="handleUpdateClick"
          >
            {{ updateButtonLabel }}
          </el-button>
        </el-tooltip>

        <template v-if="activeServer">
          <el-button
            v-if="connectionStatus === 'disconnected' || connectionStatus === 'error'"
            type="primary"
            size="small"
            :icon="Connection"
            :loading="connecting"
            @click="handleConnect"
          >
            {{ $t('header.connect') }}
          </el-button>
          <el-button
            v-else-if="connectionStatus === 'connected' || connectionStatus === 'reconnecting'"
            type="danger"
            size="small"
            plain
            :icon="SwitchButton"
            @click="handleDisconnect"
          >
            {{ $t('header.disconnect') }}
          </el-button>
          <el-button v-else type="warning" size="small" :loading="true" disabled>
            {{ $t('header.connecting') }}
          </el-button>
        </template>
      </div>
      <span
        v-if="hasHeaderActions"
        class="window-controls-sep"
        aria-hidden="true"
        data-tauri-drag-region
      />
      <WindowControls />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  Connection,
  Download,
  Expand,
  RefreshRight,
  SwitchButton,
} from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import WindowControls from "./WindowControls.vue";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";
import { useUpdaterStore } from "@/stores/updater";
import type { MqttServer } from "@/types/mqtt";
import { formatMqttOsError } from "@/utils/mqttErrorHandler";

const props = withDefaults(defineProps<{
  sidebarOpen?: boolean;
}>(), {
  sidebarOpen: false,
});

const emit = defineEmits<{
  addServer: [];
  toggleSidebar: [];
}>();

const { t } = useI18n();

const serverStore = useServerStore();
const mqttStore = useMqttStore();
const updaterStore = useUpdaterStore();
const connecting = ref(false);

const showUpdateButton = computed(() => Boolean(updaterStore.info?.hasUpdate));
const hasHeaderActions = computed(() => Boolean(activeServer.value) || showUpdateButton.value);
const isUpdateBusy = computed(
  () => updaterStore.phase === "downloading" || updaterStore.phase === "installing"
);
const updateButtonType = computed<"primary" | "success" | "warning">(() => {
  if (updaterStore.phase === "ready") return "success";
  if (updaterStore.phase === "installing") return "warning";
  return "primary";
});
const updateButtonIcon = computed(() => {
  if (isUpdateBusy.value) return undefined;
  return updaterStore.phase === "ready" ? RefreshRight : Download;
});
const updateButtonLabel = computed(() => {
  const version = updaterStore.info?.latestVersion ?? "";
  if (updaterStore.phase === "downloading") {
    return updaterStore.progress !== null
      ? t("header.updatingProgress", { progress: updaterStore.progress })
      : t("header.updating");
  }
  if (updaterStore.phase === "installing") {
    return t("header.updating");
  }
  return t("header.update", { version });
});
const updateButtonTooltip = computed(() => {
  if (updaterStore.phase === "ready") {
    return t("updater.restart");
  }
  return t(`updater.phases.${updaterStore.phase}`);
});

async function handleUpdateClick() {
  if (!updaterStore.info?.hasUpdate) return;
  if (updaterStore.deferred) {
    updaterStore.deferred = false;
    return;
  }
  if (updaterStore.canInstall) {
    try {
      await updaterStore.install();
    } catch {
      // Updater store reports interactive errors.
    }
    return;
  }
  if (updaterStore.canDownload) {
    await updaterStore.download();
  }
}

const formatServerAddress = (server: MqttServer): string => {
  const protocol = server.protocol ?? (server.use_tls ? "mqtts" : "mqtt");
  const address = `${protocol}://${server.host}:${server.port}`;

  if ((protocol === "ws" || protocol === "wss") && server.websocket_path?.trim()) {
    const path = server.websocket_path.trim();
    return path.startsWith("/") ? `${address}${path}` : `${address}/${path}`;
  }

  return address;
};

const activeServer = computed(() => serverStore.activeServer);
const hasServers = computed(() => Array.isArray(serverStore.servers) && serverStore.servers.length > 0);

const connectionStatus = computed(() => {
  if (!activeServer.value?.server.id) return "disconnected";
  return mqttStore.getConnectionStatus(activeServer.value.server.id);
});

const connectionError = computed(() => {
  const serverId = activeServer.value?.server.id;
  return serverId ? mqttStore.getConnectionError(serverId) : undefined;
});

const localizedConnectionError = computed(() => {
  const error = connectionError.value;
  if (!error) return undefined;

  const osError = formatMqttOsError(error);
  if (osError) return osError;

  const mappings = [
    ["Connection error:", "header.connectionError.connectionLost"],
    ["Failed to connect:", "header.connectionError.connectFailed"],
    ["Connection refused:", "header.connectionError.connectionRefused"],
  ] as const;
  for (const [prefix, key] of mappings) {
    if (error.startsWith(prefix)) {
      return t(key, { details: error.slice(prefix.length).trim() });
    }
  }

  return t('header.connectionError.unknown', { details: error });
});

const reconnectAttempt = computed(() => {
  const serverId = activeServer.value?.server.id;
  return serverId ? mqttStore.getReconnectAttempt(serverId) : undefined;
});

const retryInSeconds = computed(() => {
  const serverId = activeServer.value?.server.id;
  const retryInMs = serverId ? mqttStore.getRetryInMs(serverId) : undefined;
  return retryInMs === undefined ? undefined : Number((retryInMs / 1000).toFixed(1));
});

const reconnectDetail = computed(() => {
  const details = [];
  if (retryInSeconds.value !== undefined) {
    details.push(t('header.status.retryingIn', { seconds: retryInSeconds.value }));
  }
  if (localizedConnectionError.value) {
    details.push(localizedConnectionError.value);
  }
  return details.join(" · ");
});

const displayedProtocolVersion = computed(() => {
  const server = activeServer.value?.server;
  if (!server?.id) return server?.protocol_version;
  if (connectionStatus.value !== "connected" && connectionStatus.value !== "reconnecting") {
    return server.protocol_version;
  }
  return mqttStore.getConnectionProtocolVersion(server.id) ?? server.protocol_version;
});

const statusText = computed(() => {
  switch (connectionStatus.value) {
    case "connected":
      return t('header.status.connected');
    case "connecting":
      return t('header.status.connecting');
    case "reconnecting":
      return t('header.status.reconnecting', { attempt: reconnectAttempt.value ?? 1 });
    case "error":
      return t('header.status.error');
    default:
      return t('header.status.disconnected');
  }
});

const handleConnect = async () => {
  const server = activeServer.value;
  if (!server?.server.id) return;

  connecting.value = true;
  try {
    await mqttStore.connect(server.server.id);
  } catch (e) {
    ElMessage.error(`${t('errors.connectFailed')}: ${e}`);
  } finally {
    connecting.value = false;
  }
};

const handleDisconnect = async () => {
  const server = activeServer.value;
  if (!server?.server.id) return;

  try {
    await mqttStore.disconnect(server.server.id);
  } catch (e) {
    ElMessage.error(`${t('errors.disconnectFailed')}: ${e}`);
  }
};
</script>

<style scoped lang="scss">
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0 0 20px;
  height: 100%;
  background-color: var(--card-bg);
  border-bottom: 1px solid var(--app-border-color);
  gap: 16px;
  user-select: none;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--app-badge-radius);
  font-size: var(--font-size-xs);
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  border: 1px solid transparent;

  &--connected {
    background-color: var(--status-connected-bg);
    border-color: var(--status-connected-border);
    color: var(--status-connected);
  }

  &--connecting,
  &--reconnecting {
    background-color: var(--status-connecting-bg);
    border-color: var(--status-connecting-border);
    color: var(--status-connecting);
  }

  &--error {
    background-color: var(--status-error-bg);
    border-color: var(--status-error-border);
    color: var(--status-error);
  }

  &--disconnected {
    background-color: var(--status-disconnected-bg);
    border-color: var(--status-disconnected-border);
    color: var(--status-disconnected);
  }
}

.server-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.server-primary-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  flex-wrap: nowrap;
}

.server-name {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--app-text-color);
  line-height: 1.25;
  letter-spacing: -0.01em;
  flex-shrink: 1;
  min-width: 0;
}

.server-specs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spec-sep {
  color: var(--app-text-muted);
  opacity: 0.7;
}

.spec-tls {
  color: var(--status-connected);
  font-weight: 600;
}

.reconnect-detail {
  max-width: min(50vw, 560px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-size-xs);
  color: var(--status-error);
  line-height: 1.3;
}

.header-right {
  display: flex;
  align-items: center;
  height: 100%;
  flex-shrink: 0;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 12px;
  flex-shrink: 0;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.window-controls-sep {
  width: 1px;
  height: 18px;
  background-color: var(--app-border-color);
  margin-right: 4px;
  flex-shrink: 0;
}

.header-empty {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.header-empty__title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--app-text-color);
  white-space: nowrap;
}

.header-empty__hint {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mobile-menu-btn {
  display: none;
  width: 30px;
  height: 30px;
  border-radius: var(--app-control-radius);
  border: 1px solid var(--app-border-color);
  background-color: var(--card-bg);
  color: var(--app-text-secondary);
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background-color: var(--surface-subtle);
    color: var(--app-text-color);
  }
}

@media (max-width: 768px) {
  .mobile-menu-btn {
    display: inline-flex;
  }

  .header {
    padding: 0 0 0 12px;
    gap: 8px;
  }

  .header-empty__hint,
  .server-specs {
    display: none;
  }

  .header-empty__title,
  .server-name {
    font-size: var(--font-size-base);
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
