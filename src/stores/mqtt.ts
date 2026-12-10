import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ElMessage } from "element-plus";
import type {
  ConnectionStatus,
  EnvVariable,
  MessageHistory,
  MqttCapability,
  MqttMessage,
  MqttProtocolVersion,
  PayloadFormat,
  PublishPayload,
  PublishRuntimeState,
  ReceiveBatch,
  ReceivedMessage,
  ReceivedHistoryInput,
  SubscriptionOperationResult,
  SubscriptionRuntimeState,
} from "@/types/mqtt";
import { ScriptEngine } from "@/utils/scriptEngine";
import { clearScriptCache, getCachedScripts } from "@/utils/scriptCache";
import { handleScriptError } from "@/utils/errorHandler";
import { formatMqttOsError } from "@/utils/mqttErrorHandler";
import i18n from "@/i18n";
import { ReceiveQueue } from "@/utils/receiveQueue";
import { useAppStore } from "@/stores/app";
import {
  decodePayload,
  encodePayloadForStorage,
} from "@/utils/payloadCodec";

interface ConnectionState {
  server_id: number;
  status: ConnectionStatus;
  error?: string;
  protocol_version?: MqttProtocolVersion;
  capabilities?: MqttCapability[];
  reconnect_attempt?: number;
  retry_in_ms?: number;
}

// 环境变量缓存接口
interface EnvCache {
  variables: Record<string, string>;
  timestamp: number;
}

type TrackedPublishRequest = Omit<PublishPayload, "operation_id" | "payload_bytes"> & {
  payloadBytes?: Uint8Array;
  seq?: number;
  scriptError?: string;
};

// 环境变量缓存有效期（毫秒）
const ENV_CACHE_TTL = 5000;

function formatSubscriptionFailure(state: SubscriptionRuntimeState): string {
  const reason = state.error ?? "Unknown error";

  if (state.operation === "unsubscribe") {
    return i18n.global.t("errors.unsubscribeFailedDetail", {
      topic: state.topic,
      reason,
    });
  }

  const qos = state.requested_qos ?? "-";
  if (/not[\s_-]*authorized/i.test(reason)) {
    return i18n.global.t("errors.subscriptionNotAuthorized", {
      topic: state.topic,
      qos,
    });
  }

  return i18n.global.t("errors.subscribeFailedDetail", {
    topic: state.topic,
    qos,
    reason,
  });
}

export const useMqttStore = defineStore("mqtt", () => {
  const appStore = useAppStore();
  // 连接状态
  const connectionStates = ref<
    Map<
      number,
      {
        status: ConnectionStatus;
        error?: string;
        protocolVersion?: MqttProtocolVersion;
        capabilities: MqttCapability[];
        reconnectAttempt?: number;
        retryInMs?: number;
      }
    >
  >(new Map());

  // 按 serverId 分组存储消息（使用 shallowRef 减少深度响应式开销）
  const messagesByServer = shallowRef<Map<number, MqttMessage[]>>(new Map());

  // 每个 server 的累计接收计数（不受消息保留上限影响）
  const receivedCountByServer = ref<Map<number, number>>(new Map());

  // 每个 server 的持久化历史变更版本号（用于通知历史面板有新消息落盘）
  const historyRevisionByServer = ref<Map<number, number>>(new Map());
  const globalHistoryRevision = ref(0);

  // 视图清空水位线：清空实时列表后，仅阻止早于该 seq 的在途批次回到实时列表，持久化照常进行
  const clearCutoffSeqByServer = new Map<number, number>();
  let globalClearCutoffSeq = 0;

  function getClearCutoffSeq(serverId: number): number {
    return Math.max(globalClearCutoffSeq, clearCutoffSeqByServer.get(serverId) ?? 0);
  }

  function bumpHistoryRevision(serverId: number) {
    const nextMap = new Map(historyRevisionByServer.value);
    nextMap.set(serverId, (nextMap.get(serverId) ?? 0) + 1);
    historyRevisionByServer.value = nextMap;
  }

  function bumpHistoryRevisions(serverIds: Iterable<number>) {
    const nextMap = new Map(historyRevisionByServer.value);
    for (const serverId of serverIds) {
      nextMap.set(serverId, (nextMap.get(serverId) ?? 0) + 1);
    }
    historyRevisionByServer.value = nextMap;
  }

  function bumpAllHistoryRevisions() {
    globalHistoryRevision.value += 1;
  }

  // Broker 确认的连接级订阅运行状态（按 server_id 和 topic 分组）
  const subscriptionStates = ref<
    Map<number, Map<string, SubscriptionRuntimeState>>
  >(new Map());

  // 环境变量缓存
  const envCache = new Map<number, EnvCache>();

  // 消息批处理队列
  const messageQueue: MqttMessage[] = [];
  let batchTimeout: ReturnType<typeof setTimeout> | null = null;
  const BATCH_INTERVAL = 50; // 批处理间隔（毫秒）

  // 单调递增序列号，保证消息顺序
  let nextSeq = 0;

  const receiveStats = shallowRef({
    pendingCount: 0, pendingBytes: 0, peakCount: 0, peakBytes: 0,
    accepted: 0, dropped: 0, failures: 0, backendDropped: 0, emitFailures: 0,
  });
  let lastReceiveNotice = -Infinity;
  let noticedDrops = 0;
  function updateReceiveStats() {
    receiveStats.value = { ...receiveStats.value, ...receiveQueue.stats };
    const drops = receiveStats.value.dropped + receiveStats.value.backendDropped;
    if (drops > noticedDrops && Date.now() - lastReceiveNotice >= 5000) {
      lastReceiveNotice = Date.now();
      noticedDrops = drops;
      ElMessage.error({ message: i18n.global.t("errors.receiveOverflow", { count: drops }), duration: 5000 });
    }
  }
  function receiveFailure(error: unknown) {
    if (Date.now() - lastReceiveNotice >= 5000) {
      lastReceiveNotice = Date.now();
      console.warn("Failed to process/persist received messages:", error);
      ElMessage.error({ message: i18n.global.t("errors.receiveFailed"), duration: 5000 });
    }
  }
  type PendingReceive = Omit<ReceivedMessage, "payload"> & { payload: Uint8Array; displaySeq: number };
  const receiveQueue = new ReceiveQueue<PendingReceive>(async (items, reserve) => {
    const persistHistory = appStore.persistMessageHistory !== false;
    const displayed: MqttMessage[] = [];
    const history: ReceivedHistoryInput[] = [];
    for (const item of items) {
      try {
        const message = await processReceive(item);
        const bytes = message.payload!;
        // Reserve expansion before keeping processed bytes or creating history text.
        // Admission reserves 8x input bytes for byte copies and UTF-16/hex history.
        const expansion = Math.max(0, bytes.length - item.payload.length) * 8;
        if (expansion && !reserve(expansion)) { receiveQueue.drop(); continue; }
        displayed.push(message);
        if (persistHistory) {
          const stored = encodePayloadForStorage(bytes);
          history.push({
            server_id: message.server_id, topic: message.topic, payload: stored.payload,
            payload_format: stored.format, qos: message.qos, retain: message.retain,
            timestamp: message.timestamp!,
          });
        }
      } catch (error) { receiveQueue.failure(error); }
    }
    if (!displayed.length) return;
    if (persistHistory && history.length) {
      try {
        const ids = await invoke<number[]>("save_received_messages", { messages: history });
        ids?.forEach((id, index) => { displayed[index].id = id; });
        bumpHistoryRevisions(new Set(history.map((item) => item.server_id)));
      } catch (error) { receiveQueue.failure(error); }
    }
    const visible = displayed.filter(
      (message) => (message.seq ?? Number.MAX_SAFE_INTEGER) >= getClearCutoffSeq(message.server_id)
    );
    flushMessageQueue(visible);
  }, updateReceiveStats, receiveFailure);

  const flushReceiveQueue = () => receiveQueue.flush();

  // 获取缓存的环境变量
  async function getCachedEnvVariables(serverId: number): Promise<Record<string, string>> {
    const cached = envCache.get(serverId);
    const now = Date.now();

    if (cached && now - cached.timestamp < ENV_CACHE_TTL) {
      return cached.variables;
    }

    const envList = await invoke<EnvVariable[]>("list_env_variables", { serverId });
    const variables: Record<string, string> = {};
    for (const env of envList) {
      variables[env.name] = env.value;
    }
    envCache.set(serverId, { variables, timestamp: now });
    return variables;
  }

  // 清除环境变量缓存
  function clearEnvCache(serverId?: number) {
    if (serverId) {
      envCache.delete(serverId);
    } else {
      envCache.clear();
    }
  }

  function incrementReceivedCount(serverId: number, amount: number = 1) {
    const nextMap = new Map(receivedCountByServer.value);
    nextMap.set(serverId, (nextMap.get(serverId) ?? 0) + amount);
    receivedCountByServer.value = nextMap;
  }

  // 批量处理消息队列
  function flushMessageQueue(received: MqttMessage[] = []) {
    if (batchTimeout) clearTimeout(batchTimeout);
    batchTimeout = null;
    const queued = messageQueue
      .splice(0)
      .concat(received)
      .filter((msg) => (msg.seq ?? Number.MAX_SAFE_INTEGER) >= getClearCutoffSeq(msg.server_id));
    if (queued.length === 0) return;

    const newMap = new Map(messagesByServer.value);

    // 按 serverId 分组处理
    const messagesByServerId = new Map<number, MqttMessage[]>();
    for (const msg of queued) {
      if (!messagesByServerId.has(msg.server_id)) {
        messagesByServerId.set(msg.server_id, []);
      }
      messagesByServerId.get(msg.server_id)!.push(msg);
    }

    // 合并到现有消息（新消息与已有消息一起按 seq 全局排序）
    for (const [serverId, newMessages] of messagesByServerId) {
      const existing = newMap.get(serverId) || [];
      const merged = existing.concat(newMessages);
      merged.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
      const messageLimit = appStore.messageLimit;
      // 限制每个 server 的消息数量
      newMap.set(
        serverId,
        merged.length > messageLimit ? merged.slice(-messageLimit) : merged
      );
    }

    messagesByServer.value = newMap;

    // 派发事件通知消息列表已更新（供 MessageList.vue 自动滚动使用）
    const serverIds = Array.from(messagesByServerId.keys());
    if (typeof window !== "undefined" && serverIds.length > 0) {
      window.dispatchEvent(
        new CustomEvent("mqtt-messages-flushed", { detail: { serverIds } })
      );
    }
  }

  // 添加消息到队列（未指定 seq 时自动分配）
  function queueMessage(msg: MqttMessage) {
    if (msg.seq === undefined) {
      msg = { ...msg, seq: nextSeq++ };
    }
    messageQueue.push(msg);

    // Publish display buffering must also stay bounded; receives use their own
    // reservation through history and are merged directly by the single worker.
    if (messageQueue.length >= 128 || messageQueue.reduce((sum, message) => sum + (message.payload?.length ?? 0), 0) >= 1024 * 1024) {
      flushMessageQueue();
      return;
    }

    if (!batchTimeout) {
      batchTimeout = setTimeout(() => flushMessageQueue(), BATCH_INTERVAL);
    }
  }

  function createOperationId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function upsertTrackedPublish(
    serverId: number,
    operationId: string,
    patch: Partial<MqttMessage>,
    initial?: MqttMessage
  ) {
    const nextMap = new Map(messagesByServer.value);
    const serverMessages = [...(nextMap.get(serverId) ?? [])];
    const index = serverMessages.findIndex(
      (message) => message.operation_id === operationId
    );

    if (index >= 0) {
      serverMessages[index] = { ...serverMessages[index], ...patch };
    } else if (initial) {
      serverMessages.push(initial);
    } else {
      return;
    }

    serverMessages.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    const limit = appStore.messageLimit;
    nextMap.set(
      serverId,
      serverMessages.length > limit ? serverMessages.slice(-limit) : serverMessages
    );
    messagesByServer.value = nextMap;
  }

  // 初始化事件监听
  const initListeners = async () => {
    // 监听连接状态变化
    await listen<ConnectionState>("mqtt-connection-state", (event) => {
      const {
        server_id,
        status,
        error,
        protocol_version,
        capabilities,
        reconnect_attempt,
        retry_in_ms,
      } = event.payload;
      connectionStates.value.set(server_id, {
        status: status as ConnectionStatus,
        error,
        protocolVersion: protocol_version,
        capabilities: capabilities ?? [],
        reconnectAttempt: reconnect_attempt,
        retryInMs: retry_in_ms,
      });

      if (status === "disconnected" || status === "error") {
        const existingStates = subscriptionStates.value.get(server_id);
        if (existingStates) {
          const nextStates = new Map(subscriptionStates.value);
          const serverStates = new Map(existingStates);
          for (const [topic, state] of serverStates) {
            if (state.status === "active") {
              serverStates.set(topic, {
                ...state,
                status: "disabled",
                granted_qos: undefined,
                error: undefined,
              });
            } else if (state.status === "pending") {
              serverStates.set(topic, {
                ...state,
                status: "failed",
                granted_qos: undefined,
                error: error ?? "Connection closed before acknowledgement",
              });
            }
          }
          nextStates.set(server_id, serverStates);
          subscriptionStates.value = nextStates;
        }
      }
      
      // 如果有错误，使用 ElMessage 显示
      if (error && status === "error") {
        ElMessage.error({
          message: formatMqttOsError(error) ?? `${i18n.global.t('errors.connectFailed')}: ${error}`,
          duration: 5000,
        });
      }
    });

    await listen<SubscriptionRuntimeState>("mqtt-subscription-state", (event) => {
      const state = event.payload;
      const nextStates = new Map(subscriptionStates.value);
      const serverStates = new Map(nextStates.get(state.server_id) ?? []);
      serverStates.set(state.topic, state);
      nextStates.set(state.server_id, serverStates);
      subscriptionStates.value = nextStates;

      if (state.status === "failed" && state.error) {
        ElMessage.error({
          message: formatSubscriptionFailure(state),
          duration: 8000,
          showClose: true,
        });
      }
    });

    await listen<PublishRuntimeState>("mqtt-publish-state", (event) => {
      const state = event.payload;
      upsertTrackedPublish(state.server_id, state.operation_id, {
        publish_status: state.status,
        packet_id: state.packet_id,
        publish_error: state.error,
      });
    });

    await listen<ReceiveBatch>("mqtt-message-batch", (event) => {
      const batch = event.payload;
      receiveStats.value = {
        ...receiveStats.value, backendDropped: batch.dropped_total,
        emitFailures: batch.emit_failures_total,
      };
      // Backend serializes all server flushes through a shared seam. Sort within
      // a batch before reserving UI seq, shared with reserveSeq/tracked publishes.
      const ordered = [...batch.messages].sort((a, b) => {
        const left = BigInt(a.seq), right = BigInt(b.seq);
        return left < right ? -1 : left > right ? 1 : 0;
      });
      const counts = new Map<number, number>();
      for (const msg of ordered) {
        counts.set(msg.server_id, (counts.get(msg.server_id) ?? 0) + 1);
        const displaySeq = nextSeq++;
        receiveQueue.offer(msg.payload.length * 8 + msg.topic.length * 2 + 512, () => ({
          ...msg, payload: new Uint8Array(msg.payload), displaySeq,
        }));
      }
      for (const [serverId, count] of counts) incrementReceivedCount(serverId, count);
      updateReceiveStats();
    });
  };

  async function processReceive(msg: PendingReceive): Promise<MqttMessage> {
    let payloadBytes = msg.payload;
    let scriptError: string | undefined = undefined;

    // 尝试应用接收后处理脚本（使用缓存）
    try {
      const scripts = await getCachedScripts(msg.server_id, "after_receive").catch(() => []);

      if (scripts.length > 0) {
        const envVariables = await getCachedEnvVariables(msg.server_id).catch(() => ({}));
        const processedPayload = await ScriptEngine.executeAfterReceive(
          scripts,
          payloadBytes,
          msg.topic,
          envVariables
        );
        payloadBytes = typeof processedPayload === "string"
          ? decodePayload(processedPayload, "text")
          : processedPayload;
      }
    } catch (error: any) {
      // 记录脚本错误
      scriptError = error?.message || String(error);
      handleScriptError(error, true, {
        serverId: msg.server_id, topic: msg.topic, command: "after_receive",
        ...(error instanceof Error && "scriptId" in error && error.scriptId !== undefined ? { scriptId: error.scriptId } : {}),
      }); // 静默处理，不显示通知（会写入日志）
    }

    return {
      server_id: msg.server_id,
      direction: "receive",
      topic: msg.topic,
      payload: payloadBytes,
      qos: msg.qos as 0 | 1 | 2,
      retain: msg.retain,
      timestamp: msg.timestamp,
      scriptError: scriptError,
      seq: msg.displaySeq,
      receive_seq: msg.seq,
    };
  }

  // 连接
  const connect = async (serverId: number) => {
    connectionStates.value.set(serverId, {
      status: "connecting",
      error: undefined,
      capabilities: [],
    });
    try {
      await invoke("mqtt_connect", { serverId });
    } catch (error) {
      connectionStates.value.set(serverId, {
        status: "error",
        error: error instanceof Error ? error.message : String(error),
        capabilities: [],
      });
      throw error;
    }
  };

  // 断开连接
  const disconnect = async (serverId: number) => {
    await invoke("mqtt_disconnect", { serverId });
  };

  const publishTrackedMessage = async (
    serverId: number,
    request: TrackedPublishRequest
  ): Promise<MessageHistory> => {
    const operationId = createOperationId();
    const seq = request.seq ?? nextSeq++;
    const payloadBytes = request.payloadBytes ?? decodePayload(request.payload, request.format);
    const pendingMessage: MqttMessage = {
      server_id: serverId,
      direction: "publish",
      topic: request.topic,
      payload: payloadBytes,
      qos: request.qos,
      retain: request.retain,
      timestamp: new Date().toISOString(),
      scriptError: request.scriptError,
      payload_type: request.format,
      seq,
      operation_id: operationId,
      publish_status: "pending",
    };
    upsertTrackedPublish(serverId, operationId, pendingMessage, pendingMessage);

    try {
      const result = await invoke<MessageHistory>("publish_message", {
        serverId,
        message: {
          operation_id: operationId,
          topic: request.topic,
          payload: request.payload,
          payload_bytes: Array.from(payloadBytes),
          qos: request.qos,
          retain: request.retain,
          format: request.format,
        } satisfies PublishPayload,
      });
      if (appStore.persistMessageHistory !== false) {
        bumpHistoryRevision(serverId);
      }
      upsertTrackedPublish(serverId, operationId, {
        id: result.id,
        timestamp: result.created_at,
        publish_status: result.publish_status,
        packet_id: result.packet_id,
        publish_error: result.publish_error,
        sent_at: result.sent_at,
        confirmed_at: result.confirmed_at,
      });
      return result;
    } catch (error) {
      if (appStore.persistMessageHistory !== false) {
        bumpHistoryRevision(serverId);
      }
      const publishError = error instanceof Error ? error.message : String(error);
      upsertTrackedPublish(serverId, operationId, {
        publish_status: "failed",
        publish_error: publishError,
      });
      throw error;
    }
  };

  // 订阅
  const subscribe = async (
    serverId: number,
    topic: string,
    qos: 0 | 1 | 2 = 0
  ): Promise<SubscriptionOperationResult> =>
    invoke<SubscriptionOperationResult>("mqtt_subscribe", { serverId, topic, qos });

  // 取消订阅
  const unsubscribe = async (
    serverId: number,
    topic: string
  ): Promise<SubscriptionOperationResult> =>
    invoke<SubscriptionOperationResult>("mqtt_unsubscribe", { serverId, topic });

  const getSubscriptionState = (
    serverId: number,
    topic: string
  ): SubscriptionRuntimeState | undefined =>
    subscriptionStates.value.get(serverId)?.get(topic);

  // 获取连接状态
  const getConnectionStatus = (serverId: number): ConnectionStatus => {
    return connectionStates.value.get(serverId)?.status || "disconnected";
  };

  // 获取连接错误
  const getConnectionError = (serverId: number): string | undefined => {
    return connectionStates.value.get(serverId)?.error;
  };

  const getReconnectAttempt = (serverId: number): number | undefined => {
    return connectionStates.value.get(serverId)?.reconnectAttempt;
  };

  const getRetryInMs = (serverId: number): number | undefined => {
    return connectionStates.value.get(serverId)?.retryInMs;
  };

  const getConnectionProtocolVersion = (
    serverId: number
  ): MqttProtocolVersion | undefined => {
    return connectionStates.value.get(serverId)?.protocolVersion;
  };

  const supportsCapability = (
    serverId: number,
    capability: MqttCapability
  ): boolean => {
    return connectionStates.value.get(serverId)?.capabilities.includes(capability) ?? false;
  };

  // 获取某个 server 的消息（直接返回，无需过滤）
  const getServerMessages = (serverId: number): MqttMessage[] => {
    return messagesByServer.value.get(serverId) || [];
  };

  const getReceivedCount = (serverId: number): number => {
    return receivedCountByServer.value.get(serverId) || 0;
  };

  const getHistoryRevision = (serverId: number): number => {
    return (historyRevisionByServer.value.get(serverId) ?? 0) + globalHistoryRevision.value;
  };

  const applyMessageLimit = () => {
    const limit = appStore.messageLimit;
    const newMap = new Map<number, MqttMessage[]>();
    for (const [serverId, serverMessages] of messagesByServer.value.entries()) {
      newMap.set(
        serverId,
        serverMessages.length > limit ? serverMessages.slice(-limit) : serverMessages
      );
    }
    messagesByServer.value = newMap;
  };

  // 清空消息（仅清空实时视图内存，不删除 SQLite 持久化历史）
  const clearMessages = (serverId?: number) => {
    const newMap = new Map(messagesByServer.value);
    const newCountMap = new Map(receivedCountByServer.value);
    if (serverId !== undefined) {
      clearCutoffSeqByServer.set(serverId, nextSeq);
      for (let i = messageQueue.length - 1; i >= 0; i--) {
        if (messageQueue[i].server_id === serverId) {
          messageQueue.splice(i, 1);
        }
      }
      newMap.delete(serverId);
      newCountMap.delete(serverId);
    } else {
      globalClearCutoffSeq = nextSeq;
      clearCutoffSeqByServer.clear();
      messageQueue.length = 0;
      newMap.clear();
      newCountMap.clear();
    }
    messagesByServer.value = newMap;
    receivedCountByServer.value = newCountMap;
  };

  // 添加发布消息到列表（用于UI显示）
  const addPublishMessage = (
    serverId: number,
    msg: {
      id?: number;
      topic: string;
      payload: string;
      qos: 0 | 1 | 2;
      retain: boolean;
      scriptError?: string;
      payload_type?: PayloadFormat;
      timestamp?: string;
      seq?: number;
    }
  ) => {
    const payloadBytes = decodePayload(msg.payload, msg.payload_type ?? "text");

    // 使用批处理队列
    queueMessage({
      id: msg.id,
      server_id: serverId,
      direction: "publish",
      topic: msg.topic,
      payload: payloadBytes,
      qos: msg.qos,
      retain: msg.retain,
      timestamp: msg.timestamp ?? new Date().toISOString(),
      scriptError: msg.scriptError,
      payload_type: msg.payload_type,
      seq: msg.seq,
    });
  };

  // 预分配序列号（用于异步操作前标记顺序）
  const reserveSeq = () => nextSeq++;

  return {
    connectionStates,
    messagesByServer,
    receivedCountByServer,
    historyRevisionByServer,
    receiveStats,
    flushReceiveQueue,
    subscriptionStates,
    initListeners,
    connect,
    disconnect,
    publishTrackedMessage,
    subscribe,
    unsubscribe,
    getSubscriptionState,
    getConnectionStatus,
    getConnectionError,
    getReconnectAttempt,
    getRetryInMs,
    getConnectionProtocolVersion,
    supportsCapability,
    getServerMessages,
    getReceivedCount,
    getHistoryRevision,
    bumpHistoryRevision,
    bumpAllHistoryRevisions,
    applyMessageLimit,
    clearMessages,
    addPublishMessage,
    reserveSeq,
    getCachedEnvVariables,
    clearScriptCache,
    clearEnvCache,
  };
});
