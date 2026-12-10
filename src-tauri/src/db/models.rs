use serde::{Deserialize, Serialize};

fn default_ssl_secure() -> bool {
    true
}

fn default_certificate_type() -> String {
    "ca_signed".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MqttServer {
    pub id: Option<i64>,
    pub name: String,
    pub host: String,
    pub port: i32,
    #[serde(default)]
    pub protocol: Option<String>,
    #[serde(default)]
    pub websocket_path: Option<String>,
    pub protocol_version: String,
    pub username: Option<String>,
    pub password: Option<String>,
    pub client_id: Option<String>,
    pub keep_alive: i32,
    pub clean_session: bool,
    pub use_tls: bool,
    #[serde(default = "default_ssl_secure")]
    pub ssl_secure: bool,
    #[serde(default)]
    pub alpn: Option<String>,
    #[serde(default = "default_certificate_type")]
    pub certificate_type: String,
    pub ca_cert: Option<String>,
    pub client_cert: Option<String>,
    pub client_key: Option<String>,
    pub client_key_password: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Subscription {
    pub id: Option<i64>,
    pub server_id: i64,
    pub topic: String,
    pub qos: i32,
    #[serde(default = "default_true")]
    pub is_active: bool,
    /// 订阅的颜色标记（用于消息列表中高亮显示）
    #[serde(default)]
    pub color: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateSubscriptionRequest {
    pub id: i64,
    pub topic: Option<String>,
    pub qos: Option<i32>,
    pub color: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessageHistory {
    pub id: Option<i64>,
    pub server_id: i64,
    pub direction: String, // "publish" or "receive"
    pub topic: String,
    pub payload: Option<String>,
    #[serde(default)]
    pub payload_format: Option<String>, // "text", "json", "hex", "base64"
    pub qos: i32,
    pub retain: bool,
    pub created_at: Option<String>,
    #[serde(default)]
    pub operation_id: Option<String>,
    #[serde(default)]
    pub publish_status: Option<String>,
    #[serde(default)]
    pub packet_id: Option<i32>,
    #[serde(default)]
    pub publish_error: Option<String>,
    #[serde(default)]
    pub sent_at: Option<String>,
    #[serde(default)]
    pub confirmed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MessageCleanupResult {
    pub deleted_by_age: usize,
    pub deleted_by_count: usize,
    pub vacuumed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct MessageHistoryStats {
    pub message_count: usize,
    pub db_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MessageHistoryCursor {
    pub created_at: String,
    pub id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SearchMessageHistoryRequest {
    pub server_id: i64,
    #[serde(default)]
    pub keyword: Option<String>,
    #[serde(default)]
    pub match_case: bool,
    #[serde(default)]
    pub whole_word: bool,
    #[serde(default)]
    pub use_regex: bool,
    #[serde(default)]
    pub direction: Option<String>,
    #[serde(default)]
    pub topics: Option<Vec<String>>,
    #[serde(default)]
    pub start_time: Option<String>,
    #[serde(default)]
    pub end_time: Option<String>,
    #[serde(default)]
    pub limit: Option<usize>,
    #[serde(default)]
    pub cursor: Option<MessageHistoryCursor>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SearchMessageHistoryResponse {
    pub items: Vec<MessageHistory>,
    pub has_more: bool,
    pub next_cursor: Option<MessageHistoryCursor>,
    pub total_count: Option<usize>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublishPayload {
    pub operation_id: String,
    pub topic: String,
    pub payload: String,
    pub payload_bytes: Vec<u8>,
    pub qos: i32,
    pub retain: bool,
    pub format: String, // "json" | "hex" | "text" | "base64"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandTemplate {
    pub id: Option<i64>,
    /// `0` = global template (all connections); otherwise bound to that MQTT server id.
    pub server_id: i64,
    pub name: String,
    pub topic: String,
    pub payload: String,
    pub payload_type: String, // "json" | "hex" | "text" | "base64"
    pub qos: i32,
    pub retain: bool,
    pub description: Option<String>,
    pub category: Option<String>,
    #[serde(default)]
    pub use_count: i64,
    pub last_used_at: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTemplateRequest {
    pub server_id: i64,
    pub name: String,
    pub topic: String,
    pub payload: String,
    pub payload_type: String,
    pub qos: i32,
    pub retain: bool,
    pub description: Option<String>,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTemplateRequest {
    pub id: i64,
    pub name: Option<String>,
    pub topic: Option<String>,
    pub payload: Option<String>,
    pub payload_type: Option<String>,
    pub qos: Option<i32>,
    pub retain: Option<bool>,
    pub description: Option<String>,
    pub category: Option<String>,
}

/// 预处理脚本
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Script {
    pub id: Option<i64>,
    pub server_id: i64,
    pub name: String,
    pub script_type: String, // "before_publish" | "after_receive"
    pub code: String,
    #[serde(default)]
    pub enabled: bool,
    pub description: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateScriptRequest {
    pub server_id: i64,
    pub name: String,
    pub script_type: String,
    pub code: String,
    pub enabled: bool,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateScriptRequest {
    pub id: i64,
    pub name: Option<String>,
    pub code: Option<String>,
    pub enabled: Option<bool>,
    pub description: Option<String>,
}

/// 环境变量
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnvVariable {
    pub id: Option<i64>,
    pub server_id: i64,
    pub name: String,
    pub value: String,
    pub description: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateEnvVariableRequest {
    pub server_id: i64,
    pub name: String,
    pub value: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateEnvVariableRequest {
    pub id: i64,
    pub name: Option<String>,
    pub value: Option<String>,
    pub description: Option<String>,
}
