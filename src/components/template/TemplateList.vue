<template>
  <div class="template-list-container">
    <!-- 工具栏 -->
    <div class="template-toolbar">
      <div class="toolbar-left">
        <el-input
          v-model="searchKeyword"
          :placeholder="$t('template.searchPlaceholder')"
          :prefix-icon="Search"
          clearable
          class="search-input"
          @input="handleSearch"
        />
        <el-select-v2
          v-model="selectedCategory"
          :options="categoryOptions"
          :aria-label="$t('template.category')"
          :placeholder="$t('template.allCategories')"
          clearable
          class="category-select"
          @change="handleCategoryChange"
        />
        <el-select v-model="scopeFilter" class="scope-select">
          <el-option :label="$t('template.scopeFilterAll')" value="all" />
          <el-option :label="$t('template.global')" value="global" />
          <el-option :label="$t('template.connectionOnly')" value="connection" />
        </el-select>
      </div>
      <div class="toolbar-right">
        <el-button type="primary" :icon="Plus" @click="handleCreate">
          {{ $t('template.addTemplate') }}
        </el-button>
        <el-dropdown @command="handleCommand">
          <el-button :icon="MoreFilled" />
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="import" :icon="Upload">
                {{ $t('template.import') }}
              </el-dropdown-item>
              <el-dropdown-item command="export" :icon="Download">
                {{ $t('template.export') }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>

    <!-- 常用模板快速访问 -->
    <div v-if="frequentTemplates.length > 0" class="frequent-section">
      <div class="section-header">
        <el-icon><Star /></el-icon>
        <span>{{ $t('template.frequentTemplates') }}</span>
      </div>
      <div class="frequent-tags">
        <el-tag
          v-for="template in frequentTemplates"
          :key="template.id"
          class="frequent-tag"
          effect="plain"
          @click="handleQuickSend(template)"
        >
          <span class="tag-name">{{ template.name }}</span>
          <span class="tag-count">({{ template.use_count }})</span>
        </el-tag>
      </div>
    </div>

    <!-- 模板列表 -->
    <div v-loading="loading" class="template-table-wrapper app-card">
      <VirtualList
        :items="filteredTemplates"
        :row-height="54"
        :header-height="40"
        :reset-key="JSON.stringify([serverId, searchKeyword, selectedCategory, scopeFilter])"
        :aria-label="$t('template.title')"
        min-width="820px"
        class="template-table"
        table
      >
        <template #header>
          <div class="template-table-grid table-heading" role="row" aria-rowindex="1">
            <div role="columnheader">{{ $t('template.name') }}</div>
            <div role="columnheader">{{ $t('publish.topic') }}</div>
            <div role="columnheader">{{ $t('publish.type') }}</div>
            <div role="columnheader">QoS</div>
            <div role="columnheader">Retain</div>
            <div role="columnheader">{{ $t('template.category') }}</div>
            <div role="columnheader">{{ $t('template.useCount') }}</div>
            <div role="columnheader">{{ $t('sidebar.actions') }}</div>
          </div>
        </template>
        <template #default="{ item: row, index }">
          <div class="template-table-grid table-data" :class="{ striped: index % 2 === 1 }" role="presentation" @dblclick="handleQuickSend(row)">
            <div class="template-name-cell" role="cell">
              <span class="name-row">
                <span class="name text-ellipsis" :title="row.name">{{ row.name }}</span>
                <el-tag
                  v-if="row.server_id === GLOBAL_TEMPLATE_SERVER_ID"
                  size="small"
                  type="success"
                  effect="plain"
                  class="scope-tag"
                >
                  {{ $t('template.global') }}
                </el-tag>
                <el-tag
                  v-else
                  size="small"
                  type="info"
                  effect="plain"
                  class="scope-tag"
                >
                  {{ $t('template.connectionOnly') }}
                </el-tag>
              </span>
              <span v-if="row.description" class="desc text-ellipsis" :title="row.description">
                {{ row.description }}
              </span>
            </div>
            <div role="cell" class="text-ellipsis">
              <code class="topic-code" :title="row.topic">{{ row.topic }}</code>
            </div>
            <div role="cell">
              <el-tag size="small" :type="getPayloadTypeTag(row.payload_type)">
                {{ row.payload_type.toUpperCase() }}
              </el-tag>
            </div>
            <div role="cell"><span class="qos-badge">{{ row.qos }}</span></div>
            <div role="cell" :aria-label="String(row.retain)">
              <el-icon v-if="row.retain" class="retain-icon active"><Check /></el-icon>
              <el-icon v-else class="retain-icon"><Close /></el-icon>
            </div>
            <div role="cell" class="text-ellipsis">
              <el-tag v-if="row.category" size="small" effect="plain" type="info" :title="row.category">
                {{ row.category }}
              </el-tag>
              <span v-else class="no-category">-</span>
            </div>
            <div role="cell"><span class="use-count">{{ row.use_count }}</span></div>
            <div class="action-buttons" role="cell" @dblclick.stop>
              <el-tooltip :content="$t('publish.send')" placement="top">
                <el-button
                  size="small"
                  type="primary"
                  :icon="Promotion"
                  :aria-label="`${$t('publish.send')} ${row.name}`"
                  circle
                  @click="handleQuickSend(row)"
                />
              </el-tooltip>
              <el-tooltip :content="$t('common.edit')" placement="top">
                <el-button
                  size="small"
                  :icon="Edit"
                  :aria-label="`${$t('common.edit')} ${row.name}`"
                  circle
                  @click="handleEdit(row)"
                />
              </el-tooltip>
              <el-tooltip :content="$t('common.copy')" placement="top">
                <el-button
                  size="small"
                  :icon="CopyDocument"
                  :aria-label="`${$t('common.copy')} ${row.name}`"
                  circle
                  @click="handleDuplicate(row)"
                />
              </el-tooltip>
              <el-tooltip :content="$t('common.delete')" placement="top">
                <el-button
                  size="small"
                  type="danger"
                  :icon="Delete"
                  :aria-label="`${$t('common.delete')} ${row.name}`"
                  circle
                  @click="handleDelete(row)"
                />
              </el-tooltip>
            </div>
          </div>
        </template>
        <template #empty>
          <el-empty v-if="!loading" :description="$t('template.noTemplate')" :image-size="80">
            <el-button type="primary" @click="handleCreate">{{ $t('template.addTemplate') }}</el-button>
          </el-empty>
        </template>
      </VirtualList>
    </div>

    <!-- 创建/编辑对话框 -->
    <TemplateDialog
      v-model:visible="showDialog"
      :template="editingTemplate"
      :server-id="serverId"
      :categories="categories"
      @saved="handleSaved"
    />

    <!-- 导入对话框 -->
    <el-dialog v-model="showImportDialog" :title="$t('template.import')" width="500px" align-center>
      <el-upload
        ref="uploadRef"
        :auto-upload="false"
        :limit="1"
        accept=".json"
        drag
        @change="handleFileChange"
      >
        <el-icon class="upload-icon"><Upload /></el-icon>
        <div class="upload-text">
          Drop JSON file here, or <em>click to upload</em>
        </div>
        <template #tip>
          <div class="upload-tip">
            Select exported JSON template file
          </div>
        </template>
      </el-upload>
      <template #footer>
        <el-button @click="showImportDialog = false">{{ $t('common.cancel') }}</el-button>
        <el-button type="primary" @click="handleImport" :loading="importing">
          {{ $t('template.import') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Search,
  Plus,
  MoreFilled,
  Upload,
  Download,
  Star,
  Promotion,
  Edit,
  CopyDocument,
  Delete,
  Check,
  Close
} from '@element-plus/icons-vue'
import { storeToRefs } from 'pinia'
import {
  useTemplateStore,
  type CommandTemplate,
  GLOBAL_TEMPLATE_SERVER_ID
} from '@/stores/template'
import TemplateDialog from './TemplateDialog.vue'
import VirtualList from '@/components/common/VirtualList.vue'

const { t } = useI18n()

const props = defineProps<{
  serverId: number
}>()

const emit = defineEmits<{
  use: [template: CommandTemplate]
}>()

const templateStore = useTemplateStore()
const { scopeFilter } = storeToRefs(templateStore)

const searchKeyword = ref('')
const selectedCategory = ref<string | null>(null)
const showDialog = ref(false)
const showImportDialog = ref(false)
const editingTemplate = ref<CommandTemplate | null>(null)
const importFileContent = ref('')
const importing = ref(false)

const loading = computed(() => templateStore.loading)
const filteredTemplates = computed(() => templateStore.filteredTemplates)
const frequentTemplates = computed(() => templateStore.frequentTemplates)
const categories = computed(() => templateStore.categories)
const categoryOptions = computed(() => categories.value.map(category => ({ label: category, value: category })))

// 初始化加载
onMounted(() => {
  if (props.serverId) {
    templateStore.loadTemplates(props.serverId)
  }
})

// 监听serverId变化
watch(() => props.serverId, (newId) => {
  if (newId) {
    templateStore.loadTemplates(newId)
  }
})

// 获取payload类型对应的标签颜色
function getPayloadTypeTag(type: string) {
  switch (type) {
    case 'json': return 'primary'
    case 'hex': return 'warning'
    default: return 'info'
  }
}

// 搜索处理
function handleSearch() {
  templateStore.setSearchKeyword(searchKeyword.value)
}

// 分类筛选
function handleCategoryChange() {
  templateStore.setCategory(selectedCategory.value)
}

// 创建模板
function handleCreate() {
  editingTemplate.value = null
  showDialog.value = true
}

// 编辑模板
function handleEdit(template: CommandTemplate) {
  editingTemplate.value = template
  showDialog.value = true
}

// 快速发送
async function handleQuickSend(template: CommandTemplate) {
  try {
    const used = await templateStore.useTemplate(template.id!)
    emit('use', used)
    ElMessage.success(`${t('template.loadSuccess')}: ${template.name}`)
  } catch (error) {
    ElMessage.error(t('errors.loadFailed'))
  }
}

// 复制模板
async function handleDuplicate(template: CommandTemplate) {
  try {
    const { value: newName } = await ElMessageBox.prompt(
      t('template.namePlaceholder'),
      t('common.copy'),
      {
        inputValue: `${template.name} - Copy`,
        inputPattern: /\S+/,
        inputErrorMessage: t('errors.inputName'),
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
    await templateStore.duplicateTemplate(template.id!, newName)
    ElMessage.success(t('server.duplicateSuccess'))
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(t('errors.saveFailed'))
    }
  }
}

// 删除模板
async function handleDelete(template: CommandTemplate) {
  try {
    await ElMessageBox.confirm(
      t('template.deleteConfirm'),
      t('template.deleteTitle'),
      { type: 'warning', confirmButtonText: t('common.confirm'), cancelButtonText: t('common.cancel') }
    )
    await templateStore.deleteTemplate(template.id!)
    ElMessage.success(t('template.deleteSuccess'))
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(t('errors.deleteFailed'))
    }
  }
}

// 保存成功回调
function handleSaved() {
  showDialog.value = false
  editingTemplate.value = null
  ElMessage.success(t('success.saved'))
}

// 下拉菜单命令处理
function handleCommand(command: string) {
  if (command === 'import') {
    showImportDialog.value = true
  } else if (command === 'export') {
    handleExport()
  }
}

// 导出模板（使用浏览器下载）
async function handleExport() {
  try {
    const json = await templateStore.exportTemplates(props.serverId)
    
    // 使用浏览器原生下载
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'mqtt-templates.json'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    
    ElMessage.success(t('template.exportSuccess'))
  } catch (error) {
    ElMessage.error(t('errors.saveFailed'))
  }
}

// 文件选择变化
function handleFileChange(file: any) {
  const reader = new FileReader()
  reader.onload = (e) => {
    importFileContent.value = e.target?.result as string
  }
  reader.readAsText(file.raw)
}

// 导入模板
async function handleImport() {
  if (!importFileContent.value) {
    ElMessage.warning(t('errors.selectFile'))
    return
  }

  importing.value = true
  try {
    const count = await templateStore.importTemplates(props.serverId, importFileContent.value)
    ElMessage.success(t('template.importSuccess', { count }))
    showImportDialog.value = false
    importFileContent.value = ''
  } catch (error) {
    ElMessage.error(`${t('errors.loadFailed')}: ${error}`)
  } finally {
    importing.value = false
  }
}
</script>

<style scoped lang="scss">
.template-list-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
}

// 工具栏
.template-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
  gap: 12px;
  flex: 1;
}

.search-input {
  max-width: 280px;
}

.category-select {
  width: 140px;
}

.scope-select {
  width: 130px;
}

.toolbar-right {
  display: flex;
  gap: 8px;
}

// 常用模板区
.frequent-section {
  flex-shrink: 0;
  padding: 12px 16px;
  background-color: var(--primary-light);
  border-radius: 8px;
  border: 1px solid var(--app-border-color);
}

.section-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 500;
  color: var(--primary-color);
}

.frequent-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.frequent-tag {
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  }

  .tag-name {
    font-weight: 500;
  }

  .tag-count {
    margin-left: 4px;
    opacity: 0.7;
    font-size: 12px;
  }
}

// 模板表格
.template-table-wrapper {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.template-table {
  flex: 1;
}

.template-table-grid {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(180px, 1fr) 80px 60px 70px 90px 80px 120px;
  align-items: stretch;
  height: 100%;
  font-size: 14px;
  border-bottom: 1px solid var(--app-border-color);
  box-sizing: border-box;

  > div {
    min-width: 0;
    align-content: center;
    padding: 0 8px;
  }

  > div:nth-child(n + 3) {
    text-align: center;
  }

  > div:last-child {
    position: sticky;
    right: 0;
    background-color: inherit;
  }
}

.table-heading {
  font-weight: 600;
  background-color: var(--sidebar-hover);
}

.table-data {
  background-color: var(--card-bg);

  &.striped {
    background-color: var(--el-fill-color-lighter);
  }

  &:hover {
    background-color: var(--sidebar-hover);
  }
}

.template-name-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  justify-content: center;

  .name-row {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 6px;
  }

  .name {
    min-width: 0;
    font-weight: 500;
    color: var(--app-text-color);
  }

  .scope-tag {
    flex-shrink: 0;
  }

  .desc {
    font-size: 12px;
    color: var(--app-text-secondary);
    max-width: 200px;
  }
}

.topic-code {
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 12px;
  padding: 2px 6px;
  background-color: var(--sidebar-hover);
  border-radius: 4px;
  color: var(--app-text-color);
}

.qos-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background-color: var(--primary-light);
  color: var(--primary-color);
  font-size: 12px;
  font-weight: 600;
}

.retain-icon {
  font-size: 16px;
  color: var(--app-text-secondary);

  &.active {
    color: var(--status-connected);
  }
}

.no-category {
  color: var(--app-text-secondary);
}

.use-count {
  font-weight: 500;
  color: var(--app-text-secondary);
}

.template-table-grid > .action-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
  justify-content: center;
  padding: 0 4px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

// 导入对话框
.upload-icon {
  font-size: 48px;
  color: var(--app-text-secondary);
  margin-bottom: 8px;
}

.upload-text {
  color: var(--app-text-secondary);

  em {
    color: var(--primary-color);
    font-style: normal;
  }
}

.upload-tip {
  font-size: 12px;
  color: var(--app-text-secondary);
  margin-top: 8px;
  text-align: center;
}

:deep(.el-upload-dragger) {
  padding: 32px;
}

</style>
