import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { formatReadableTimestamp, parsePayloadTimestamp } from "@/utils/payloadTimestamp";
import MessagePayload from "./MessagePayload.vue";

describe("MessagePayload JSON formatting", () => {
  function formattedPayload(payload: string) {
    const wrapper = mount(MessagePayload, {
      props: {
        payload,
        payloadType: "json",
        formatJson: true,
        preview: true,
      },
    });

    return wrapper.find("pre").text();
  }

  it("preserves integer literals outside JavaScript's safe range", () => {
    expect(formattedPayload('{"id":9223372036854775807}')).toBe(
      '{\n  "id": 9223372036854775807\n}'
    );
  });

  it("preserves numeric literals in nested JSON values", () => {
    expect(formattedPayload('{"values":[2.370,2.3e+500,-9223372036854775808]}')).toBe(
      '{\n  "values": [\n    2.370,\n    2.3e+500,\n    -9223372036854775808\n  ]\n}'
    );
  });

  it("falls back to the original payload when JSON is invalid", () => {
    expect(formattedPayload('{"id":9223372036854775807')).toBe(
      '{"id":9223372036854775807'
    );
  });

  it("keeps highlighted JSON details valid after indentation", () => {
    const wrapper = mount(MessagePayload, {
      props: {
        payload: '{"id":9223372036854775807}',
        payloadType: "json",
        formatJson: true,
        preview: false,
        highlightKeyword: "id",
      },
    });

    expect(wrapper.get("mark").text()).toBe("id");
    expect(wrapper.get("pre").text()).toBe('{\n  "id": 9223372036854775807\n}');
  });
});

describe("MessagePayload Base64 display", () => {
  it("renders arbitrary payload bytes as canonical Base64", () => {
    const wrapper = mount(MessagePayload, {
      props: {
        payload: new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x0a]),
        payloadType: "base64",
        preview: false,
      },
    });

    expect(wrapper.find("pre").text()).toBe("AP+AQQo=");
  });
});

it("bounds single-character highlighting in a large list preview", () => {
  const wrapper = mount(MessagePayload, {
    props: {
      payload: "x".repeat(8000),
      payloadType: "text",
      preview: true,
      highlightKeyword: "x",
    },
  });

  expect(wrapper.findAll("mark")).toHaveLength(96);
  expect(wrapper.get("pre").text()).toBe("x".repeat(2048) + "…");
});

describe("MessagePayload timestamp click tooltip", () => {
  const wrappers: Array<ReturnType<typeof mount>> = [];

  function mountPayload(props: InstanceType<typeof MessagePayload>["$props"]) {
    const wrapper = mount(MessagePayload, { props });
    wrappers.push(wrapper);
    return wrapper;
  }

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    document.body.innerHTML = "";
  });

  it("shows readable timestamp tooltip on click for JSON timestamps and toggles off on second click", async () => {
    const payload = '{"ts":1710000000,"ms":1710000000123,"phone":"13800138000","big":9223372036854775807}';
    const wrapper = mountPayload({
      payload,
      payloadType: "json",
      formatJson: true,
      preview: false,
    });

    const spans = wrapper.findAll(".payload-timestamp");
    expect(spans.map((s) => s.text())).toEqual(["1710000000", "1710000000123"]);
    expect(wrapper.get("pre").text()).toBe(
      '{\n  "ts": 1710000000,\n  "ms": 1710000000123,\n  "phone": "13800138000",\n  "big": 9223372036854775807\n}'
    );

    // Hovering should not open the tooltip
    await spans[1].trigger("mouseover");
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")).toBeNull();

    // Clicking opens the tooltip and marks the timestamp active
    await spans[1].trigger("click");
    await nextTick();

    const expected = formatReadableTimestamp(parsePayloadTimestamp("1710000000123")!);
    const tooltip = document.body.querySelector(".payload-timestamp-tooltip");
    expect(tooltip).not.toBeNull();
    expect(spans[1].classes()).toContain("is-active");
    expect(tooltip?.textContent).toContain(expected.local);
    expect(tooltip?.textContent).toContain(expected.unitLabel);
    expect(tooltip?.textContent).toContain(expected.offset);
    if (!expected.isUtc) {
      expect(tooltip?.textContent).toContain(expected.utc);
    }

    // Clicking the same timestamp toggles it closed
    await spans[1].trigger("click");
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")).toBeNull();
    expect(spans[1].classes()).not.toContain("is-active");
  });

  it("shows readable timestamp tooltip in plain text payloads and dismisses on outside mousedown or Escape", async () => {
    const wrapper = mountPayload({
      payload: "ts=1710000000123456 iso=2024-03-09T16:00:00Z",
      payloadType: "text",
      preview: false,
    });

    const spans = wrapper.findAll(".payload-timestamp");
    expect(spans.map((s) => s.text())).toEqual(["1710000000123456", "2024-03-09T16:00:00Z"]);

    await spans[0].trigger("click");
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")?.textContent).toContain("µs");

    await spans[1].trigger("click");
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")?.textContent).toContain("ISO");

    document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")).toBeNull();

    await spans[0].trigger("click");
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")).not.toBeNull();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(document.body.querySelector(".payload-timestamp-tooltip")).toBeNull();
  });

  it("stops click propagation on timestamps so preview card click does not open detail dialog", async () => {
    let parentClicks = 0;
    const parent = document.createElement("div");
    parent.addEventListener("click", () => {
      parentClicks++;
    });
    document.body.appendChild(parent);

    const wrapper = mount(MessagePayload, {
      attachTo: parent,
      props: {
        payload: '{"ts":1710000000,"name":"sensor"}',
        payloadType: "json",
        preview: true,
      },
    });
    wrappers.push(wrapper);

    await wrapper.get(".payload-timestamp").trigger("click");
    await nextTick();
    expect(parentClicks).toBe(0);
    expect(document.body.querySelector(".payload-timestamp-tooltip")).not.toBeNull();

    await wrapper.get("pre").trigger("click");
    await nextTick();
    expect(parentClicks).toBe(1);
    expect(document.body.querySelector(".payload-timestamp-tooltip")).toBeNull();
  });

  it("coexists with search highlights and triggers tooltip when clicking highlighted text inside a timestamp", async () => {
    const wrapper = mountPayload({
      payload: '{"ts":1710000000123}',
      payloadType: "json",
      formatJson: false,
      preview: true,
      highlightKeyword: "1710",
    });

    const tsSpan = wrapper.get(".payload-timestamp");
    const mark = tsSpan.get("mark.search-highlight");
    expect(mark.text()).toBe("1710");
    expect(wrapper.get("pre").text()).toBe('{"ts":1710000000123}');

    await mark.trigger("click");
    await nextTick();

    const expected = formatReadableTimestamp(parsePayloadTimestamp("1710000000123")!);
    const tooltip = document.body.querySelector(".payload-timestamp-tooltip");
    expect(tooltip?.textContent).toContain(expected.local);
  });

  it("does not annotate timestamps in HEX or Base64 formats", () => {
    const hexWrapper = mountPayload({
      payload: "1710000000",
      payloadType: "hex",
      preview: true,
    });
    expect(hexWrapper.findAll(".payload-timestamp")).toHaveLength(0);

    const base64Wrapper = mountPayload({
      payload: "1710000000",
      payloadType: "base64",
      preview: false,
    });
    expect(base64Wrapper.findAll(".payload-timestamp")).toHaveLength(0);
  });
});
