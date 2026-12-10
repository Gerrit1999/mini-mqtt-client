use crate::db::models::{
    MessageCleanupResult, MessageHistory, PublishPayload, SearchMessageHistoryRequest,
    SearchMessageHistoryResponse,
};
use crate::db::search;
use crate::db::Storage;
use crate::mqtt::{MqttManager, PublishRuntimeStatus};
use tauri::State;

#[derive(serde::Deserialize)]
pub struct ReceivedHistoryInput {
    server_id: i64,
    topic: String,
    payload: String,
    payload_format: String,
    qos: i32,
    retain: bool,
    timestamp: String,
}

impl ReceivedHistoryInput {
    fn into_history(self) -> Result<MessageHistory, String> {
        validate_payload_format(&self.payload_format)?;
        if !(0..=2).contains(&self.qos) {
            return Err("Invalid QoS".to_string());
        }
        Ok(MessageHistory {
            id: None,
            server_id: self.server_id,
            topic: self.topic,
            payload: Some(self.payload),
            payload_format: Some(self.payload_format),
            direction: "receive".to_string(),
            qos: self.qos,
            retain: self.retain,
            created_at: Some(self.timestamp),
            operation_id: None,
            publish_status: None,
            packet_id: None,
            publish_error: None,
            sent_at: None,
            confirmed_at: None,
        })
    }
}

#[tauri::command]
pub async fn save_received_messages(
    storage: State<'_, Storage>,
    messages: Vec<ReceivedHistoryInput>,
) -> Result<Vec<i64>, String> {
    if messages.len() > 128 {
        return Err("Receive history batch exceeds 128 messages".to_string());
    }
    let bytes: usize = messages
        .iter()
        .map(|message| message.payload.len() + message.topic.len())
        .sum();
    if bytes > 64 * 1024 * 1024 {
        return Err("Receive history batch exceeds 64 MiB".to_string());
    }
    if !storage.get_persist_message_history() {
        return Ok(Vec::new());
    }
    let histories = messages
        .into_iter()
        .map(ReceivedHistoryInput::into_history)
        .collect::<Result<Vec<_>, _>>()?;
    storage.create_messages(histories).map(|rows| {
        // Receipt ids are sufficient for live/history deduplication. Do not echo
        // every stored payload back across IPC.
        rows.into_iter()
            .map(|row| row.id.expect("inserted history id"))
            .collect()
    })
}

fn validate_payload_format(format: &str) -> Result<(), String> {
    match format {
        "text" | "json" | "hex" | "base64" => Ok(()),
        _ => Err(format!("Unsupported payload format: {format}")),
    }
}

#[tauri::command]
pub async fn publish_message(
    storage: State<'_, Storage>,
    mqtt_manager: State<'_, MqttManager>,
    server_id: i64,
    message: PublishPayload,
) -> Result<MessageHistory, String> {
    let operation_id = message.operation_id.trim().to_string();
    if operation_id.is_empty() {
        return Err("Publish operation ID is required".to_string());
    }
    if !(0..=2).contains(&message.qos) {
        return Err("Invalid QoS".to_string());
    }
    validate_payload_format(&message.format)?;
    let payload_bytes = message.payload_bytes;
    let persist_history = storage.get_persist_message_history();

    if persist_history {
        let history = MessageHistory {
            id: None,
            server_id,
            topic: message.topic.clone(),
            payload: Some(message.payload.clone()),
            payload_format: Some(message.format.clone()),
            direction: "publish".to_string(),
            qos: message.qos,
            retain: message.retain,
            created_at: None,
            operation_id: Some(operation_id.clone()),
            publish_status: Some(PublishRuntimeStatus::Pending.as_str().to_string()),
            packet_id: None,
            publish_error: None,
            sent_at: None,
            confirmed_at: None,
        };
        storage.create_message(history)?;

        return match mqtt_manager
            .publish_tracked(
                server_id,
                operation_id.clone(),
                message.topic,
                payload_bytes,
                message.qos as u8,
                message.retain,
            )
            .await
        {
            Ok(result) => storage.update_publish_state(
                &operation_id,
                result.status.as_str(),
                result.packet_id,
                None,
            ),
            Err(error) => {
                if let Err(persistence_error) = storage.update_publish_state(
                    &operation_id,
                    PublishRuntimeStatus::Failed.as_str(),
                    None,
                    Some(&error),
                ) {
                    return Err(format!(
                        "{error}; failed to persist publish failure: {persistence_error}"
                    ));
                }
                Err(error)
            }
        };
    }

    let result = mqtt_manager
        .publish_tracked(
            server_id,
            operation_id.clone(),
            message.topic.clone(),
            payload_bytes,
            message.qos as u8,
            message.retain,
        )
        .await?;

    let now = chrono::Utc::now().to_rfc3339();
    let sent_at = matches!(
        result.status,
        PublishRuntimeStatus::Sent | PublishRuntimeStatus::Confirmed
    )
    .then(|| now.clone());
    let confirmed_at = matches!(result.status, PublishRuntimeStatus::Confirmed).then(|| now.clone());

    Ok(MessageHistory {
        id: None,
        server_id,
        topic: message.topic,
        payload: Some(message.payload),
        payload_format: Some(message.format),
        direction: "publish".to_string(),
        qos: message.qos,
        retain: message.retain,
        created_at: Some(now),
        operation_id: Some(operation_id),
        publish_status: Some(result.status.as_str().to_string()),
        packet_id: result.packet_id.map(i32::from),
        publish_error: None,
        sent_at,
        confirmed_at,
    })
}

#[tauri::command]
pub async fn save_received_message(
    storage: State<'_, Storage>,
    server_id: i64,
    topic: String,
    payload: String,
    payload_format: String,
    qos: i32,
    retain: bool,
    timestamp: Option<String>,
) -> Result<MessageHistory, String> {
    let created_at = timestamp.clone();
    let history = MessageHistory {
        id: None,
        server_id,
        topic,
        payload: Some(payload),
        payload_format: Some(payload_format),
        direction: "receive".to_string(),
        qos,
        retain,
        created_at: timestamp,
        operation_id: None,
        publish_status: None,
        packet_id: None,
        publish_error: None,
        sent_at: None,
        confirmed_at: None,
    };

    if !storage.get_persist_message_history() {
        return Ok(MessageHistory {
            created_at: created_at.or_else(|| Some(chrono::Utc::now().to_rfc3339())),
            ..history
        });
    }

    storage.create_message(history)
}

#[tauri::command]
pub async fn get_message_history(
    storage: State<'_, Storage>,
    server_id: i64,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<Vec<MessageHistory>, String> {
    Ok(storage.get_messages(server_id, limit.unwrap_or(100), offset.unwrap_or(0)))
}

#[tauri::command]
pub async fn clear_message_history(
    storage: State<'_, Storage>,
    server_id: i64,
) -> Result<(), String> {
    storage.clear_messages(server_id)
}

#[tauri::command]
pub async fn cleanup_message_history(
    storage: State<'_, Storage>,
    vacuum: Option<bool>,
) -> Result<MessageCleanupResult, String> {
    storage.cleanup_message_history(vacuum.unwrap_or(false))
}

#[tauri::command]
pub async fn search_message_history(
    storage: State<'_, Storage>,
    request: SearchMessageHistoryRequest,
) -> Result<SearchMessageHistoryResponse, String> {
    let db_path = storage.get_message_db_path().clone();
    tokio::task::spawn_blocking(move || search::search_message_history(&db_path, request))
        .await
        .map_err(|e| format!("Search task failed: {e}"))?
}

#[tauri::command]
pub async fn get_history_topics(
    storage: State<'_, Storage>,
    server_id: i64,
) -> Result<Vec<String>, String> {
    let db_path = storage.get_message_db_path().clone();
    tokio::task::spawn_blocking(move || search::get_history_topics(&db_path, server_id))
        .await
        .map_err(|e| format!("Topics query failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::validate_payload_format;

    #[test]
    fn accepts_supported_payload_formats() {
        for format in ["text", "json", "hex", "base64"] {
            assert_eq!(validate_payload_format(format), Ok(()));
        }
    }

    #[test]
    fn rejects_unknown_payload_formats() {
        assert_eq!(
            validate_payload_format("cbor"),
            Err("Unsupported payload format: cbor".to_string())
        );
    }
}
