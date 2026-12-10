import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import type { MqttMessage, PayloadFormat } from "@/types/mqtt";
import { isValidUtf8 } from "@/utils/payloadCodec";
import {
  getDerivedMessageMeta,
  getDerivedPayloadBase64,
  getDerivedPayloadHex,
  payloadToBytes,
} from "@/utils/messageFormat";

export type ExportFormat = "json" | "csv";

export interface ExportMessageItem {
  timestamp: string;
  direction: "publish" | "receive";
  topic: string;
  qos: number;
  retain: boolean;
  payloadType: PayloadFormat;
  payloadText: string;
  payloadTextEncoding: "utf-8" | "utf-8-lossy";
  payloadBase64: string;
  payloadHex?: string;
  scriptError?: string;
}

export function toExportMessage(msg: MqttMessage): ExportMessageItem {
  const meta = getDerivedMessageMeta(msg);
  const format = meta.format;
  const payloadBytes = payloadToBytes(msg.payload);
  const item: ExportMessageItem = {
    timestamp: msg.timestamp ?? "",
    direction: msg.direction,
    topic: msg.topic,
    qos: msg.qos,
    retain: msg.retain,
    payloadType: format,
    payloadText: meta.payloadText,
    payloadTextEncoding: isValidUtf8(payloadBytes) ? "utf-8" : "utf-8-lossy",
    payloadBase64: getDerivedPayloadBase64(msg),
    scriptError: msg.scriptError,
  };
  if (format === "hex") {
    item.payloadHex = getDerivedPayloadHex(msg);
  }
  return item;
}

function toCsvValue(value: string | number | boolean): string {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function buildExportFileName(format: ExportFormat, prefix = "mqtt-messages"): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(
    2,
    "0"
  )}${String(now.getSeconds()).padStart(2, "0")}`;
  return `${prefix}-${stamp}.${format}`;
}

async function saveContentToFile(
  content: string,
  format: ExportFormat,
  prefix = "mqtt-messages"
): Promise<string | null> {
  const defaultPath = buildExportFileName(format, prefix);
  const filePath = await save({
    defaultPath,
    filters: [
      {
        name: format.toUpperCase(),
        extensions: [format],
      },
    ],
  });

  if (!filePath) return null;
  await writeTextFile(filePath, content);
  return filePath;
}

export function serializeMessagesAsJson(items: ExportMessageItem[]): string {
  return JSON.stringify(items, null, 2);
}

export function serializeMessagesAsCsv(items: ExportMessageItem[]): string {
  const header = [
    "timestamp",
    "direction",
    "topic",
    "qos",
    "retain",
    "payloadType",
    "payloadText",
    "payloadHex",
    "scriptError",
    "payloadTextEncoding",
    "payloadBase64",
  ].join(",");
  const rows = items.map((item) =>
    [
      toCsvValue(item.timestamp),
      toCsvValue(item.direction),
      toCsvValue(item.topic),
      toCsvValue(item.qos),
      toCsvValue(item.retain),
      toCsvValue(item.payloadType),
      toCsvValue(item.payloadText),
      toCsvValue(item.payloadHex ?? ""),
      toCsvValue(item.scriptError ?? ""),
      toCsvValue(item.payloadTextEncoding),
      toCsvValue(item.payloadBase64),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

export async function exportMessagesToFile(
  messages: MqttMessage[],
  format: ExportFormat,
  prefix = "mqtt-messages"
): Promise<{ path: string; count: number } | null> {
  const exportItems = messages.map(toExportMessage);
  if (exportItems.length === 0) return null;

  const content =
    format === "csv"
      ? serializeMessagesAsCsv(exportItems)
      : serializeMessagesAsJson(exportItems);
  const savedPath = await saveContentToFile(content, format, prefix);
  if (!savedPath) return null;
  return { path: savedPath, count: exportItems.length };
}
