import { flushPromises, mount } from "@vue/test-utils";
import { reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Header from "./Header.vue";

const mqttState = vi.hoisted(() => ({
  status: "connected",
  protocolVersion: "5.0",
  reconnectAttempt: undefined as number | undefined,
  retryInMs: undefined as number | undefined,
  error: undefined as string | undefined,
  disconnect: vi.fn(),
}));

const serverState = reactive({
  servers: [
    {
      id: 1,
      name: "Test",
      host: "localhost",
      port: 1883,
      protocol: "mqtt",
      protocol_version: "3.1.1",
      keep_alive: 60,
      clean_session: true,
      use_tls: false,
    },
  ],
  activeServer: {
    server: {
      id: 1,
      name: "Test",
      host: "localhost",
      port: 1883,
      protocol: "mqtt",
      protocol_version: "3.1.1",
      keep_alive: 60,
      clean_session: true,
      use_tls: false,
    },
  } as any,
});

const updaterState = reactive({
  phase: "idle" as
    | "idle"
    | "checking"
    | "available"
    | "skipped"
    | "up_to_date"
    | "downloading"
    | "ready"
    | "installing",
  info: null as { hasUpdate: boolean; latestVersion: string; currentVersion: string } | null,
  progress: null as number | null,
  deferred: false,
  canDownload: false,
  canInstall: false,
  download: vi.fn(() => Promise.resolve(true)),
  install: vi.fn(() => Promise.resolve(true)),
});

vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn(() => Promise.resolve()),
    toggleMaximize: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    isMaximized: vi.fn(() => Promise.resolve(false)),
    onResized: vi.fn(() => Promise.resolve(() => {})),
  }),
}));

vi.mock("@/stores/server", () => ({
  useServerStore: () => serverState,
}));

vi.mock("@/stores/mqtt", () => ({
  useMqttStore: () => ({
    getConnectionStatus: () => mqttState.status,
    getConnectionProtocolVersion: () => mqttState.protocolVersion,
    getConnectionError: () => mqttState.error,
    getReconnectAttempt: () => mqttState.reconnectAttempt,
    getRetryInMs: () => mqttState.retryInMs,
    connect: vi.fn(),
    disconnect: mqttState.disconnect,
  }),
}));

vi.mock("@/stores/subscription", () => ({
  useSubscriptionStore: () => ({
    getSubscriptionsByServer: () => [],
  }),
}));

vi.mock("@/stores/updater", () => ({
  useUpdaterStore: () => updaterState,
}));

vi.mock("element-plus", () => ({
  ElMessage: { error: vi.fn() },
}));

function mountHeader() {
  return mount(Header, {
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs: {
        ElTag: { template: "<span><slot /></span>" },
        ElButton: { template: "<button v-bind='$attrs'><slot /></button>" },
        ElTooltip: { template: "<span><slot /></span>" },
        ElIcon: { template: "<span><slot /></span>" },
      },
    },
  });
}

describe("Header", () => {
  beforeEach(() => {
    mqttState.status = "connected";
    mqttState.protocolVersion = "5.0";
    mqttState.reconnectAttempt = undefined;
    mqttState.retryInMs = undefined;
    mqttState.error = undefined;
    mqttState.disconnect.mockReset();

    serverState.activeServer = {
      server: {
        id: 1,
        name: "Test",
        host: "localhost",
        port: 1883,
        protocol: "mqtt",
        protocol_version: "3.1.1",
        keep_alive: 60,
        clean_session: true,
        use_tls: false,
      },
    };

    updaterState.phase = "idle";
    updaterState.info = null;
    updaterState.progress = null;
    updaterState.deferred = false;
    updaterState.canDownload = false;
    updaterState.canInstall = false;
    updaterState.download.mockClear();
    updaterState.install.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it("连接后显示后端确认的实际 MQTT 协议版本", () => {
    const wrapper = mountHeader();

    expect(wrapper.text()).toContain("MQTT 5.0");
    expect(wrapper.text()).not.toContain("MQTT 3.1.1");
  });

  it("重连时显示进度和最近错误并允许主动取消", async () => {
    mqttState.status = "reconnecting";
    mqttState.reconnectAttempt = 3;
    mqttState.retryInMs = 1750;
    mqttState.error = "Connection error: network unavailable";
    const wrapper = mountHeader();

    expect(wrapper.text()).toContain("header.status.reconnecting 3");
    expect(wrapper.text()).toContain("header.status.retryingIn 1.8");
    expect(wrapper.text()).toContain("header.connectionError.connectionLost");
    expect(wrapper.text()).toContain("network unavailable");
    const disconnectButton = wrapper
      .findAll("button")
      .find((button) => button.text() === "header.disconnect");
    expect(disconnectButton).toBeDefined();
    await disconnectButton!.trigger("click");
    expect(mqttState.disconnect).toHaveBeenCalledWith(1);
  });

  it("重连时显示系统错误类别和原文", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    mqttState.status = "reconnecting";
    mqttState.error = "Connection error: I/O: 远程主机强迫关闭了一个现有的连接。 (os error 10054)";
    const wrapper = mountHeader();

    expect(wrapper.get(".reconnect-detail").text()).toBe(`Connection reset: ${mqttState.error}`);
  });

  it("无更新时隐藏更新按钮，发现新版本时展示在连接按钮左侧并触发下载", async () => {
    mqttState.status = "disconnected";
    const wrapper = mountHeader();
    await flushPromises();

    expect(wrapper.find(".header-update-btn").exists()).toBe(false);

    updaterState.phase = "available";
    updaterState.canDownload = true;
    updaterState.info = { hasUpdate: true, latestVersion: "v1.9.1", currentVersion: "1.9.0" };
    await flushPromises();

    const buttons = wrapper.findAll(".header-controls button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].classes()).toContain("header-update-btn");
    expect(buttons[0].text()).toContain("header.update v1.9.1");
    expect(buttons[1].text()).toContain("header.connect");

    await buttons[0].trigger("click");
    expect(updaterState.download).toHaveBeenCalledTimes(1);
  });

  it("下载中显示进度，就绪后先展开被延后的更新卡片再触发安装", async () => {
    updaterState.phase = "downloading";
    updaterState.progress = 42;
    updaterState.info = { hasUpdate: true, latestVersion: "v1.9.1", currentVersion: "1.9.0" };
    const wrapper = mountHeader();
    await flushPromises();

    expect(wrapper.get(".header-update-btn").text()).toContain("header.updatingProgress 42");

    updaterState.phase = "ready";
    updaterState.canInstall = true;
    updaterState.deferred = true;
    await flushPromises();

    await wrapper.get(".header-update-btn").trigger("click");
    expect(updaterState.deferred).toBe(false);
    expect(updaterState.install).not.toHaveBeenCalled();

    await wrapper.get(".header-update-btn").trigger("click");
    expect(updaterState.install).toHaveBeenCalledTimes(1);
  });

  it("未选择服务器时同样展示更新按钮", async () => {
    serverState.activeServer = null;
    updaterState.phase = "ready";
    updaterState.canInstall = true;
    updaterState.info = { hasUpdate: true, latestVersion: "v1.9.1", currentVersion: "1.9.0" };

    const wrapper = mountHeader();
    await flushPromises();

    expect(wrapper.find(".header-update-btn").exists()).toBe(true);
    expect(wrapper.get(".header-update-btn").text()).toContain("header.update v1.9.1");
  });
});
