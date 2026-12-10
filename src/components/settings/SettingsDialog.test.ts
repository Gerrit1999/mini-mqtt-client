import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, shallowMount, mount } from '@vue/test-utils'
import ElementPlus, { ElDialog, ElSwitch, ElButton, ElMessage, ElMessageBox, ElRadioGroup } from 'element-plus'
import { defineComponent, h, type VNode } from 'vue'
import i18n, * as i18nModule from '@/i18n'
import SettingsDialog from './SettingsDialog.vue'
import { invoke } from '@tauri-apps/api/core'
import { useAppStore } from '@/stores/app'
import { useMqttStore } from '@/stores/mqtt'
import { useUpdaterStore } from '@/stores/updater'

const coreMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}))

vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1.8.1' }))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: async () => ({ version: '1.9.0', body: 'Release notes', download: async () => {}, close: async () => {} }) }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: coreMocks.invoke }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ theme: async () => 'light', onThemeChanged: async () => () => {} }) }))

function resetInvokeMock() {
  coreMocks.invoke.mockReset()
  coreMocks.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command === 'get_app_settings') {
      return {
        message_limit: 1000,
        mqtt_packet_size_limit_kb: 1024,
        message_retention_days: 30,
        message_retention_count: 100000,
        persist_message_history: true,
      }
    }
    if (command === 'get_message_history_stats') {
      return { message_count: 42, db_size_bytes: 2048 }
    }
    if (command === 'update_persist_message_history') {
      return {
        message_limit: 1000,
        mqtt_packet_size_limit_kb: 1024,
        message_retention_days: 30,
        message_retention_count: 100000,
        persist_message_history: Boolean(args?.persistMessageHistory),
      }
    }
    if (command === 'update_message_cleanup_policy') {
      return {
        message_limit: 1000,
        mqtt_packet_size_limit_kb: 1024,
        message_retention_days: args?.messageRetentionDays ?? 30,
        message_retention_count: args?.messageRetentionCount ?? 100000,
        persist_message_history: true,
      }
    }
    if (command === 'cleanup_message_history') {
      return { deleted_by_age: 3, deleted_by_count: 2, vacuumed: Boolean(args?.vacuum) }
    }
    return '/data'
  })
}

function getSwitchByLabel(wrapper: ReturnType<typeof shallowMount>, label: string) {
  const found = wrapper.findAllComponents(ElSwitch).find((sw) => sw.attributes('aria-label') === label)
  if (!found) {
    throw new Error(`ElSwitch with aria-label "${label}" not found`)
  }
  return found
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  resetInvokeMock()
})
afterEach(() => vi.restoreAllMocks())

it('previews accent changes, saves across restarts and rolls back a cancelled reset', async () => {
  const app = useAppStore()
  const wrapper = shallowMount(SettingsDialog, {
    props: { visible: true },
    global: {
      renderStubDefaultSlot: true,
      stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } },
      plugins: [ElementPlus, i18n],
    },
  })
  const open = async () => {
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()
  }
  try {
    await open()
    await wrapper.get('#settings-accent').setValue('#006688')
    expect(document.documentElement.style.getPropertyValue('--accent-source')).toBe('#006688')
    expect(localStorage.getItem('mqtt-client-accent')).toBeNull()
    const save = wrapper.findAllComponents(ElButton).find(button => button.text() === i18n.global.t('common.save'))!
    await save.trigger('click')
    await flushPromises()
    expect(localStorage.getItem('mqtt-client-accent')).toBe('#006688')
    const restarted = useAppStore(createPinia())
    await restarted.initTheme()
    expect(restarted.accentColor).toBe('#006688')
    await open()
    await wrapper.get('.accent-row .el-button, .accent-row el-button-stub').trigger('click')
    expect(document.documentElement.hasAttribute('data-custom-accent')).toBe(false)
    wrapper.getComponent(ElDialog).vm.$emit('close')
    expect(document.documentElement.style.getPropertyValue('--accent-source')).toBe('#006688')
  } finally {
    wrapper.unmount()
    app.saveAccentColor('')
  }
})

it.each(['en-US', 'zh-CN'] as const)('shows the actual skipped version after a manual settings check (%s)', async locale => {
  localStorage.setItem('mqtt-client-update-skipped-version', '1.9.0')
  const previousLocale = i18n.global.locale.value
  await i18nModule.loadLocaleMessages(locale)
  i18n.global.locale.value = locale
  const feedback = vi.spyOn(ElMessage, 'success')
  const updater = useUpdaterStore()
  const wrapper = shallowMount(SettingsDialog, { props: { visible: true }, global: { renderStubDefaultSlot: true, stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' }, UpdateStatus: false }, plugins: [ElementPlus, i18n] } })
  try {
    await wrapper.findAllComponents(ElButton).find(button => button.text() === i18n.global.t('settings.update.check'))!.trigger('click')
    await flushPromises()
    const status = wrapper.get('.update-status').text()
    expect(status).toBe(locale === 'en-US' ? 'Version v1.9.0 is available but you skipped it' : '发现版本 v1.9.0，但您已跳过此版本')
    expect(feedback).toHaveBeenCalledExactlyOnceWith(status)
    expect(status).not.toContain(i18n.global.t('settings.update.upToDate'))
    expect(updater.info?.latestVersion).toBe('v1.9.0')
    expect(updater.skippedVersion).toBe('1.9.0')
    expect(wrapper.find('[data-action="download"]').exists()).toBe(false)
    expect(wrapper.find('[data-action="restart"]').exists()).toBe(false)
    expect(wrapper.find('.update-status-card').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    await updater.dispose()
    i18n.global.locale.value = previousLocale
  }
})

it('preserves downloaded metadata when settings opens and saves update preferences only on Save', async () => {
  const updater = useUpdaterStore()
  await updater.check()
  await updater.download()
  const wrapper = shallowMount(SettingsDialog, { props: { visible: true }, global: { renderStubDefaultSlot: true, stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } }, plugins: [ElementPlus, i18n] } })
  wrapper.getComponent(ElDialog).vm.$emit('open')
  await flushPromises()
  expect(updater.info?.latestVersion).toBe('v1.9.0')
  expect(updater.phase).toBe('ready')
  expect(updater.canInstall).toBe(true)
  const autoCheckSwitch = getSwitchByLabel(wrapper, i18n.global.t('updater.autoCheck'))
  const autoDownloadSwitch = getSwitchByLabel(wrapper, i18n.global.t('updater.autoDownload'))
  autoCheckSwitch.vm.$emit('update:modelValue', false)
  autoDownloadSwitch.vm.$emit('update:modelValue', false)
  await flushPromises()
  expect(updater.autoCheck).toBe(true)
  const save = wrapper.findAllComponents(ElButton).find(button => button.text() === 'Save')!
  await save.trigger('click')
  await flushPromises()
  expect(updater.autoCheck).toBe(false)
  expect(updater.autoDownload).toBe(false)
  expect(localStorage.getItem('mqtt-client-update-auto-download')).toBe('false')
  expect(updater.info?.latestVersion).toBe('v1.9.0')
  wrapper.unmount()
})

it('discards staged update preferences on Cancel without discarding the ready update', async () => {
  const updater = useUpdaterStore()
  await updater.check()
  await updater.download()
  const wrapper = shallowMount(SettingsDialog, { props: { visible: true }, global: { renderStubDefaultSlot: true, stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } }, plugins: [ElementPlus, i18n] } })
  wrapper.getComponent(ElDialog).vm.$emit('open')
  await flushPromises()
  getSwitchByLabel(wrapper, i18n.global.t('updater.autoCheck')).vm.$emit('update:modelValue', false)
  await wrapper.findAllComponents(ElButton).find(button => button.text() === 'Cancel')!.trigger('click')
  expect(updater.autoCheck).toBe(true)
  expect(updater.canInstall).toBe(true)
  expect(wrapper.emitted('update:visible')).toEqual([[false]])
  wrapper.unmount()
})

it('lists unsaved settings in public installation protection only after a setting actually changes', async () => {
  const updater = useUpdaterStore()
  await updater.check()
  await updater.download()
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  const wrapper = shallowMount(SettingsDialog, { props: { visible: true }, global: { renderStubDefaultSlot: true, stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } }, plugins: [ElementPlus, i18n] } })
  wrapper.getComponent(ElDialog).vm.$emit('open')
  await flushPromises()
  const messageText = () => {
    const message = mount(defineComponent({ render: () => h('div', [confirm.mock.calls.at(-1)![0] as VNode]) }))
    const text = message.text()
    message.unmount()
    return text
  }
  await updater.install()
  expect(messageText()).not.toContain('Unsaved settings')
  getSwitchByLabel(wrapper, i18n.global.t('updater.autoDownload')).vm.$emit('update:modelValue', false)
  await updater.install()
  expect(messageText()).toContain('Unsaved settings')
  await wrapper.setProps({ visible: false })
  await updater.install()
  expect(messageText()).not.toContain('Unsaved settings')
  wrapper.unmount()
})

it('closing with the dialog close control resets staged update switches', async () => {
  const updater = useUpdaterStore()
  const wrapper = shallowMount(SettingsDialog, { props: { visible: true }, global: { renderStubDefaultSlot: true, stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } }, plugins: [ElementPlus, i18n] } })
  wrapper.getComponent(ElDialog).vm.$emit('open')
  await flushPromises()
  const autoCheckSwitch = getSwitchByLabel(wrapper, i18n.global.t('updater.autoCheck'))
  autoCheckSwitch.vm.$emit('update:modelValue', false)
  wrapper.getComponent(ElDialog).vm.$emit('close')
  await flushPromises()
  expect(autoCheckSwitch.props('modelValue')).toBe(true)
  expect(updater.autoCheck).toBe(true)
  wrapper.unmount()
})

it('persists immediate language and theme switches even when closing without clicking Save', async () => {
  const previousLocale = i18n.global.locale.value
  const app = useAppStore()
  await app.setLocale('en-US')
  app.setTheme('light')
  const wrapper = shallowMount(SettingsDialog, {
    props: { visible: true },
    global: {
      renderStubDefaultSlot: true,
      stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } },
      plugins: [ElementPlus, i18n],
    },
  })
  try {
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()
    const [themeGroup, localeGroup] = wrapper.findAllComponents(ElRadioGroup)
    themeGroup.vm.$emit('update:modelValue', 'dark')
    themeGroup.vm.$emit('change', 'dark')
    localeGroup.vm.$emit('update:modelValue', 'zh-CN')
    localeGroup.vm.$emit('change', 'zh-CN')
    await flushPromises()
    expect(app.theme).toBe('dark')
    expect(app.locale).toBe('zh-CN')
    expect(app.actualLocale).toBe('zh-CN')
    wrapper.getComponent(ElDialog).vm.$emit('close')
    await flushPromises()
    expect(app.theme).toBe('dark')
    expect(app.locale).toBe('zh-CN')
    expect(app.actualLocale).toBe('zh-CN')
    expect(localStorage.getItem('mqtt-client-theme')).toBe('dark')
    expect(localStorage.getItem('mqtt-client-locale')).toBe('zh-CN')
  } finally {
    wrapper.unmount()
    i18n.global.locale.value = previousLocale
  }
})

it('notifies and allows retrying Chinese when locale loading previously fell back to en-US', async () => {
  const previousLocale = i18n.global.locale.value
  const app = useAppStore()
  const loadSpy = vi.spyOn(i18nModule, 'loadLocaleMessages').mockResolvedValueOnce('en-US')
  const errorToast = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => {} }) as any)
  await app.setLocale('zh-CN')
  expect(app.locale).toBe('zh-CN')
  expect(app.actualLocale).toBe('en-US')
  const wrapper = mount(SettingsDialog, {
    props: { visible: true },
    global: {
      stubs: {
        ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' },
        UpdateStatus: true,
      },
      plugins: [ElementPlus, i18n],
    },
  })
  try {
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()
    loadSpy.mockResolvedValueOnce('en-US')
    const zhRadio = wrapper.findAll('.el-radio-button')[3]
    await zhRadio.trigger('click')
    await flushPromises()
    expect(errorToast).toHaveBeenCalledTimes(1)
    expect(app.actualLocale).toBe('en-US')

    loadSpy.mockRestore()
    await zhRadio.trigger('click')
    await flushPromises()
    expect(app.actualLocale).toBe('zh-CN')
  } finally {
    wrapper.unmount()
    i18n.global.locale.value = previousLocale
  }
})

it('stages and saves persistMessageHistory toggle and resets on cancel', async () => {
  const app = useAppStore()
  const wrapper = shallowMount(SettingsDialog, {
    props: { visible: true },
    global: {
      renderStubDefaultSlot: true,
      stubs: { ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' } },
      plugins: [ElementPlus, i18n],
    },
  })
  try {
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()

    const persistSwitch = getSwitchByLabel(wrapper, i18n.global.t('settings.messages.persistHistory'))
    expect(persistSwitch.props('modelValue')).toBe(true)

    // Stage false and cancel -> reverts without invoking update_persist_message_history
    persistSwitch.vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(app.persistMessageHistory).toBe(true)
    await wrapper.findAllComponents(ElButton).find(button => button.text() === i18n.global.t('common.cancel'))!.trigger('click')
    await flushPromises()
    expect(persistSwitch.props('modelValue')).toBe(true)
    expect(vi.mocked(invoke)).not.toHaveBeenCalledWith('update_persist_message_history', expect.anything())

    // Stage false and save -> persists and updates appStore
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()
    persistSwitch.vm.$emit('update:modelValue', false)
    await flushPromises()
    await wrapper.findAllComponents(ElButton).find(button => button.text() === i18n.global.t('common.save'))!.trigger('click')
    await flushPromises()

    expect(vi.mocked(invoke)).toHaveBeenCalledWith('update_persist_message_history', { persistMessageHistory: false })
    expect(app.persistMessageHistory).toBe(false)
  } finally {
    wrapper.unmount()
  }
})

it('renders history storage stats, refreshes after cleanup, and bumps history revision on cleanup & retention save', async () => {
  const mqttStore = useMqttStore()
  const successToast = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => {} }) as any)
  const wrapper = mount(SettingsDialog, {
    props: { visible: true },
    global: {
      stubs: {
        ElDialog: { name: 'ElDialog', template: '<div><slot/><slot name="footer"/></div>' },
        UpdateStatus: true,
      },
      plugins: [ElementPlus, i18n],
    },
  })
  try {
    wrapper.getComponent(ElDialog).vm.$emit('open')
    await flushPromises()

    expect(wrapper.get('.history-storage-stats').text()).toContain('2.0 KB')
    expect(wrapper.get('.history-storage-stats').text()).toContain('42')

    const initialRev = mqttStore.getHistoryRevision(1)
    const baseImpl = coreMocks.invoke.getMockImplementation()!
    coreMocks.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'get_message_history_stats') {
        return { message_count: 37, db_size_bytes: 1024 }
      }
      return baseImpl(command, args)
    })

    const cleanupBtn = wrapper
      .findAllComponents(ElButton)
      .find(button => button.text().includes(i18n.global.t('settings.messages.cleanupAndVacuum')))!
    await cleanupBtn.trigger('click')
    await flushPromises()

    expect(vi.mocked(invoke)).toHaveBeenCalledWith('cleanup_message_history', { vacuum: true })
    expect(mqttStore.getHistoryRevision(1)).toBe(initialRev + 1)
    expect(wrapper.get('.history-storage-stats').text()).toContain('1.0 KB')
    expect(wrapper.get('.history-storage-stats').text()).toContain('37')
    expect(successToast).toHaveBeenCalled()

    // Changing retention days and saving also cleans up and bumps history revision
    const daysInput = wrapper.findAll('.limit-input')[1]
    const inputEl = daysInput.find('input')
    await inputEl.setValue('15')
    await inputEl.trigger('change')
    await flushPromises()
    await wrapper.findAllComponents(ElButton).find(button => button.text() === i18n.global.t('common.save'))!.trigger('click')
    await flushPromises()

    expect(vi.mocked(invoke)).toHaveBeenCalledWith('update_message_cleanup_policy', {
      messageRetentionDays: 15,
      messageRetentionCount: 100000,
    })
    expect(vi.mocked(invoke)).toHaveBeenCalledWith('cleanup_message_history', { vacuum: false })
    expect(mqttStore.getHistoryRevision(1)).toBe(initialRev + 2)
  } finally {
    wrapper.unmount()
  }
})
