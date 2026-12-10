pub mod models;
pub mod search;

use crate::commands::validation::{validate_server, validate_subscription};
use models::{
    CommandTemplate, CreateEnvVariableRequest, CreateScriptRequest, CreateTemplateRequest,
    EnvVariable, MessageCleanupResult, MessageHistory, MessageHistoryStats, MqttServer, Script,
    SearchMessageHistoryRequest, SearchMessageHistoryResponse, Subscription,
    UpdateEnvVariableRequest, UpdateScriptRequest, UpdateSubscriptionRequest,
    UpdateTemplateRequest,
};
use parking_lot::RwLock;
use rusqlite::{params, Connection, OpenFlags};
use serde::de::DeserializeOwned;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri::Manager;

/// `CommandTemplate.server_id` for templates visible on every connection (not a real broker id).
const GLOBAL_TEMPLATE_SERVER_ID: i64 = 0;
const MESSAGE_DB_SCHEMA_VERSION: i64 = 3;
pub const DEFAULT_MESSAGE_LIMIT: usize = 1000;
pub const MIN_MESSAGE_LIMIT: usize = 100;
pub const MAX_MESSAGE_LIMIT: usize = 10000;
pub const DEFAULT_MQTT_PACKET_SIZE_LIMIT_KB: usize = 1024;
pub const MIN_MQTT_PACKET_SIZE_LIMIT_KB: usize = 10;
pub const MAX_MQTT_PACKET_SIZE_LIMIT_KB: usize = 102400;
pub const DEFAULT_MESSAGE_RETENTION_DAYS: u32 = 30;
pub const MIN_MESSAGE_RETENTION_DAYS: u32 = 1;
pub const MAX_MESSAGE_RETENTION_DAYS: u32 = 3650;
pub const DEFAULT_MESSAGE_RETENTION_COUNT: usize = 100000;
pub const MIN_MESSAGE_RETENTION_COUNT: usize = 1000;
pub const MAX_MESSAGE_RETENTION_COUNT: usize = 10_000_000;
pub const DEFAULT_PERSIST_MESSAGE_HISTORY: bool = true;

#[derive(Debug, serde::Serialize, serde::Deserialize, Default)]
pub struct AppData {
    pub servers: Vec<MqttServer>,
    pub subscriptions: Vec<Subscription>,
    #[serde(default, skip_serializing)]
    pub messages: Vec<MessageHistory>,
    #[serde(default)]
    pub templates: Vec<CommandTemplate>,
    #[serde(default)]
    pub scripts: Vec<Script>,
    #[serde(default)]
    pub env_variables: Vec<EnvVariable>,
    #[serde(default)]
    next_server_id: i64,
    #[serde(default)]
    next_subscription_id: i64,
    #[serde(default)]
    next_message_id: i64,
    #[serde(default)]
    next_template_id: i64,
    #[serde(default)]
    next_script_id: i64,
    #[serde(default)]
    next_env_variable_id: i64,
}

/// 应用配置（用于存储自定义数据路径等）
#[derive(Debug, serde::Serialize, serde::Deserialize, Default)]
pub struct AppConfig {
    #[serde(default)]
    pub data_path: Option<String>,
    #[serde(default)]
    pub message_limit: Option<usize>,
    #[serde(default)]
    pub mqtt_packet_size_limit_kb: Option<usize>,
    #[serde(default)]
    pub message_retention_days: Option<u32>,
    #[serde(default)]
    pub message_retention_count: Option<usize>,
    #[serde(default)]
    pub persist_message_history: Option<bool>,
}

pub struct Storage {
    data: RwLock<AppData>,
    config: RwLock<AppConfig>,
    config_path: PathBuf,
    file_path: PathBuf,
    message_db_path: PathBuf,
}

impl Storage {
    pub fn new(app_handle: &AppHandle) -> Result<Self, String> {
        let app_dir = app_handle
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?;

        fs::create_dir_all(&app_dir).map_err(|e| e.to_string())?;

        let config_path = app_dir.join("config.yaml");
        let config = load_yaml_or_backup::<AppConfig>(&config_path)?;

        let file_path = if let Some(custom_path) = &config.data_path {
            let custom_path = data_file_path_from_storage_path(PathBuf::from(custom_path));
            if custom_path.exists() || custom_path.parent().map(|p| p.exists()).unwrap_or(false) {
                custom_path
            } else {
                app_dir.join("data.yaml")
            }
        } else {
            app_dir.join("data.yaml")
        };

        let mut data = load_yaml_or_backup::<AppData>(&file_path)?;
        normalize_id_counters(&mut data);
        let legacy_messages = data.messages.clone();
        let message_db_path = message_db_path(&file_path);
        initialize_message_db(&message_db_path)?;
        migrate_legacy_messages(&legacy_messages, &message_db_path)?;
        if !legacy_messages.is_empty() {
            data.messages.clear();
        }

        let storage = Self {
            data: RwLock::new(data),
            config: RwLock::new(config),
            config_path,
            file_path,
            message_db_path,
        };
        storage.recover_incomplete_publishes()?;
        storage.cleanup_message_history(false)?;

        Ok(storage)
    }

    /// 获取当前数据文件路径
    pub fn get_file_path(&self) -> &PathBuf {
        &self.file_path
    }

    pub fn get_storage_dir(&self) -> PathBuf {
        storage_dir_from_data_file_path(&self.file_path)
    }

    pub fn get_message_db_path(&self) -> &PathBuf {
        &self.message_db_path
    }

    pub fn get_message_limit(&self) -> usize {
        sanitize_message_limit(self.config.read().message_limit)
    }

    pub fn set_message_limit(&self, limit: usize) -> Result<(), String> {
        let mut config = self.config.write();
        config.message_limit = Some(sanitize_message_limit(Some(limit)));
        drop(config);
        self.save_config()
    }

    pub fn get_mqtt_packet_size_limit_kb(&self) -> usize {
        sanitize_mqtt_packet_size_limit_kb(self.config.read().mqtt_packet_size_limit_kb)
    }

    pub fn get_mqtt_packet_size_limit_bytes(&self) -> usize {
        self.get_mqtt_packet_size_limit_kb() * 1024
    }

    pub fn set_mqtt_packet_size_limit_kb(&self, limit: usize) -> Result<(), String> {
        let mut config = self.config.write();
        config.mqtt_packet_size_limit_kb = Some(sanitize_mqtt_packet_size_limit_kb(Some(limit)));
        drop(config);
        self.save_config()
    }

    pub fn get_message_retention_days(&self) -> u32 {
        sanitize_message_retention_days(self.config.read().message_retention_days)
    }

    pub fn get_message_retention_count(&self) -> usize {
        sanitize_message_retention_count(self.config.read().message_retention_count)
    }

    pub fn set_message_cleanup_policy(
        &self,
        retention_days: u32,
        retention_count: usize,
    ) -> Result<(), String> {
        let mut config = self.config.write();
        config.message_retention_days = Some(sanitize_message_retention_days(Some(retention_days)));
        config.message_retention_count =
            Some(sanitize_message_retention_count(Some(retention_count)));
        drop(config);
        self.save_config()
    }

    pub fn get_persist_message_history(&self) -> bool {
        self.config
            .read()
            .persist_message_history
            .unwrap_or(DEFAULT_PERSIST_MESSAGE_HISTORY)
    }

    pub fn set_persist_message_history(&self, enabled: bool) -> Result<(), String> {
        let mut config = self.config.write();
        config.persist_message_history = Some(enabled);
        drop(config);
        self.save_config()
    }

    pub fn checkpoint_message_db(&self) -> Result<(), String> {
        if !self.message_db_path.exists() {
            return Ok(());
        }
        let conn = self.open_message_db()?;
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| e.to_string())
    }

    pub fn get_message_history_stats(&self) -> Result<MessageHistoryStats, String> {
        read_message_history_stats(&self.message_db_path)
    }

    pub fn set_data_path(&self, path: String) -> Result<(), String> {
        let mut config = self.config.write();
        config.data_path = Some(path);
        drop(config);
        self.save_config()
    }

    fn open_message_db(&self) -> Result<Connection, String> {
        Connection::open_with_flags(
            &self.message_db_path,
            OpenFlags::SQLITE_OPEN_CREATE | OpenFlags::SQLITE_OPEN_READ_WRITE,
        )
        .map_err(|e| e.to_string())
    }

    fn delete_messages_by_server(&self, server_id: i64) -> Result<(), String> {
        let conn = self.open_message_db()?;
        conn.execute(
            "DELETE FROM message_history WHERE server_id = ?",
            params![server_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn clear_messages_by_server(&self, server_id: i64) -> Result<(), String> {
        self.delete_messages_by_server(server_id)
    }

    pub fn cleanup_message_history(&self, vacuum: bool) -> Result<MessageCleanupResult, String> {
        let conn = self.open_message_db()?;
        let cutoff =
            chrono::Utc::now() - chrono::Duration::days(self.get_message_retention_days() as i64);
        let deleted_by_age = conn
            .execute(
                "DELETE FROM message_history WHERE created_at < ?",
                params![cutoff.to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;

        let retention_count = self.get_message_retention_count();
        let deleted_by_count = conn
            .execute(
                r#"
                DELETE FROM message_history
                WHERE id IN (
                    SELECT id
                    FROM (
                        SELECT
                            id,
                            ROW_NUMBER() OVER (
                                PARTITION BY server_id
                                ORDER BY created_at DESC, id DESC
                            ) AS row_num
                        FROM message_history
                    )
                    WHERE row_num > ?
                )
                "#,
                params![retention_count as i64],
            )
            .map_err(|e| e.to_string())?;

        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| e.to_string())?;

        if vacuum {
            conn.execute_batch("VACUUM;").map_err(|e| e.to_string())?;
        }

        Ok(MessageCleanupResult {
            deleted_by_age,
            deleted_by_count,
            vacuumed: vacuum,
        })
    }

    fn save(&self) -> Result<(), String> {
        let data = self.data.read();
        let content = serde_yaml::to_string(&*data).map_err(|e| e.to_string())?;
        write_yaml_file_with_backup::<AppData>(&self.file_path, content.as_bytes())
    }

    fn save_config(&self) -> Result<(), String> {
        let config = self.config.read();
        let content = serde_yaml::to_string(&*config).map_err(|e| e.to_string())?;
        write_yaml_file_with_backup::<AppConfig>(&self.config_path, content.as_bytes())
    }

    // ===== Server 操作 =====
    pub fn get_servers(&self) -> Vec<MqttServer> {
        let data = self.data.read();
        data.servers.clone()
    }

    pub fn get_server(&self, id: i64) -> Option<MqttServer> {
        let data = self.data.read();
        data.servers.iter().find(|s| s.id == Some(id)).cloned()
    }

    pub fn create_server(&self, mut server: MqttServer) -> Result<i64, String> {
        validate_server(&server)?;
        let mut data = self.data.write();
        data.next_server_id += 1;
        let id = data.next_server_id;
        server.id = Some(id);
        server.created_at = Some(chrono::Utc::now().to_rfc3339());
        server.updated_at = server.created_at.clone();
        data.servers.push(server);
        drop(data);
        self.save()?;
        Ok(id)
    }

    pub fn update_server(&self, server: MqttServer) -> Result<(), String> {
        validate_server(&server)?;
        let mut data = self.data.write();
        let existing = data
            .servers
            .iter_mut()
            .find(|s| s.id == server.id)
            .ok_or_else(|| "Server not found".to_string())?;
        *existing = server;
        existing.updated_at = Some(chrono::Utc::now().to_rfc3339());
        drop(data);
        self.save()
    }

    pub fn delete_server(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        if !data.servers.iter().any(|server| server.id == Some(id)) {
            return Err("Server not found".to_string());
        }
        data.servers.retain(|s| s.id != Some(id));
        // 同时删除相关订阅、消息、模板、脚本和环境变量
        data.subscriptions.retain(|s| s.server_id != id);
        data.templates.retain(|t| t.server_id != id);
        data.scripts.retain(|s| s.server_id != id);
        data.env_variables.retain(|e| e.server_id != id);
        drop(data);
        self.delete_messages_by_server(id)?;
        self.save()
    }

    // ===== 订阅操作 =====
    pub fn get_subscriptions(&self, server_id: i64) -> Vec<Subscription> {
        let data = self.data.read();
        data.subscriptions
            .iter()
            .filter(|s| s.server_id == server_id)
            .cloned()
            .collect()
    }

    pub fn create_subscription(&self, mut sub: Subscription) -> Result<Subscription, String> {
        validate_subscription(&sub.topic, sub.qos)?;
        let mut data = self.data.write();
        data.next_subscription_id += 1;
        sub.id = Some(data.next_subscription_id);
        sub.created_at = Some(chrono::Utc::now().to_rfc3339());
        let result = sub.clone();
        data.subscriptions.push(sub);
        drop(data);
        self.save()?;
        Ok(result)
    }

    pub fn update_subscription_status(&self, id: i64, is_active: bool) -> Result<(), String> {
        let mut data = self.data.write();
        let sub = data
            .subscriptions
            .iter_mut()
            .find(|s| s.id == Some(id))
            .ok_or_else(|| "Subscription not found".to_string())?;
        sub.is_active = is_active;
        drop(data);
        self.save()
    }

    pub fn update_subscription(
        &self,
        req: UpdateSubscriptionRequest,
    ) -> Result<Subscription, String> {
        let mut data = self.data.write();
        if let Some(sub) = data.subscriptions.iter_mut().find(|s| s.id == Some(req.id)) {
            let topic = req.topic.as_deref().unwrap_or(&sub.topic);
            let qos = req.qos.unwrap_or(sub.qos);
            validate_subscription(topic, qos)?;
            if let Some(topic) = req.topic {
                sub.topic = topic;
            }
            if let Some(qos) = req.qos {
                sub.qos = qos;
            }
            // color 可以设置为 None（清除颜色）
            sub.color = req.color;
            let result = sub.clone();
            drop(data);
            self.save()?;
            Ok(result)
        } else {
            Err("Subscription not found".to_string())
        }
    }

    pub fn delete_subscription(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        if !data.subscriptions.iter().any(|sub| sub.id == Some(id)) {
            return Err("Subscription not found".to_string());
        }
        data.subscriptions.retain(|s| s.id != Some(id));
        drop(data);
        self.save()
    }

    // ===== 消息操作 =====
    pub fn get_messages(&self, server_id: i64, limit: usize, offset: usize) -> Vec<MessageHistory> {
        let conn = match self.open_message_db() {
            Ok(conn) => conn,
            Err(_) => return Vec::new(),
        };

        let mut stmt = match conn.prepare(
            r#"
            SELECT id, server_id, direction, topic, payload, payload_format, qos, retain, created_at,
                   operation_id, publish_status, packet_id, publish_error, sent_at, confirmed_at
            FROM message_history
            WHERE server_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ? OFFSET ?
            "#,
        ) {
            Ok(stmt) => stmt,
            Err(_) => return Vec::new(),
        };

        let rows = match stmt.query_map(params![server_id, limit as i64, offset as i64], |row| {
            Ok(MessageHistory {
                id: row.get(0)?,
                server_id: row.get(1)?,
                direction: row.get(2)?,
                topic: row.get(3)?,
                payload: row.get(4)?,
                payload_format: row.get(5)?,
                qos: row.get(6)?,
                retain: row.get::<_, i64>(7)? != 0,
                created_at: row.get(8)?,
                operation_id: row.get(9)?,
                publish_status: row.get(10)?,
                packet_id: row.get(11)?,
                publish_error: row.get(12)?,
                sent_at: row.get(13)?,
                confirmed_at: row.get(14)?,
            })
        }) {
            Ok(rows) => rows,
            Err(_) => return Vec::new(),
        };

        rows.filter_map(Result::ok).collect()
    }

    pub fn create_message(&self, msg: MessageHistory) -> Result<MessageHistory, String> {
        self.create_messages(vec![msg])
            .map(|mut rows| rows.remove(0))
    }

    pub fn create_messages(
        &self,
        mut messages: Vec<MessageHistory>,
    ) -> Result<Vec<MessageHistory>, String> {
        let mut conn = self.open_message_db()?;
        let tx = conn.transaction().map_err(|error| error.to_string())?;
        let mut statement = tx
            .prepare(
                r#"
            INSERT INTO message_history (
                server_id, direction, topic, payload, payload_format, qos, retain, created_at,
                operation_id, publish_status, packet_id, publish_error, sent_at, confirmed_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
            "#,
            )
            .map_err(|error| error.to_string())?;
        for msg in &mut messages {
            if msg.created_at.is_none() {
                msg.created_at = Some(chrono::Utc::now().to_rfc3339());
            }
            statement
                .execute(params![
                    msg.server_id,
                    msg.direction,
                    msg.topic,
                    msg.payload,
                    msg.payload_format,
                    msg.qos,
                    if msg.retain { 1 } else { 0 },
                    msg.created_at,
                    msg.operation_id,
                    msg.publish_status,
                    msg.packet_id,
                    msg.publish_error,
                    msg.sent_at,
                    msg.confirmed_at,
                ])
                .map_err(|e| e.to_string())?;
            msg.id = Some(tx.last_insert_rowid());
        }
        drop(statement);
        tx.commit().map_err(|error| error.to_string())?;
        Ok(messages)
    }

    pub fn update_publish_state(
        &self,
        operation_id: &str,
        status: &str,
        packet_id: Option<u16>,
        error: Option<&str>,
    ) -> Result<MessageHistory, String> {
        let mut conn = self.open_message_db()?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let updated_at = chrono::Utc::now().to_rfc3339();
        let affected = tx
            .execute(
                r#"
                UPDATE message_history
                SET publish_status = ?2,
                    packet_id = COALESCE(?3, packet_id),
                    publish_error = ?4,
                    sent_at = CASE
                        WHEN ?2 IN ('sent', 'confirmed') THEN COALESCE(sent_at, ?5)
                        ELSE sent_at
                    END,
                    confirmed_at = CASE
                        WHEN ?2 = 'confirmed' THEN COALESCE(confirmed_at, ?5)
                        ELSE confirmed_at
                    END
                WHERE operation_id = ?1
                "#,
                params![
                    operation_id,
                    status,
                    packet_id.map(i32::from),
                    error,
                    updated_at
                ],
            )
            .map_err(|e| e.to_string())?;

        if affected == 0 {
            return Err(format!("Publish operation not found: {operation_id}"));
        }

        let message = tx
            .query_row(
                r#"
                SELECT id, server_id, direction, topic, payload, payload_format, qos, retain,
                       created_at, operation_id, publish_status, packet_id, publish_error,
                       sent_at, confirmed_at
                FROM message_history
                WHERE operation_id = ?1
                "#,
                params![operation_id],
                |row| {
                    Ok(MessageHistory {
                        id: row.get(0)?,
                        server_id: row.get(1)?,
                        direction: row.get(2)?,
                        topic: row.get(3)?,
                        payload: row.get(4)?,
                        payload_format: row.get(5)?,
                        qos: row.get(6)?,
                        retain: row.get::<_, i64>(7)? != 0,
                        created_at: row.get(8)?,
                        operation_id: row.get(9)?,
                        publish_status: row.get(10)?,
                        packet_id: row.get(11)?,
                        publish_error: row.get(12)?,
                        sent_at: row.get(13)?,
                        confirmed_at: row.get(14)?,
                    })
                },
            )
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;

        Ok(message)
    }

    pub fn recover_incomplete_publishes(&self) -> Result<usize, String> {
        let conn = self.open_message_db()?;
        conn.execute(
            r#"
            UPDATE message_history
            SET publish_status = 'failed',
                publish_error = 'Application exited before publish confirmation'
            WHERE direction = 'publish'
              AND operation_id IS NOT NULL
              AND (
                publish_status = 'pending'
                OR (publish_status = 'sent' AND qos IN (1, 2))
              )
            "#,
            [],
        )
        .map_err(|e| e.to_string())
    }

    pub fn clear_messages(&self, server_id: i64) -> Result<(), String> {
        self.clear_messages_by_server(server_id)
    }

    pub fn search_message_history(
        &self,
        request: SearchMessageHistoryRequest,
    ) -> Result<SearchMessageHistoryResponse, String> {
        search::search_message_history(&self.message_db_path, request)
    }

    pub fn get_history_topics(&self, server_id: i64) -> Result<Vec<String>, String> {
        search::get_history_topics(&self.message_db_path, server_id)
    }

    // ===== 模板操作 =====
    pub fn get_templates(&self, server_id: i64) -> Vec<CommandTemplate> {
        let data = self.data.read();
        data.templates
            .iter()
            .filter(|t| t.server_id == server_id || t.server_id == GLOBAL_TEMPLATE_SERVER_ID)
            .cloned()
            .collect()
    }

    pub fn get_template(&self, id: i64) -> Option<CommandTemplate> {
        let data = self.data.read();
        data.templates.iter().find(|t| t.id == Some(id)).cloned()
    }

    pub fn create_template(&self, req: CreateTemplateRequest) -> Result<i64, String> {
        let mut data = self.data.write();
        data.next_template_id += 1;
        let id = data.next_template_id;
        let now = chrono::Utc::now().to_rfc3339();

        let template = CommandTemplate {
            id: Some(id),
            server_id: req.server_id,
            name: req.name,
            topic: req.topic,
            payload: req.payload,
            payload_type: req.payload_type,
            qos: req.qos,
            retain: req.retain,
            description: req.description,
            category: req.category,
            use_count: 0,
            last_used_at: None,
            created_at: Some(now.clone()),
            updated_at: Some(now),
        };

        data.templates.push(template);
        drop(data);
        self.save()?;
        Ok(id)
    }

    pub fn update_template(&self, req: UpdateTemplateRequest) -> Result<(), String> {
        let mut data = self.data.write();
        if let Some(template) = data.templates.iter_mut().find(|t| t.id == Some(req.id)) {
            if let Some(name) = req.name {
                template.name = name;
            }
            if let Some(topic) = req.topic {
                template.topic = topic;
            }
            if let Some(payload) = req.payload {
                template.payload = payload;
            }
            if let Some(payload_type) = req.payload_type {
                template.payload_type = payload_type;
            }
            if let Some(qos) = req.qos {
                template.qos = qos;
            }
            if let Some(retain) = req.retain {
                template.retain = retain;
            }
            if let Some(description) = req.description {
                template.description = Some(description);
            }
            if let Some(category) = req.category {
                template.category = Some(category);
            }
            template.updated_at = Some(chrono::Utc::now().to_rfc3339());
        } else {
            return Err("Template not found".to_string());
        }
        drop(data);
        self.save()
    }

    pub fn delete_template(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        if !data
            .templates
            .iter()
            .any(|template| template.id == Some(id))
        {
            return Err("Template not found".to_string());
        }
        data.templates.retain(|t| t.id != Some(id));
        drop(data);
        self.save()
    }

    pub fn increment_template_use_count(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        let template = data
            .templates
            .iter_mut()
            .find(|t| t.id == Some(id))
            .ok_or_else(|| "Template not found".to_string())?;
        template.use_count += 1;
        template.last_used_at = Some(chrono::Utc::now().to_rfc3339());
        drop(data);
        self.save()
    }

    pub fn get_template_categories(&self, server_id: i64) -> Vec<String> {
        let data = self.data.read();
        let mut categories: Vec<String> = data
            .templates
            .iter()
            .filter(|t| t.server_id == server_id || t.server_id == GLOBAL_TEMPLATE_SERVER_ID)
            .filter_map(|t| t.category.clone())
            .collect();
        categories.sort();
        categories.dedup();
        categories
    }

    // ===== 脚本操作 =====
    pub fn get_scripts(&self, server_id: i64) -> Vec<Script> {
        let data = self.data.read();
        data.scripts
            .iter()
            .filter(|s| s.server_id == server_id)
            .cloned()
            .collect()
    }

    pub fn get_script(&self, id: i64) -> Option<Script> {
        let data = self.data.read();
        data.scripts.iter().find(|s| s.id == Some(id)).cloned()
    }

    pub fn get_enabled_scripts(&self, server_id: i64, script_type: &str) -> Vec<Script> {
        let data = self.data.read();
        data.scripts
            .iter()
            .filter(|s| s.server_id == server_id && s.enabled && s.script_type == script_type)
            .cloned()
            .collect()
    }

    pub fn create_script(&self, req: CreateScriptRequest) -> Result<i64, String> {
        let mut data = self.data.write();
        data.next_script_id += 1;
        let id = data.next_script_id;
        let now = chrono::Utc::now().to_rfc3339();

        let script = Script {
            id: Some(id),
            server_id: req.server_id,
            name: req.name,
            script_type: req.script_type,
            code: req.code,
            enabled: req.enabled,
            description: req.description,
            created_at: Some(now.clone()),
            updated_at: Some(now),
        };

        data.scripts.push(script);
        drop(data);
        self.save()?;
        Ok(id)
    }

    pub fn update_script(&self, req: UpdateScriptRequest) -> Result<(), String> {
        let mut data = self.data.write();
        if let Some(script) = data.scripts.iter_mut().find(|s| s.id == Some(req.id)) {
            if let Some(name) = req.name {
                script.name = name;
            }
            if let Some(code) = req.code {
                script.code = code;
            }
            if let Some(enabled) = req.enabled {
                script.enabled = enabled;
            }
            if let Some(description) = req.description {
                script.description = Some(description);
            }
            script.updated_at = Some(chrono::Utc::now().to_rfc3339());
        } else {
            return Err("Script not found".to_string());
        }
        drop(data);
        self.save()
    }

    pub fn delete_script(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        if !data.scripts.iter().any(|script| script.id == Some(id)) {
            return Err("Script not found".to_string());
        }
        data.scripts.retain(|s| s.id != Some(id));
        drop(data);
        self.save()
    }

    pub fn toggle_script(&self, id: i64, enabled: bool) -> Result<(), String> {
        let mut data = self.data.write();
        let script = data
            .scripts
            .iter_mut()
            .find(|s| s.id == Some(id))
            .ok_or_else(|| "Script not found".to_string())?;
        script.enabled = enabled;
        script.updated_at = Some(chrono::Utc::now().to_rfc3339());
        drop(data);
        self.save()
    }

    // ===== 环境变量操作 =====
    pub fn get_env_variables(&self, server_id: i64) -> Vec<EnvVariable> {
        let data = self.data.read();
        data.env_variables
            .iter()
            .filter(|e| e.server_id == server_id)
            .cloned()
            .collect()
    }

    pub fn get_env_variable(&self, id: i64) -> Option<EnvVariable> {
        let data = self.data.read();
        data.env_variables
            .iter()
            .find(|e| e.id == Some(id))
            .cloned()
    }

    pub fn create_env_variable(&self, req: CreateEnvVariableRequest) -> Result<i64, String> {
        let mut data = self.data.write();

        // 检查变量名是否重复
        let exists = data
            .env_variables
            .iter()
            .any(|e| e.server_id == req.server_id && e.name == req.name);
        if exists {
            return Err("Variable name already exists".to_string());
        }

        data.next_env_variable_id += 1;
        let id = data.next_env_variable_id;
        let now = chrono::Utc::now().to_rfc3339();

        let env_var = EnvVariable {
            id: Some(id),
            server_id: req.server_id,
            name: req.name,
            value: req.value,
            description: req.description,
            created_at: Some(now.clone()),
            updated_at: Some(now),
        };

        data.env_variables.push(env_var);
        drop(data);
        self.save()?;
        Ok(id)
    }

    pub fn update_env_variable(&self, req: UpdateEnvVariableRequest) -> Result<(), String> {
        let mut data = self.data.write();

        // 如果要更新名称，检查是否与其他变量重复
        if let Some(new_name) = &req.name {
            let current = data.env_variables.iter().find(|e| e.id == Some(req.id));
            if let Some(current) = current {
                let exists = data.env_variables.iter().any(|e| {
                    e.server_id == current.server_id && e.name == *new_name && e.id != Some(req.id)
                });
                if exists {
                    return Err("Variable name already exists".to_string());
                }
            }
        }

        if let Some(env_var) = data.env_variables.iter_mut().find(|e| e.id == Some(req.id)) {
            if let Some(name) = req.name {
                env_var.name = name;
            }
            if let Some(value) = req.value {
                env_var.value = value;
            }
            if let Some(description) = req.description {
                env_var.description = Some(description);
            }
            env_var.updated_at = Some(chrono::Utc::now().to_rfc3339());
        } else {
            return Err("Environment variable not found".to_string());
        }
        drop(data);
        self.save()
    }

    pub fn delete_env_variable(&self, id: i64) -> Result<(), String> {
        let mut data = self.data.write();
        if !data
            .env_variables
            .iter()
            .any(|variable| variable.id == Some(id))
        {
            return Err("Environment variable not found".to_string());
        }
        data.env_variables.retain(|e| e.id != Some(id));
        drop(data);
        self.save()
    }
}

fn normalize_id_counters(data: &mut AppData) {
    fn max_id<T>(items: &[T], id: impl Fn(&T) -> Option<i64>) -> i64 {
        items.iter().filter_map(id).max().unwrap_or(0)
    }

    data.next_server_id = data
        .next_server_id
        .max(max_id(&data.servers, |server| server.id));
    data.next_subscription_id = data
        .next_subscription_id
        .max(max_id(&data.subscriptions, |subscription| subscription.id));
    data.next_message_id = data
        .next_message_id
        .max(max_id(&data.messages, |message| message.id));
    data.next_template_id = data
        .next_template_id
        .max(max_id(&data.templates, |template| template.id));
    data.next_script_id = data
        .next_script_id
        .max(max_id(&data.scripts, |script| script.id));
    data.next_env_variable_id = data
        .next_env_variable_id
        .max(max_id(&data.env_variables, |variable| variable.id));
}

fn message_db_path(data_file_path: &Path) -> PathBuf {
    storage_dir_from_data_file_path(data_file_path).join("messages.sqlite")
}

pub fn read_message_history_stats(db_path: &Path) -> Result<MessageHistoryStats, String> {
    if !db_path.exists() {
        return Ok(MessageHistoryStats::default());
    }

    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_WRITE)
        .map_err(|e| e.to_string())?;
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM message_history", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let mut db_size_bytes = fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
    for suffix in ["-wal", "-shm"] {
        let mut os = db_path.as_os_str().to_os_string();
        os.push(suffix);
        let sidecar = PathBuf::from(os);
        if sidecar.exists() {
            db_size_bytes = db_size_bytes
                .saturating_add(fs::metadata(&sidecar).map(|m| m.len()).unwrap_or(0));
        }
    }

    Ok(MessageHistoryStats {
        message_count: count.max(0) as usize,
        db_size_bytes,
    })
}

pub fn data_file_path_from_storage_path(path: PathBuf) -> PathBuf {
    if path.extension().and_then(|ext| ext.to_str()) == Some("yaml") {
        path
    } else if path.is_file() {
        path.parent()
            .map(|parent| parent.join("data.yaml"))
            .unwrap_or_else(|| PathBuf::from("data.yaml"))
    } else {
        path.join("data.yaml")
    }
}

fn storage_dir_from_data_file_path(path: &Path) -> PathBuf {
    if path.extension().and_then(|ext| ext.to_str()) == Some("yaml") {
        path.parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."))
    } else {
        path.to_path_buf()
    }
}

fn initialize_message_db(message_db_path: &Path) -> Result<(), String> {
    if let Some(parent) = message_db_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let mut conn = Connection::open(message_db_path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE IF NOT EXISTS message_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          server_id INTEGER NOT NULL,
          direction TEXT NOT NULL,
          topic TEXT NOT NULL,
          payload TEXT,
          payload_format TEXT,
          qos INTEGER NOT NULL,
          retain INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          operation_id TEXT,
          publish_status TEXT,
          packet_id INTEGER,
          publish_error TEXT,
          sent_at TEXT,
          confirmed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_message_history_server_created_at
          ON message_history(server_id, created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_message_history_server_topic_created_at
          ON message_history(server_id, topic, created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_message_history_server_dir_created_at
          ON message_history(server_id, direction, created_at DESC, id DESC);
        "#,
    )
    .map_err(|e| e.to_string())?;

    migrate_message_db_schema(&mut conn)
}

fn migrate_message_db_schema(conn: &mut Connection) -> Result<(), String> {
    let current_version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| e.to_string())?;

    let existing_columns = {
        let mut stmt = conn
            .prepare("PRAGMA table_info(message_history)")
            .map_err(|e| e.to_string())?;
        let columns = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|e| e.to_string())?
            .collect::<Result<HashSet<_>, _>>()
            .map_err(|e| e.to_string())?;
        columns
    };

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for (column, definition) in [
        ("operation_id", "TEXT"),
        ("publish_status", "TEXT"),
        ("packet_id", "INTEGER"),
        ("publish_error", "TEXT"),
        ("sent_at", "TEXT"),
        ("confirmed_at", "TEXT"),
    ] {
        if !existing_columns.contains(column) {
            tx.execute(
                &format!("ALTER TABLE message_history ADD COLUMN {column} {definition}"),
                [],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    tx.execute_batch(
        r#"
        UPDATE message_history
          SET publish_status = 'sent'
          WHERE direction = 'publish'
            AND qos = 0
            AND operation_id IS NULL
            AND publish_status IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_message_history_operation_id
          ON message_history(operation_id)
          WHERE operation_id IS NOT NULL;
        CREATE VIRTUAL TABLE IF NOT EXISTS message_history_fts USING fts5(
          topic,
          payload,
          content='message_history',
          content_rowid='id',
          tokenize='trigram'
        );
        CREATE TRIGGER IF NOT EXISTS trg_message_history_ai AFTER INSERT ON message_history BEGIN
          INSERT INTO message_history_fts(rowid, topic, payload)
          VALUES (new.id, new.topic, new.payload);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_message_history_ad AFTER DELETE ON message_history BEGIN
          INSERT INTO message_history_fts(message_history_fts, rowid, topic, payload)
          VALUES ('delete', old.id, old.topic, old.payload);
        END;
        CREATE TRIGGER IF NOT EXISTS trg_message_history_au AFTER UPDATE OF topic, payload ON message_history BEGIN
          INSERT INTO message_history_fts(message_history_fts, rowid, topic, payload)
          VALUES ('delete', old.id, old.topic, old.payload);
          INSERT INTO message_history_fts(rowid, topic, payload)
          VALUES (new.id, new.topic, new.payload);
        END;
        "#,
    )
    .map_err(|e| e.to_string())?;

    if current_version < 3 {
        tx.execute(
            "INSERT INTO message_history_fts(message_history_fts) VALUES('rebuild')",
            [],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute_batch("PRAGMA user_version = 3;")
        .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;

    let version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if version != MESSAGE_DB_SCHEMA_VERSION {
        return Err(format!(
            "Unexpected message database schema version: {version}"
        ));
    }

    Ok(())
}

fn migrate_legacy_messages(
    legacy_messages: &[MessageHistory],
    message_db_path: &Path,
) -> Result<(), String> {
    if legacy_messages.is_empty() {
        return Ok(());
    }

    let mut conn = Connection::open(message_db_path).map_err(|e| e.to_string())?;
    let has_existing_messages: i64 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM message_history LIMIT 1)",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if has_existing_messages != 0 {
        return Ok(());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare(
                r#"
                INSERT INTO message_history (
                    server_id, direction, topic, payload, payload_format, qos, retain, created_at,
                    publish_status
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                "#,
            )
            .map_err(|e| e.to_string())?;

        for msg in legacy_messages {
            let publish_status = (msg.direction == "publish" && msg.qos == 0).then_some("sent");
            let created_at = msg
                .created_at
                .clone()
                .unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
            stmt.execute(params![
                msg.server_id,
                msg.direction,
                msg.topic,
                msg.payload,
                msg.payload_format,
                msg.qos,
                if msg.retain { 1 } else { 0 },
                created_at,
                publish_status,
            ])
            .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

fn sanitize_message_limit(limit: Option<usize>) -> usize {
    limit
        .unwrap_or(DEFAULT_MESSAGE_LIMIT)
        .clamp(MIN_MESSAGE_LIMIT, MAX_MESSAGE_LIMIT)
}

fn sanitize_mqtt_packet_size_limit_kb(limit: Option<usize>) -> usize {
    limit
        .unwrap_or(DEFAULT_MQTT_PACKET_SIZE_LIMIT_KB)
        .clamp(MIN_MQTT_PACKET_SIZE_LIMIT_KB, MAX_MQTT_PACKET_SIZE_LIMIT_KB)
}

fn sanitize_message_retention_days(limit: Option<u32>) -> u32 {
    limit
        .unwrap_or(DEFAULT_MESSAGE_RETENTION_DAYS)
        .clamp(MIN_MESSAGE_RETENTION_DAYS, MAX_MESSAGE_RETENTION_DAYS)
}

fn sanitize_message_retention_count(limit: Option<usize>) -> usize {
    limit
        .unwrap_or(DEFAULT_MESSAGE_RETENTION_COUNT)
        .clamp(MIN_MESSAGE_RETENTION_COUNT, MAX_MESSAGE_RETENTION_COUNT)
}

fn load_yaml_or_backup<T>(path: &Path) -> Result<T, String>
where
    T: DeserializeOwned + Default,
{
    if !path.exists() {
        if let Some((loaded_path, value)) = load_first_available_backup(path) {
            return value.map_err(|backup_error| {
                format!(
                    "{} is missing and backup {} could not be loaded: {}",
                    path.display(),
                    loaded_path.display(),
                    backup_error
                )
            });
        }
        return Ok(T::default());
    }

    match read_yaml_file(path) {
        Ok(value) => Ok(value),
        Err(primary_error) => {
            if let Some((loaded_path, value)) = load_first_available_backup(path) {
                return value.map_err(|backup_error| {
                    format!(
                        "{} could not be loaded: {}; backup {} also failed: {}",
                        path.display(),
                        primary_error,
                        loaded_path.display(),
                        backup_error
                    )
                });
            }

            Err(primary_error)
        }
    }
}

fn load_first_available_backup<T>(path: &Path) -> Option<(PathBuf, Result<T, String>)>
where
    T: DeserializeOwned,
{
    for fallback_path in [replacing_path(path), backup_path(path)] {
        if fallback_path.exists() {
            return Some((fallback_path.clone(), read_yaml_file(&fallback_path)));
        }
    }
    None
}

fn read_yaml_file<T>(path: &Path) -> Result<T, String>
where
    T: DeserializeOwned,
{
    let content = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;

    serde_yaml::from_str(&content).map_err(|e| format!("Failed to parse {}: {}", path.display(), e))
}

fn write_yaml_file_with_backup<T>(path: &Path, content: &[u8]) -> Result<(), String>
where
    T: DeserializeOwned,
{
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create {}: {}", parent.display(), e))?;
    }

    let temp_path = temp_path(path);
    let backup_path = backup_path(path);
    let replacing_path = replacing_path(path);

    if temp_path.exists() {
        fs::remove_file(&temp_path)
            .map_err(|e| format!("Failed to remove stale {}: {}", temp_path.display(), e))?;
    }

    {
        let mut temp_file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .map_err(|e| format!("Failed to create {}: {}", temp_path.display(), e))?;

        temp_file
            .write_all(content)
            .map_err(|e| format!("Failed to write {}: {}", temp_path.display(), e))?;
        temp_file
            .sync_all()
            .map_err(|e| format!("Failed to flush {}: {}", temp_path.display(), e))?;
    }

    let replaced_current_file = path.exists();
    let should_backup_current = replaced_current_file && read_yaml_file::<T>(path).is_ok();

    if replaced_current_file {
        if replacing_path.exists() {
            fs::remove_file(&replacing_path).map_err(|e| {
                format!("Failed to remove stale {}: {}", replacing_path.display(), e)
            })?;
        }

        fs::rename(path, &replacing_path).map_err(|e| {
            format!(
                "Failed to move {} before replacement {}: {}",
                path.display(),
                replacing_path.display(),
                e
            )
        })?;
    }

    if let Err(replace_error) = fs::rename(&temp_path, path) {
        if replacing_path.exists() && !path.exists() {
            let _ = fs::rename(&replacing_path, path);
        }
        let _ = fs::remove_file(&temp_path);

        return Err(format!(
            "Failed to replace {} with {}: {}",
            path.display(),
            temp_path.display(),
            replace_error
        ));
    }

    if replaced_current_file && replacing_path.exists() {
        if should_backup_current {
            if backup_path.exists() {
                fs::remove_file(&backup_path).map_err(|e| {
                    format!(
                        "Failed to remove old backup {}: {}",
                        backup_path.display(),
                        e
                    )
                })?;
            }

            fs::rename(&replacing_path, &backup_path).map_err(|e| {
                format!(
                    "Failed to move {} to backup {}: {}",
                    replacing_path.display(),
                    backup_path.display(),
                    e
                )
            })?;
        } else {
            fs::remove_file(&replacing_path).map_err(|e| {
                format!(
                    "Failed to remove invalid replaced file {}: {}",
                    replacing_path.display(),
                    e
                )
            })?;
        }
    }

    Ok(())
}

fn temp_path(path: &Path) -> PathBuf {
    sibling_path_with_suffix(path, "tmp")
}

fn replacing_path(path: &Path) -> PathBuf {
    sibling_path_with_suffix(path, "old")
}

fn backup_path(path: &Path) -> PathBuf {
    sibling_path_with_suffix(path, "bak")
}

fn sibling_path_with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_else(|| "data".into());

    path.with_file_name(format!("{}.{}", file_name, suffix))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_dir(name: &str) -> PathBuf {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "mini-mqtt-client-{}-{}-{}",
            name,
            std::process::id(),
            timestamp
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn storage_directory_maps_to_data_yaml_and_message_db() {
        let dir = test_dir("storage-dir");

        assert_eq!(
            data_file_path_from_storage_path(dir.clone()),
            dir.join("data.yaml")
        );
        assert_eq!(message_db_path(&dir), dir.join("messages.sqlite"));

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn legacy_data_yaml_path_remains_supported() {
        let dir = test_dir("legacy-data-path");
        let data_file = dir.join("data.yaml");

        assert_eq!(
            data_file_path_from_storage_path(data_file.clone()),
            data_file
        );
        assert_eq!(message_db_path(&data_file), dir.join("messages.sqlite"));

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn write_file_with_backup_replaces_file_and_keeps_previous_copy() {
        let dir = test_dir("write-backup");
        let path = dir.join("data.yaml");

        fs::write(&path, b"servers: []\n").unwrap();
        write_yaml_file_with_backup::<serde_yaml::Value>(&path, b"servers:\n- name: local\n")
            .unwrap();

        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "servers:\n- name: local\n"
        );
        assert_eq!(
            fs::read_to_string(backup_path(&path)).unwrap(),
            "servers: []\n"
        );
        assert!(!temp_path(&path).exists());
        assert!(!replacing_path(&path).exists());

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn load_yaml_or_backup_recovers_when_primary_is_corrupt() {
        let dir = test_dir("load-backup");
        let path = dir.join("data.yaml");
        let backup = backup_path(&path);

        fs::write(&path, b"\0\0\0\0").unwrap();
        fs::write(
            backup,
            b"servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables: []\n",
        )
        .unwrap();

        let data = load_yaml_or_backup::<AppData>(&path).unwrap();

        assert!(data.servers.is_empty());
        assert!(data.scripts.is_empty());

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn load_yaml_or_backup_prefers_replaced_file_before_backup() {
        let dir = test_dir("load-old");
        let path = dir.join("data.yaml");
        let replaced = replacing_path(&path);
        let backup = backup_path(&path);

        fs::write(
            replaced,
            b"servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables:\n- id: 1\n  server_id: 1\n  name: from_old\n  value: newer\n  description: null\n  created_at: null\n  updated_at: null\n",
        )
        .unwrap();
        fs::write(
            backup,
            b"servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables: []\n",
        )
        .unwrap();

        let data = load_yaml_or_backup::<AppData>(&path).unwrap();

        assert_eq!(data.env_variables.len(), 1);
        assert_eq!(data.env_variables[0].name, "from_old");

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn write_file_with_backup_preserves_existing_backup_when_current_file_is_corrupt() {
        let dir = test_dir("preserve-backup");
        let path = dir.join("data.yaml");
        let backup = backup_path(&path);

        fs::write(&path, b"\0\0\0").unwrap();
        fs::write(&backup, b"servers: []\n").unwrap();

        write_yaml_file_with_backup::<AppData>(
            &path,
            b"servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables: []\n",
        )
        .unwrap();

        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables: []\n"
        );
        assert_eq!(fs::read_to_string(&backup).unwrap(), "servers: []\n");
        assert!(!replacing_path(&path).exists());

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn write_file_with_backup_keeps_replaced_file_when_primary_is_missing() {
        let dir = test_dir("keep-old");
        let path = dir.join("data.yaml");
        let replaced = replacing_path(&path);

        fs::write(&replaced, b"servers: []\n").unwrap();

        write_yaml_file_with_backup::<AppData>(
            &path,
            b"servers: []\nsubscriptions: []\nmessages: []\ntemplates: []\nscripts: []\nenv_variables: []\n",
        )
        .unwrap();

        assert!(path.exists());
        assert_eq!(fs::read_to_string(replaced).unwrap(), "servers: []\n");

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn load_yaml_or_backup_fails_when_primary_and_backup_are_corrupt() {
        let dir = test_dir("load-fail");
        let path = dir.join("data.yaml");
        let backup = backup_path(&path);

        fs::write(&path, b"\0\0").unwrap();
        fs::write(backup, b"\0\0").unwrap();

        let error = load_yaml_or_backup::<AppData>(&path).unwrap_err();

        assert!(error.contains("could not be loaded"));
        assert!(error.contains("backup"));

        fs::remove_dir_all(dir).unwrap();
    }

    fn test_server(id: Option<i64>) -> MqttServer {
        MqttServer {
            id,
            name: "server".to_string(),
            host: "localhost".to_string(),
            port: 1883,
            protocol: Some("mqtt".to_string()),
            websocket_path: None,
            protocol_version: "5.0".to_string(),
            username: None,
            password: None,
            client_id: None,
            keep_alive: 60,
            clean_session: true,
            use_tls: false,
            ssl_secure: true,
            alpn: None,
            certificate_type: "ca_signed".to_string(),
            ca_cert: None,
            client_cert: None,
            client_key: None,
            client_key_password: None,
            created_at: None,
            updated_at: None,
        }
    }

    #[test]
    fn id_counters_are_normalized_to_existing_maximum_ids() {
        let mut data = AppData::default();
        data.servers.push(test_server(Some(17)));
        data.subscriptions.push(Subscription {
            id: Some(23),
            server_id: 17,
            topic: "sensors/#".to_string(),
            qos: 1,
            is_active: true,
            color: None,
            created_at: None,
        });
        data.messages.push(MessageHistory {
            id: Some(29),
            server_id: 17,
            direction: "receive".to_string(),
            topic: "sensors/1".to_string(),
            payload: None,
            payload_format: None,
            qos: 0,
            retain: false,
            created_at: None,
            operation_id: None,
            publish_status: None,
            packet_id: None,
            publish_error: None,
            sent_at: None,
            confirmed_at: None,
        });
        data.templates.push(CommandTemplate {
            id: Some(31),
            server_id: 17,
            name: "template".to_string(),
            topic: "sensors/1".to_string(),
            payload: "{}".to_string(),
            payload_type: "text".to_string(),
            qos: 0,
            retain: false,
            description: None,
            category: None,
            use_count: 0,
            last_used_at: None,
            created_at: None,
            updated_at: None,
        });
        data.scripts.push(Script {
            id: Some(37),
            server_id: 17,
            name: "script".to_string(),
            script_type: "before_publish".to_string(),
            code: "payload".to_string(),
            enabled: true,
            description: None,
            created_at: None,
            updated_at: None,
        });
        data.env_variables.push(EnvVariable {
            id: Some(41),
            server_id: 17,
            name: "ENV".to_string(),
            value: "value".to_string(),
            description: None,
            created_at: None,
            updated_at: None,
        });

        normalize_id_counters(&mut data);

        assert_eq!(data.next_server_id, 17);
        assert_eq!(data.next_subscription_id, 23);
        assert_eq!(data.next_message_id, 29);
        assert_eq!(data.next_template_id, 31);
        assert_eq!(data.next_script_id, 37);
        assert_eq!(data.next_env_variable_id, 41);
    }

    #[test]
    fn missing_storage_targets_return_errors_without_writing() {
        let dir = test_dir("missing-targets");
        let data_path = dir.join("data.yaml");
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: data_path.clone(),
            message_db_path: dir.join("messages.sqlite"),
        };

        let mut invalid_server = test_server(None);
        invalid_server.port = 0;
        assert!(storage.create_server(invalid_server).is_err());
        assert!(storage
            .create_subscription(Subscription {
                id: None,
                server_id: 1,
                topic: "sensors/#/invalid".to_string(),
                qos: 3,
                is_active: true,
                color: None,
                created_at: None,
            })
            .is_err());
        assert!(storage.update_server(test_server(Some(999))).is_err());
        assert!(storage.delete_server(999).is_err());
        assert!(storage.update_subscription_status(999, false).is_err());
        assert!(storage.delete_subscription(999).is_err());
        assert!(storage
            .update_template(UpdateTemplateRequest {
                id: 999,
                name: Some("missing".to_string()),
                topic: None,
                payload: None,
                payload_type: None,
                qos: None,
                retain: None,
                description: None,
                category: None,
            })
            .is_err());
        assert!(storage.delete_template(999).is_err());
        assert!(storage
            .update_script(UpdateScriptRequest {
                id: 999,
                name: None,
                code: Some("missing".to_string()),
                enabled: None,
                description: None,
            })
            .is_err());
        assert!(storage.delete_script(999).is_err());
        assert!(storage.toggle_script(999, true).is_err());
        assert!(storage
            .update_env_variable(UpdateEnvVariableRequest {
                id: 999,
                name: None,
                value: Some("missing".to_string()),
                description: None,
            })
            .is_err());
        assert!(storage.delete_env_variable(999).is_err());
        assert!(storage.get_servers().is_empty());
        assert!(storage.get_subscriptions(1).is_empty());
        assert!(!data_path.exists());

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn initialize_message_db_upgrades_existing_publish_history_schema() {
        let dir = test_dir("message-schema-upgrade");
        let db_path = dir.join("messages.sqlite");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            r#"
            CREATE TABLE message_history (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              server_id INTEGER NOT NULL,
              direction TEXT NOT NULL,
              topic TEXT NOT NULL,
              payload TEXT,
              payload_format TEXT,
              qos INTEGER NOT NULL,
              retain INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL
            );
            INSERT INTO message_history (
              server_id, direction, topic, payload, payload_format, qos, retain, created_at
            ) VALUES
              (7, 'publish', 'legacy/qos0', 'zero', 'text', 0, 0, '2026-09-04T00:00:00Z'),
              (7, 'publish', 'legacy/qos1', 'one', 'text', 1, 0, '2026-09-04T00:00:00Z');
            "#,
        )
        .unwrap();
        drop(conn);

        initialize_message_db(&db_path).unwrap();

        let conn = Connection::open(&db_path).unwrap();
        let mut stmt = conn.prepare("PRAGMA table_info(message_history)").unwrap();
        let columns = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        for expected in [
            "operation_id",
            "publish_status",
            "packet_id",
            "publish_error",
            "sent_at",
            "confirmed_at",
        ] {
            assert!(columns.iter().any(|column| column == expected));
        }
        let qos0_status: Option<String> = conn
            .query_row(
                "SELECT publish_status FROM message_history WHERE topic = 'legacy/qos0'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let qos1_status: Option<String> = conn
            .query_row(
                "SELECT publish_status FROM message_history WHERE topic = 'legacy/qos1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(qos0_status.as_deref(), Some("sent"));
        assert_eq!(qos1_status, None);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn tracked_publish_state_updates_the_existing_history_row() {
        let dir = test_dir("tracked-publish-state");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };
        let pending = storage
            .create_message(MessageHistory {
                id: None,
                server_id: 7,
                direction: "publish".to_string(),
                topic: "devices/1".to_string(),
                payload: Some("on".to_string()),
                payload_format: Some("text".to_string()),
                qos: 1,
                retain: false,
                created_at: None,
                operation_id: Some("op-1".to_string()),
                publish_status: Some("pending".to_string()),
                packet_id: None,
                publish_error: None,
                sent_at: None,
                confirmed_at: None,
            })
            .unwrap();

        let confirmed = storage
            .update_publish_state("op-1", "confirmed", Some(41), None)
            .unwrap();

        assert_eq!(confirmed.id, pending.id);
        assert_eq!(confirmed.publish_status.as_deref(), Some("confirmed"));
        assert_eq!(confirmed.packet_id, Some(41));
        assert!(confirmed.sent_at.is_some());
        assert!(confirmed.confirmed_at.is_some());
        assert_eq!(storage.get_messages(7, 10, 0).len(), 1);

        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn received_batch_command_preserves_binary_history_and_pagination() {
        use crate::commands::publish::{save_received_messages, ReceivedHistoryInput};
        let dir = test_dir("received-batch-command");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };
        let app = tauri::test::mock_app();
        tauri::Manager::manage(&app, storage);
        let rows = (0..3)
            .map(|index| {
                serde_json::from_value::<ReceivedHistoryInput>(serde_json::json!({
                    "server_id": if index == 1 { 2 } else { 1 }, "topic": format!("binary/{index}"),
                    "payload": "00FF8041", "payload_format": "hex", "qos": 2, "retain": true,
                    "timestamp": "2026-10-09T00:00:00Z"
                }))
                .unwrap()
            })
            .collect();
        let saved = save_received_messages(tauri::Manager::state(&app), rows)
            .await
            .unwrap();
        assert_eq!(saved.len(), 3);
        assert!(saved.windows(2).all(|rows| rows[0] < rows[1]));
        let storage = tauri::Manager::state::<Storage>(&app);
        let newest = storage.get_messages(1, 1, 0);
        let older = storage.get_messages(1, 1, 1);
        assert_eq!(newest[0].topic, "binary/2");
        assert_eq!(older[0].topic, "binary/0");
        assert_eq!(newest[0].payload.as_deref(), Some("00FF8041"));
        assert_eq!(newest[0].payload_format.as_deref(), Some("hex"));
        assert_eq!(
            newest[0].created_at.as_deref(),
            Some("2026-10-09T00:00:00Z")
        );
        assert_eq!(storage.get_messages(2, 100, 0).len(), 1);

        // A later insert failure rolls back earlier rows in the same transaction.
        let mut duplicate = older[0].clone();
        duplicate.id = None;
        duplicate.operation_id = Some("duplicate-operation".into());
        assert!(storage
            .create_messages(vec![duplicate.clone(), duplicate])
            .is_err());
        assert_eq!(storage.get_messages(1, 100, 0).len(), 2);
        let invalid = serde_json::from_value::<ReceivedHistoryInput>(serde_json::json!({
            "server_id": 1, "topic": "invalid", "payload": "", "payload_format": "unknown",
            "qos": 0, "retain": false, "timestamp": "2026-10-09T00:00:00Z"
        }))
        .unwrap();
        assert!(
            save_received_messages(tauri::Manager::state(&app), vec![invalid])
                .await
                .is_err()
        );
        storage.clear_messages(1).unwrap();
        assert!(storage.get_messages(1, 100, 0).is_empty());
        assert_eq!(storage.get_messages(2, 100, 0).len(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn recovery_fails_incomplete_publishes_but_keeps_qos0_sent() {
        let dir = test_dir("recover-incomplete-publishes");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };

        for (operation_id, qos, status) in [
            ("op-pending", 1, "pending"),
            ("op-qos2-sent", 2, "sent"),
            ("op-qos0-sent", 0, "sent"),
        ] {
            storage
                .create_message(MessageHistory {
                    id: None,
                    server_id: 7,
                    direction: "publish".to_string(),
                    topic: "devices/1".to_string(),
                    payload: Some("on".to_string()),
                    payload_format: Some("text".to_string()),
                    qos,
                    retain: false,
                    created_at: None,
                    operation_id: Some(operation_id.to_string()),
                    publish_status: Some(status.to_string()),
                    packet_id: None,
                    publish_error: None,
                    sent_at: None,
                    confirmed_at: None,
                })
                .unwrap();
        }

        assert_eq!(storage.recover_incomplete_publishes().unwrap(), 2);

        let messages = storage.get_messages(7, 10, 0);
        let status = |operation_id: &str| {
            messages
                .iter()
                .find(|message| message.operation_id.as_deref() == Some(operation_id))
                .unwrap()
        };
        assert_eq!(
            status("op-pending").publish_status.as_deref(),
            Some("failed")
        );
        assert!(status("op-pending")
            .publish_error
            .as_deref()
            .unwrap()
            .contains("exited"));
        assert_eq!(
            status("op-qos2-sent").publish_status.as_deref(),
            Some("failed")
        );
        assert_eq!(
            status("op-qos0-sent").publish_status.as_deref(),
            Some("sent")
        );

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn legacy_publish_migration_only_marks_qos0_as_sent() {
        let dir = test_dir("legacy-publish-status");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let legacy_messages = [0, 1, 2]
            .into_iter()
            .map(|qos| MessageHistory {
                id: None,
                server_id: 7,
                direction: "publish".to_string(),
                topic: format!("legacy/{qos}"),
                payload: Some("value".to_string()),
                payload_format: Some("text".to_string()),
                qos,
                retain: false,
                created_at: (qos != 0).then(|| "2026-09-04T00:00:00Z".to_string()),
                operation_id: None,
                publish_status: None,
                packet_id: None,
                publish_error: None,
                sent_at: None,
                confirmed_at: None,
            })
            .collect::<Vec<_>>();

        migrate_legacy_messages(&legacy_messages, &db_path).unwrap();

        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };
        let messages = storage.get_messages(7, 10, 0);
        let status_for_qos = |qos| {
            messages
                .iter()
                .find(|message| message.qos == qos)
                .unwrap()
                .publish_status
                .as_deref()
        };
        assert_eq!(status_for_qos(0), Some("sent"));
        assert_eq!(status_for_qos(1), None);
        assert_eq!(status_for_qos(2), None);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn persist_message_history_defaults_to_true_and_saves_to_config() {
        let dir = test_dir("persist-toggle");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let config_path = dir.join("config.yaml");
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: config_path.clone(),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };

        assert!(storage.get_persist_message_history());
        storage.set_persist_message_history(false).unwrap();
        assert!(!storage.get_persist_message_history());

        let reloaded = load_yaml_or_backup::<AppConfig>(&config_path).unwrap();
        assert_eq!(reloaded.persist_message_history, Some(false));

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn history_stats_and_wal_checkpoint_reflect_persisted_rows() {
        let dir = test_dir("stats-and-checkpoint");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path.clone(),
        };

        let empty_stats = storage.get_message_history_stats().unwrap();
        assert_eq!(empty_stats.message_count, 0);
        assert!(empty_stats.db_size_bytes > 0);

        storage
            .create_messages(vec![
                MessageHistory {
                    id: None,
                    server_id: 1,
                    direction: "receive".to_string(),
                    topic: "wal/checkpoint".to_string(),
                    payload: Some("hello checkpoint".to_string()),
                    payload_format: Some("text".to_string()),
                    qos: 0,
                    retain: false,
                    created_at: Some("2099-01-01T00:00:00Z".to_string()),
                    operation_id: None,
                    publish_status: None,
                    packet_id: None,
                    publish_error: None,
                    sent_at: None,
                    confirmed_at: None,
                },
            ])
            .unwrap();

        let populated_stats = storage.get_message_history_stats().unwrap();
        assert_eq!(populated_stats.message_count, 1);

        // Checkpoint WAL and verify copying only the main sqlite file retains the row & FTS index.
        storage.checkpoint_message_db().unwrap();
        let copied_db = dir.join("copied.sqlite");
        fs::copy(&db_path, &copied_db).unwrap();
        let copied_res = search::search_message_history(
            &copied_db,
            SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("checkpoint".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(copied_res.items.len(), 1);

        storage.clear_messages(1).unwrap();
        assert_eq!(storage.get_message_history_stats().unwrap().message_count, 0);

        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn save_received_messages_skips_sqlite_when_persistence_disabled() {
        use crate::commands::publish::{save_received_messages, ReceivedHistoryInput};

        let dir = test_dir("persist-disabled-receive");
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };
        storage.set_persist_message_history(false).unwrap();

        let app = tauri::test::mock_app();
        tauri::Manager::manage(&app, storage);
        let row = serde_json::from_value::<ReceivedHistoryInput>(serde_json::json!({
            "server_id": 1,
            "topic": "live/only",
            "payload": "ignored",
            "payload_format": "text",
            "qos": 0,
            "retain": false,
            "timestamp": "2026-10-09T00:00:00Z"
        }))
        .unwrap();

        let ids = save_received_messages(tauri::Manager::state(&app), vec![row])
            .await
            .unwrap();
        assert!(ids.is_empty());
        assert!(tauri::Manager::state::<Storage>(&app)
            .get_messages(1, 10, 0)
            .is_empty());

        fs::remove_dir_all(dir).unwrap();
    }
}
