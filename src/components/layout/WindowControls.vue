<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { getCurrentWindow } from "@tauri-apps/api/window";

const { t } = useI18n();

const isMaximized = shallowRef(false);
let unlistenResize: (() => void) | null = null;
let unmounted = false;

function getAppWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

async function syncMaximizedState() {
  const appWindow = getAppWindow();
  if (!appWindow) return;
  try {
    const maximized = await appWindow.isMaximized();
    if (!unmounted) {
      isMaximized.value = maximized;
    }
  } catch {
    // Ignore when running outside a Tauri desktop window.
  }
}

async function handleMinimize() {
  const appWindow = getAppWindow();
  if (!appWindow) return;
  try {
    await appWindow.minimize();
  } catch {
    // Ignore outside Tauri runtime.
  }
}

async function handleToggleMaximize() {
  const appWindow = getAppWindow();
  if (!appWindow) return;
  try {
    await appWindow.toggleMaximize();
    await syncMaximizedState();
  } catch {
    // Ignore outside Tauri runtime.
  }
}

async function handleClose() {
  const appWindow = getAppWindow();
  if (!appWindow) return;
  try {
    await appWindow.close();
  } catch {
    // Ignore outside Tauri runtime.
  }
}

onMounted(async () => {
  await syncMaximizedState();
  const appWindow = getAppWindow();
  if (!appWindow || unmounted) return;
  try {
    const unlisten = await appWindow.onResized(() => {
      void syncMaximizedState();
    });
    if (unmounted) {
      unlisten();
    } else {
      unlistenResize = unlisten;
    }
  } catch {
    // Ignore outside Tauri runtime.
  }
});

onBeforeUnmount(() => {
  unmounted = true;
  if (unlistenResize) {
    unlistenResize();
    unlistenResize = null;
  }
});
</script>

<template>
  <div class="window-controls" role="group" :aria-label="t('header.window.controls')">
    <button
      type="button"
      class="window-control-btn"
      :aria-label="t('header.window.minimize')"
      :title="t('header.window.minimize')"
      @click="handleMinimize"
    >
      <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
        <path d="M2 6h8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
      </svg>
    </button>

    <button
      type="button"
      class="window-control-btn"
      :aria-label="isMaximized ? t('header.window.restore') : t('header.window.maximize')"
      :title="isMaximized ? t('header.window.restore') : t('header.window.maximize')"
      @click="handleToggleMaximize"
    >
      <svg v-if="isMaximized" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
        <path
          d="M4 3.5V2.2h5.8V8H8.5M2.2 4h5.8v5.8H2.2Z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.15"
          stroke-linejoin="round"
        />
      </svg>
      <svg v-else viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
        <rect
          x="2.2"
          y="2.2"
          width="7.6"
          height="7.6"
          rx="0.8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.15"
        />
      </svg>
    </button>

    <button
      type="button"
      class="window-control-btn window-control-btn--close"
      :aria-label="t('header.window.close')"
      :title="t('header.window.close')"
      @click="handleClose"
    >
      <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
        <path
          d="M2.5 2.5l7 7M9.5 2.5l-7 7"
          stroke="currentColor"
          stroke-width="1.25"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>

<style scoped lang="scss">
.window-controls {
  display: inline-flex;
  align-items: stretch;
  height: 100%;
  flex-shrink: 0;
  user-select: none;
}

.window-control-btn {
  width: 44px;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--app-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;

  &:hover {
    background-color: var(--surface-hover);
    color: var(--app-text-color);
  }

  &:active {
    background-color: var(--surface-subtle);
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--primary-color);
  }

  &--close {
    &:hover {
      background-color: #e81123;
      color: #ffffff;
    }

    &:active {
      background-color: #c50f1f;
      color: #ffffff;
    }
  }
}
</style>
