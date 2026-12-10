import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { reactive } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { createI18n } from "vue-i18n";
import MessagePanel from "./MessagePanel.vue";
import type { MqttMessage } from "@/types/mqtt";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockSearchMessageHistory = vi.fn(() =>
  Promise.resolve({
    items: [],
    has_more: false,
    next_cursor: null,
    total_count: 0,
    truncated: false,
  })
);
const mockFetchHistoryTopics = vi.fn(() => Promise.resolve([]));
const mockServer = reactive({ activeServerId: 1, servers: [{ id: 1, name: "Broker" }] });
const mockLiveByServer = reactive<Record<number, MqttMessage[]>>({ 1: [] });
const mockApp = reactive({
  messageLimit: 1000,
  setCopyToPublish: vi.fn(),
  getDateLocale: () => "zh-CN",
});

vi.mock("@/stores/server", () => ({
  useServerStore: () => mockServer,
}));

vi.mock("@/stores/mqtt", () => ({
  useMqttStore: () => ({
    getServerMessages: (id: number) => mockLiveByServer[id] ?? [],
    getReceivedCount: () => 0,
    getHistoryRevision: () => 0,
    getConnectionStatus: () => "disconnected",
    clearMessages: vi.fn(),
  }),
}));

vi.mock("@/stores/message", () => ({
  useMessageStore: () => ({
    searchMessageHistory: mockSearchMessageHistory,
    fetchHistoryTopics: mockFetchHistoryTopics,
    fetchAllMatchingHistory: vi.fn(() => Promise.resolve([])),
    clearHistory: vi.fn(() => Promise.resolve()),
  }),
}));

vi.mock("@/stores/app", () => ({
  useAppStore: () => mockApp,
}));

vi.mock("@/stores/subscription", () => ({
  useSubscriptionStore: () => ({
    getSubscriptionByTopic: vi.fn(() => undefined),
  }),
}));

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: "zh-CN",
    fallbackLocale: "en-US",
    messages: {
      "zh-CN": {
        messages: {
          title: "消息列表",
          tabs: { live: "实时消息", history: "历史消息" },
          noMessages: "暂无消息",
          clearLive: "清空当前实时列表（保留本地历史）",
          export: "导出消息",
          formatJson: "JSON格式化",
          countSummary: "当前保留数 / 累计接收数",
          loadMore: "加载更早消息",
          loadingHistory: "正在加载历史消息",
          search: {
            placeholder: "搜索消息…",
            options: "搜索选项",
            matchCase: "区分大小写",
            wholeWord: "全词匹配",
            useRegex: "使用正则表达式",
            invalidRegex: "正则表达式无效",
          },
          direction: { received: "接收", sent: "发送" },
          history: {
            searchPlaceholder: "搜索本地历史消息…",
            refresh: "刷新历史",
            newMessagesAvailable: "有新的历史消息已保存",
            resetFilters: "重置筛选",
            clear: "永久清空历史消息",
            emptyHistory: "暂无本地历史消息",
            noMatchingHistory: "没有符合当前搜索条件的历史消息",
            timeRange: {
              label: "时间范围",
              all: "全部时间",
              last1h: "近 1 小时",
              today: "今天",
              last7d: "近 7 天",
              last30d: "近 30 天",
              custom: "自定义时间",
              startPlaceholder: "开始时间",
              endPlaceholder: "结束时间",
            },
          },
        },
        template: { allCategories: "全部" },
        publish: { topic: "Topic" },
        onboarding: {
          disconnectedTitle: "未连接",
          disconnectedDesc: "请连接",
          quickConnect: "连接",
        },
      },
    },
    missing: (_locale: string, key: string) => key,
  });
}

describe("MessagePanel", () => {
  const wrappers: Array<{ unmount(): void }> = [];

  afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    mockServer.activeServerId = 1;
    mockLiveByServer[1] = [];
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1000);
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("lazy-mounts history panel on first switch and tracks unseen live messages while on history", async () => {
    const wrapper = mount(MessagePanel, {
      global: {
        plugins: [ElementPlus, createTestI18n()],
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    await flushPromises();

    // History panel is not mounted initially
    expect(wrapper.find(".message-history-panel").exists()).toBe(false);
    expect(mockSearchMessageHistory).not.toHaveBeenCalled();

    // Switch to history tab
    const tabs = wrapper.findAll('[role="tab"]');
    await tabs[1].trigger("click");
    await flushPromises();

    expect(wrapper.find(".message-history-panel").exists()).toBe(true);
    expect(mockSearchMessageHistory).toHaveBeenCalledTimes(1);

    // New live messages arrive while on history tab -> unseen badge increments
    mockLiveByServer[1] = [
      {
        id: 1,
        server_id: 1,
        direction: "receive",
        topic: "live/a",
        payload: new TextEncoder().encode("hi"),
        qos: 0,
        retain: false,
        seq: 0,
      },
    ];
    await flushPromises();

    expect((wrapper.vm as any).unseenLiveCount).toBe(1);
    expect(wrapper.find(".mode-switch__badge").text()).toBe("1");

    // Switch back to live tab -> unseen badge resets
    const historyLiveTab = wrapper.findAll('.message-history-panel [role="tab"]')[0];
    await historyLiveTab.trigger("click");
    await flushPromises();

    expect((wrapper.vm as any).activeTab).toBe("live");
    expect((wrapper.vm as any).unseenLiveCount).toBe(0);
  });
});
