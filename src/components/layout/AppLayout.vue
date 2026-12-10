<template>
  <div class="app-layout" :class="{ 'is-sidebar-open': mobileSidebarOpen }">
    <div
      v-if="mobileSidebarOpen"
      class="sidebar-backdrop"
      @click="mobileSidebarOpen = false"
    />
    <Sidebar
      ref="sidebarRef"
      class="app-sidebar"
      :inert="isMobileViewport && !mobileSidebarOpen ? true : undefined"
      @open-templates="handleDrawerAction('openTemplates')"
      @open-scripts="handleDrawerAction('openScripts')"
      @open-env="handleDrawerAction('openEnv')"
      @settings="handleDrawerAction('settings')"
    />
    <div class="app-main">
      <Header
        class="app-header"
        :sidebar-open="mobileSidebarOpen"
        @add-server="emit('addServer')"
        @toggle-sidebar="mobileSidebarOpen = !mobileSidebarOpen"
      />
      <main class="app-content">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from "vue";
import Sidebar from "./Sidebar.vue";
import Header from "./Header.vue";

const sidebarRef = useTemplateRef<InstanceType<typeof Sidebar>>("sidebarRef");
const mobileSidebarOpen = shallowRef(false);
const isMobileViewport = shallowRef(false);

const emit = defineEmits<{
  openTemplates: [];
  openScripts: [];
  openEnv: [];
  settings: [];
  addServer: [];
}>();

function syncViewport() {
  if (typeof window === "undefined") return;
  isMobileViewport.value = window.innerWidth <= 768;
  if (!isMobileViewport.value) {
    mobileSidebarOpen.value = false;
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && mobileSidebarOpen.value) {
    mobileSidebarOpen.value = false;
  }
}

onMounted(() => {
  syncViewport();
  window.addEventListener("resize", syncViewport);
  window.addEventListener("keydown", handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", syncViewport);
  window.removeEventListener("keydown", handleKeydown);
});

function handleDrawerAction(action: "openTemplates" | "openScripts" | "openEnv" | "settings") {
  mobileSidebarOpen.value = false;
  if (action === "openTemplates") emit("openTemplates");
  else if (action === "openScripts") emit("openScripts");
  else if (action === "openEnv") emit("openEnv");
  else emit("settings");
}

function openAddServer() {
  mobileSidebarOpen.value = false;
  sidebarRef.value?.openAddServer();
}

function openAddSubscription() {
  mobileSidebarOpen.value = false;
  sidebarRef.value?.openAddSubscription();
}

defineExpose({
  openAddServer,
  openAddSubscription,
});
</script>

<style scoped lang="scss">
.app-layout {
  display: flex;
  width: 100%;
  height: 100%;
  background-color: var(--app-bg-color);
  overflow: hidden;
}

.app-sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
}

.sidebar-backdrop {
  display: none;
}

@media (max-width: 768px) {
  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 19;
    background-color: rgba(15, 23, 42, 0.45);
  }

  .app-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 20;
    width: min(276px, 82vw);
    transform: translateX(-100%);
    transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .app-layout.is-sidebar-open .app-sidebar {
    transform: translateX(0);
  }
}

.app-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
  background-color: var(--card-bg);
}

.app-header {
  flex-shrink: 0;
  height: var(--header-height);
}

.app-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
</style>
