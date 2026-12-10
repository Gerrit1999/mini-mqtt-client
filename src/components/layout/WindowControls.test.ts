import { describe, expect, it, vi, beforeEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import WindowControls from "./WindowControls.vue";

const mockWindow = vi.hoisted(() => ({
  minimize: vi.fn(() => Promise.resolve()),
  toggleMaximize: vi.fn(() => Promise.resolve()),
  close: vi.fn(() => Promise.resolve()),
  isMaximized: vi.fn(() => Promise.resolve(false)),
  onResized: vi.fn((cb: () => void) => {
    mockWindow._resizeCb = cb;
    return Promise.resolve(mockWindow._unlisten);
  }),
  _resizeCb: null as (() => void) | null,
  _unlisten: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => mockWindow,
}));

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: "zh-CN",
    messages: {
      "zh-CN": {
        header: {
          window: {
            controls: "窗口控制",
            minimize: "最小化",
            maximize: "最大化",
            restore: "还原",
            close: "关闭",
          },
        },
      },
    },
  });
}

describe("WindowControls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWindow._resizeCb = null;
    mockWindow.isMaximized.mockResolvedValue(false);
  });

  it("wires minimize, toggleMaximize, close, and tracks maximized state on resize", async () => {
    const wrapper = mount(WindowControls, {
      global: { plugins: [createTestI18n()] },
    });
    await flushPromises();

    await wrapper.get('button[aria-label="最小化"]').trigger("click");
    expect(mockWindow.minimize).toHaveBeenCalledTimes(1);

    mockWindow.isMaximized.mockResolvedValueOnce(true);
    await wrapper.get('button[aria-label="最大化"]').trigger("click");
    await flushPromises();
    expect(mockWindow.toggleMaximize).toHaveBeenCalledTimes(1);
    expect(wrapper.find('button[aria-label="还原"]').exists()).toBe(true);

    mockWindow.isMaximized.mockResolvedValueOnce(false);
    mockWindow._resizeCb?.();
    await flushPromises();
    expect(wrapper.find('button[aria-label="最大化"]').exists()).toBe(true);

    await wrapper.get('button[aria-label="关闭"]').trigger("click");
    expect(mockWindow.close).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    expect(mockWindow._unlisten).toHaveBeenCalledTimes(1);
  });
});
