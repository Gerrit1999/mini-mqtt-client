<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { ChatDotRound, Clock } from "@element-plus/icons-vue";
import MessageList from "./MessageList.vue";
import MessageHistoryPanel from "./MessageHistoryPanel.vue";
import { useServerStore } from "@/stores/server";
import { useMqttStore } from "@/stores/mqtt";

const emit = defineEmits<{
  addServer: [];
  addSubscription: [];
}>();

const serverStore = useServerStore();
const mqttStore = useMqttStore();

const activeTab = shallowRef<"live" | "history">("live");
const hasVisitedHistory = shallowRef(false);
const unseenLiveCount = shallowRef(0);

const activeServerId = computed(() => serverStore.activeServerId ?? null);

function switchTab(tab: "live" | "history") {
  activeTab.value = tab;
  if (tab === "history") {
    hasVisitedHistory.value = true;
  } else {
    unseenLiveCount.value = 0;
  }
}

watch(activeServerId, () => {
  unseenLiveCount.value = 0;
});

watch(
  () =>
    activeServerId.value
      ? mqttStore.getServerMessages(activeServerId.value)
      : undefined,
  (next, prev) => {
    if (activeTab.value !== "history" || !next || next.length === 0) return;
    const prevLast = prev?.at(-1);
    const nextLast = next.at(-1);
    if (nextLast && nextLast !== prevLast) {
      const delta = prev ? Math.max(1, next.length - prev.length) : next.length;
      unseenLiveCount.value += delta;
    }
  }
);

defineExpose({
  activeTab,
  hasVisitedHistory,
  unseenLiveCount,
  switchTab,
});
</script>

<template>
  <div class="message-panel">
    <MessageList
      v-show="activeTab === 'live'"
      class="message-panel__pane"
      @add-server="emit('addServer')"
      @add-subscription="emit('addSubscription')"
    >
      <template #mode-switch>
        <div
          class="mode-switch"
          role="tablist"
          :aria-label="$t('messages.title')"
        >
          <button
            type="button"
            role="tab"
            class="mode-switch__tab is-active"
            aria-selected="true"
            @click="switchTab('live')"
          >
            <el-icon aria-hidden="true"><ChatDotRound /></el-icon>
            <span>{{ $t("messages.tabs.live") }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="mode-switch__tab"
            aria-selected="false"
            @click="switchTab('history')"
          >
            <el-icon aria-hidden="true"><Clock /></el-icon>
            <span>{{ $t("messages.tabs.history") }}</span>
          </button>
        </div>
      </template>
    </MessageList>

    <MessageHistoryPanel
      v-if="hasVisitedHistory"
      v-show="activeTab === 'history'"
      class="message-panel__pane"
      :active="activeTab === 'history'"
    >
      <template #mode-switch>
        <div
          class="mode-switch"
          role="tablist"
          :aria-label="$t('messages.title')"
        >
          <button
            type="button"
            role="tab"
            class="mode-switch__tab"
            aria-selected="false"
            @click="switchTab('live')"
          >
            <el-icon aria-hidden="true"><ChatDotRound /></el-icon>
            <span>{{ $t("messages.tabs.live") }}</span>
            <span
              v-if="unseenLiveCount > 0"
              class="mode-switch__badge tabular-nums"
            >
              {{ unseenLiveCount > 99 ? "99+" : unseenLiveCount }}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            class="mode-switch__tab is-active"
            aria-selected="true"
            @click="switchTab('history')"
          >
            <el-icon aria-hidden="true"><Clock /></el-icon>
            <span>{{ $t("messages.tabs.history") }}</span>
          </button>
        </div>
      </template>
    </MessageHistoryPanel>
  </div>
</template>

<style scoped lang="scss">
.message-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.message-panel__pane {
  flex: 1;
  min-height: 0;
}

.mode-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--app-control-radius);
  background-color: var(--surface-subtle);
  border: 1px solid var(--app-border-color);
}

.mode-switch__tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: calc(var(--app-control-radius) - 2px);
  background: transparent;
  color: var(--app-text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: var(--app-control-transition);

  .el-icon {
    font-size: 13px;
  }

  &:hover:not(.is-active) {
    color: var(--app-text-color);
    background-color: var(--surface-hover);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--app-control-focus-ring);
  }

  &.is-active {
    background-color: var(--primary-color);
    color: var(--primary-button-text);
  }
}

.mode-switch__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background-color: var(--primary-light);
  color: var(--primary-color);
  font-family: var(--app-font-mono);
  font-size: 10px;
  font-weight: 700;
}
</style>
