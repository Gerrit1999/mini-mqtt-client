use crate::db::models::{
    MessageHistory, MessageHistoryCursor, SearchMessageHistoryRequest,
    SearchMessageHistoryResponse,
};
use base64::Engine as _;
use chrono::{DateTime, Duration, Utc};
use regex::{Regex, RegexBuilder};
use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection, OpenFlags};
use std::borrow::Cow;
use std::collections::HashSet;
use std::path::Path;

const DEFAULT_LIMIT: usize = 100;
const MAX_LIMIT: usize = 1000;
const MAX_SCAN_ROWS: usize = 200_000;
const REGEX_SIZE_LIMIT: usize = 2 * 1024 * 1024;

pub fn get_history_topics(db_path: &Path, server_id: i64) -> Result<Vec<String>, String> {
    if !db_path.exists() {
        return Ok(Vec::new());
    }

    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_WRITE)
        .map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            r#"
            SELECT DISTINCT topic
            FROM message_history
            WHERE server_id = ?1 AND topic != ''
            ORDER BY topic ASC
            "#,
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![server_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut topics = Vec::new();
    for topic in rows {
        topics.push(topic.map_err(|e| e.to_string())?);
    }
    Ok(topics)
}

pub fn search_message_history(
    db_path: &Path,
    request: SearchMessageHistoryRequest,
) -> Result<SearchMessageHistoryResponse, String> {
    search_message_history_with_scan_limit(db_path, request, MAX_SCAN_ROWS)
}

fn search_message_history_with_scan_limit(
    db_path: &Path,
    request: SearchMessageHistoryRequest,
    max_scan_rows: usize,
) -> Result<SearchMessageHistoryResponse, String> {
    let direction = normalize_direction(request.direction.as_deref())?;
    let start_utc = parse_rfc3339_utc(request.start_time.as_deref())?;
    let end_utc = parse_rfc3339_utc(request.end_time.as_deref())?;
    let limit = request.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let keyword = request
        .keyword
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let matcher = match keyword {
        Some(kw) => Some(MessageMatcher::new(
            kw,
            request.match_case,
            request.whole_word,
            request.use_regex,
        )?),
        None => None,
    };

    if let (Some(start), Some(end)) = (start_utc, end_utc) {
        if start > end {
            return Ok(SearchMessageHistoryResponse {
                items: Vec::new(),
                has_more: false,
                next_cursor: None,
                total_count: Some(0),
                truncated: false,
            });
        }
    }

    if !db_path.exists() {
        return Ok(SearchMessageHistoryResponse {
            items: Vec::new(),
            has_more: false,
            next_cursor: None,
            total_count: if matcher.is_none() && request.cursor.is_none() {
                Some(0)
            } else {
                None
            },
            truncated: false,
        });
    }

    let topics = normalize_topics(request.topics.as_deref());
    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_WRITE)
        .map_err(|e| e.to_string())?;

    let mut where_clauses = vec!["m.server_id = ?".to_string()];
    let mut base_params: Vec<Value> = vec![Value::Integer(request.server_id)];

    if let Some(dir) = direction {
        where_clauses.push("m.direction = ?".to_string());
        base_params.push(Value::Text(dir.to_string()));
    }

    if !topics.is_empty() {
        let placeholders = vec!["?"; topics.len()].join(", ");
        where_clauses.push(format!("m.topic IN ({placeholders})"));
        for topic in topics {
            base_params.push(Value::Text(topic));
        }
    }

    if let Some(start) = start_utc {
        where_clauses.push("m.created_at >= ?".to_string());
        base_params.push(Value::Text(start.format("%Y-%m-%dT%H:%M:%S").to_string()));
    }

    if let Some(end) = end_utc {
        let end_upper = (end + Duration::seconds(1))
            .format("%Y-%m-%dT%H:%M:%S")
            .to_string();
        where_clauses.push("m.created_at < ?".to_string());
        base_params.push(Value::Text(end_upper));
    }

    // Total count is computed before applying cursor pagination when no in-Rust filter is needed.
    let total_count =
        if matcher.is_none() && request.cursor.is_none() && start_utc.is_none() && end_utc.is_none()
        {
            let count_sql = format!(
                "SELECT COUNT(*) FROM message_history m WHERE {}",
                where_clauses.join(" AND ")
            );
            let count: i64 = conn
                .query_row(&count_sql, params_from_iter(base_params.iter()), |row| {
                    row.get(0)
                })
                .map_err(|e| e.to_string())?;
            Some(count.max(0) as usize)
        } else {
            None
        };

    let mut query_clauses = where_clauses;
    let mut query_params = base_params;

    if let Some(cursor) = &request.cursor {
        query_clauses.push("(m.created_at < ? OR (m.created_at = ? AND m.id < ?))".to_string());
        query_params.push(Value::Text(cursor.created_at.clone()));
        query_params.push(Value::Text(cursor.created_at.clone()));
        query_params.push(Value::Integer(cursor.id));
    }

    let use_fts = match (keyword, matcher.as_ref()) {
        (Some(kw), Some(m)) => !request.use_regex && kw.chars().count() >= 3 && !m.is_spaced_hex,
        _ => false,
    };

    if use_fts {
        if let (Some(kw), Some(m)) = (keyword, matcher.as_ref()) {
            let fts_phrase = format!("\"{}\"", kw.replace('"', "\"\""));
            if m.can_match_hex || m.can_match_base64 {
                query_clauses.push(
                    "(m.id IN (SELECT rowid FROM message_history_fts WHERE message_history_fts MATCH ?) OR m.payload_format IN ('hex', 'base64'))".to_string(),
                );
            } else {
                query_clauses.push(
                    "m.id IN (SELECT rowid FROM message_history_fts WHERE message_history_fts MATCH ?)".to_string(),
                );
            }
            query_params.push(Value::Text(fts_phrase));
        }
    }

    let mut sql = format!(
        r#"
        SELECT m.id, m.server_id, m.direction, m.topic, m.payload, m.payload_format, m.qos, m.retain,
               m.created_at, m.operation_id, m.publish_status, m.packet_id, m.publish_error,
               m.sent_at, m.confirmed_at
        FROM message_history m
        WHERE {}
        ORDER BY m.created_at DESC, m.id DESC
        "#,
        query_clauses.join(" AND ")
    );

    let needs_rust_filter = matcher.is_some() || start_utc.is_some() || end_utc.is_some();
    if !needs_rust_filter {
        sql.push_str("LIMIT ?");
        query_params.push(Value::Integer((limit + 1) as i64));
    }

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let mut rows = stmt
        .query(params_from_iter(query_params.iter()))
        .map_err(|e| e.to_string())?;

    let mut matched = Vec::with_capacity(limit + 1);
    let mut scanned = 0usize;
    let mut hit_scan_cap = false;
    let mut last_scanned_cursor: Option<MessageHistoryCursor> = None;

    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let item = MessageHistory {
            id: row.get(0).map_err(|e| e.to_string())?,
            server_id: row.get(1).map_err(|e| e.to_string())?,
            direction: row.get(2).map_err(|e| e.to_string())?,
            topic: row.get(3).map_err(|e| e.to_string())?,
            payload: row.get(4).map_err(|e| e.to_string())?,
            payload_format: row.get(5).map_err(|e| e.to_string())?,
            qos: row.get(6).map_err(|e| e.to_string())?,
            retain: row.get::<_, i64>(7).map_err(|e| e.to_string())? != 0,
            created_at: row.get(8).map_err(|e| e.to_string())?,
            operation_id: row.get(9).map_err(|e| e.to_string())?,
            publish_status: row.get(10).map_err(|e| e.to_string())?,
            packet_id: row.get(11).map_err(|e| e.to_string())?,
            publish_error: row.get(12).map_err(|e| e.to_string())?,
            sent_at: row.get(13).map_err(|e| e.to_string())?,
            confirmed_at: row.get(14).map_err(|e| e.to_string())?,
        };

        scanned += 1;
        if let (Some(created_at), Some(id)) = (&item.created_at, item.id) {
            last_scanned_cursor = Some(MessageHistoryCursor {
                created_at: created_at.clone(),
                id,
            });
        }

        let in_time_range = row_in_time_range(item.created_at.as_deref(), start_utc, end_utc);
        let keyword_ok = match &matcher {
            Some(m) => in_time_range && m.matches_row(&item),
            None => in_time_range,
        };

        if keyword_ok {
            matched.push(item);
            if matched.len() > limit {
                break;
            }
        }

        if needs_rust_filter && scanned >= max_scan_rows {
            hit_scan_cap = true;
            break;
        }
    }

    if matched.len() > limit {
        matched.pop();
        let next_cursor = matched.last().and_then(cursor_from_row);
        return Ok(SearchMessageHistoryResponse {
            items: matched,
            has_more: true,
            next_cursor,
            total_count,
            truncated: false,
        });
    }

    if hit_scan_cap {
        return Ok(SearchMessageHistoryResponse {
            items: matched,
            has_more: true,
            next_cursor: last_scanned_cursor,
            total_count,
            truncated: true,
        });
    }

    Ok(SearchMessageHistoryResponse {
        items: matched,
        has_more: false,
        next_cursor: None,
        total_count,
        truncated: false,
    })
}

fn cursor_from_row(row: &MessageHistory) -> Option<MessageHistoryCursor> {
    Some(MessageHistoryCursor {
        created_at: row.created_at.clone()?,
        id: row.id?,
    })
}

fn normalize_direction(direction: Option<&str>) -> Result<Option<&'static str>, String> {
    match direction.map(str::trim).filter(|s| !s.is_empty()) {
        None | Some("all") => Ok(None),
        Some("publish") => Ok(Some("publish")),
        Some("receive") => Ok(Some("receive")),
        Some(other) => Err(format!("Unsupported direction filter: {other}")),
    }
}

fn normalize_topics(topics: Option<&[String]>) -> Vec<String> {
    let Some(topics) = topics else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for topic in topics {
        if !topic.is_empty() && seen.insert(topic.clone()) {
            out.push(topic.clone());
        }
    }
    out
}

fn parse_rfc3339_utc(raw: Option<&str>) -> Result<Option<DateTime<Utc>>, String> {
    let Some(trimmed) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    DateTime::parse_from_rfc3339(trimmed)
        .map(|dt| Some(dt.with_timezone(&Utc)))
        .map_err(|e| format!("Invalid RFC3339 timestamp '{trimmed}': {e}"))
}

fn row_in_time_range(
    created_at: Option<&str>,
    start: Option<DateTime<Utc>>,
    end: Option<DateTime<Utc>>,
) -> bool {
    if start.is_none() && end.is_none() {
        return true;
    }
    let Some(ts) = created_at else {
        return false;
    };
    let Ok(parsed) = DateTime::parse_from_rfc3339(ts) else {
        return false;
    };
    let utc = parsed.with_timezone(&Utc);
    if let Some(s) = start {
        if utc < s {
            return false;
        }
    }
    if let Some(e) = end {
        if utc > e {
            return false;
        }
    }
    true
}

struct MessageMatcher {
    regex: Regex,
    can_match_hex: bool,
    can_match_base64: bool,
    is_spaced_hex: bool,
}

impl MessageMatcher {
    fn new(
        keyword: &str,
        match_case: bool,
        whole_word: bool,
        use_regex: bool,
    ) -> Result<Self, String> {
        let raw = if use_regex {
            keyword.to_string()
        } else {
            regex::escape(keyword)
        };
        let pattern = if whole_word {
            format!(r"\b(?:{raw})\b")
        } else {
            raw
        };

        let regex = RegexBuilder::new(&pattern)
            .case_insensitive(!match_case)
            .size_limit(REGEX_SIZE_LIMIT)
            .build()
            .map_err(|e| format!("Invalid regular expression: {e}"))?;

        let can_match_hex =
            use_regex || keyword.bytes().all(|b| b.is_ascii_hexdigit() || b == b' ');
        let can_match_base64 = use_regex
            || keyword
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='));
        let is_spaced_hex = !use_regex
            && keyword.contains(' ')
            && keyword.bytes().all(|b| b.is_ascii_hexdigit() || b == b' ');

        Ok(Self {
            regex,
            can_match_hex,
            can_match_base64,
            is_spaced_hex,
        })
    }

    fn matches_row(&self, row: &MessageHistory) -> bool {
        if self.regex.is_match(&row.topic) {
            return true;
        }

        let Some(payload) = row.payload.as_deref() else {
            return false;
        };

        let bytes = decode_stored_payload_bytes(payload, row.payload_format.as_deref());

        let text_matched = match std::str::from_utf8(&bytes) {
            Ok(text) => self.regex.is_match(text),
            Err(_) => self.regex.is_match(&String::from_utf8_lossy(&bytes)),
        };
        if text_matched {
            return true;
        }

        if self.can_match_hex {
            let compact_hex = encode_hex_upper(&bytes);
            if self.regex.is_match(&compact_hex) {
                return true;
            }
            let spaced_hex = format_spaced_hex_upper(&bytes);
            if self.regex.is_match(&spaced_hex) {
                return true;
            }
        }

        if self.can_match_base64 {
            let b64 = base64::engine::general_purpose::STANDARD.encode(&*bytes);
            if self.regex.is_match(&b64) {
                return true;
            }
        }

        false
    }
}

fn decode_stored_payload_bytes<'a>(payload: &'a str, format: Option<&str>) -> Cow<'a, [u8]> {
    match format {
        Some("hex") => decode_hex_str(payload)
            .map(Cow::Owned)
            .unwrap_or_else(|| Cow::Borrowed(payload.as_bytes())),
        Some("base64") => decode_base64_str(payload)
            .map(Cow::Owned)
            .unwrap_or_else(|| Cow::Borrowed(payload.as_bytes())),
        _ => Cow::Borrowed(payload.as_bytes()),
    }
}

fn decode_hex_str(source: &str) -> Option<Vec<u8>> {
    let cleaned: Vec<u8> = source
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(cleaned.len() / 2);
    for pair in cleaned.chunks_exact(2) {
        let hi = hex_nibble(pair[0])?;
        let lo = hex_nibble(pair[1])?;
        out.push((hi << 4) | lo);
    }
    Some(out)
}

fn hex_nibble(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn decode_base64_str(source: &str) -> Option<Vec<u8>> {
    let cleaned: String = source.chars().filter(|c| !c.is_ascii_whitespace()).collect();
    if cleaned.is_empty() {
        return Some(Vec::new());
    }
    base64::engine::general_purpose::STANDARD
        .decode(cleaned)
        .ok()
}

fn encode_hex_upper(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn format_spaced_hex_upper(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(bytes.len().saturating_mul(3));
    for (idx, &b) in bytes.iter().enumerate() {
        if idx > 0 {
            out.push(' ');
        }
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{initialize_message_db, AppConfig, AppData, Storage};
    use parking_lot::RwLock;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_dir(name: &str) -> PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("mini-mqtt-search-{name}-{unique}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn create_test_storage(name: &str) -> (PathBuf, Storage) {
        let dir = test_dir(name);
        let db_path = dir.join("messages.sqlite");
        initialize_message_db(&db_path).unwrap();
        let storage = Storage {
            data: RwLock::new(AppData::default()),
            config: RwLock::new(AppConfig::default()),
            config_path: dir.join("config.yaml"),
            file_path: dir.join("data.yaml"),
            message_db_path: db_path,
        };
        (dir, storage)
    }

    fn make_history(
        server_id: i64,
        direction: &str,
        topic: &str,
        payload: Option<&str>,
        payload_format: &str,
        created_at: &str,
    ) -> MessageHistory {
        MessageHistory {
            id: None,
            server_id,
            direction: direction.to_string(),
            topic: topic.to_string(),
            payload: payload.map(ToString::to_string),
            payload_format: Some(payload_format.to_string()),
            qos: 0,
            retain: false,
            created_at: Some(created_at.to_string()),
            operation_id: None,
            publish_status: None,
            packet_id: None,
            publish_error: None,
            sent_at: None,
            confirmed_at: None,
        }
    }

    #[test]
    fn v2_upgrade_rebuilds_fts5_for_existing_rows_including_cjk() {
        let dir = test_dir("v2-upgrade-fts");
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
              created_at TEXT NOT NULL,
              operation_id TEXT,
              publish_status TEXT,
              packet_id INTEGER,
              publish_error TEXT,
              sent_at TEXT,
              confirmed_at TEXT
            );
            INSERT INTO message_history (
              server_id, direction, topic, payload, payload_format, qos, retain, created_at
            ) VALUES
              (1, 'receive', 'device/cn', '温度告警: 过高', 'text', 0, 0, '2026-10-09T00:00:00Z'),
              (1, 'receive', 'device/empty', NULL, 'text', 0, 0, '2026-10-09T00:00:01Z');
            PRAGMA user_version = 2;
            "#,
        )
        .unwrap();
        drop(conn);

        initialize_message_db(&db_path).unwrap();

        let res = search_message_history(
            &db_path,
            SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("温度告警".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(res.items.len(), 1);
        assert_eq!(res.items[0].topic, "device/cn");

        let conn = Connection::open(&db_path).unwrap();
        let version: i64 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap();
        assert_eq!(version, 3);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn triggers_keep_fts_in_sync_on_clear_and_cleanup() {
        let (dir, storage) = create_test_storage("triggers-sync");
        storage
            .create_messages(vec![
                make_history(
                    1,
                    "receive",
                    "alpha/sensor",
                    Some("temperature=42"),
                    "text",
                    "2020-01-01T00:00:00Z",
                ),
                make_history(
                    1,
                    "receive",
                    "beta/sensor",
                    Some("temperature=99"),
                    "text",
                    "2099-01-01T00:00:00Z",
                ),
                make_history(
                    2,
                    "receive",
                    "other/sensor",
                    Some("temperature=10"),
                    "text",
                    "2099-01-01T00:00:00Z",
                ),
            ])
            .unwrap();

        // Cleanup removes the old 2020 row.
        let cleanup = storage.cleanup_message_history(false).unwrap();
        assert_eq!(cleanup.deleted_by_age, 1);

        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("temperature".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 1);
        assert_eq!(res.items[0].topic, "beta/sensor");

        // Clear server 1 removes remaining row and keeps server 2 intact.
        storage.clear_messages(1).unwrap();
        let res1 = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("temperature".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert!(res1.items.is_empty());

        let res2 = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 2,
                keyword: Some("temperature".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res2.items.len(), 1);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn supports_case_whole_word_regex_short_cjk_and_binary_cross_encoding() {
        let (dir, storage) = create_test_storage("matchers");
        storage
            .create_messages(vec![
                make_history(
                    1,
                    "receive",
                    "alpha/words",
                    Some("Word words"),
                    "text",
                    "2026-10-09T00:00:01Z",
                ),
                make_history(
                    1,
                    "receive",
                    "beta/words",
                    Some("wording"),
                    "text",
                    "2026-10-09T00:00:02Z",
                ),
                make_history(
                    1,
                    "receive",
                    "cn/msg",
                    Some("设备状态正常"),
                    "text",
                    "2026-10-09T00:00:03Z",
                ),
                make_history(
                    1,
                    "receive",
                    "bin/hex",
                    Some("00FF80410A"),
                    "hex",
                    "2026-10-09T00:00:04Z",
                ),
                make_history(
                    1,
                    "publish",
                    "bin/b64",
                    Some("AP+AQQo="),
                    "base64",
                    "2026-10-09T00:00:05Z",
                ),
                make_history(
                    1,
                    "receive",
                    "short/ab",
                    Some("xy"),
                    "text",
                    "2026-10-09T00:00:06Z",
                ),
            ])
            .unwrap();

        // Case + whole word
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("Word".to_string()),
                match_case: true,
                whole_word: true,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 1);
        assert_eq!(res.items[0].topic, "alpha/words");

        // Regex
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("^word.*".to_string()),
                use_regex: true,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 2);

        // Invalid regex returns error
        let err = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("[".to_string()),
                use_regex: true,
                ..Default::default()
            })
            .unwrap_err();
        assert!(err.contains("Invalid regular expression"));

        // Short (<3 chars) search
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("xy".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 1);
        assert_eq!(res.items[0].topic, "short/ab");

        // CJK substring
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("状态正".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 1);
        assert_eq!(res.items[0].topic, "cn/msg");

        // Spaced HEX matches both hex-stored and base64-stored binary rows
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("00 FF".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 2);

        // Compact HEX matches both
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("00FF".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 2);

        // Base64 query matches both hex-stored and base64-stored binary rows
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("AP+A".to_string()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(res.items.len(), 2);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn filters_direction_topics_mixed_timestamps_and_paginates_without_gaps() {
        let (dir, storage) = create_test_storage("filters-pagination");
        storage
            .create_messages(vec![
                make_history(
                    1,
                    "receive",
                    "t/a",
                    Some("m1"),
                    "text",
                    "2026-10-09T10:00:00.100Z",
                ),
                make_history(
                    1,
                    "publish",
                    "t/b",
                    Some("m2"),
                    "text",
                    "2026-10-09T10:00:01+00:00",
                ),
                make_history(
                    1,
                    "receive",
                    "t/a",
                    Some("m3"),
                    "text",
                    "2026-10-09T10:00:01.500Z",
                ),
                make_history(
                    1,
                    "receive",
                    "t/c",
                    Some("m4"),
                    "text",
                    "2026-10-09T10:00:02+00:00",
                ),
                make_history(
                    1,
                    "receive",
                    "t/a",
                    Some("m5"),
                    "text",
                    "2026-10-09T10:00:03Z",
                ),
            ])
            .unwrap();

        // Topics query
        let topics = storage.get_history_topics(1).unwrap();
        assert_eq!(topics, vec!["t/a", "t/b", "t/c"]);

        // Time range spanning mixed Z and +00:00 formats + direction + multi-topic
        let res = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                direction: Some("receive".to_string()),
                topics: Some(vec!["t/a".to_string(), "t/c".to_string()]),
                start_time: Some("2026-10-09T10:00:01Z".to_string()),
                end_time: Some("2026-10-09T10:00:02.500Z".to_string()),
                ..Default::default()
            })
            .unwrap();
        let payloads: Vec<_> = res
            .items
            .iter()
            .filter_map(|m| m.payload.as_deref())
            .collect();
        assert_eq!(payloads, vec!["m4", "m3"]);

        // Cursor pagination across all 5 rows (2 per page)
        let page1 = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                limit: Some(2),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(page1.total_count, Some(5));
        assert!(page1.has_more);
        assert!(!page1.truncated);
        assert_eq!(page1.items.len(), 2);

        let page2 = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                limit: Some(2),
                cursor: page1.next_cursor,
                ..Default::default()
            })
            .unwrap();
        assert!(page2.has_more);
        assert_eq!(page2.items.len(), 2);

        let page3 = storage
            .search_message_history(SearchMessageHistoryRequest {
                server_id: 1,
                limit: Some(2),
                cursor: page2.next_cursor,
                ..Default::default()
            })
            .unwrap();
        assert!(!page3.has_more);
        assert!(page3.next_cursor.is_none());
        assert_eq!(page3.items.len(), 1);

        let all_payloads: Vec<_> = page1
            .items
            .iter()
            .chain(page2.items.iter())
            .chain(page3.items.iter())
            .filter_map(|m| m.payload.as_deref())
            .collect();
        assert_eq!(all_payloads, vec!["m5", "m4", "m3", "m2", "m1"]);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reports_truncated_when_scan_cap_is_reached() {
        let (dir, storage) = create_test_storage("scan-cap");
        let rows: Vec<_> = (0..5)
            .map(|i| {
                make_history(
                    1,
                    "receive",
                    "scan/topic",
                    Some(&format!("msg-{i}")),
                    "text",
                    &format!("2026-10-09T00:00:0{i}Z"),
                )
            })
            .collect();
        storage.create_messages(rows).unwrap();

        let res = search_message_history_with_scan_limit(
            storage.get_message_db_path(),
            SearchMessageHistoryRequest {
                server_id: 1,
                keyword: Some("no-match".to_string()),
                use_regex: true,
                limit: Some(10),
                ..Default::default()
            },
            3,
        )
        .unwrap();
        assert!(res.items.is_empty());
        assert!(res.has_more);
        assert!(res.truncated);
        assert!(res.next_cursor.is_some());

        fs::remove_dir_all(dir).unwrap();
    }
}
