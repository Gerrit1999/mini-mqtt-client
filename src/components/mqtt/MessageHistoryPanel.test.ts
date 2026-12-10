import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { reactive } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessageBox } from "element-plus";
import { createI18n } from "vue-i18n";
import MessageHistoryPanel from "./MessageHistoryPanel.vue";
import MessageDetailDialog from "./MessageDetailDialog.vue";
import type {
  MessageHistory,
  SearchMessageHistoryRequest,
  SearchMessageHistoryResponse,
} from "@/types/mqtt";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const fileMocks = vi.hoisted(() => ({
  save: vi.fn(),
  writeTextFile: vi.fn(),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: fileMocks.save,
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  writeTextFile: fileMocks.writeTextFile,
}));

const mockSearchMessageHistory = vi.fn<
  (req: SearchMessageHistoryRequest) => Promise<SearchMessageHistoryResponse>
>();
const mockFetchHistoryTopics = vi.fn<(serverId: number) => Promise<string[]>>();
const mockFetchAllMatchingHistory = vi.fn<
  (
    req: Omit<SearchMessageHistoryRequest, "limit" | "cursor">
  ) => Promise<MessageHistory[]>
>();
const mockClearHistory = vi.fn<(serverId: number) => Promise<void>>();
const mockSetCopyToPublish = vi.fn();

const mockServer = reactive<{ activeServerId: number | null }>({
  activeServerId: 1,
});
const mockHistoryRevisions = reactive<Record<number, number>>({ 1: 0, 2: 0 });
const mockApp = reactive({
  persistMessageHistory: true,
  setCopyToPublish: mockSetCopyToPublish,
  getDateLocale: () => "zh-CN",
});

vi.mock("@/stores/server", () => ({
  useServerStore: () => mockServer,
}));

vi.mock("@/stores/mqtt", () => ({
  useMqttStore: () => ({
    getHistoryRevision: (serverId: number) => mockHistoryRevisions[serverId] ?? 0,
  }),
}));

vi.mock("@/stores/message", () => ({
  useMessageStore: () => ({
    searchMessageHistory: mockSearchMessageHistory,
    fetchHistoryTopics: mockFetchHistoryTopics,
    fetchAllMatchingHistory: mockFetchAllMatchingHistory,
    clearHistory: mockClearHistory,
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
          tabs: { live: "实时消息", history: "历史消息" },
          export: "导出消息",
          exportEmpty: "没有可导出的消息",
          exportSuccess: "已导出 {count} 条消息到 {path}",
          viewPayload: "查看消息内容",
          copyPayload: "复制",
          copyToPublish: "复制到发布",
          copied: "消息已复制",
          payloadSize: "Payload 大小",
          time: "时间",
          formatJson: "JSON格式化",
          loadMore: "加载更早消息",
          loadingHistory: "正在加载历史消息",
          search: {
            options: "搜索选项",
            matchCase: "区分大小写",
            wholeWord: "全词匹配",
            useRegex: "使用正则表达式",
            invalidRegex: "正则表达式无效",
          },
          direction: { received: "接收", sent: "发送" },
          publishStatus: {
            label: "发布状态",
            pending: "等待发送",
            sent: "已发送",
            confirmed: "已确认",
            failed: "失败",
            untracked: "未跟踪",
            error: "失败原因",
          },
          history: {
            searchPlaceholder: "搜索本地历史消息…",
            refresh: "刷新历史",
            newMessagesAvailable: "有新的历史消息已保存",
            resetFilters: "重置筛选",
            clear: "永久清空历史消息",
            clearTitle: "永久清空历史消息",
            clearConfirm: "确定要永久删除当前连接的所有本地历史消息吗？此操作不可撤销。",
            emptyHistory: "暂无本地历史消息",
            noMatchingHistory: "没有符合当前搜索条件的历史消息",
            persistencePaused: "本地历史记录持久化已在设置中关闭，新收发的消息不会写入历史",
            truncatedHint: "本次扫描已达到单页上限，可点击继续向更早消息检索",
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
        publish: { topic: "Topic", qos: "QoS", retain: "Retain", payload: "Payload", payloadType: "格式" },
        onboarding: { selectServerTitle: "选择服务器", selectServerDesc: "请先选择" },
        common: { confirm: "确定", cancel: "取消", copy: "复制", yes: "是", no: "否" },
        success: { deleted: "已删除", copied: "已复制" },
        errors: { saveFailed: "保存失败", deleteFailed: "删除失败" },
      },
    },
    missing: (_locale: string, key: string) => key,
  });
}

describe("MessageHistoryPanel", () => {
  const wrappers: Array<{ unmount(): void }> = [];

  afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    mockServer.activeServerId = 1;
    mockHistoryRevisions[1] = 0;
    mockHistoryRevisions[2] = 0;
    mockApp.persistMessageHistory = true;

    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains("message-scroll-wrapper") ? 500 : 88;
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      return {
        height: this.classList.contains("message-scroll-wrapper") ? 500 : 88,
        width: 1000,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1000,
        bottom: 88,
        toJSON: () => ({}),
      };
    });

    setActivePinia(createPinia());
    vi.clearAllMocks();

    mockFetchHistoryTopics.mockResolvedValue(["sensor/temp", "device/cmd"]);
    mockSearchMessageHistory.mockResolvedValue({
      items: [
        {
          id: 10,
          server_id: 1,
          direction: "receive",
          topic: "sensor/temp",
          payload: '{"temp":25}',
          payload_format: "json",
          qos: 0,
          retain: false,
          created_at: "2026-10-09T10:00:00Z",
        },
      ],
      has_more: false,
      next_cursor: null,
      total_count: 1,
      truncated: false,
    });
    mockFetchAllMatchingHistory.mockResolvedValue([]);
    mockClearHistory.mockResolvedValue(undefined);
    fileMocks.save.mockResolvedValue(null);
    fileMocks.writeTextFile.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.resolve()) },
    });
  });

  function createWrapper(active = true) {
    const wrapper = mount(MessageHistoryPanel, {
      props: { active },
      global: {
        plugins: [ElementPlus, createTestI18n()],
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    return wrapper;
  }

  it("activates and queries SQLite history + topics when active", async () => {
    const wrapper = createWrapper(true);
    await flushPromises();

    expect(mockFetchHistoryTopics).toHaveBeenCalledWith(1);
    expect(mockSearchMessageHistory).toHaveBeenCalledWith(
      expect.objectContaining({ server_id: 1, limit: 100 })
    );
    expect(wrapper.text()).toContain("sensor/temp");
    expect(wrapper.text()).toContain("1 / 1");
  });

  it("debounces keyword search, rejects invalid regex without calling backend, and supports time presets", async () => {
    vi.useFakeTimers();
    const wrapper = createWrapper(true);
    await flushPromises();
    mockSearchMessageHistory.mockClear();

    const vm = wrapper.vm as any;
    vm.keyword = "temp";
    vm.matchCase = true;
    vm.wholeWord = true;
    await flushPromises();
    vi.advanceTimersByTime(250);
    await flushPromises();

    expect(mockSearchMessageHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        server_id: 1,
        keyword: "temp",
        match_case: true,
        whole_word: true,
        use_regex: false,
      })
    );

    // Invalid regex does not invoke backend
    mockSearchMessageHistory.mockClear();
    vm.useRegex = true;
    vm.keyword = "[";
    await flushPromises();
    vi.advanceTimersByTime(250);
    await flushPromises();

    expect(vm.isRegexInvalid).toBe(true);
    expect(mockSearchMessageHistory).not.toHaveBeenCalled();

    // Time preset passes start_time
    vm.keyword = "";
    vm.useRegex = false;
    vm.timePreset = "1h";
    await flushPromises();
    vi.advanceTimersByTime(250);
    await flushPromises();

    expect(mockSearchMessageHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        server_id: 1,
        start_time: expect.any(String),
      })
    );
  });

  it("supports cursor pagination on load more", async () => {
    mockSearchMessageHistory
      .mockResolvedValueOnce({
        items: [
          {
            id: 20,
            server_id: 1,
            direction: "receive",
            topic: "page/1",
            payload: "one",
            payload_format: "text",
            qos: 0,
            retain: false,
            created_at: "2026-10-09T10:00:02Z",
          },
        ],
        has_more: true,
        next_cursor: { created_at: "2026-10-09T10:00:02Z", id: 20 },
        total_count: 2,
        truncated: false,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 19,
            server_id: 1,
            direction: "publish",
            topic: "page/2",
            payload: "two",
            payload_format: "text",
            qos: 1,
            retain: false,
            created_at: "2026-10-09T10:00:01Z",
          },
        ],
        has_more: false,
        next_cursor: null,
        total_count: null,
        truncated: false,
      });

    const wrapper = createWrapper(true);
    await flushPromises();
    const vm = wrapper.vm as any;
    expect(vm.historyItems).toHaveLength(1);
    expect(vm.hasMore).toBe(true);

    vm.handleLoadMore();
    await flushPromises();

    expect(mockSearchMessageHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursor: { created_at: "2026-10-09T10:00:02Z", id: 20 },
      })
    );
    expect(vm.historyItems.map((i: MessageHistory) => i.topic)).toEqual([
      "page/1",
      "page/2",
    ]);
    expect(vm.hasMore).toBe(false);
  });

  it("decodes Base64 history row, opens detail dialog, and copies to publish", async () => {
    mockSearchMessageHistory.mockResolvedValue({
      items: [
        {
          id: 12,
          server_id: 1,
          direction: "publish",
          topic: "binary/topic",
          payload: "AP+AQQo=",
          payload_format: "base64",
          qos: 1,
          retain: false,
          created_at: "2026-10-09T00:00:00Z",
        },
      ],
      has_more: false,
      next_cursor: null,
      total_count: 1,
      truncated: false,
    });

    const wrapper = createWrapper(true);
    await flushPromises();

    await wrapper.find(".message-item").trigger("click");
    await flushPromises();

    const detail = wrapper.findComponent(MessageDetailDialog);
    expect((detail.vm as any).detailPayloadFormat).toBe("base64");
    (detail.vm as any).copyPayload();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("AP+AQQo=");

    (detail.vm as any).copyToPublish();
    expect(mockSetCopyToPublish).toHaveBeenCalledWith({
      topic: "binary/topic",
      payload: "AP+AQQo=",
      qos: 1,
      retain: false,
      payloadType: "base64",
    });
  });

  it("exports all matching SQLite history via fetchAllMatchingHistory", async () => {
    mockFetchAllMatchingHistory.mockResolvedValue([
      {
        id: 101,
        server_id: 1,
        direction: "receive",
        topic: "history/topic",
        payload: "from-history",
        payload_format: "text",
        qos: 0,
        retain: false,
        created_at: "2026-10-09T00:00:00Z",
      },
    ]);
    fileMocks.save.mockResolvedValue("/tmp/history.json");

    const wrapper = createWrapper(true);
    await flushPromises();

    await (wrapper.vm as any).handleExportCommand("json");

    expect(mockFetchAllMatchingHistory).toHaveBeenCalledWith(
      expect.objectContaining({ server_id: 1 })
    );
    expect(fileMocks.writeTextFile).toHaveBeenCalledTimes(1);
    const [, content] = fileMocks.writeTextFile.mock.calls[0];
    expect(JSON.parse(content)[0]).toMatchObject({
      topic: "history/topic",
      payloadText: "from-history",
    });
  });

  it("confirms and permanently clears history for active server", async () => {
    vi.spyOn(ElMessageBox, "confirm").mockResolvedValue("confirm" as any);
    const wrapper = createWrapper(true);
    await flushPromises();

    await (wrapper.vm as any).handleClearHistory();
    await flushPromises();

    expect(ElMessageBox.confirm).toHaveBeenCalled();
    expect(mockClearHistory).toHaveBeenCalledWith(1);
    expect((wrapper.vm as any).historyItems).toEqual([]);
  });

  it("shows new-history banner when historyRevision increments while active", async () => {
    const wrapper = createWrapper(true);
    await flushPromises();
    expect((wrapper.vm as any).hasNewHistory).toBe(false);

    mockHistoryRevisions[1] = 1;
    await flushPromises();
    expect((wrapper.vm as any).hasNewHistory).toBe(true);
    expect(wrapper.find(".new-history-banner").exists()).toBe(true);
  });

  it("shows paused-persistence banner when persistMessageHistory is false", async () => {
    mockApp.persistMessageHistory = false;
    const wrapper = createWrapper(true);
    await flushPromises();

    expect(wrapper.find(".persistence-paused-banner").exists()).toBe(true);
    expect(wrapper.find(".persistence-paused-banner").text()).toContain("持久化已在设置中关闭");
  });
});
