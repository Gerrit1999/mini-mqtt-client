<template>
  <div class="subscription-topic-tree">
    <el-input
      v-model="searchQuery"
      data-testid="topic-tree-search"
      class="topic-tree-search"
      size="small"
      clearable
      spellcheck="false"
      :prefix-icon="Search"
      :placeholder="t('sidebar.topicTree.searchPlaceholder')"
      :aria-label="t('sidebar.topicTree.searchPlaceholder')"
    />

    <el-tree
      v-loading="loading"
      class="topic-tree"
      :data="treeData"
      :props="treeProps"
      node-key="key"
      :indent="12"
      :default-expanded-keys="expandedKeys"
      :empty-text="emptyText"
    >
      <template #default="{ data }">
        <div
          class="topic-tree-node"
          :class="{ 'topic-tree-node--configured': data.subscriptions.length > 0 }"
        >
          <el-tooltip :content="nodeTooltip(data)" placement="top" :show-after="500">
            <span
              class="topic-node-label"
              :class="{ 'topic-node-label--empty': data.segment === '' }"
              :title="nodeTooltip(data)"
              :data-testid="`topic-label-${data.fullPath}`"
            >
              {{ displaySegment(data.segment) }}
            </span>
          </el-tooltip>

          <div
            v-if="data.subscriptions.length > 0"
            class="topic-node-configurations"
          >
            <div
              v-for="subscription in data.subscriptions"
              :key="subscription.id ?? `${subscription.topic}-${subscription.qos}`"
              class="topic-node-configuration"
              :data-subscription-id="subscription.id"
              @click.stop
              @keydown.stop
            >
              <span
                class="subscription-color"
                :class="{ 'subscription-color--empty': !subscription.color }"
                :style="subscription.color ? { backgroundColor: subscription.color } : undefined"
                aria-hidden="true"
              />

              <el-tooltip
                :content="statusTooltip(subscription)"
                placement="top"
                :show-after="300"
              >
                <span
                  class="subscription-status"
                  :class="`subscription-status--${displayStatus(subscription)}`"
                  :title="statusTooltip(subscription)"
                  :aria-label="statusTooltip(subscription)"
                  :data-testid="`subscription-status-${subscription.id}`"
                >
                  <el-icon aria-hidden="true">
                    <CircleCheck v-if="displayStatus(subscription) === 'active'" />
                    <Loading v-else-if="displayStatus(subscription) === 'pending'" />
                    <WarningFilled v-else-if="displayStatus(subscription) === 'failed'" />
                    <RemoveFilled v-else />
                  </el-icon>
                  <span class="visually-hidden">{{ statusLabel(subscription) }}</span>
                </span>
              </el-tooltip>

              <span
                class="subscription-qos tabular-nums"
                :class="`subscription-qos--${displayStatus(subscription)}`"
              >
                {{ qosLabel(subscription) }}
              </span>

              <button
                type="button"
                class="subscription-toggle"
                :class="{ 'subscription-toggle--active': subscription.is_active }"
                :disabled="displayStatus(subscription) === 'pending'"
                :aria-label="toggleLabel(subscription)"
                :aria-checked="subscription.is_active"
                role="switch"
                @click="emit('toggle', subscription, !subscription.is_active)"
              >
                <span class="subscription-toggle-knob" aria-hidden="true" />
              </button>

              <el-tooltip
                v-if="displayStatus(subscription) === 'failed'"
                :content="retryLabel(subscription)"
                placement="top"
              >
                <button
                  type="button"
                  class="topic-node-action"
                  :aria-label="retryLabel(subscription)"
                  @click.stop="emit('retry', subscription)"
                >
                  <el-icon aria-hidden="true"><RefreshRight /></el-icon>
                </button>
              </el-tooltip>

              <el-dropdown
                trigger="click"
                @command="(command: string) => handleAction(command, subscription)"
              >
                <button
                  type="button"
                  class="topic-node-action"
                  :disabled="displayStatus(subscription) === 'pending'"
                  :aria-label="t('sidebar.topicTree.actions.more', { topic: subscription.topic })"
                  @click.stop
                >
                  <el-icon aria-hidden="true"><MoreFilled /></el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="publish">
                      <el-icon><Promotion /></el-icon>
                      <span>{{ t('sidebar.topicTree.actions.publish') }}</span>
                    </el-dropdown-item>
                    <el-dropdown-item command="edit">
                      <el-icon><Edit /></el-icon>
                      <span>{{ t('sidebar.topicTree.actions.edit') }}</span>
                    </el-dropdown-item>
                    <el-dropdown-item command="delete" divided>
                      <el-icon><Delete /></el-icon>
                      <span class="danger-item">{{ t('sidebar.topicTree.actions.delete') }}</span>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </div>
      </template>
    </el-tree>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  CircleCheck,
  Delete,
  Edit,
  Loading,
  MoreFilled,
  Promotion,
  RefreshRight,
  RemoveFilled,
  Search,
  WarningFilled,
} from "@element-plus/icons-vue";
import type {
  Subscription,
  SubscriptionRuntimeState,
  SubscriptionRuntimeStatus,
} from "@/types/mqtt";
import {
  buildSubscriptionTopicTree,
  collectExpandedTopicNodeKeys,
  type SubscriptionTopicTreeNode,
} from "@/utils/subscriptionTopicTree";

const props = withDefaults(
  defineProps<{
    subscriptions: Subscription[];
    runtimeStates?: ReadonlyMap<string, SubscriptionRuntimeState>;
    loading?: boolean;
  }>(),
  {
    runtimeStates: () => new Map<string, SubscriptionRuntimeState>(),
    loading: false,
  }
);

const emit = defineEmits<{
  toggle: [subscription: Subscription, isActive: boolean];
  edit: [subscription: Subscription];
  delete: [subscription: Subscription];
  retry: [subscription: Subscription];
  publish: [subscription: Subscription];
}>();

const { t } = useI18n();
const searchQuery = ref("");
const treeProps = { children: "children", label: "segment" };

const treeData = computed(() =>
  buildSubscriptionTopicTree(props.subscriptions, searchQuery.value)
);

const expandedKeys = computed(() =>
  collectExpandedTopicNodeKeys(
    treeData.value,
    searchQuery.value.trim() ? Number.POSITIVE_INFINITY : 2
  )
);

const emptyText = computed(() =>
  searchQuery.value.trim()
    ? t("sidebar.topicTree.noMatches")
    : t("sidebar.topicTree.noSubscriptions")
);

function displaySegment(segment: string): string {
  return segment === "" ? t("sidebar.topicTree.emptyLevel") : segment;
}

function nodeTooltip(node: SubscriptionTopicTreeNode): string {
  return node.subscriptions[0]?.topic ?? (node.fullPath || "/");
}

function runtimeState(
  subscription: Subscription
): SubscriptionRuntimeState | undefined {
  return props.runtimeStates.get(subscription.topic);
}

function displayStatus(subscription: Subscription): SubscriptionRuntimeStatus {
  const state = runtimeState(subscription);
  if (state?.status === "pending" || state?.status === "failed") {
    return state.status;
  }
  if (!subscription.is_active) return "disabled";
  return state?.status === "active" ? "active" : "disabled";
}

function statusLabel(subscription: Subscription): string {
  return t(`sidebar.topicTree.status.${displayStatus(subscription)}`);
}

function statusTooltip(subscription: Subscription): string {
  const label = statusLabel(subscription);
  const error = runtimeState(subscription)?.error;
  return error ? `${label}: ${error}` : label;
}

function retryLabel(subscription: Subscription): string {
  const label = t("sidebar.topicTree.actions.retry", {
    topic: subscription.topic,
  });
  const error = runtimeState(subscription)?.error;
  return error ? `${label}: ${error}` : label;
}

function qosLabel(subscription: Subscription): string {
  const state = runtimeState(subscription);
  if (state?.status !== "active" || state.granted_qos === undefined) {
    return `Q${subscription.qos}`;
  }
  return state.granted_qos === subscription.qos
    ? `Q${state.granted_qos}`
    : `Q${subscription.qos} → Q${state.granted_qos}`;
}

function toggleLabel(subscription: Subscription): string {
  const action = subscription.is_active ? "disable" : "enable";
  return t(`sidebar.topicTree.actions.${action}`, { topic: subscription.topic });
}

function handleAction(command: string, subscription: Subscription) {
  if (command === "publish") emit("publish", subscription);
  if (command === "edit") emit("edit", subscription);
  if (command === "delete") emit("delete", subscription);
}
</script>

<style scoped lang="scss">
.subscription-topic-tree {
  min-width: 0;
}

.topic-tree-search {
  margin-bottom: 8px;

  :deep(.el-input__wrapper) {
    background-color: var(--rail-surface);
    box-shadow: 0 0 0 1px var(--rail-border) inset;
  }

  :deep(.el-input__inner) {
    color: var(--rail-text);
    font-size: var(--font-size-sm);

    &::placeholder {
      color: var(--rail-text-muted);
    }
  }

  :deep(.el-input__prefix),
  :deep(.el-input__suffix) {
    color: var(--rail-text-muted);
  }
}

.topic-tree {
  background: transparent;
  color: var(--rail-text-secondary);
}

:deep(.el-tree__empty-block) {
  min-height: 48px;
}

:deep(.el-tree__empty-text) {
  font-size: var(--font-size-sm);
  color: var(--rail-text-muted);
}

:deep(.el-tree-node__content) {
  height: auto;
  min-height: 30px;
  padding-block: 3px;
  padding-right: 4px;
  border-radius: 5px;
  background-color: transparent;
  transition: background-color 150ms ease;

  &:hover {
    background-color: var(--rail-surface-hover);
  }
}

:deep(.el-tree-node:focus > .el-tree-node__content),
:deep(.el-tree-node__content:focus-within) {
  background-color: var(--rail-surface);
}

:deep(.el-tree-node__expand-icon) {
  width: 18px;
  padding: 5px 3px;
  box-sizing: border-box;
  color: var(--rail-text-muted);
}

.topic-tree-node {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  min-width: 0;
  min-height: 24px;
}

.topic-node-label {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  line-height: 1.45;
  color: var(--rail-text-secondary);
  white-space: break-spaces;
  overflow-wrap: anywhere;
}

.topic-tree-node--configured .topic-node-label {
  font-weight: 600;
  color: var(--rail-text);
}

.topic-node-label--empty {
  color: var(--rail-text-muted);
  font-style: italic;
}

.topic-node-configurations {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  margin-inline-start: auto;
}

.topic-node-configuration {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  max-width: 100%;
}

.subscription-color {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.subscription-color--empty {
  visibility: hidden;
}

.subscription-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 18px;

  .el-icon {
    font-size: 13px;
  }
}

.subscription-status--active {
  color: var(--status-connected);
}

.subscription-status--pending {
  color: var(--status-connecting);

  .el-icon {
    animation: subscription-topic-spin 1s linear infinite;
  }
}

.subscription-status--failed {
  color: var(--status-error);
}

.subscription-status--disabled {
  color: var(--rail-text-muted);
}

.subscription-qos {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 18px;
  padding: 0 5px;
  border-radius: 3px;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: 1;
  background-color: var(--rail-surface);
  border: 1px solid var(--rail-border);
  color: var(--rail-text-secondary);

  &--active {
    background-color: var(--status-connected-bg);
    border-color: var(--status-connected-border);
    color: var(--status-connected);
  }

  &--pending {
    background-color: var(--status-connecting-bg);
    border-color: var(--status-connecting-border);
    color: var(--status-connecting);
  }

  &--failed {
    background-color: var(--status-error-bg);
    border-color: var(--status-error-border);
    color: var(--status-error);
  }
}

.subscription-toggle {
  position: relative;
  width: 28px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--rail-text-muted) 42%, transparent);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms ease;
}

.subscription-toggle--active {
  background-color: var(--primary-fill, var(--primary-color));
}

.subscription-toggle:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.subscription-toggle:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--rail-accent);
}

.subscription-toggle-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background-color: #ffffff;
  transition: transform 150ms ease;
}

.subscription-toggle--active .subscription-toggle-knob {
  transform: translateX(12px);
}

.topic-node-action {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--rail-text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;

  &:hover:not(:disabled) {
    background-color: var(--rail-surface-hover);
    color: var(--rail-text);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.danger-item {
  color: var(--el-color-danger);
}

@keyframes subscription-topic-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .subscription-status--pending .el-icon,
  .subscription-toggle,
  .subscription-toggle-knob {
    animation: none;
    transition: none;
  }
}
</style>
