# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

IoT, embedded, and backend engineers who debug MQTT brokers and devices daily, alongside QA testers and occasional users who need to connect, inspect traffic, and send test payloads without memorizing hidden workflows.

## Product Purpose

Mini MQTT Client is a lightweight desktop MQTT debugging client (Tauri 2 + Vue 3 + Rust/rumqttc) for managing multiple broker connections, inspecting live pub/sub traffic, and sending ad-hoc or templated messages. Success means a first-time user can add a broker, connect, subscribe, and publish within seconds, while experienced engineers can filter high-volume message streams, run scripts, and reuse templates without visual clutter or hunting across duplicate entry points.

## Positioning

A focused, native-speed desktop MQTT workbench that keeps the core debug loop (connect -> subscribe -> inspect -> publish) front and center while folding secondary tooling (command templates, pre/post scripts, environment variables, scheduled sends, settings) into clean progressive entry points rather than permanent multi-bar chrome.

## Operating Context

- Desktop application (primarily Windows 11, also cross-platform via Tauri 2 webview), used alongside IDEs, serial monitors, and terminal logs across both bright office lighting and dark development environments.
- Typical session: switch between grouped brokers, toggle topic subscriptions, monitor streaming JSON/HEX/Base64/Text payloads, search/filter traffic, inspect decoded payload details, and publish test commands or load saved templates.
- Full bilingual operation in Simplified Chinese (`zh-CN`) and English (`en-US`).

## Capabilities and Constraints

- **Core workflow (always accessible)**: Multi-server management with groups; MQTT 3.1.1 / 5.0 connection & TLS control; hierarchical subscription topic tree with runtime states, QoS, color tags, retry, and fill-to-publish; virtualized live message list with topic filter, keyword/regex search, direction filter, JSON formatting, auto-scroll, history loading, JSON/CSV export, and payload detail inspection (including timestamp decoding); message publisher with format/QoS/Retain, JSON formatting, timed single-message loop, and batch scheduled publish.
- **Secondary tooling (progressive disclosure)**: Command templates (global and per-connection, quick reuse + full manager drawer), environment variables (`{{VAR}}` substitution drawer), pre-publish / post-receive JavaScript scripts dialog with function reference, and application settings (theme, accent color, locale, message limits/retention, storage/logs, auto-updater).
- **Layout constraint**: Remove the permanent bottom command bar; converge secondary tools (templates, scripts, environment variables, settings) into lightweight sidebar/header entry points so the main canvas focuses on the message stream and publish workspace. Keep horizontal side-by-side split with drag-to-resize; vertical split layout is not needed.
- **Preserved product commitments**: Light / dark / system-auto theme switching, custom accent color support, full `zh-CN` / `en-US` localization, all existing Rust/Tauri backend functionality, and compatibility with existing automated unit tests (406 tests baseline, updating only layout-specific assertions where vertical split or removed chrome changes intentionally).

## Product Principles

1. **Core loop first, tools on demand**: Keep connection state, live traffic, and publishing unobstructed; move templates, scripts, environment variables, and advanced send modes behind predictable, non-duplicated triggers.
2. **One control language everywhere**: Every input, select, switch, button, badge, dialog, and drawer shares a single predictable interaction grammar, sizing scale, and state vocabulary.
3. **Guided empty and disconnected states**: Never leave a new or disconnected user staring at disabled buttons or blank chrome; surface the exact next step inline.
4. **Earned density for real traffic**: Keep message rows scannable at high throughput while eliminating competing tags, double-wrapped borders, and decorative noise.
