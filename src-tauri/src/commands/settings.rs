use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;

use crate::db::models::MessageHistoryStats;
use crate::db::{
    read_message_history_stats, Storage, MAX_MESSAGE_LIMIT, MAX_MESSAGE_RETENTION_COUNT,
    MAX_MESSAGE_RETENTION_DAYS, MAX_MQTT_PACKET_SIZE_LIMIT_KB, MIN_MESSAGE_LIMIT,
    MIN_MESSAGE_RETENTION_COUNT, MIN_MESSAGE_RETENTION_DAYS, MIN_MQTT_PACKET_SIZE_LIMIT_KB,
};

#[derive(Debug, serde::Serialize)]
pub struct AppSettings {
    pub message_limit: usize,
    pub mqtt_packet_size_limit_kb: usize,
    pub message_retention_days: u32,
    pub message_retention_count: usize,
    pub persist_message_history: bool,
}

fn current_app_settings(storage: &Storage) -> AppSettings {
    AppSettings {
        message_limit: storage.get_message_limit(),
        mqtt_packet_size_limit_kb: storage.get_mqtt_packet_size_limit_kb(),
        message_retention_days: storage.get_message_retention_days(),
        message_retention_count: storage.get_message_retention_count(),
        persist_message_history: storage.get_persist_message_history(),
    }
}

#[tauri::command]
pub fn get_app_settings(storage: tauri::State<Storage>) -> Result<AppSettings, String> {
    Ok(current_app_settings(&storage))
}

#[tauri::command]
pub fn update_message_limit(
    storage: tauri::State<Storage>,
    message_limit: usize,
) -> Result<AppSettings, String> {
    if !(MIN_MESSAGE_LIMIT..=MAX_MESSAGE_LIMIT).contains(&message_limit) {
        return Err(format!(
            "Message limit must be between {} and {}",
            MIN_MESSAGE_LIMIT, MAX_MESSAGE_LIMIT
        ));
    }

    storage.set_message_limit(message_limit)?;

    Ok(current_app_settings(&storage))
}

#[tauri::command]
pub fn update_mqtt_packet_size_limit(
    storage: tauri::State<Storage>,
    mqtt_packet_size_limit_kb: usize,
) -> Result<AppSettings, String> {
    if !(MIN_MQTT_PACKET_SIZE_LIMIT_KB..=MAX_MQTT_PACKET_SIZE_LIMIT_KB)
        .contains(&mqtt_packet_size_limit_kb)
    {
        return Err(format!(
            "MQTT packet size limit must be between {} KB and {} KB",
            MIN_MQTT_PACKET_SIZE_LIMIT_KB, MAX_MQTT_PACKET_SIZE_LIMIT_KB
        ));
    }

    storage.set_mqtt_packet_size_limit_kb(mqtt_packet_size_limit_kb)?;

    Ok(current_app_settings(&storage))
}

#[tauri::command]
pub fn update_message_cleanup_policy(
    storage: tauri::State<Storage>,
    message_retention_days: u32,
    message_retention_count: usize,
) -> Result<AppSettings, String> {
    if !(MIN_MESSAGE_RETENTION_DAYS..=MAX_MESSAGE_RETENTION_DAYS)
        .contains(&message_retention_days)
    {
        return Err(format!(
            "Message retention days must be between {} and {}",
            MIN_MESSAGE_RETENTION_DAYS, MAX_MESSAGE_RETENTION_DAYS
        ));
    }

    if !(MIN_MESSAGE_RETENTION_COUNT..=MAX_MESSAGE_RETENTION_COUNT)
        .contains(&message_retention_count)
    {
        return Err(format!(
            "Message retention count must be between {} and {}",
            MIN_MESSAGE_RETENTION_COUNT, MAX_MESSAGE_RETENTION_COUNT
        ));
    }

    storage.set_message_cleanup_policy(message_retention_days, message_retention_count)?;

    Ok(current_app_settings(&storage))
}

#[tauri::command]
pub fn update_persist_message_history(
    storage: tauri::State<Storage>,
    persist_message_history: bool,
) -> Result<AppSettings, String> {
    storage.set_persist_message_history(persist_message_history)?;
    Ok(current_app_settings(&storage))
}

#[tauri::command]
pub async fn get_message_history_stats(
    storage: tauri::State<'_, Storage>,
) -> Result<MessageHistoryStats, String> {
    let db_path = storage.get_message_db_path().clone();
    tokio::task::spawn_blocking(move || read_message_history_stats(&db_path))
        .await
        .map_err(|e| format!("History stats task failed: {e}"))?
}

/// 获取当前数据存储路径
#[tauri::command]
pub fn get_data_path(storage: tauri::State<Storage>) -> Result<String, String> {
    Ok(storage.get_storage_dir().to_string_lossy().to_string())
}

/// 迁移数据到新路径
#[tauri::command]
pub fn migrate_data_path(
    storage: tauri::State<Storage>,
    new_path: String,
    migrate: bool,
) -> Result<(), String> {
    let new_path = PathBuf::from(&new_path);

    // 验证新路径
    if !new_path.is_absolute() {
        return Err("Please provide an absolute path".to_string());
    }

    if new_path.exists() && !new_path.is_dir() {
        return Err("Please provide a directory path".to_string());
    }

    // 确保目标目录存在
    fs::create_dir_all(&new_path).map_err(|e| format!("Failed to create directory: {}", e))?;

    // 如果需要迁移，复制当前数据到新位置
    if migrate {
        let current_path = storage.get_file_path();
        let new_data_path = new_path.join("data.yaml");
        if current_path.exists() {
            fs::copy(current_path, &new_data_path)
                .map_err(|e| format!("Failed to copy data file: {}", e))?;
        }

        let current_db_path = storage.get_message_db_path();
        let new_db_path = new_path.join("messages.sqlite");
        if current_db_path.exists() {
            storage.checkpoint_message_db()?;
            fs::copy(current_db_path, &new_db_path)
                .map_err(|e| format!("Failed to copy message db: {}", e))?;
            for suffix in ["messages.sqlite-wal", "messages.sqlite-shm"] {
                let sidecar = new_path.join(suffix);
                if sidecar.exists() {
                    fs::remove_file(&sidecar)
                        .map_err(|e| format!("Failed to clean stale {}: {}", suffix, e))?;
                }
            }
        }
    }

    storage.set_data_path(new_path.to_string_lossy().to_string())?;

    Ok(())
}

/// 选择文件夹对话框
#[tauri::command]
pub async fn select_data_folder(app_handle: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let folder = app_handle
        .dialog()
        .file()
        .set_title("Select Data Directory")
        .blocking_pick_folder();

    match folder {
        Some(file_path) => {
            // FilePath 需要转换为 PathBuf
            let path_buf = file_path.as_path().ok_or("Invalid path")?;
            Ok(Some(path_buf.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}
