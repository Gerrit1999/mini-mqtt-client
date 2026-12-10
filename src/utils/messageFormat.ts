import type { MessageHistory, MqttMessage, PayloadFormat } from "@/types/mqtt";
import {
  decodePayload,
  detectPayloadFormat,
  encodePayload,
} from "@/utils/payloadCodec";

export interface DerivedMessageMeta {
  payloadText: string;
  payloadHex?: string;
  payloadBase64?: string;
  format: PayloadFormat;
  timestampValue: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const derivedMessageCache = new WeakMap<MqttMessage, DerivedMessageMeta>();
const historyConversionCache = new WeakMap<MessageHistory, MqttMessage>();

function mapPayloadType(
  payloadFormat?: MessageHistory["payload_format"]
): MqttMessage["payload_type"] | undefined {
  if (
    payloadFormat === "json" ||
    payloadFormat === "hex" ||
    payloadFormat === "base64" ||
    payloadFormat === "text"
  ) {
    return payloadFormat;
  }
  return undefined;
}

export function decodeHistoryPayload(
  payload?: string,
  payloadFormat?: MessageHistory["payload_format"]
): Pick<MqttMessage, "payload" | "payload_type"> {
  if (payload === undefined) return {};

  const payloadType = mapPayloadType(payloadFormat);
  if (!payloadType) {
    return { payload: textEncoder.encode(payload) };
  }

  try {
    return {
      payload: decodePayload(payload, payloadType),
      payload_type: payloadType,
    };
  } catch {
    return {
      payload: textEncoder.encode(payload),
      payload_type: "text",
    };
  }
}

export function historyToRealtimeMessage(message: MessageHistory): MqttMessage {
  const cached = historyConversionCache.get(message);
  if (cached) return cached;
  const decodedPayload = decodeHistoryPayload(
    message.payload,
    message.payload_format
  );
  const converted: MqttMessage = {
    id: message.id,
    server_id: message.server_id,
    direction: message.direction as "publish" | "receive",
    topic: message.topic,
    ...decodedPayload,
    qos: message.qos as 0 | 1 | 2,
    retain: message.retain,
    timestamp: message.created_at,
    operation_id: message.operation_id,
    publish_status: message.publish_status,
    packet_id: message.packet_id,
    publish_error: message.publish_error,
    sent_at: message.sent_at,
    confirmed_at: message.confirmed_at,
  };
  historyConversionCache.set(message, converted);
  return converted;
}

export function payloadToBytes(
  payload: string | Uint8Array | undefined
): Uint8Array {
  if (!payload) return new Uint8Array();
  return typeof payload === "string" ? textEncoder.encode(payload) : payload;
}

function buildDerivedMessageMeta(msg: MqttMessage): DerivedMessageMeta {
  const payloadBytes = payloadToBytes(msg.payload);
  const payloadText = textDecoder.decode(payloadBytes);
  const format = msg.payload_type ?? detectPayloadFormat(payloadBytes);

  return {
    payloadText,
    format,
    timestampValue: msg.timestamp ? Date.parse(msg.timestamp) : NaN,
  };
}

export function getDerivedMessageMeta(msg: MqttMessage): DerivedMessageMeta {
  const cached = derivedMessageCache.get(msg);
  if (cached) return cached;

  const meta = buildDerivedMessageMeta(msg);
  derivedMessageCache.set(msg, meta);
  return meta;
}

export function getDerivedPayloadHex(msg: MqttMessage): string {
  const meta = getDerivedMessageMeta(msg);
  if (meta.payloadHex !== undefined) {
    return meta.payloadHex;
  }

  const compactHex = encodePayload(payloadToBytes(msg.payload), "hex");
  meta.payloadHex = compactHex.match(/.{2}/g)?.join(" ") ?? "";
  return meta.payloadHex;
}

export function getDerivedPayloadBase64(msg: MqttMessage): string {
  const meta = getDerivedMessageMeta(msg);
  if (meta.payloadBase64 !== undefined) {
    return meta.payloadBase64;
  }

  meta.payloadBase64 = encodePayload(payloadToBytes(msg.payload), "base64");
  return meta.payloadBase64;
}

export function getMessageFormat(msg: MqttMessage): PayloadFormat {
  return getDerivedMessageMeta(msg).format;
}

export function encodeMessagePayload(
  msg: MqttMessage,
  format: PayloadFormat
): string {
  if (format === "hex") return getDerivedPayloadHex(msg);
  return encodePayload(payloadToBytes(msg.payload), format);
}

export function formatPayloadSize(
  payload: string | Uint8Array | undefined,
  locale = "en-US"
): string {
  const size = payloadToBytes(payload).length;
  const formattedBytes = size.toLocaleString(locale);
  if (size < 1024) {
    return `${formattedBytes} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(2)} KB (${formattedBytes} B)`;
  }
  return `${(size / (1024 * 1024)).toFixed(2)} MB (${formattedBytes} B)`;
}

export function formatMessageTime(
  timestamp: string | undefined,
  formatter: Intl.DateTimeFormat
): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Invalid Date.NaN";
  const timeStr = formatter.format(date);
  const ms = date.getMilliseconds().toString().padStart(3, "0");
  return `${timeStr}.${ms}`;
}

export function formatHistoryTimestamp(timestamp: string | undefined): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}.${ms}`;
}

export function formatFullTime(
  timestamp: string | undefined,
  locale = "en-US"
): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleString(locale);
}

export function getFormatTagType(
  format: PayloadFormat
): "info" | "success" | "warning" {
  const types: Record<PayloadFormat, "info" | "success" | "warning"> = {
    json: "success",
    hex: "warning",
    base64: "warning",
    text: "info",
  };
  return types[format];
}

export function getFormatLabel(format: PayloadFormat): string {
  const labels: Record<PayloadFormat, string> = {
    json: "JSON",
    hex: "HEX",
    base64: "BASE64",
    text: "TEXT",
  };
  return labels[format];
}

export function getPublishStatusTagType(
  msg: MqttMessage
): "info" | "warning" | "success" | "danger" {
  switch (msg.publish_status) {
    case "pending":
      return "info";
    case "sent":
      return "warning";
    case "confirmed":
      return "success";
    case "failed":
      return "danger";
    default:
      return "info";
  }
}
