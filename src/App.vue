<template>
  <AppLayout
    ref="appLayoutRef"
    @open-templates="handleOpenTemplates"
    @open-scripts="handleOpenScripts"
    @open-env="handleOpenEnv"
    @settings="handleOpenSettings"
    @add-server="handleQuickAddServer"
  >
    <!-- 消息调试视图 -->
    <MainContent
      :scheduled-publish-running="isScheduledPublishRunning"
      :timed-message-running="isTimedMessageRunning"
      @save-template="handleSaveTemplate"
      @open-templates="handleOpenTemplates"
      @scheduled-publish="handleScheduledPublish"
      @update:timed-message-running="handleTimedMessageRunningChange"
      @add-server="handleQuickAddServer"
      @add-subscription="handleQuickAddSubscription"
    />
  </AppLayout>

  <!-- 模板管理抽屉 -->
  <el-drawer
    v-model="showTemplateDrawer"
    :title="$t('template.drawerTitle')"
    direction="rtl"
    size="min(480px, 100vw)"
    :close-on-click-modal="true"
  >
    <TemplateDrawer
      v-if="activeServerId"
      :server-id="activeServerId"
      @use="handleUseTemplate"
    />
  </el-drawer>

  <!-- 保存模板对话框 -->
  <TemplateDialog
    v-model:visible="showSaveTemplateDialog"
    :template="templateToSave"
    :server-id="activeServerId ?? 0"
    :categories="templateCategories"
    @saved="handleTemplateSaved"
  />

  <!-- 定时发布对话框 -->
  <ScheduledPublishDialog
    v-model:visible="showScheduledPublishDialog"
    :server-id="activeServerId ?? 0"
    @running-change="handleScheduledPublishRunningChange"
  />

  <!-- 系统设置对话框 -->
  <SettingsDialog v-model:visible="showSettingsDialog" />
  <UpdateStatus />

  <!-- 脚本管理对话框 -->
  <ScriptDialog
    v-model:visible="showScriptDialog"
    :server-id="activeServerId ?? 0"
  />

  <!-- 环境变量抽屉 -->
  <el-drawer
    v-model="showEnvDrawer"
    :title="$t('env.drawerTitle')"
    direction="rtl"
    size="min(480px, 100vw)"
    :close-on-click-modal="true"
  >
    <EnvDrawer
      v-if="activeServerId"
      :server-id="activeServerId"
    />
  </el-drawer>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import AppLayout from "@/components/layout/AppLayout.vue";
import MainContent from "@/components/mqtt/MainContent.vue";
import TemplateDrawer from "@/components/template/TemplateDrawer.vue";
import TemplateDialog from "@/components/template/TemplateDialog.vue";
import ScheduledPublishDialog from "@/components/mqtt/ScheduledPublishDialog.vue";
import SettingsDialog from "@/components/settings/SettingsDialog.vue";
import ScriptDialog from "@/components/script/ScriptDialog.vue";
import EnvDrawer from "@/components/env/EnvDrawer.vue";
import UpdateStatus from "@/components/settings/UpdateStatus.vue";
import { useUpdaterStore } from "@/stores/updater";
import { useUpdateProtection } from "@/composables/useUpdateProtection";
import { useAppStore } from "@/stores/app";
import { useMqttStore } from "@/stores/mqtt";
import { useServerStore } from "@/stores/server";
import { useTemplateStore, type CommandTemplate, GLOBAL_TEMPLATE_SERVER_ID } from "@/stores/template";
import { ElMessage } from "element-plus";
import type { PayloadFormat } from "@/types/mqtt";

const { t } = useI18n();

const appLayoutRef = useTemplateRef<InstanceType<typeof AppLayout>>("appLayoutRef");
const appStore = useAppStore();
const updater = useUpdaterStore();
onUnmounted(() => { void updater.dispose().catch(error => console.error('Updater cleanup:', error)); });
const mqttStore = useMqttStore();
const serverStore = useServerStore();
const templateStore = useTemplateStore();

const activeServerId = computed(() => serverStore.activeServerId);
const templateCategories = computed(() => templateStore.categories);

const showTemplateDrawer = ref(false);
const showSaveTemplateDialog = ref(false);
const templateToSave = ref<CommandTemplate | null>(null);

const showScheduledPublishDialog = ref(false);
const isScheduledPublishRunning = ref(false);

const isTimedMessageRunning = ref(false);
useUpdateProtection('scheduled', () => isScheduledPublishRunning.value ? 'running' : false);
useUpdateProtection('timed', () => isTimedMessageRunning.value ? 'running' : false);

const showSettingsDialog = ref(false);
const showScriptDialog = ref(false);
const showEnvDrawer = ref(false);

onMounted(async () => {
  await appStore.initTheme();
  await appStore.initLocale();
  await appStore.initAppSettings();
  appStore.initAutoScroll();
  appStore.initContentLayout();
  try {
    await mqttStore.initListeners();
  } catch (error) {
    console.warn("MQTT event listeners unavailable outside Tauri:", error);
  }
  updater.initialize();
});

function handleQuickAddServer() {
  appLayoutRef.value?.openAddServer();
}

function handleQuickAddSubscription() {
  appLayoutRef.value?.openAddSubscription();
}

function handleSaveTemplate(data: { topic: string; payload: string; qos: number; retain: boolean; payloadType: PayloadFormat }) {
  if (!activeServerId.value) {
    ElMessage.warning(t('errors.selectServer'));
    return;
  }

  templateToSave.value = {
    server_id: GLOBAL_TEMPLATE_SERVER_ID,
    name: "",
    topic: data.topic,
    payload: data.payload,
    payload_type: data.payloadType,
    qos: data.qos as 0 | 1 | 2,
    retain: data.retain,
    use_count: 0,
  };

  templateStore.loadCategories(activeServerId.value);
  showSaveTemplateDialog.value = true;
}

function handleTemplateSaved() {
  showSaveTemplateDialog.value = false;
  templateToSave.value = null;
  ElMessage.success(t('template.saveSuccess'));
}

function handleOpenTemplates() {
  if (!activeServerId.value) {
    ElMessage.warning(t('errors.selectServer'));
    return;
  }
  showTemplateDrawer.value = true;
}

function handleUseTemplate(template: CommandTemplate) {
  appStore.setCopyToPublish({
    topic: template.topic,
    payload: template.payload,
    qos: template.qos,
    retain: template.retain,
    payloadType: template.payload_type,
  });
  showTemplateDrawer.value = false;
  ElMessage.success(`${t('template.loadSuccess')}: ${template.name}`);
}

function handleScheduledPublish() {
  if (!activeServerId.value) {
    ElMessage.warning(t('errors.selectServer'));
    return;
  }
  showScheduledPublishDialog.value = true;
}

function handleScheduledPublishRunningChange(running: boolean) {
  isScheduledPublishRunning.value = running;
}

function handleTimedMessageRunningChange(running: boolean) {
  isTimedMessageRunning.value = running;
}

function handleOpenSettings() {
  showSettingsDialog.value = true;
}

function handleOpenScripts() {
  if (!activeServerId.value) {
    ElMessage.warning(t('errors.selectServer'));
    return;
  }
  showScriptDialog.value = true;
}

function handleOpenEnv() {
  if (!activeServerId.value) {
    ElMessage.warning(t('errors.selectServer'));
    return;
  }
  showEnvDrawer.value = true;
}
</script>

<style>
/* App root style block kept for Vite Vue style descriptor stability */
</style>
