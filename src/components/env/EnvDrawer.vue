<template>
  <div class="env-drawer">
    <!-- 工具栏 -->
    <div class="drawer-toolbar">
      <el-input
        v-model="searchKeyword"
        :placeholder="$t('env.searchPlaceholder')"
        :prefix-icon="Search"
        clearable
        size="default"
        @input="handleSearch"
      />
      <el-button type="primary" :icon="Plus" @click="handleCreate">
        {{ $t('env.addVariable') }}
      </el-button>
    </div>

    <!-- 变量卡片列表 -->
    <div class="env-cards" v-loading="loading">
      <div
        v-for="variable in filteredVariables"
        :key="variable.id"
        class="env-card"
      >
        <div class="card-header">
          <span class="card-name">{{ variable.name }}</span>
          <el-dropdown trigger="click" @command="(cmd: string) => handleCommand(cmd, variable)">
            <el-button
              :icon="MoreFilled"
              text
              size="small"
              class="more-btn"
              :aria-label="`${variable.name} ${$t('common.edit')}`"
            />
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="edit" :icon="Edit">{{ $t('common.edit') }}</el-dropdown-item>
                <el-dropdown-item command="copy" :icon="CopyDocument">{{ $t('env.copyValue') }}</el-dropdown-item>
                <el-dropdown-item command="delete" :icon="Delete" divided>
                  <span style="color: var(--el-color-danger)">{{ $t('common.delete') }}</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <div class="card-value">
          <div class="value-content" :class="{ masked: !showValues[variable.id!] }">
            {{ variable.value }}
          </div>
          <!-- <el-button
            :icon="showValues[variable.id!] ? Hide : View"
            text
            size="small"
            class="toggle-btn"
            @click="toggleShowValue(variable.id!)"
          /> -->
        </div>

        <div v-if="variable.description" class="card-desc">
          {{ variable.description }}
        </div>

        <div class="card-usage">
          <code v-text="getUsageSyntax(variable.name)"></code>
          <el-button
            :icon="CopyDocument"
            text
            size="small"
            :aria-label="$t('common.copy')"
            @click="copyUsage(variable.name)"
          />
        </div>
      </div>

      <!-- 空状态 -->
      <el-empty
        v-if="!loading && filteredVariables.length === 0"
        :description="$t('env.noVariables')"
        :image-size="80"
      >
        <el-button type="primary" @click="handleCreate">
          {{ $t('env.addVariable') }}
        </el-button>
      </el-empty>
    </div>

    <!-- 创建/编辑对话框 -->
    <EnvDialog
      v-model:visible="showDialog"
      :variable="editingVariable"
      :server-id="serverId"
      @saved="handleSaved"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Search,
  Plus,
  MoreFilled,
  Edit,
  CopyDocument,
  Delete
} from '@element-plus/icons-vue'
import { useEnvStore, type EnvVariable } from '@/stores/env'
import EnvDialog from './EnvDialog.vue'

const { t } = useI18n()

const props = defineProps<{
  serverId: number
}>()

const envStore = useEnvStore()

const searchKeyword = ref('')
const showDialog = ref(false)
const editingVariable = ref<EnvVariable | null>(null)
const showValues = reactive<Record<number, boolean>>({})

const loading = computed(() => envStore.loading)
const filteredVariables = computed(() => envStore.filteredVariables)

// 初始化加载
onMounted(() => {
  if (props.serverId) {
    envStore.loadVariables(props.serverId)
  }
})

// 监听serverId变化
watch(() => props.serverId, (newId) => {
  if (newId) {
    envStore.loadVariables(newId)
  }
})

// 获取使用语法
function getUsageSyntax(name: string): string {
  return '{{' + name + '}}'
}

// 搜索处理
function handleSearch() {
  envStore.setSearchKeyword(searchKeyword.value)
}

// 创建变量
function handleCreate() {
  editingVariable.value = null
  showDialog.value = true
}

// 复制使用语法
async function copyUsage(name: string) {
  try {
    await navigator.clipboard.writeText(getUsageSyntax(name))
    ElMessage.success(t('success.copied'))
  } catch (error) {
    ElMessage.error(t('errors.copyFailed'))
  }
}

// 复制值
async function copyValue(variable: EnvVariable) {
  try {
    await navigator.clipboard.writeText(variable.value)
    ElMessage.success(t('success.copied'))
  } catch (error) {
    ElMessage.error(t('errors.copyFailed'))
  }
}

// 下拉菜单命令
async function handleCommand(command: string, variable: EnvVariable) {
  switch (command) {
    case 'edit':
      editingVariable.value = variable
      showDialog.value = true
      break
    case 'copy':
      await copyValue(variable)
      break
    case 'delete':
      try {
        await ElMessageBox.confirm(
          t('env.deleteConfirm', { name: variable.name }),
          t('env.deleteTitle'),
          { type: 'warning', confirmButtonText: t('common.confirm'), cancelButtonText: t('common.cancel') }
        )
        await envStore.deleteVariable(variable.id!)
        ElMessage.success(t('env.deleteSuccess'))
      } catch (error) {
        if (error !== 'cancel') {
          ElMessage.error(t('errors.deleteFailed'))
        }
      }
      break
  }
}

// 保存成功回调
function handleSaved() {
  showDialog.value = false
  editingVariable.value = null
  ElMessage.success(t('env.saveSuccess'))
}
</script>

<style scoped lang="scss">
.env-drawer {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0 4px;
}

.drawer-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--app-border-color);
  flex-shrink: 0;
}

.drawer-toolbar .el-input {
  min-width: 0;
}

.env-cards {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.env-card {
  background-color: var(--card-bg);
  border-bottom: 1px solid var(--app-border-color);
  padding: 14px 4px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.card-name {
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--primary-color);
  font-family: var(--app-font-mono);
}

.more-btn {
  opacity: 0.65;
  transition: opacity 150ms ease;

  &:hover {
    opacity: 1;
  }
}

.card-value {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  background-color: var(--surface-subtle);
  border: 1px solid var(--app-border-subtle);
  border-radius: var(--app-control-radius);
}

.value-content {
  flex: 1;
  font-family: var(--app-font-mono);
  font-size: var(--font-size-sm);
  color: var(--app-text-color);
  word-break: break-all;

  &.masked {
    color: var(--app-text-secondary);
  }
}

.card-desc {
  font-size: var(--font-size-sm);
  color: var(--app-text-secondary);
  margin-bottom: 10px;
  line-height: 1.5;
}

.card-usage {
  display: flex;
  align-items: center;
  gap: 6px;

  code {
    font-family: var(--app-font-mono);
    font-size: var(--font-size-sm);
    color: var(--app-text-secondary);
    background-color: var(--surface-subtle);
    padding: 2px 8px;
    border-radius: var(--app-badge-radius);
  }
}
</style>
