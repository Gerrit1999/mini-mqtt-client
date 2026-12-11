<template>
  <aside class="sidebar">
    <!-- 顶部品牌与主题切换（支持窗口拖拽） -->
    <div class="sidebar-header" data-tauri-drag-region>
      <div class="logo" data-tauri-drag-region>
        <span class="logo-bar" aria-hidden="true" data-tauri-drag-region />
        <span class="logo-text" data-tauri-drag-region>MQTT Client</span>
        <button
          type="button"
          class="version-tag tabular-nums"
          :class="{ 'has-update': updater.info?.hasUpdate }"
          @click="handleVersionClick"
        >
          v{{ appVersion }}
          <span v-if="updater.info?.hasUpdate" class="update-dot" aria-hidden="true" />
        </button>
      </div>
      <el-tooltip :content="themeLabel" placement="bottom">
        <button
          type="button"
          class="rail-icon-btn theme-btn"
          :aria-label="themeLabel"
          @click="appStore.toggleTheme"
        >
          <el-icon aria-hidden="true">
            <Sunny v-if="appStore.theme === 'light'" />
            <Moon v-else-if="appStore.theme === 'dark'" />
            <Platform v-else />
          </el-icon>
        </button>
      </el-tooltip>
    </div>

    <div class="sidebar-content">
      <!-- Server 列表区域 -->
      <section class="section">
        <div class="section-header">
          <button
            type="button"
            class="section-title-wrapper"
            :aria-expanded="!isServerListCollapsed"
            @click="isServerListCollapsed = !isServerListCollapsed"
          >
            <el-icon class="collapse-icon" :class="{ collapsed: isServerListCollapsed }" aria-hidden="true">
              <CaretBottom />
            </el-icon>
            <span class="section-title">{{ $t('sidebar.server') }}</span>
            <span v-if="serverStore.servers.length > 0" class="section-count tabular-nums">
              {{ serverStore.servers.length }}
            </span>
          </button>
          <el-dropdown trigger="click" @command="handleCreateMenuCommand">
            <button
              type="button"
              class="rail-add-btn"
              :aria-label="$t('sidebar.addServer')"
              :title="$t('sidebar.addServer')"
            >
              <el-icon aria-hidden="true"><Plus /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="connection">
                  <el-icon><Connection /></el-icon>
                  <span>{{ $t('sidebar.addConnection') }}</span>
                </el-dropdown-item>
                <el-dropdown-item command="group">
                  <el-icon><FolderAdd /></el-icon>
                  <span>{{ $t('sidebar.addGroup') }}</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <div v-show="!isServerListCollapsed" class="server-list">
          <div v-if="ungroupedServers.length > 0" class="server-group">
            <div v-if="groupedServers.length > 0" class="group-header group-header--static">
              <span class="group-label">{{ $t('sidebar.ungrouped') }}</span>
            </div>
            <div class="group-body">
              <div
                v-for="serverState in ungroupedServers"
                :key="serverState.server.id"
                class="server-item"
                :class="{ active: serverState.server.id === serverStore.activeServerId }"
                role="button"
                tabindex="0"
                @click="handleSelectServer(serverState.server.id!)"
                @keydown.enter.prevent="handleSelectServer(serverState.server.id!)"
                @keydown.space.prevent="handleSelectServer(serverState.server.id!)"
              >
                <span class="status-indicator" :class="getConnectionClass(serverState.server.id!)" aria-hidden="true" />
                <div class="server-info">
                  <span class="server-name text-ellipsis">{{ serverState.server.name }}</span>
                  <span class="server-host text-ellipsis tabular-nums">
                    {{ formatServerAddress(serverState.server) }}
                  </span>
                </div>
                <el-dropdown trigger="click" @command="(cmd: string) => handleServerAction(cmd, serverState.server)">
                  <button
                    type="button"
                    class="rail-more-btn more-btn"
                    :aria-label="`${serverState.server.name} ${$t('sidebar.actions.edit')}`"
                    @click.stop
                  >
                    <el-icon aria-hidden="true"><MoreFilled /></el-icon>
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="edit">
                        <el-icon><Edit /></el-icon>
                        <span>{{ $t('sidebar.actions.edit') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="duplicate">
                        <el-icon><CopyDocument /></el-icon>
                        <span>{{ $t('sidebar.actions.duplicate') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="move">
                        <el-icon><FolderOpened /></el-icon>
                        <span>{{ $t('sidebar.actions.moveToGroup') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="delete" divided>
                        <el-icon><Delete /></el-icon>
                        <span class="danger-item">{{ $t('sidebar.actions.delete') }}</span>
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </div>
          </div>

          <div
            v-for="group in groupedServers"
            :key="group.id"
            class="server-group"
          >
            <div class="group-header">
              <button
                type="button"
                class="group-title"
                :aria-expanded="!group.collapsed"
                @click="toggleGroup(group.id)"
              >
                <el-icon class="collapse-icon collapse-icon--group" :class="{ collapsed: group.collapsed }" aria-hidden="true">
                  <CaretBottom />
                </el-icon>
                <el-icon class="group-folder-icon" aria-hidden="true"><Folder /></el-icon>
                <span class="group-label text-ellipsis">{{ group.name }}</span>
                <span class="group-count tabular-nums">{{ group.servers.length }}</span>
              </button>
              <el-dropdown
                trigger="click"
                @command="(cmd: string) => handleGroupAction(cmd, group.id)"
              >
                <button
                  type="button"
                  class="rail-more-btn more-btn group-more-btn"
                  :aria-label="group.name"
                  @click.stop
                >
                  <el-icon aria-hidden="true"><MoreFilled /></el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="addConnection">
                      <el-icon><Connection /></el-icon>
                      <span>{{ $t('sidebar.addConnection') }}</span>
                    </el-dropdown-item>
                    <el-dropdown-item command="rename">
                      <el-icon><Edit /></el-icon>
                      <span>{{ $t('sidebar.actions.renameGroup') }}</span>
                    </el-dropdown-item>
                    <el-dropdown-item command="delete" divided>
                      <el-icon><Delete /></el-icon>
                      <span class="danger-item">{{ $t('sidebar.actions.deleteGroup') }}</span>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>

            <div v-show="!group.collapsed" class="group-body">
              <div
                v-for="serverState in group.servers"
                :key="serverState.server.id"
                class="server-item server-item--nested"
                :class="{ active: serverState.server.id === serverStore.activeServerId }"
                role="button"
                tabindex="0"
                @click="handleSelectServer(serverState.server.id!)"
                @keydown.enter.prevent="handleSelectServer(serverState.server.id!)"
                @keydown.space.prevent="handleSelectServer(serverState.server.id!)"
              >
                <span class="status-indicator" :class="getConnectionClass(serverState.server.id!)" aria-hidden="true" />
                <div class="server-info">
                  <span class="server-name text-ellipsis">{{ serverState.server.name }}</span>
                  <span class="server-host text-ellipsis tabular-nums">
                    {{ formatServerAddress(serverState.server) }}
                  </span>
                </div>
                <el-dropdown trigger="click" @command="(cmd: string) => handleServerAction(cmd, serverState.server)">
                  <button
                    type="button"
                    class="rail-more-btn more-btn"
                    :aria-label="`${serverState.server.name} ${$t('sidebar.actions.edit')}`"
                    @click.stop
                  >
                    <el-icon aria-hidden="true"><MoreFilled /></el-icon>
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="edit">
                        <el-icon><Edit /></el-icon>
                        <span>{{ $t('sidebar.actions.edit') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="duplicate">
                        <el-icon><CopyDocument /></el-icon>
                        <span>{{ $t('sidebar.actions.duplicate') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="move">
                        <el-icon><FolderOpened /></el-icon>
                        <span>{{ $t('sidebar.actions.moveToGroup') }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item command="delete" divided>
                        <el-icon><Delete /></el-icon>
                        <span class="danger-item">{{ $t('sidebar.actions.delete') }}</span>
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </div>
          </div>

          <!-- 空状态 -->
          <div v-if="serverStore.servers.length === 0" class="rail-empty">
            <p class="rail-empty__text">{{ $t('sidebar.noServer') }}</p>
            <p class="rail-empty__guide">{{ $t('sidebar.noServerGuide') }}</p>
          </div>
        </div>
      </section>

      <!-- 分隔线 -->
      <div v-if="serverStore.activeServer" class="rail-divider" role="separator" />

      <!-- 订阅列表区域 -->
      <section v-if="serverStore.activeServer" class="section section--subscriptions">
        <div class="section-header">
          <button
            type="button"
            class="section-title-wrapper"
            :aria-expanded="!isSubscriptionListCollapsed"
            @click="isSubscriptionListCollapsed = !isSubscriptionListCollapsed"
          >
            <el-icon class="collapse-icon" :class="{ collapsed: isSubscriptionListCollapsed }" aria-hidden="true">
              <CaretBottom />
            </el-icon>
            <span class="section-title">{{ $t('sidebar.subscription') }}</span>
            <span v-if="currentSubscriptions.length > 0" class="section-count tabular-nums">
              {{ currentSubscriptions.length }}
            </span>
          </button>
          <button
            type="button"
            class="rail-add-btn"
            :aria-label="$t('sidebar.addSubscription')"
            :title="$t('sidebar.addSubscription')"
            @click="handleAddSubscription"
          >
            <el-icon aria-hidden="true"><Plus /></el-icon>
          </button>
        </div>

        <SubscriptionTopicTree
          v-show="!isSubscriptionListCollapsed"
          :subscriptions="currentSubscriptions"
          :runtime-states="currentSubscriptionStates"
          :loading="subscriptionStore.loading"
          @toggle="handleToggleSubscription"
          @edit="handleEditSubscription"
          @delete="handleDeleteSubscription"
          @retry="handleRetrySubscription"
          @publish="handleUseSubscriptionForPublish"
        />
      </section>
    </div>

    <!-- 底部 4 合 1 工具坞（替代底部常驻命令栏） -->
    <nav class="sidebar-dock" :aria-label="$t('sidebar.tools.navLabel')">
      <el-tooltip
        :content="hasActiveServer ? $t('publish.openTemplates') : $t('sidebar.tools.selectServerFirst')"
        placement="top"
      >
        <button
          type="button"
          class="dock-btn"
          :class="{ 'is-unavailable': !hasActiveServer }"
          :aria-disabled="!hasActiveServer"
          :aria-label="$t('publish.openTemplates')"
          @click="emit('openTemplates')"
        >
          <el-icon aria-hidden="true"><FolderOpened /></el-icon>
          <span>{{ $t('sidebar.tools.templates') }}</span>
        </button>
      </el-tooltip>
      <el-tooltip
        :content="hasActiveServer ? $t('publish.openScripts') : $t('sidebar.tools.selectServerFirst')"
        placement="top"
      >
        <button
          type="button"
          class="dock-btn"
          :class="{ 'is-unavailable': !hasActiveServer }"
          :aria-disabled="!hasActiveServer"
          :aria-label="$t('publish.openScripts')"
          @click="emit('openScripts')"
        >
          <el-icon aria-hidden="true"><Document /></el-icon>
          <span>{{ $t('sidebar.tools.scripts') }}</span>
        </button>
      </el-tooltip>
      <el-tooltip
        :content="hasActiveServer ? $t('env.title') : $t('sidebar.tools.selectServerFirst')"
        placement="top"
      >
        <button
          type="button"
          class="dock-btn"
          :class="{ 'is-unavailable': !hasActiveServer }"
          :aria-disabled="!hasActiveServer"
          :aria-label="$t('env.title')"
          @click="emit('openEnv')"
        >
          <el-icon aria-hidden="true"><Key /></el-icon>
          <span>{{ $t('sidebar.tools.env') }}</span>
        </button>
      </el-tooltip>
      <el-tooltip :content="$t('header.settings')" placement="top">
        <button
          type="button"
          class="dock-btn"
          :aria-label="$t('header.settings')"
          @click="emit('settings')"
        >
          <el-icon aria-hidden="true"><Setting /></el-icon>
          <span>{{ $t('sidebar.tools.settings') }}</span>
        </button>
      </el-tooltip>
    </nav>

    <!-- Server 表单对话框 -->
    <ServerFormDialog
      v-model:visible="showServerDialog"
      :server="editingServer"
      :initial-group-id="pendingGroupId"
      @saved="handleServerSaved"
    />

    <!-- 订阅对话框 -->
    <el-dialog
      v-model="showSubDialog"
      :title="isEditingSubscription ? $t('sidebar.editSubscription') : $t('sidebar.addSubscription')"
      width="420px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form :model="subFormData" label-width="80px">
        <el-form-item :label="$t('sidebar.topic')">
          <el-input v-model="subFormData.topic" placeholder="e.g., sensor/+/temperature" spellcheck="false" />
        </el-form-item>
        <el-form-item :label="$t('publish.qos')">
          <el-radio-group v-model="subFormData.qos">
            <el-radio-button :value="0">QoS 0</el-radio-button>
            <el-radio-button :value="1">QoS 1</el-radio-button>
            <el-radio-button :value="2">QoS 2</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="$t('sidebar.colorMark')">
          <div class="color-picker-container">
            <div class="color-options">
              <button
                v-for="color in colorOptions"
                :key="color"
                type="button"
                class="color-option"
                :class="{ active: subFormData.color === color }"
                :style="{ backgroundColor: color }"
                :aria-label="color"
                @click="subFormData.color = color"
              />
              <button
                type="button"
                class="color-option no-color"
                :class="{ active: !subFormData.color }"
                :title="$t('sidebar.noColor')"
                :aria-label="$t('sidebar.noColor')"
                @click="subFormData.color = ''"
              >
                <el-icon aria-hidden="true"><Close /></el-icon>
              </button>
            </div>
            <el-color-picker
              v-model="subFormData.color"
              size="small"
              show-alpha
              :predefine="colorOptions"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSubDialog = false">{{ $t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="subLoading" @click="handleConfirmSubscription">
          {{ isEditingSubscription ? $t('common.save') : $t('sidebar.subscribe') }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="showPublishTopicDialog"
      :title="$t('sidebar.topicTree.publishDialog.title')"
      width="420px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-form-item :label="$t('sidebar.topicTree.publishDialog.filter')">
          <el-input :model-value="publishSubscription?.topic" readonly />
        </el-form-item>
        <el-form-item :label="$t('sidebar.topicTree.publishDialog.topic')">
          <el-input
            v-model="publishTopicDraft"
            :placeholder="$t('sidebar.topicTree.publishDialog.placeholder')"
            spellcheck="false"
            @keyup.enter="handleConfirmPublishTopic"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showPublishTopicDialog = false">
          {{ $t('common.cancel') }}
        </el-button>
        <el-button type="primary" @click="handleConfirmPublishTopic">
          {{ $t('sidebar.topicTree.actions.publish') }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="showMoveServerDialog"
      :title="$t('sidebar.actions.moveToGroup')"
      width="420px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form label-width="90px">
        <el-form-item :label="$t('server.name')">
          <span class="move-server-name">{{ movingServer?.name }}</span>
        </el-form-item>
        <el-form-item :label="$t('server.group')">
          <el-select
            v-model="movingTargetGroupId"
            style="width: 100%"
            :placeholder="$t('server.groupPlaceholder')"
          >
            <el-option :label="$t('sidebar.ungrouped')" value="__ungrouped__" />
            <el-option
              v-for="group in serverStore.groups"
              :key="group.id"
              :label="group.name"
              :value="group.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showMoveServerDialog = false">{{ $t('common.cancel') }}</el-button>
        <el-button type="primary" @click="handleConfirmMoveServer">
          {{ $t('common.confirm') }}
        </el-button>
      </template>
    </el-dialog>
  </aside>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { getVersion } from "@tauri-apps/api/app";
import {
  Plus,
  MoreFilled,
  Edit,
  Delete,
  Close,
  CopyDocument,
  Connection,
  Moon,
  Sunny,
  Platform,
  CaretBottom,
  Folder,
  FolderAdd,
  FolderOpened,
  Document,
  Key,
  Setting,
} from "@element-plus/icons-vue";
import { useAppStore } from "@/stores/app";
import { useUpdaterStore } from "@/stores/updater";
import { useUpdateDraft } from "@/composables/useUpdateProtection";
import { useServerStore } from "@/stores/server";
import { useSubscriptionStore } from "@/stores/subscription";
import { useMqttStore } from "@/stores/mqtt";
import { ElMessage, ElMessageBox } from "element-plus";
import ServerFormDialog from "@/components/mqtt/ServerFormDialog.vue";
import SubscriptionTopicTree from "@/components/mqtt/SubscriptionTopicTree.vue";
import { validatePublishTopic } from "@/utils/mqttErrorHandler";
import type { MqttServer, Subscription } from "@/types/mqtt";

const emit = defineEmits<{
  openTemplates: [];
  openScripts: [];
  openEnv: [];
  settings: [];
}>();

const { t } = useI18n();

const appStore = useAppStore();
const updater = useUpdaterStore();
const serverStore = useServerStore();
const subscriptionStore = useSubscriptionStore();
const mqttStore = useMqttStore();
const appVersion = ref("");
const isServerListCollapsed = ref(false);
const isSubscriptionListCollapsed = ref(false);
const pendingGroupId = ref<string | null>(null);

const formatServerAddress = (server: MqttServer): string => {
  const protocol = server.protocol ?? (server.use_tls ? "mqtts" : "mqtt");
  const address = `${protocol}://${server.host}:${server.port}`;

  if ((protocol === "ws" || protocol === "wss") && server.websocket_path?.trim()) {
    const path = server.websocket_path.trim();
    return path.startsWith("/") ? `${address}${path}` : `${address}/${path}`;
  }

  return address;
};

const getConnectionClass = (serverId: number): string => {
  return mqttStore.getConnectionStatus(serverId);
};

const hasActiveServer = computed(() => Boolean(serverStore.activeServerId));

const currentSubscriptions = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return [];
  return subscriptionStore.getSubscriptionsByServer(serverId);
});

const currentSubscriptionStates = computed(() => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return new Map();
  return mqttStore.subscriptionStates.get(serverId) ?? new Map();
});

const ungroupedServers = computed(() => {
  return serverStore.servers.filter(
    (serverState) => !serverStore.getGroupIdForServer(serverState.server.id)
  );
});

const groupedServers = computed(() => {
  return serverStore.groups.map((group) => ({
    id: group.id,
    name: group.name,
    collapsed: serverStore.isGroupCollapsed(group.id),
    servers: serverStore.servers.filter(
      (serverState) => serverStore.getGroupIdForServer(serverState.server.id) === group.id
    ),
  }));
});

const themeLabel = computed(() => {
  switch (appStore.theme) {
    case "light":
      return t("sidebar.theme.light");
    case "dark":
      return t("sidebar.theme.dark");
    case "auto":
      return t("sidebar.theme.auto");
    default:
      return t("sidebar.theme.light");
  }
});

onMounted(async () => {
  serverStore.fetchServers();
  try {
    appVersion.value = await getVersion();
  } catch {
    appVersion.value = "1.0.0";
  }
});

watch(
  () => serverStore.activeServerId,
  (serverId) => {
    if (serverId) {
      subscriptionStore.fetchSubscriptions(serverId);
    }
  },
  { immediate: true }
);

// ===== Server 相关 =====
const showServerDialog = ref(false);
const editingServer = ref<MqttServer | null>(null);
const showMoveServerDialog = ref(false);
const movingServer = ref<MqttServer | null>(null);
const movingTargetGroupId = ref("__ungrouped__");

const handleAddServer = (groupId: string | null = null) => {
  pendingGroupId.value = groupId;
  editingServer.value = null;
  showServerDialog.value = true;
};

const handleCreateMenuCommand = (command: string) => {
  if (command === "connection") {
    handleAddServer();
    return;
  }

  if (command === "group") {
    handleAddGroup();
  }
};

const handleSelectServer = (id: number) => {
  serverStore.setActiveServer(id);
};

const handleServerAction = async (command: string, server: MqttServer) => {
  switch (command) {
    case "edit":
      pendingGroupId.value = serverStore.getGroupIdForServer(server.id);
      editingServer.value = server;
      showServerDialog.value = true;
      break;
    case "duplicate":
      await serverStore.duplicateServer(server.id!);
      ElMessage.success(t("server.duplicateSuccess"));
      break;
    case "move":
      await handleMoveServer(server);
      break;
    case "delete":
      try {
        await ElMessageBox.confirm(
          t("sidebar.deleteServerConfirm", { name: server.name }),
          t("common.confirm"),
          {
            confirmButtonText: t("common.delete"),
            cancelButtonText: t("common.cancel"),
            type: "warning",
          }
        );
        await serverStore.removeServer(server.id!);
        ElMessage.success(t("server.deleteSuccess"));
      } catch {
        // 用户取消
      }
      break;
  }
};

const handleServerSaved = () => {
  pendingGroupId.value = null;
};

const handleAddGroup = async () => {
  try {
    const { value } = await ElMessageBox.prompt(
      t("sidebar.groupNamePrompt"),
      t("sidebar.addGroup"),
      {
        confirmButtonText: t("common.confirm"),
        cancelButtonText: t("common.cancel"),
        inputPattern: /\S+/,
        inputErrorMessage: t("errors.inputName"),
      }
    );

    const name = value.trim();
    if (!name) return;
    serverStore.createGroup(name);
    ElMessage.success(t("sidebar.groupCreated"));
  } catch {
    // 用户取消
  }
};

const toggleGroup = (groupId: string) => {
  serverStore.toggleGroupCollapsed(groupId);
};

const handleGroupAction = async (command: string, groupId: string) => {
  const group = serverStore.groups.find((item) => item.id === groupId);
  if (!group) return;

  switch (command) {
    case "addConnection":
      handleAddServer(groupId);
      break;
    case "rename":
      try {
        const { value } = await ElMessageBox.prompt(
          t("sidebar.groupRenamePrompt"),
          t("sidebar.actions.renameGroup"),
          {
            confirmButtonText: t("common.save"),
            cancelButtonText: t("common.cancel"),
            inputValue: group.name,
            inputPattern: /\S+/,
            inputErrorMessage: t("errors.inputName"),
          }
        );

        const name = value.trim();
        if (!name) return;
        serverStore.renameGroup(groupId, name);
        ElMessage.success(t("success.saved"));
      } catch {
        // 用户取消
      }
      break;
    case "delete":
      try {
        await ElMessageBox.confirm(
          t("sidebar.deleteGroupConfirm", { name: group.name }),
          t("common.confirm"),
          {
            confirmButtonText: t("common.delete"),
            cancelButtonText: t("common.cancel"),
            type: "warning",
          }
        );
        serverStore.deleteGroup(groupId);
        ElMessage.success(t("success.deleted"));
      } catch {
        // 用户取消
      }
      break;
  }
};

const handleMoveServer = async (server: MqttServer) => {
  const currentGroupId = serverStore.getGroupIdForServer(server.id);
  movingServer.value = server;
  movingTargetGroupId.value = currentGroupId ?? "__ungrouped__";
  showMoveServerDialog.value = true;
};

const handleConfirmMoveServer = () => {
  if (!movingServer.value?.id) return;

  serverStore.assignServerToGroup(
    movingServer.value.id,
    movingTargetGroupId.value === "__ungrouped__" ? null : movingTargetGroupId.value
  );
  showMoveServerDialog.value = false;
  movingServer.value = null;
  ElMessage.success(t("success.saved"));
};

const handleVersionClick = async () => {
  if (updater.info?.hasUpdate) updater.deferred = false;
};

// ===== 订阅相关 =====
const showSubDialog = ref(false);
const subLoading = ref(false);
const isEditingSubscription = ref(false);
const editingSubscriptionId = ref<number | null>(null);
const editingOldTopic = ref("");
const showPublishTopicDialog = ref(false);
const publishSubscription = ref<Subscription | null>(null);
const publishTopicDraft = ref("");

const colorOptions = [
  "#EF4444",
  "#F59E0B",
  "#EAB308",
  "#22C55E",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
];

const subFormData = reactive({
  topic: "",
  qos: 0,
  color: "",
});
const subscriptionDraft = useUpdateDraft("subscription", () => subFormData, () => showSubDialog.value);

const handleAddSubscription = () => {
  subFormData.topic = "";
  subFormData.qos = 0;
  subFormData.color = "";
  isEditingSubscription.value = false;
  editingSubscriptionId.value = null;
  editingOldTopic.value = "";
  subscriptionDraft.markSaved();
  showSubDialog.value = true;
};

const handleEditSubscription = (sub: Subscription) => {
  subFormData.topic = sub.topic;
  subFormData.qos = sub.qos;
  subFormData.color = sub.color || "";
  isEditingSubscription.value = true;
  editingSubscriptionId.value = sub.id!;
  editingOldTopic.value = sub.topic;
  subscriptionDraft.markSaved();
  showSubDialog.value = true;
};

const handleDeleteSubscription = async (sub: Subscription) => {
  try {
    await ElMessageBox.confirm(t("sidebar.deleteSubscriptionConfirm", { topic: sub.topic }), t("common.confirm"), {
      confirmButtonText: t("common.confirm"),
      cancelButtonText: t("common.cancel"),
      type: "warning",
    });
    await subscriptionStore.removeSubscription(
      sub.id!,
      serverStore.activeServerId!,
      sub.topic
    );
    ElMessage.success(t("success.unsubscribed"));
  } catch (error) {
    if (error !== "cancel") {
      ElMessage.error(`${t("errors.unsubscribeFailed")}: ${error}`);
    }
  }
};

const handleToggleSubscription = async (sub: Subscription, isActive: boolean) => {
  try {
    await subscriptionStore.toggleSubscription(
      sub.id!,
      serverStore.activeServerId!,
      sub.topic,
      sub.qos,
      isActive
    );
    ElMessage.success(t("success.saved"));
  } catch (error) {
    ElMessage.error(`${t("errors.subscribeFailed")}: ${error}`);
  }
};

const handleRetrySubscription = async (sub: Subscription) => {
  const serverId = serverStore.activeServerId;
  if (!serverId) return;

  try {
    await subscriptionStore.retrySubscription(serverId, sub);
    ElMessage.success(
      sub.is_active ? t("success.resumed") : t("success.paused")
    );
  } catch (error) {
    ElMessage.error(`${t("errors.subscribeFailed")}: ${error}`);
  }
};

function copySubscriptionToPublish(sub: Subscription, topic: string) {
  appStore.setCopyToPublish({
    topic,
    payload: "",
    qos: sub.qos,
    retain: false,
    payloadType: "text",
  });
  ElMessage.success(t("sidebar.topicTree.publishLoaded"));
}

const handleUseSubscriptionForPublish = (sub: Subscription) => {
  const validation = validatePublishTopic(sub.topic);
  if (validation.valid) {
    copySubscriptionToPublish(sub, sub.topic);
    return;
  }

  publishSubscription.value = sub;
  publishTopicDraft.value = sub.topic;
  showPublishTopicDialog.value = true;
};

const handleConfirmPublishTopic = () => {
  const sub = publishSubscription.value;
  if (!sub) return;

  const validation = validatePublishTopic(publishTopicDraft.value);
  if (!validation.valid) {
    ElMessage.warning(validation.error || t("errors.inputTopic"));
    return;
  }

  copySubscriptionToPublish(sub, publishTopicDraft.value);
  showPublishTopicDialog.value = false;
  publishSubscription.value = null;
};

const handleConfirmSubscription = async () => {
  if (!subFormData.topic.trim()) {
    ElMessage.warning(t("errors.inputTopic"));
    return;
  }

  const serverId = serverStore.activeServerId;
  if (!serverId) {
    ElMessage.warning(t("errors.selectServer"));
    return;
  }

  subLoading.value = true;
  const savedDraft = subscriptionDraft.snapshot();
  try {
    if (isEditingSubscription.value && editingSubscriptionId.value) {
      await subscriptionStore.updateSubscription(serverId, editingOldTopic.value, {
        id: editingSubscriptionId.value,
        topic: subFormData.topic,
        qos: subFormData.qos,
        color: subFormData.color || undefined,
      });
      ElMessage.success(t("success.saved"));
    } else {
      const newSub = await subscriptionStore.addSubscription(
        serverId,
        subFormData.topic,
        subFormData.qos
      );
      if (subFormData.color && newSub.id) {
        await subscriptionStore.updateSubscription(serverId, subFormData.topic, {
          id: newSub.id,
          color: subFormData.color,
        });
      }
      ElMessage.success(t("success.saved"));
    }
    subscriptionDraft.markSaved(savedDraft);
    showSubDialog.value = false;
  } catch (error) {
    console.error("Subscribe failed:", error);
    ElMessage.error(`${t("errors.subscribeFailed")}: ${error}`);
  } finally {
    subLoading.value = false;
  }
};

defineExpose({
  openAddServer: () => handleAddServer(),
  openAddSubscription: () => handleAddSubscription(),
});
</script>

<style scoped lang="scss">
.sidebar {
  height: 100%;
  background-color: var(--rail-bg);
  color: var(--rail-text);
  border-right: 1px solid var(--rail-border);
  display: flex;
  flex-direction: column;
  user-select: none;
}

.sidebar-header {
  height: var(--header-height);
  padding: 0 14px;
  border-bottom: 1px solid var(--rail-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  user-select: none;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.logo-bar {
  width: 4px;
  height: 18px;
  border-radius: 2px;
  background-color: var(--rail-accent);
  flex-shrink: 0;
}

.logo-text {
  font-size: var(--font-size-lg);
  font-weight: 700;
  color: var(--rail-text);
  letter-spacing: -0.015em;
  white-space: nowrap;
}

.version-tag {
  border: 0;
  background: transparent;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--rail-text-muted);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: default;

  &.has-update {
    color: var(--rail-accent);
    background-color: var(--rail-accent-bg);
    cursor: pointer;

    &:hover {
      background-color: color-mix(in srgb, var(--rail-accent) 26%, transparent);
    }
  }
}

.update-dot {
  width: 6px;
  height: 6px;
  background-color: #ef4444;
  border-radius: 50%;
}

.rail-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: var(--app-control-radius);
  border: 1px solid transparent;
  background: transparent;
  color: var(--rail-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;

  &:hover {
    background-color: var(--rail-surface);
    color: var(--rail-text);
  }
}

.sidebar-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;

  &::-webkit-scrollbar-thumb {
    background-color: rgba(148, 163, 184, 0.25);

    &:hover {
      background-color: rgba(148, 163, 184, 0.45);
    }
  }
}

.section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.section--subscriptions {
  flex: 1;
  min-height: 0;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 4px;
}

.section-title-wrapper {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  padding: 2px 4px;
  border-radius: 4px;
  cursor: pointer;
  color: var(--rail-text-muted);
  transition: color 150ms ease;

  &:hover {
    color: var(--rail-text);
  }
}

.collapse-icon {
  font-size: 11px;
  transition: transform 150ms ease;

  &.collapsed {
    transform: rotate(-90deg);
  }
}

.section-title {
  font-size: var(--font-size-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.section-count {
  font-size: var(--font-size-xs);
  color: var(--rail-text-muted);
  font-family: var(--app-font-mono);
}

.rail-add-btn {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  border: 1px solid var(--rail-border);
  background-color: var(--rail-surface);
  color: var(--rail-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;

  &:hover {
    background-color: var(--primary-fill, var(--primary-color));
    border-color: var(--primary-fill, var(--primary-color));
    color: var(--primary-button-text);
  }
}

.rail-divider {
  height: 1px;
  background-color: var(--rail-border);
  margin: 2px 4px;
}

.server-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.server-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 5px;
  transition: background-color 150ms ease;

  &:hover {
    background-color: var(--rail-surface-hover);

    .group-more-btn {
      opacity: 1;
    }
  }
}

.group-header--static {
  padding-top: 2px;
  padding-bottom: 2px;

  &:hover {
    background-color: transparent;
  }
}

.group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
  color: var(--rail-text-secondary);
}

.group-folder-icon {
  font-size: 13px;
  color: var(--rail-text-muted);
  flex-shrink: 0;
}

.group-label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--rail-text-muted);
}

.group-count {
  font-size: var(--font-size-xs);
  color: var(--rail-text-muted);
  font-family: var(--app-font-mono);
  margin-left: auto;
}

.group-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.server-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 8px;
  border-radius: var(--app-control-radius);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease;

  &:hover {
    background-color: var(--rail-surface-hover);

    .more-btn {
      opacity: 1;
    }
  }

  &:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px var(--rail-accent);
  }

  &.active {
    background-color: var(--rail-surface);
    border-color: color-mix(in srgb, var(--rail-accent) 46%, var(--rail-border));
    box-shadow: var(--card-shadow);

    .server-name {
      color: var(--rail-text);
    }

    .more-btn {
      opacity: 0.78;
    }
  }
}

.server-item--nested {
  margin-left: 14px;
}

.server-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.server-name {
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--rail-text);
  line-height: 1.3;
}

.server-host {
  font-size: var(--font-size-xs);
  font-family: var(--app-font-mono);
  color: var(--rail-text-muted);
  line-height: 1.3;
}

.rail-more-btn {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: 0;
  background: transparent;
  color: var(--rail-text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 150ms ease, background-color 150ms ease, color 150ms ease;

  &:hover,
  &:focus-visible {
    opacity: 1;
    background-color: var(--rail-surface-hover);
    color: var(--rail-text);
  }
}

.collapse-icon--group {
  font-size: 11px;
  color: var(--rail-text-muted);
}

.rail-empty {
  padding: 16px 10px;
  border-radius: var(--app-control-radius);
  background-color: var(--rail-bg-subtle);
  border: 1px dashed var(--rail-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
}

.rail-empty__text {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--rail-text-secondary);
}

.rail-empty__guide {
  font-size: var(--font-size-xs);
  color: var(--rail-text-muted);
}

.sidebar-dock {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 8px;
  background-color: var(--rail-bg-subtle);
  border-top: 1px solid var(--rail-border);
}

.dock-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 6px 4px;
  border-radius: var(--app-control-radius);
  border: 1px solid transparent;
  background: transparent;
  color: var(--rail-text-secondary);
  font-size: var(--font-size-xs);
  font-weight: 500;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;

  .el-icon {
    font-size: 15px;
  }

  &:hover {
    background-color: var(--rail-surface);
    color: var(--rail-text);
  }

  &:focus-visible {
    outline: 2px solid transparent;
    box-shadow: 0 0 0 2px var(--rail-accent);
  }

  &.is-unavailable {
    opacity: 0.45;
  }
}

.danger-item {
  color: var(--el-color-danger);
}

.color-picker-container {
  display: flex;
  align-items: center;
  gap: 12px;
}

.color-options {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.color-option {
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 4px;
  cursor: pointer;
  border: 2px solid transparent;
  transition: transform 150ms ease, border-color 150ms ease;
  display: flex;
  align-items: center;
  justify-content: center;

  &:hover {
    transform: scale(1.08);
  }

  &.active {
    border-color: var(--app-text-color);
    box-shadow: 0 0 0 2px var(--card-bg);
  }

  &.no-color {
    background-color: var(--surface-subtle);
    border: 1px dashed var(--app-border-color);

    .el-icon {
      font-size: 12px;
      color: var(--app-text-secondary);
    }
  }
}

.move-server-name {
  color: var(--app-text-color);
  font-weight: 500;
}
</style>
