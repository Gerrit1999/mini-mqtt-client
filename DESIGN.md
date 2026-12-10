---
name: Mini MQTT Client
description: Swiss DIN Timetable desktop MQTT workbench with an anchored dark navigation rail, bright telemetry canvas, and unified 6px control grammar.
colors:
  signal-cobalt: "#1d5fd1"
  signal-cobalt-hover: "#174db0"
  signal-cobalt-tint: "#eaf1fd"
  signal-cobalt-dark: "#5b9bff"
  signal-cobalt-dark-hover: "#7bb0ff"
  rail-accent-cobalt: "#60a5fa"
  status-emerald: "#15803d"
  status-emerald-bg: "#dcfce7"
  status-emerald-border: "#bbf7d0"
  status-emerald-dark: "#34d399"
  status-amber: "#b45309"
  status-amber-bg: "#fef3c7"
  status-amber-border: "#fde68a"
  status-amber-dark: "#fbbf24"
  status-crimson: "#c81e1e"
  status-crimson-bg: "#fee2e2"
  status-crimson-border: "#fecaca"
  status-crimson-dark: "#f87171"
  rail-slate: "#1f242d"
  rail-slate-subtle: "#181c24"
  rail-slate-surface: "#2a3240"
  rail-slate-hover: "#252c38"
  rail-slate-border: "#2f3848"
  rail-ink: "#f1f5f9"
  rail-ink-secondary: "#c4cfde"
  rail-ink-muted: "#8b98ad"
  rail-dark-obsidian: "#11151c"
  rail-dark-subtle: "#0d1016"
  rail-dark-surface: "#1e2532"
  rail-dark-border: "#232b3a"
  canvas-paper: "#ffffff"
  canvas-tint: "#f6f7f9"
  surface-subtle: "#f1f4f8"
  surface-hover: "#eaf0f7"
  ink-primary: "#111827"
  ink-secondary: "#4b5563"
  ink-muted: "#64748b"
  border-default: "#dce1e8"
  border-subtle: "#e9edf3"
  disabled-surface: "#f1f5f9"
  disabled-ink: "#94a3b8"
  dark-canvas: "#161a22"
  dark-surface: "#1b2029"
  dark-surface-subtle: "#222834"
  dark-surface-hover: "#28303e"
  dark-ink-primary: "#eef2f7"
  dark-ink-secondary: "#9aa7b8"
  dark-ink-muted: "#7a8799"
  dark-border: "#2c3545"
  dark-border-subtle: "#232b38"
  dark-button-ink: "#0b1220"
typography:
  title:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  body-sm:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.05em"
  mono:
    fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "0em"
    fontFeature: '"tnum"'
rounded:
  badge: "4px"
  control: "6px"
  overlay: "8px"
  dialog: "10px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  control-xs: "24px"
  control-sm: "28px"
  control: "32px"
  control-lg: "36px"
  panel-header: "44px"
  header: "52px"
components:
  button-primary:
    backgroundColor: "{colors.signal-cobalt}"
    textColor: "{colors.canvas-paper}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "{spacing.control}"
  button-primary-hover:
    backgroundColor: "{colors.signal-cobalt-hover}"
    textColor: "{colors.canvas-paper}"
  button-primary-disabled:
    backgroundColor: "{colors.disabled-surface}"
    textColor: "{colors.ink-secondary}"
  button-toolbar:
    backgroundColor: "{colors.canvas-paper}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "{spacing.control-sm}"
  button-toolbar-active:
    backgroundColor: "{colors.signal-cobalt-tint}"
    textColor: "{colors.signal-cobalt}"
  input-default:
    backgroundColor: "{colors.canvas-paper}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "{spacing.control}"
  segmented-control:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 9px"
    height: "26px"
  segmented-control-active:
    backgroundColor: "{colors.signal-cobalt}"
    textColor: "{colors.canvas-paper}"
  status-pill-connected:
    backgroundColor: "{colors.status-emerald-bg}"
    textColor: "{colors.status-emerald}"
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    padding: "0 9px"
    height: "{spacing.control-xs}"
  status-pill-disconnected:
    backgroundColor: "{colors.disabled-surface}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    padding: "0 9px"
    height: "{spacing.control-xs}"
  direction-chip-publish:
    backgroundColor: "{colors.signal-cobalt-tint}"
    textColor: "{colors.signal-cobalt}"
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    padding: "1px 6px"
  direction-chip-receive:
    backgroundColor: "{colors.status-emerald-bg}"
    textColor: "{colors.status-emerald}"
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    padding: "1px 6px"
  rail-server-item:
    backgroundColor: "{colors.rail-slate}"
    textColor: "{colors.rail-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "7px 8px"
  rail-server-item-active:
    backgroundColor: "{colors.rail-slate-surface}"
    textColor: "{colors.canvas-paper}"
  rail-dock-button:
    backgroundColor: "{colors.rail-slate-subtle}"
    textColor: "{colors.rail-ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "6px 4px"
  timeline-row:
    backgroundColor: "{colors.canvas-paper}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.mono}"
    padding: "9px 16px 9px 36px"
  dialog-container:
    backgroundColor: "{colors.canvas-paper}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.dialog}"
    padding: "18px 20px"
---

# Design System: Mini MQTT Client

## Overview

**Creative North Star: "The Swiss DIN Telemetry Timetable"**

Mini MQTT Client is a desktop Operate-mode MQTT debugging workbench built around Swiss DIN timetable discipline: high visual throughput, hairline structural divisions, locked typography, and immediate operational clarity. A permanently dark slate-graphite navigation rail anchors broker connections, hierarchical topic subscriptions, and a four-tool utility dock on the left, while the right-hand canvas opens onto a crisp single-line connection status bar over a side-by-side live message timeline and publish composer.

Every surface earns its density from real engineering telemetry rather than decorative chrome. Secondary workflows—command templates, JavaScript pre/post scripts, environment variables, and application settings—stay folded behind predictable progressive entry points in the sidebar dock instead of occupying a permanent bottom command bar. The system explicitly refuses generic purple-on-gray card-nested SaaS dashboards, double-wrapped input borders, decorative drop shadows on primary panes, and vertical split layouts. Full light, dark, and system-auto themes, user-configurable custom accent colors, and bilingual Simplified Chinese (`zh-CN`) and English (`en-US`) operation are first-class constraints baked directly into the token layer.

**Key Characteristics:**
- Anchored dark slate navigation rail paired with a bright, flat hairline-divided workspace canvas in both light and dark themes.
- Continuous vertical Swiss DIN traffic timeline with tabular monospace timestamps, dual-coded `PUB`/`RCV` signals, and inline guided empty states.
- Locked 4-step UI type scale (`11px`, `12px`, `13px`, `15px`) paired with native CJK/Latin sans and developer monospace.
- Unified Element Plus control bridge (`24/28/32/36px` height ladder, `6px` control radius, inset borders with zero double-wrapping).
- Progressive four-tool dock (`Templates`, `Scripts`, `Env`, `Settings`) replacing permanent bottom chrome, plus horizontal drag/keyboard-resizable split and mobile tab adaptation.

## Colors

The palette pairs cool neutral engineering paper and deep slate-graphite navigation with WCAG AA signal accents and a luminance-checked custom accent override pipeline.

### Primary
- **Signal Cobalt** (`#1d5fd1`, hover `#174db0`, light tint `#eaf1fd`): Light-mode primary action accent (`--primary-color`), active toolbar toggles, focus rings, publish message markers (`--msg-publish`), and JSON format tokens (`--template-json`). Paired with pure white button text (`#ffffff`).
- **Dark-Mode Signal Cobalt** (`#5b9bff`, hover `#7bb0ff`, tint `rgba(91, 155, 255, 0.16)`): Dark-mode primary action accent (`--primary-color`) and dark-mode rail accent (`--rail-accent`), paired with deep navy button ink (`#0b1220`) for crisp contrast on bright dark-mode buttons.
- **Rail Accent Cobalt** (`#60a5fa`, tint `rgba(96, 165, 250, 0.16)`): Brand accent bar, active server focus/border highlight, active subscription toggles, and update indicator badge on the light-mode dark rail; also serves as `--msg-publish` and `--template-json` in dark mode.
- **Custom Accent Override (`html[data-custom-accent]`)**: User-selected hex colors from Settings populate `--accent-source` and dynamically compute relative sRGB luminance in `src/stores/app.ts` to derive `--accent-on-light` (darkened via `color-mix(in srgb, color 40%, #101014)` when luminance `> 0.16`), `--accent-on-dark` (lightened via `color-mix(in srgb, color 38%, white)` when luminance `< 0.30`), `--accent-ink` (`#000` when luminance `> 0.179`, else `#fff`), and `--accent-hover-mix`. All Element Plus `--el-color-primary-light-{3,5,7,8,9}` steps recalculate automatically via `color-mix`.

### Secondary
- **Connected Emerald** (`#15803d`, bg `#dcfce7`, border `#bbf7d0`; dark `#34d399`, bg `rgba(52, 211, 153, 0.14)`, border `rgba(52, 211, 153, 0.34)`): Connected broker pills, incoming `RCV` message nodes/chips (`--msg-receive`), TLS spec indicator, confirmed publish tags, and ASCII column tint in HEX inspection.
- **Connecting & Retain Amber** (`#b45309`, bg `#fef3c7`, border `#fde68a`; dark `#fbbf24`, bg `rgba(251, 191, 36, 0.14)`, border `rgba(251, 191, 36, 0.34)`): Connecting/reconnecting pulses, disconnected publisher guidance banner, `R` (Retain) metadata badge, sent-unconfirmed publish status, and HEX template accents.
- **Error Crimson** (`#c81e1e`, bg `#fee2e2`, border `#fecaca`; dark `#f87171`, bg `rgba(248, 113, 113, 0.14)`, border `rgba(248, 113, 113, 0.34)`): Broker error pills, reconnect failure details, failed script/publish banners and timeline nodes, invalid regex search input halo, and destructive menu items.

### Neutral
- **Committed Dark Slate Rail (Light Theme)**: Rail background (`#1f242d`), recessed dock/empty/search surface (`#181c24`), active server and button surface (`#2a3240`), row hover surface (`#252c38`), structural rail hairlines (`#2f3848`), primary rail ink (`#f1f5f9`), secondary rail ink (`#c4cfde`), and muted section/host ink (`#8b98ad`).
- **Committed Dark Obsidian Rail (Dark Theme)**: Deepened rail background (`#11151c`, settled one step darker than the `#12161E` contract draft), recessed dock/search surface (`#0d1016`), active surface (`#1e2532`), hover surface (`#181e29`), structural hairlines (`#232b3a`), primary rail ink (`#f1f5f9`), secondary ink (`#c0ccdc`), and muted ink (`#8291a8`).
- **Crisp Light Work Canvas**: Primary card/panel/header/message surface (`#ffffff`), recessed toolbar/dialog-band/onboarding tint (`#f6f7f9`), subtle payload/segmented control fill (`#f1f4f8`), hover fill (`#eaf0f7`), primary ink (`#111827`), secondary ink (`#4b5563`), muted/disconnected ink (`#64748b`), default hairline border & timeline rail (`#dce1e8`), subtle row divider (`#e9edf3`), disabled surface (`#f1f5f9`), and disabled ink (`#94a3b8`).
- **Dark Work Canvas**: Recessed toolbar/dialog-band canvas (`#161a22`, settled slightly deeper than the `#171B22` contract draft), primary panel/header/message surface (`#1b2029`), subtle payload/segmented fill (`#222834`), hover fill (`#28303e`), primary ink (`#eef2f7`), secondary ink (`#9aa7b8`), muted ink (`#7a8799`), default border & timeline rail (`#2c3545`), subtle row divider (`#232b38`), disabled surface (`#202631`), and disabled ink (`#6f7c8f`).

### Named Rules
**The Anchored Dark Rail Rule.** The left navigation rail remains dark slate in both light (`#1f242d`) and dark (`#11151c`) modes, creating permanent figure-ground separation between connection/topic navigation and the working telemetry canvas.

**The Luminance-Guarded Accent Rule.** Every user-configured custom accent color must pass through relative luminance calculation to populate `--accent-on-light`, `--accent-on-dark`, and `--accent-ink` (`#000` or `#fff`); never apply raw unguarded user hexes directly to text or active fills.

**The Dual-Coded Telemetry Rule.** Never communicate MQTT connection state or traffic direction through color alone: connection pills pair an `8px` dot, semantic border, tinted fill, and localized label; timeline items pair a `10px` rail node, directional arrow icon, and monospace `PUB`/`RCV` code.

## Typography

**Display Font:** None (Operate desktop workbench; capped strictly at the `15px` Title tier with no oversized marketing or hero headings)
**Body Font:** `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif` (`--app-font-family`)
**Label/Mono Font:** `"JetBrains Mono", "Fira Code", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` (`--app-font-mono`)

**Character:** Crisp OS-native UI typography tuned for simultaneous Simplified Chinese and English legibility on Windows, macOS, and Linux, paired with high-clarity developer monospace for every machine-readable MQTT artifact.

### Hierarchy
- **Title** (`600`–`700`, `15px` / `--font-size-lg`, line-height `1.25`, tracking `-0.01em` to `-0.015em`): Brand wordmark (`700`), active broker name in the top header (`600`), dialog and drawer titles (`600`, `text-wrap: balance`), and onboarding guide headings (`700`).
- **Body** (`400`–`700`, `13px` / `--font-size-base`, line-height `1.45`): Default application copy (`400`), panel titles (`Messages`, `Publish Message` at `700`), sidebar broker names (`600`), tab items (`500`–`600`), and onboarding step titles (`600`).
- **Compact / Control Body** (`500`, `12px` / `--font-size-sm`, line-height `1.45`): All standard buttons, text inputs, selects, dropdown menu items, header hints, onboarding descriptions, error banners, and mobile pane tabs (`600`).
- **Label / Micro Badge** (`500`–`700`, `11px` / `--font-size-xs`, line-height `1.3`, tracking `0.05em`–`0.06em` uppercase on section/field labels): Sidebar section headings (`SERVER`, `SUBSCRIPTION`), publish field labels (`TOPIC`, `PAYLOAD`), 4-tool dock labels (`500`), status pills (`600`), Element Plus tags (`600`), and version/count counters.
- **Monospace Telemetry** (`500`–`700`, `12px` default / `11px` compact badges, line-height `1.5`–`1.6`, `font-variant-numeric: tabular-nums`): Broker protocol/host/port strings, subscription topic segments, timeline timestamps (`min-width: 78px`, `600`), `PUB`/`RCV` direction chips (`11px`, `700`, tracking `0.02em`), QoS/format/retain tokens, topic inputs, JSON/HEX/Base64 payload previews and editor, and decoded timestamp popovers.

### Named Rules
**The Four-Step Scale Lock Rule.** Core workbench chrome is locked to four discrete font sizes (`11px`, `12px`, `13px`, `15px`). Build hierarchy through weight (`400`/`500`/`600`/`700`), uppercase tracking (`0.05em`–`0.06em`), and sans-vs-monospace contrast rather than adding extra scale steps.

**The Tabular Telemetry Rule.** Every dynamic numeric readout—timestamps, ports, keep-alive seconds, broker/subscription/message counts, QoS badges, and HEX byte offsets—must apply `.tabular-nums` (`font-variant-numeric: tabular-nums`) or monospace rendering so streaming updates never jitter horizontally.

## Layout

Mini MQTT Client occupies a locked full-viewport desktop frame (`100%` × `100%`, `overflow: hidden`, `overscroll-behavior: none` on fine pointers) arranged as a 2-column shell (`AppLayout.vue`) with zero permanent bottom command bar:

- **Left Anchored Navigation Rail (`Sidebar.vue`)**: Fluid desktop width `clamp(248px, 21vw, 276px)` (`--sidebar-width`, settling smoothly around the `264px` target across standard desktop widths). Structured vertically into a `52px` brand/theme header (`--header-height`), a scrollable middle region (`12px 10px` padding, `10px` gap) housing collapsible **Server** and **Subscription** sections separated by a `1px` rail hairline, and a pinned 4-column bottom tool dock (`repeat(4, minmax(0, 1fr))`, `4px` gap, `8px` padding) for `Templates`, `Scripts`, `Env`, and `Settings`.
- **Main Column (`Header.vue` + `MainContent.vue`)**: A `52px` single-line connection status header (`0 20px` padding, `16px` gap) sits directly above the resizable horizontal split workspace. No vertical split layout exists; `appStore.contentLayout` is locked to `"horizontal"`.
- **Horizontal Split Workspace**:
  - **Left Pane — Live Message Timeline (`MessageList.vue`)**: `flex: 1`, `min-width: 320px`, topped by a `44px` minimum-height panel toolbar (`6px 16px` padding) and a virtualized scroll viewport (`@tanstack/vue-virtual`).
  - **Resizable Divider (`.panel-resizer`)**: `7px` interactive drag column (`margin: 0 -3px`, `cursor: col-resize`) painting a centered `1px` hairline (`--app-border-color`) that widens to `2px` in `--primary-color` on hover, focus, or active drag. Supports keyboard resizing (`role="separator"`, `aria-orientation="vertical"`, `ArrowLeft`/`ArrowRight` in `16px` steps or `48px` with `Shift`).
  - **Right Pane — Publish Composer (`PublishPanel.vue`)**: Default `420px` width (`min-width: 340px`, clamped dynamically against container width minus `320px`), collapsible to a `48px` vertical icon rail (`160ms cubic-bezier(0.2, 0, 0, 1)` width transition; dragging past `MIN - 48px` auto-collapses and past `MIN - 32px` auto-expands). Form body uses `14px 16px` padding and `12px` vertical rhythm.
- **Progressive Overlays**: Right-hand Element Plus drawers (`TemplateDrawer`, `EnvDrawer`) open at `min(480px, 100vw)`. Dialogs clamp cleanly inside viewports (`max-width: calc(100vw - 32px)`, `max-height: calc(100vh - 32px)`), with `SettingsDialog` structured as a `174px` left category rail + scrollable content grid inside `800px` width.
- **Responsive & Container Adaptation**:
  - **Message Pane `@container (max-width: 720px)`**: Toolbar stacks title above full-width wrapping filter controls; `.topic-filter` and `.message-search-wrap` flex evenly (`flex: 1 1 130px`); `.toolbar-sep` hides.
  - **Publish Pane `@container (max-width: 350px)`**: Header action chips (`Templates`, `Save`) and bottom secondary actions (`Timed Message`, `Scheduled Publish`) collapse their text spans to icon-only so the primary `Send` button stays unobstructed.
  - **Narrow / Mobile Viewport `@media (max-width: 768px)`**: Navigation rail converts to a fixed off-canvas drawer (`width: min(276px, 82vw)`, `translateX(-100%)` with `180ms` slide, `inert` when closed, backdrop `rgba(15, 23, 42, 0.45)`, `Escape` dismissal). Header reveals a `30px × 30px` drawer toggle button, shrinks padding to `0 12px`, hides secondary broker specs and hints, and scales title to `13px`. Horizontal split switches to a 2-column `28px` segmented tab switcher (`Messages` / `Publish Message`) displaying one full-width pane at a time with the resizer hidden.
- **Accessibility & Bilingual (`zh-CN` / `en-US`) Guarantees**: Single-line headers and topics truncate with `.text-ellipsis` plus tooltip/title inspection; option bars wrap gracefully (`flex-wrap: wrap`) for longer English or Chinese labels; custom interactive items provide `role="button"` / `role="switch"` / `tabindex="0"` and Enter/Space handlers; toggle buttons expose `aria-pressed` and collapsible sections expose `aria-expanded`; `.visually-hidden` preserves screen-reader status labels; `@media (prefers-reduced-motion: reduce)` forces all animation and transition durations to `0.01ms`.

## Elevation & Depth

Mini MQTT Client is a **flat, hairline-divided system at rest**. Primary structural regions—the dark rail, connection header, `44px` panel headers, virtualized timeline rows, publish composer, and inline onboarding cards—establish hierarchy solely through `1px` borders and crisp tonal shifts (`#ffffff` vs `#f6f7f9` vs `#f1f4f8` in light mode; `#1b2029` vs `#161a22` vs `#222834` in dark mode). Box shadows appear strictly for floating overlay layers and keyboard focus rings.

### Shadow Vocabulary
- **Subtle Card Lift** (`box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05)` light; `0 2px 6px rgba(0, 0, 0, 0.32)` dark; `--card-shadow`): Optional whisper-thin lift for standalone cards when tonal separation alone is insufficient.
- **Timestamp Tooltip Elevation** (`box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14)` light; `0 6px 18px rgba(0, 0, 0, 0.45)` dark): Floating decoded-timestamp popover anchored above or below clickable numeric payload timestamps.
- **Dropdown & Popover Elevation** (`box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12)`): Floating Element Plus dropdown menus and search-options popovers paired with a `1px` `--app-border-color` stroke.
- **Modal Dialog Elevation** (`box-shadow: 0 18px 44px rgba(15, 23, 42, 0.18)`): Floating modal dialogs (`ServerFormDialog`, `SettingsDialog`, `ScriptDialog`, `Message Detail`, `ScheduledPublishDialog`) separated from the dimmed workbench.
- **Canvas Focus Halo** (`box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 24%, transparent)`; `--app-control-focus-ring`): Soft `2px` focus ring applied on `:focus-visible` across buttons and combined with a `1px` inset primary stroke on inputs, selects, and textareas.
- **Rail Focus Ring** (`box-shadow: 0 0 0 2px var(--rail-accent)`): High-visibility `2px` solid cobalt focus ring for server rows, subscription switches, and dock tools on the dark rail.

### Named Rules
**The Hairline-Over-Shadow Rule.** Primary workspace planes (rail, header, panel toolbars, timeline rows, publish form, and onboarding guides) are always flat at rest and separated by `1px` hairlines and surface tints—never nested drop-shadowed cards.

**The Zero Double-Border Rule.** Element Plus inputs, selects, and textareas draw their border via a single `1px` inset box-shadow (`0 0 0 1px var(--app-border-color) inset`) with no redundant outer wrapper border, transitioning cleanly into `0 0 0 1px var(--primary-color) inset` plus `--app-control-focus-ring` on focus.

## Shapes

Form language is crisp, technical, and tightly stepped—engineered for desktop precision without harsh sharp corners or playful pill bloat:

- **Corner Radius Ladder**:
  - **Badge & Chip (`4px` / `--app-badge-radius`)**: Status pills, `PUB`/`RCV` direction chips, Element Plus tags, checkboxes (`15px × 15px`), payload preview blocks, copyable topic code chips, and color swatches.
  - **Unified Interactive Control (`6px` / `--app-control-radius`)**: Every button, text input, select, textarea, segmented strip shell, sidebar server row, 4-tool dock button, disconnected banner, structural `.app-card`, and mobile pane tab.
  - **Floating Overlay & Guided Card (`8px`)**: Dropdown menus, popovers, upload dropzones, and inline onboarding cards (`onboarding-guide`, `onboarding-card`).
  - **Modal Dialog (`10px` / `--app-dialog-radius`)**: All Element Plus dialogs and updater confirmation message boxes.
  - **Full Pill & Circle (`999px` / `50%`)**: Element Plus switches, `28px × 16px` dark-rail subscription toggles, `8px` status indicator dots, `10px` timeline nodes, `7px` topic color dots, and `22px` numbered onboarding step circles.
- **Linear & Iconic Geometry**:
  - `4px × 18px` (`2px` radius) vertical cobalt brand bar anchoring the sidebar logo.
  - `2px` continuous vertical timeline spine (`--timeline-rail`) running the full virtualized height of the message stream.
  - `1px` dashed empty-state frame (`--rail-border`) inside the dark rail when no servers exist.
  - `6px` slim custom scrollbars with `3px` rounded translucent thumbs (`32%` muted ink at rest, `56%` on hover).
- **Motion Grammar**: Snappy `150ms cubic-bezier(0.2, 0, 0, 1)` transitions (`--app-control-transition`) for control border, shadow, fill, and ink shifts; `160ms` for publish panel collapse/expand; `180ms` for theme switches and mobile sidebar slide; `1.6s` opacity pulse (`1` → `0.4` → `1`) on connecting status dots; `1s` linear spin on running/pending icons. All motion zeroes out automatically under `prefers-reduced-motion: reduce`.

## Components

Every control adheres to a single Element Plus design bridge (`src/assets/styles/index.scss`) so buttons, inputs, selects, dialogs, and custom workbench primitives share identical heights, radii, and focus feedback.

### Buttons
Tactile, flat-filled desktop controls with zero layout shift between states.
- **Height & Shape:** `32px` default (`--app-control-height`), `28px` small (`--app-control-height-small`), `36px` large (`--app-control-height-large`), `24px` micro icon actions (`--app-control-height-xs`); unified `6px` radius (`--app-control-radius`), `12px` font (`500` weight), horizontal padding `12px` (`10px` small). Icon-only buttons square off to exact height (`32px × 32px` or `28px × 28px`).
- **Primary:** Solid Signal Cobalt (`#1d5fd1` light / `#5b9bff` dark, or `--accent-source` under custom accents) with high-contrast `--primary-button-text` (`#ffffff` light / `#0b1220` dark), darkening to `#174db0` (or brightening to `#7bb0ff` in dark mode) on hover. Disabled primary buttons drop to `--app-control-disabled-bg` (`#f1f5f9`), `--app-border-color` border, and readable `--app-text-secondary` ink at `opacity: 1` (never washed-out translucent blue).
- **Toolbar & Toggle Variants:** `28px` small controls in panel headers (`.*`, direction filter, `JSON`, auto-scroll, export, clear). Active toggles switch to `--primary-light` fill, `--primary-color` border and ink, and `600` weight, exposing `aria-pressed`.
- **Header Connect / Disconnect & Footer Ghost:** Top-bar `Connect` uses `small` primary; `Disconnect` uses `small` plain danger (`--status-error`); `Connecting` shows disabled warning spinner. Publish footer uses `small` text buttons (`Timed Message`, `Scheduled Publish`, `11px` secondary ink) beside a `min-width: 82px` primary `Send` CTA.

### Inputs & Fields
Single-stroke recessed/white fields built for monospace MQTT topics and dense JSON/HEX payloads.
- **Style:** `32px` default (`28px` small) height, `6px` radius, `--card-bg` surface with `0 0 0 1px var(--app-border-color) inset` stroke, darkening slightly on hover via `color-mix(in srgb, var(--app-text-muted) 55%, var(--app-border-color))`.
- **Focus & Validation:** Focus renders `0 0 0 1px var(--primary-color) inset` combined with the `2px` `--app-control-focus-ring` halo. Invalid regex in message search overrides to `0 0 0 1px var(--status-error) inset` plus a `2px` `--status-error-bg` halo.
- **Specialized Fields:** Topic input (`PublishPanel.vue`) uses `12px` monospace; payload textarea fills flexible vertical space (`min-height: 96px`, `10px 12px` padding, `12px` monospace, `line-height: 1.6`) on `--surface-subtle`. Sidebar topic search uses `--rail-bg-subtle` fill and `1px` inset `--rail-border` stroke.
- **Segmented Controls & Switches:** `.segmented-strip` groups payload format (`JSON`/`HEX`/`Base64`/`Text`) and QoS (`Q0`/`Q1`/`Q2`) inside a single `1px` bordered `6px`-radius `--surface-subtle` container with `26px`-high `11px` bold monospace segments separated by internal `1px` dividers; active segments fill with `--primary-color` and `--primary-button-text` via the global Element Plus radio-button rule. Standard switches use `999px` pill tracks (`34px × 18px` small); dark-rail subscription rows use a custom `28px × 16px` `role="switch"` toggle activating in `--rail-accent`.

### Chips & Badges
Compact scannable tokens that encode status, direction, and MQTT metadata without visual competition.
- **Connection Status Pill (`Header.vue`):** `24px` height, `0 9px` padding, `4px` radius, `11px` bold (`600`), pairing an `8px` `.status-indicator` dot with semantic background, border, and ink (`connected`, `connecting`/`reconnecting`, `error`, `disconnected`).
- **Direction Chip (`.msg-direction`):** Monospace `11px` `700` (`letter-spacing: 0.02em`), `1px 6px` padding, `4px` radius, `10px` up/down arrow icon + `PUB` (Signal Cobalt tint/ink) or `RCV` (Emerald tint/ink), flipping to Crimson tint/ink on error.
- **Metadata Tokens (`.meta-token`, `.message-count`):** Monospace `11px` `600` badges on `--surface-subtle` for payload format (`JSON`/`HEX`/`Base64`/`TEXT`), QoS (`Q0`–`Q2`), Retain (`R`, Amber tint/ink), and header message counts (`filtered / total`).

### Navigation
Dark-slate left rail and single-line top status bar separating workspace switching from live session control.
- **Rail Header:** `52px` tall, `0 14px` padding, bottom `1px` `--rail-border`, housing the `4px × 18px` cobalt bar, `15px` bold `MQTT Client` title, subtle tabular version chip (highlighting in `--rail-accent-bg` with a `6px` dot when an update is available), and a `28px` theme-cycle button (`light` / `dark` / `auto`).
- **Server List & Groups:** Collapsible uppercase `11px` section header with `24px` add dropdown (`Connection` / `Group`). Server items (`7px 8px` padding, `6px` radius, `9px` gap, nested items indented `14px`) pair an `8px` status dot with `13px` bold broker name and `11px` mono address; active rows elevate to `--rail-surface` with a cobalt-tinted border (`color-mix(in srgb, var(--rail-accent) 46%, var(--rail-border))`), while hover reveals a `24px` overflow action button.
- **Subscription Topic Tree (`SubscriptionTopicTree.vue`):** Indented `12px` per level (`min-height: 30px` rows, `12px` mono topic segments bolded on configured leaves) carrying optional `7px` subscription color dot, runtime status icon (`active` emerald, `pending` spinning amber, `failed` crimson + retry button, `disabled` muted), granted QoS chip (`Q1` or `Q2 → Q1`), inline `role="switch"` toggle, and overflow actions (`Fill to Publish`, `Edit`, `Delete`).
- **4-Tool Sidebar Dock (`.sidebar-dock`):** Pinned footer bar on `--rail-bg-subtle` (`border-top: 1px solid var(--rail-border)`, `8px` padding) with 4 equal columns (`Templates`, `Scripts`, `Env`, `Settings`), vertical `15px` icon + `11px` label stack, `6px` radius hover fill (`--rail-surface`), and `opacity: 0.45` + `aria-disabled` + tooltip guidance on server-dependent tools when no broker is selected.
- **Connection Header (`Header.vue`):** `52px` single-line bar on `--card-bg` showing status pill, `15px` broker name, inline `12px` mono technical specs (`protocol://host:port · MQTT version · TLS · keep_alive`), optional truncated reconnect error line (`11px` crimson), and right-aligned Connect/Disconnect action.

### Signature Component: Swiss DIN Vertical Traffic Timeline
The centerpiece operational pattern in `MessageList.vue` that turns high-volume pub/sub traffic into an instantly scannable timetable.
- **Spine & Nodes:** A continuous `2px` vertical rail (`--timeline-rail`) sits at `left: 20px` behind virtualized rows; each message anchors a `10px` circular node at `left: 16px, top: 14px` with a `2px` `--card-bg` cutout ring colored emerald (`receive`), cobalt (`publish`), or crimson (`has-error`).
- **Row Anatomy:** Full-width clickable rows (`padding: 9px 16px 9px 36px`, `1px` `--app-border-subtle` bottom hairline, keyboard-focusable via `inset 0 0 0 2px var(--primary-color)`) display a single-line header (`78px` min-width mono timestamp → `PUB`/`RCV` chip → optional color dot + highlighted topic → right-aligned status/format/QoS/retain tokens), optional crimson script/publish error strip, and a `MessagePayload` preview box (`--surface-subtle`, `4px` radius, `5px 9px` padding, clamped to 2 lines unless `JSON` formatting is toggled on). Outgoing rows carry a subtle `3%` cobalt tint (`7%` on hover); errored rows carry a `5%` crimson tint.
- **Interactive Inspection:** Clicking numeric Unix timestamps inside payloads opens a floating monospace `.payload-timestamp-tooltip` showing local time, offset, unit badge, and UTC; clicking any row opens the `700px` Message Detail modal with structured `el-descriptions`, format switcher (`TEXT`/`JSON`/`HEX`/`Base64`), HEX+ASCII hex-dump view, copy, and fill-to-publish actions.
- **Guided Empty & Onboarding States:** Replaces blank space with centered `8px`-radius hairline cards (`--app-bg-color`, `24px` padding): a 3-step numbered quick-start (`Add Broker` → `Connect` → `Subscribe & Publish` + primary `Add Connection` CTA) when zero brokers exist, a quick-connect card when disconnected, and an `Add Subscription` prompt when connected with zero traffic.

### Dialogs & Drawers
Structured floating surfaces for forms, scripts, templates, environment variables, and settings.
- **Dialogs (`.el-dialog`):** `10px` radius, `1px` `--app-border-color`, modal elevation shadow, separated cleanly into `--app-bg-color` header (`14px 20px`, `15px` title, `30px` close button) and footer (`12px 20px`, right-aligned `8px`-gap buttons) framing a scrollable `--card-bg` body (`18px 20px`, `overscroll-behavior: contain`).
- **Drawers (`.el-drawer`):** Right-hand slide-over (`min(480px, 100vw)`), `1px` left border, `--app-bg-color` header (`14px 20px`, `15px` bold), and `--card-bg` body (`16px 20px`) used for Templates and Environment Variables.

## Do's and Don'ts

### Do:
- **Do** keep the left navigation rail dark slate (`#1f242d` light / `#11151c` dark) across both themes and expose secondary tooling (`Templates`, `Scripts`, `Env`, `Settings`) exclusively through the 4-tool sidebar dock.
- **Do** lock all core UI typography to the 4-step scale (`11px`, `12px`, `13px`, `15px`) and apply `--app-font-mono` with `.tabular-nums` to timestamps, addresses, topics, counts, QoS badges, and payloads.
- **Do** use the unified Element Plus bridge tokens (`--app-control-height*`, `--app-control-radius`, `--app-control-focus-ring`) so buttons, inputs, selects, and popovers share exact `6px` geometry and `1px` inset borders.
- **Do** pair color with shape, icon, or text on every MQTT state (connection pills, `PUB`/`RCV` chips, subscription status icons, invalid regex focus rings) and route custom accents through luminance-checked `--accent-on-light`, `--accent-on-dark`, and `--accent-ink` tokens.
- **Do** provide inline guided next steps for zero-server, disconnected, and connected-empty states (including the publisher disconnected banner) rather than leaving users facing unexplained disabled buttons.
- **Do** preserve the horizontal drag- and keyboard-resizable split (`MessageList` + `PublishPanel`), container-query toolbar/footer adaptation (`720px` and `350px`), mobile drawer/tab adaptation (`<=768px`), bilingual `zh-CN`/`en-US` wrapping, and `prefers-reduced-motion: reduce` overrides.

### Don't:
- **Don't** reintroduce a permanent bottom command bar, duplicate secondary tool buttons across multiple chrome bars, or a vertical split layout mode.
- **Don't** wrap primary panes, message rows, or form sections in drop-shadowed nested cards or add outer wrapper borders around Element Plus inputs and selects.
- **Don't** introduce off-scale display headings (`>15px`), decorative gradients, or generic purple-on-gray chrome outside user-selected custom accent overrides.
- **Don't** hardcode raw light/dark hex colors in workbench components where CSS custom properties exist, or leave disconnected controls disabled with no contextual guidance.
- **Don't** rely on color alone to distinguish connection health, message direction, subscription runtime state, or validation errors.
