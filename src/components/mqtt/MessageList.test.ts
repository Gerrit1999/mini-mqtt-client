import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { reactive } from "vue";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import MessageList from "./MessageList.vue";
import MessageDetailDialog from "./MessageDetailDialog.vue";
import ElementPlus from "element-plus";
import { createI18n } from "vue-i18n";
import type { MqttMessage } from "@/types/mqtt";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const fileMocks = vi.hoisted(() => ({
  save: vi.fn(),
  writeTextFile: vi.fn(),
}));
const mockSave = fileMocks.save;
vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: fileMocks.save,
}));

const mockWriteTextFile = fileMocks.writeTextFile;
vi.mock("@tauri-apps/plugin-fs", () => ({
  writeTextFile: fileMocks.writeTextFile,
}));

const mockMessages = vi.fn(() => [] as MqttMessage[]);
const mockClearMessages = vi.fn();
const mockClearHistory = vi.fn(() => Promise.resolve());
const mockFetchMessageHistory = vi.fn(() => Promise.resolve());
const mockSetCopyToPublish = vi.fn();
const mockServer = reactive({ activeServerId: 1 });
const mockApp = reactive({
  messageLimit: 1000,
  setCopyToPublish: mockSetCopyToPublish,
  getDateLocale: () => "zh-CN",
});

vi.mock("@/stores/server", () => ({
  useServerStore: () => mockServer,
}));

vi.mock("@/stores/mqtt", () => ({
  useMqttStore: () => ({
    getServerMessages: mockMessages,
    getReceivedCount: vi.fn(() => 0),
    clearMessages: mockClearMessages,
  }),
}));

vi.mock("@/stores/message", () => ({
  useMessageStore: () => ({
    fetchMessageHistory: mockFetchMessageHistory,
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
          title: "消息列表",
          noMessages: "暂无消息",
          clear: "清空",
          clearLive: "清空当前实时列表（保留本地历史）",
          clearedLive: "已清空当前实时列表",
          export: "导出",
          exportEmpty: "没有可导出的消息",
          exportSuccess: "已导出 {count} 条消息到 {path}",
          copyPayload: "复制",
          copyToPublish: "复制到发布",
          copied: "消息已复制",
          viewPayload: "查看消息内容",
          formatJson: "JSON格式化",
          countSummary: "当前保留数 / 累计接收数",
          search: {
            placeholder: "搜索消息…",
            options: "搜索选项",
            matchCase: "区分大小写",
            wholeWord: "全词匹配",
            useRegex: "使用正则表达式",
            invalidRegex: "正则表达式无效",
          },
          direction: {
            received: "接收",
            sent: "发送",
          },
          publishStatus: {
            label: "发布状态",
            pending: "等待发送",
            sent: "已发送",
            confirmed: "已确认",
            failed: "失败",
            untracked: "未跟踪",
            error: "失败原因",
          },
          payloadSize: "Payload 大小",
          time: "时间",
        },
        template: {
          allCategories: "全部",
          searchPlaceholder: "搜索模板...",
        },
        publish: {
          topic: "Topic",
          qos: "QoS",
          retain: "Retain",
          payload: "Payload",
          payloadType: "格式",
          send: "发送",
        },
        common: {
          confirm: "确定",
          cancel: "取消",
          edit: "编辑",
          delete: "删除",
          close: "关闭",
          copy: "复制",
          yes: "是",
          no: "否",
        },
        success: {
          deleted: "已删除",
          copied: "已复制",
        },
        script: {
          testError: "测试失败",
        },
        errors: {
          saveFailed: "保存失败",
        },
      },
    },
    missing: (_locale: string, key: string) => key,
  });
}

function createTestMessages(): MqttMessage[] {
  return [
    {
      id: 1,
      server_id: 1,
      direction: "receive",
      topic: "device/002/status",
      payload: new TextEncoder().encode('{"temp":25}'),
      qos: 0,
      retain: false,
      timestamp: "2024-01-01T00:00:00Z",
      payload_type: "json",
    },
    {
      id: 2,
      server_id: 1,
      direction: "receive",
      topic: "device/001/command",
      payload: new TextEncoder().encode('{"action":"on"}'),
      qos: 1,
      retain: false,
      timestamp: "2024-01-01T00:00:01Z",
      payload_type: "json",
    },
    {
      id: 3,
      server_id: 1,
      direction: "publish",
      topic: "device/001/command",
      payload: new TextEncoder().encode('{"action":"on"}'),
      qos: 1,
      retain: false,
      timestamp: "2024-01-01T00:00:02Z",
      payload_type: "json",
    },
    {
      id: 4,
      server_id: 1,
      direction: "receive",
      topic: "device/002/status",
      payload: new TextEncoder().encode('{"temp":26}'),
      qos: 0,
      retain: false,
      timestamp: "2024-01-01T00:00:03Z",
      payload_type: "json",
    },
    {
      id: 5,
      server_id: 1,
      direction: "receive",
      topic: "sensor/temp",
      payload: new TextEncoder().encode("28.5"),
      qos: 0,
      retain: false,
      timestamp: "2024-01-01T00:00:04Z",
      payload_type: "text",
    },
  ];
}

describe("MessageList 实时消息列表", () => {
  const wrappers: Array<{ unmount(): void }> = [];
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    mockServer.activeServerId = 1;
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
    HTMLElement.prototype.scrollTo = function (
      options?: ScrollToOptions | number,
      y?: number
    ) {
      this.scrollTop = typeof options === "object" ? (options.top ?? 0) : (y ?? 0);
      this.dispatchEvent(new Event("scroll"));
    };
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mockMessages.mockReturnValue([]);
    mockSave.mockResolvedValue(null);
    mockWriteTextFile.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.resolve()) },
    });
  });

  function createWrapper() {
    const i18n = createTestI18n();
    const wrapper = mount(MessageList, {
      global: {
        plugins: [ElementPlus, i18n],
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    return wrapper;
  }

  describe("live stream behavior and virtualizer", () => {
    for (const supersede of ["wheel", "filter", "server", "unmount"]) {
      it(`cancels pending measurement reflow on ${supersede}`, async () => {
        mockMessages.mockReturnValue(
          Array.from({ length: 20 }, (_, seq) => ({
            ...createTestMessages()[0],
            id: seq + 1,
            seq,
          }))
        );
        const wrapper = createWrapper();
        await flushPromises();
        const vm = wrapper.vm as any;
        const viewport = wrapper.find(".message-scroll-wrapper").element as HTMLElement;
        viewport.scrollTop = 200;
        vm.virtualizer.scrollToOffset(200);
        await flushPromises();
        const index = vi.spyOn(vm.virtualizer, "scrollToIndex");
        const reflow = vm.invalidateMeasurements();
        if (supersede === "wheel")
          viewport.dispatchEvent(new Event("wheel"));
        else if (supersede === "filter") vm.searchKeyword = "sensor";
        else if (supersede === "server") mockServer.activeServerId = 2;
        else wrapper.unmount();
        await reflow;
        expect(index).not.toHaveBeenCalled();
      });
    }

    it("大量消息短时间涌入触发宽度变化时，保持滚动条停留在顶部", async () => {
      const observers: Array<{
        cb: (entries: ResizeObserverEntry[], observer: ResizeObserver) => void;
        targets: Set<Element>;
        instance: ResizeObserver;
      }> = [];
      vi.stubGlobal(
        "ResizeObserver",
        class {
          private record: (typeof observers)[number];
          constructor(cb: (entries: ResizeObserverEntry[], observer: ResizeObserver) => void) {
            this.record = {
              cb,
              targets: new Set(),
              instance: this as unknown as ResizeObserver,
            };
            observers.push(this.record);
          }
          observe(target: Element) {
            this.record.targets.add(target);
          }
          unobserve(target: Element) {
            this.record.targets.delete(target);
          }
          disconnect() {
            this.record.targets.clear();
          }
        }
      );

      let width = 1000;
      const live = reactive<MqttMessage[]>(
        Array.from({ length: 5 }, (_, seq) => ({
          ...createTestMessages()[0],
          id: seq + 1,
          seq,
          topic: `burst/${seq}`,
        }))
      );
      mockMessages.mockImplementation(() => live);

      const wrapper = createWrapper();
      await flushPromises();
      const vm = wrapper.vm as any;
      const viewport = wrapper.find(".message-scroll-wrapper").element as HTMLElement;
      Object.defineProperty(viewport, "clientWidth", {
        configurable: true,
        get: () => width,
      });

      const scrollToIndexSpy = vi.spyOn(vm.virtualizer, "scrollToIndex");
      viewport.scrollTop = 0;

      // 模拟短时间大量消息涌入，出现纵向滚动条导致 clientWidth 变窄并继续追加新消息
      for (let seq = 5; seq < 30; seq++) {
        live.push({
          ...createTestMessages()[0],
          id: seq + 1,
          seq,
          topic: `burst/${seq}`,
        });
      }
      width = 992;
      const entry = {
        target: viewport,
        contentRect: viewport.getBoundingClientRect(),
      } as unknown as ResizeObserverEntry;
      for (const observer of observers) {
        if (observer.targets.has(viewport)) {
          observer.cb([entry], observer.instance);
        }
      }
      live.push({
        ...createTestMessages()[0],
        id: 100,
        seq: 100,
        topic: "burst/newest",
      });

      await flushPromises();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await flushPromises();

      expect(scrollToIndexSpy).not.toHaveBeenCalled();
      expect(viewport.scrollTop).toBe(0);
      expect(wrapper.find('.message-row[data-index="0"]').text()).toContain("burst/newest");
    });

    it("顶部存在亚像素 scrollTop 时不应因行高重测向下漂移", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();
      const vm = wrapper.vm as any;
      const viewport = wrapper.find(".message-scroll-wrapper").element as HTMLElement;
      const predicate = vm.virtualizer.shouldAdjustScrollPositionOnItemSizeChange;
      expect(typeof predicate).toBe("function");

      viewport.scrollTop = 0;
      expect(
        predicate({ index: 0, key: "1", start: 0, size: 88, end: 88, lane: 0 }, 40, vm.virtualizer)
      ).toBe(false);

      viewport.scrollTop = 0.5;
      expect(
        predicate({ index: 0, key: "1", start: 0, size: 88, end: 88, lane: 0 }, 40, vm.virtualizer)
      ).toBe(false);

      viewport.scrollTop = 120;
      expect(
        predicate({ index: 0, key: "1", start: 0, size: 88, end: 88, lane: 0 }, 40, vm.virtualizer)
      ).toBe(true);
    });

    it("最新到达的消息显示在顶部，且不渲染自动滚动到底部按钮", async () => {
      const live = reactive<MqttMessage[]>([
        {
          ...createTestMessages()[0],
          id: 1,
          seq: 1,
          topic: "live/older",
        },
      ]);
      mockMessages.mockImplementation(() => live);
      const wrapper = createWrapper();
      await flushPromises();

      expect(wrapper.find('button[aria-label="自动滚动到底部"]').exists()).toBe(false);
      expect(
        (wrapper.vm as any).filteredMessages.map((m: MqttMessage) => m.topic)
      ).toEqual(["live/older"]);

      live.push({
        ...createTestMessages()[0],
        id: 2,
        seq: 2,
        topic: "live/newest",
      });
      await flushPromises();

      expect(
        (wrapper.vm as any).filteredMessages.map((m: MqttMessage) => m.topic)
      ).toEqual(["live/newest", "live/older"]);
      const firstRow = wrapper.find('.message-row[data-index="0"]');
      expect(firstRow.exists()).toBe(true);
      expect(firstRow.text()).toContain("live/newest");
    });

    it("挂载和切换连接时不应主动加载 SQLite 历史消息", async () => {
      const wrapper = createWrapper();
      await flushPromises();
      mockServer.activeServerId = 2;
      await flushPromises();

      expect(mockFetchMessageHistory).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it("清空按钮仅清空当前实时列表，不删除持久化历史，并复位滚动位置", async () => {
      mockMessages.mockReturnValue(
        Array.from({ length: 20 }, (_, seq) => ({
          ...createTestMessages()[0],
          id: seq + 1,
          seq,
        }))
      );
      const wrapper = createWrapper();
      await flushPromises();
      const viewport = wrapper.find(".message-scroll-wrapper").element as HTMLElement;
      viewport.scrollTop = 240;

      await wrapper.find('button[aria-label="清空当前实时列表（保留本地历史）"]').trigger("click");
      await flushPromises();

      expect(mockClearMessages).toHaveBeenCalledWith(1);
      expect(mockClearHistory).not.toHaveBeenCalled();
      expect(viewport.scrollTop).toBe(0);
    });

    it("renders repeated anonymous messages and distinct seq/id namespaces", async () => {
      const original = createTestMessages()[0];
      mockMessages.mockReturnValue([
        { ...original, id: undefined },
        { ...original, id: undefined },
        { ...original, id: 7 },
        { ...original, id: undefined, seq: 7 },
      ]);
      const wrapper = createWrapper();
      await flushPromises();
      expect((wrapper.vm as any).messages).toHaveLength(4);
      const keys = wrapper.findAll(".message-row").map((row) => row.attributes("data-message-key"));
      expect(new Set(keys).size).toBe(4);
    });

    it("mounts only the viewport and overscan from several thousand production rows", async () => {
      mockMessages.mockReturnValue(
        Array.from({ length: 3000 }, (_, seq) => ({
          ...createTestMessages()[0],
          id: seq + 1,
          seq,
        }))
      );
      const wrapper = createWrapper();
      await flushPromises();
      const rows = wrapper.findAll(".message-row");
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.length).toBeLessThan(30);
      expect((wrapper.vm as any).messages).toHaveLength(3000);
      wrapper.unmount();
    });

    it("keeps live arrival order (newest first) when timestamps move backward", async () => {
      mockMessages.mockReturnValue([
        {
          ...createTestMessages()[0],
          id: 11,
          topic: "live-first",
          seq: 0,
          timestamp: "2024-01-01T00:00:02Z",
        },
        {
          ...createTestMessages()[0],
          id: 12,
          topic: "live-second",
          seq: 1,
          timestamp: "2024-01-01T00:00:01Z",
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();
      expect(
        (wrapper.vm as any).filteredMessages.map((message: MqttMessage) => message.topic)
      ).toEqual(["live-second", "live-first"]);
      wrapper.unmount();
    });

    it("应渲染失败状态和 Broker 错误原因", async () => {
      mockMessages.mockReturnValue([
        {
          server_id: 1,
          direction: "publish",
          topic: "tracked/topic",
          payload: new TextEncoder().encode("value"),
          qos: 1,
          retain: false,
          timestamp: "2026-09-04T00:00:00Z",
          operation_id: "op-failed",
          publish_status: "failed",
          publish_error: "Broker rejected publish: NotAuthorized",
        },
      ]);

      const wrapper = createWrapper();
      await flushPromises();

      expect(wrapper.text()).toContain("失败");
      expect(wrapper.text()).toContain("Broker rejected publish: NotAuthorized");
    });

    it("空消息时应返回空数组并过滤掉空 topic 的消息", async () => {
      mockMessages.mockReturnValue([]);
      const wrapper = createWrapper();
      await flushPromises();
      expect((wrapper.vm as any).topics).toEqual([]);

      mockMessages.mockReturnValue([
        {
          id: 1,
          server_id: 1,
          direction: "receive",
          topic: "",
          payload: new Uint8Array(),
          qos: 0,
          retain: false,
        },
        {
          id: 2,
          server_id: 1,
          direction: "receive",
          topic: "valid/topic",
          payload: new Uint8Array(),
          qos: 0,
          retain: false,
        },
      ]);
      const wrapper2 = createWrapper();
      await flushPromises();
      expect((wrapper2.vm as any).topics).toEqual(["valid/topic"]);
    });
  });

  describe("filteredMessages with topic filter", () => {
    it("keeps the current results while the search input changes and applies the latest query", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      const input = wrapper.get<HTMLInputElement>(".message-search input");
      const vm = wrapper.vm as any;

      await input.setValue("~");
      expect(vm.filteredMessages).toHaveLength(5);
      await input.setValue("sensor");
      await vi.waitFor(() => {
        expect(vm.filteredMessages.map((msg: MqttMessage) => msg.topic)).toEqual(["sensor/temp"]);
      });
      await input.setValue("");
      expect(vm.filteredMessages).toHaveLength(5);
    });

    it("discards a pending search result from the previous server", async () => {
      const replies: Array<() => void> = [];
      vi.stubGlobal(
        "Worker",
        class {
          onmessage?: (event: MessageEvent<boolean[]>) => void;

          postMessage() {
            replies.push(() =>
              this.onmessage?.(new MessageEvent("message", { data: [true] }))
            );
          }

          terminate() {}
        }
      );
      const [first, second] = createTestMessages();
      mockMessages.mockImplementation(() =>
        mockServer.activeServerId === 1 ? [first] : [second]
      );
      const wrapper = createWrapper();
      const vm = wrapper.vm as any;
      await wrapper.get(".message-search input").setValue("device");
      await vi.waitFor(() => expect(replies).toHaveLength(1));

      mockServer.activeServerId = 2;
      await flushPromises();
      replies[0]();
      await vi.waitFor(() => expect(replies).toHaveLength(2));
      expect(vm.appliedQuery.keyword).toBe("");

      replies[1]();
      await flushPromises();
      expect(vm.appliedQuery.keyword).toBe("device");
      expect(
        vm.filteredMessages.map((message: MqttMessage) => message.id)
      ).toEqual([second.id]);
    });

    it("retains case, whole-word, regex and invalid regex searches", async () => {
      mockMessages.mockReturnValue([
        {
          ...createTestMessages()[0],
          topic: "alpha",
          payload: new TextEncoder().encode("Word words"),
        },
        {
          ...createTestMessages()[1],
          topic: "beta",
          payload: new TextEncoder().encode("wording"),
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();
      const vm = wrapper.vm as any;
      vm.searchKeyword = "Word";
      vm.searchMatchCase = true;
      vm.searchWholeWord = true;
      await vi.waitFor(() =>
        expect(vm.filteredMessages.map((msg: MqttMessage) => msg.topic)).toEqual([
          "alpha",
        ])
      );
      vm.searchUseRegex = true;
      vm.searchWholeWord = false;
      vm.searchMatchCase = false;
      vm.searchKeyword = "^word.*";
      await vi.waitFor(() => expect(vm.filteredMessages).toHaveLength(2));
      vm.searchKeyword = "[";
      await flushPromises();
      expect(vm.filteredMessages).toHaveLength(0);
      expect(wrapper.find(".is-invalid-regex").exists()).toBe(true);
    });

    it("单选 Topic 时应只显示该 Topic 的消息", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.selectedTopics = ["sensor/temp"];
      await flushPromises();

      expect(vm.filteredMessages).toHaveLength(1);
      expect(vm.filteredMessages[0].topic).toBe("sensor/temp");
    });

    it("多选 Topic 时应显示匹配任一 Topic 的消息（OR 逻辑）", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.selectedTopics = ["device/001/command", "sensor/temp"];
      await flushPromises();

      expect(vm.filteredMessages).toHaveLength(3);
      expect(vm.filteredMessages.map((m: MqttMessage) => m.id)).toEqual([
        5, 3, 2,
      ]);
    });

    it("未选择 Topic 时不应过滤", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.selectedTopics = [];
      await flushPromises();

      expect(vm.filteredMessages).toHaveLength(5);
    });

    it("Topic 筛选应与方向筛选组合生效", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.selectedTopics = ["device/001/command"];
      vm.directionFilter = "receive";
      await flushPromises();

      expect(vm.filteredMessages).toHaveLength(1);
      expect(vm.filteredMessages[0].id).toBe(2);
      expect(vm.filteredMessages[0].direction).toBe("receive");
    });

    it("Topic 筛选应与关键词搜索组合生效", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.selectedTopics = ["device/001/command"];
      vm.searchKeyword = "sensor";

      await vi.waitFor(() => expect(vm.filteredMessages).toHaveLength(0));
    });

    it("方向 + Topic 双重筛选", async () => {
      mockMessages.mockReturnValue(createTestMessages());
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.directionFilter = "publish";
      vm.selectedTopics = ["device/001/command"];
      await flushPromises();

      expect(vm.filteredMessages).toHaveLength(1);
      expect(vm.filteredMessages[0].id).toBe(3);
      expect(vm.filteredMessages[0].direction).toBe("publish");
    });
  });

  describe("Topic select 交互", () => {
    it("updates memoized Topic options on arrivals without losing the current selection", async () => {
      const live = reactive(createTestMessages());
      mockMessages.mockReturnValue(live);
      const wrapper = createWrapper();
      await flushPromises();
      const vm = wrapper.vm as any;
      vm.selectedTopics = ["sensor/temp"];
      live.push({ ...createTestMessages()[0], id: 8, topic: "sensor/new" });
      await flushPromises();
      expect(
        wrapper
          .findAllComponents({ name: "ElOption" })
          .map((option) => option.props("label"))
      ).toContain("sensor/new");
      expect(vm.selectedTopics).toEqual(["sensor/temp"]);
      expect(vm.filteredMessages).toHaveLength(1);
    });

    it("应渲染 Topic 筛选下拉框并提取选项", async () => {
      mockMessages.mockReturnValue([
        {
          id: 1,
          server_id: 1,
          direction: "receive",
          topic: "topic/A",
          payload: new Uint8Array(),
          qos: 0,
          retain: false,
        },
        {
          id: 2,
          server_id: 1,
          direction: "receive",
          topic: "topic/B",
          payload: new Uint8Array(),
          qos: 0,
          retain: false,
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();

      expect(wrapper.find(".header-actions .el-select").exists()).toBe(true);
      expect((wrapper.vm as any).topics).toEqual(["topic/A", "topic/B"]);
    });
  });

  describe("Base64 详情与复制", () => {
    it("应保留 Base64 格式复制到发布面板", async () => {
      mockMessages.mockReturnValue([
        {
          id: 201,
          server_id: 1,
          direction: "publish",
          topic: "binary/topic",
          payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
          payload_type: "base64",
          qos: 1,
          retain: false,
          timestamp: "2024-01-01T00:00:00Z",
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.showDetail(vm.messages[0]);
      await flushPromises();

      const detail = wrapper.findComponent(MessageDetailDialog);
      expect((detail.vm as any).detailPayloadFormat).toBe("base64");
      expect(wrapper.find(".payload-format-selector").exists()).toBe(true);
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

    it("应允许把原始二进制字节切换为 Base64 后复制", async () => {
      mockMessages.mockReturnValue([
        {
          id: 202,
          server_id: 1,
          direction: "receive",
          topic: "binary/topic",
          payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
          payload_type: "hex",
          qos: 0,
          retain: false,
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.showDetail(vm.messages[0]);
      await flushPromises();
      const detail = wrapper.findComponent(MessageDetailDialog);
      (detail.vm as any).detailPayloadFormat = "base64";
      await flushPromises();
      (detail.vm as any).copyPayload();

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith("AP+AQQo=");
    });

    it("应能按 Base64 字节表示搜索消息", async () => {
      mockMessages.mockReturnValue([
        {
          id: 203,
          server_id: 1,
          direction: "receive",
          topic: "binary/topic",
          payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
          qos: 0,
          retain: false,
        },
      ]);
      const wrapper = createWrapper();
      await flushPromises();

      const vm = wrapper.vm as any;
      vm.searchKeyword = "~";
      await vi.waitFor(() => expect(vm.filteredMessages).toHaveLength(0));
      vm.searchKeyword = "AP+A";
      await vi.waitFor(() => expect(vm.filteredMessages).toHaveLength(1));
    });
  });

  describe("实时导出", () => {
    it("JSON 导出应无损保留非 UTF-8 Payload", async () => {
      mockMessages.mockReturnValue([
        {
          id: 102,
          server_id: 1,
          direction: "publish",
          topic: "binary/topic",
          payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
          payload_type: "base64",
          qos: 0,
          retain: false,
          timestamp: "2024-01-01T00:00:00Z",
        },
      ]);
      mockSave.mockResolvedValue("/tmp/messages.json");
      const wrapper = createWrapper();
      await flushPromises();

      await (wrapper.vm as any).handleExportCommand("json");

      const [, content] = mockWriteTextFile.mock.calls[0];
      const [item] = JSON.parse(content);
      expect(item).toMatchObject({
        payloadType: "base64",
        payloadBase64: "AP+AQQo=",
        payloadTextEncoding: "utf-8-lossy",
      });
    });

    it("CSV 导出应包含 Base64 字节表示和文本编码列", async () => {
      mockMessages.mockReturnValue([
        {
          id: 103,
          server_id: 1,
          direction: "publish",
          topic: "binary/topic",
          payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
          payload_type: "base64",
          qos: 0,
          retain: false,
          timestamp: "2024-01-01T00:00:00Z",
        },
      ]);
      mockSave.mockResolvedValue("/tmp/messages.csv");
      const wrapper = createWrapper();
      await flushPromises();

      await (wrapper.vm as any).handleExportCommand("csv");

      const [, content] = mockWriteTextFile.mock.calls[0];
      const [header] = content.split("\n");
      expect(header).toContain("payloadBase64");
      expect(header).toContain("payloadTextEncoding");
      expect(content).toContain('"AP+AQQo="');
      expect(content).toContain('"utf-8-lossy"');
    });
  });
});
