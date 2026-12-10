---
version: 1
slug: "src-app-vue"
primary_target: "src/App.vue"
related_targets: ["src/components/layout/AppLayout.vue","src/components/layout/Sidebar.vue","src/components/layout/Header.vue","src/components/mqtt/MainContent.vue","src/components/mqtt/MessageList.vue","src/components/mqtt/PublishPanel.vue"]
---

# Surface Brief — Mini MQTT Client Main Workbench

- **Scope**: Main desktop workbench shell (`App.vue`, `AppLayout.vue`, `Sidebar.vue`, `Header.vue`, `MainContent.vue`, `MessageList.vue`, `PublishPanel.vue`) plus supporting drawers and dialogs (`ServerFormDialog`, `SettingsDialog`, `TemplateDrawer`, `EnvDrawer`, `ScriptDialog`, `ScheduledPublishDialog`).
- **Visitor Mode**: Operate
- **Audience & Job**: IoT/embedded engineers and QA/first-time testers managing MQTT broker connections, topic subscriptions, live message inspection, and payload publishing.
- **Constraints**: Remove permanent bottom command bar; converge templates/scripts/env/settings into sidebar dock; keep horizontal drag-to-resize split only (no vertical split); preserve light/dark/system themes, custom accent color, zh-CN/en-US i18n, and unit test compatibility.

## Direction contract

THESIS: Swiss DIN Timetable discipline turns a cluttered multi-bar MQTT client into a high-clarity desktop telemetry workbench, refusing generic purple-on-gray card-nested SaaS chrome.

OWN-WORLD: Deep slate-graphite navigation rail (`#1F242D` light / `#12161E` dark) paired with a crisp bright work canvas (`#FFFFFF` / `#F6F7F9` light, `#1B2028` / `#171B22` dark), signal-cobalt primary (`#1D5FD1` / `#5B9BFF`, custom-accent-compatible), emerald receive (`#15803D`) and cobalt publish markers, locked 4-step UI type scale (`11/12/13/15px`), unified monospace tokens with `tabular-nums`, uniform 6px Element Plus controls with zero double-wrapped borders.

STORY: Users immediately see active broker status and guided next steps (add broker -> connect -> subscribe/publish), scan live pub/sub traffic along a continuous vertical timeline, and dispatch messages side-by-side while reaching templates, scripts, env vars, and settings from a single predictable sidebar dock.

FIRST VIEWPORT: Full-viewport 2-column shell (`264px` dark slate rail with Brand, Servers, Subscriptions, and 4-tool bottom dock; main column with `52px` single-line connection status header over a resizable horizontal split of Live Message Timeline on the left and Publish Composer on the right, zero bottom bar). Primary actions: Connect/Disconnect in header, Send Message in publish footer, Quick-Start CTA in empty states.

FORM: Swiss DIN Timetable (`model-pick`, candidate 1 of 7, chosen by user over assigned index 4), seed:ad4dcc4a1d0d7967.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
