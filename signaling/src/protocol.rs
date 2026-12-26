//! Wire protocol, API Gateway WebSocket proxy types, and input/origin security guards.

use std::collections::HashMap;

use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::Value;

const ROOM_CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH: usize = 4;
const MAX_PEER_ID_LEN: usize = 64;
const MAX_PLAYER_NAME_CHARS: usize = 24;
const MAX_AVATAR_ID_CHARS: usize = 32;

/// Maximum permitted raw WebSocket text frame size accepted before JSON parsing.
pub const MAX_WS_BODY_BYTES: usize = 16_384;

/// Minimal representation of an API Gateway v2 WebSocket Lambda proxy event.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsProxyEvent {
    pub request_context: WsRequestContext,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
}

/// Request context metadata attached by API Gateway WebSocket.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsRequestContext {
    pub connection_id: String,
    pub route_key: String,
    pub domain_name: String,
    pub stage: String,
}

/// Minimal response expected by API Gateway v2 WebSocket proxy integrations.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WsProxyResponse {
    pub status_code: u16,
}

impl WsProxyResponse {
    /// Creates an HTTP 200 OK proxy response.
    pub fn ok() -> Self {
        Self { status_code: 200 }
    }

    /// Creates an HTTP 403 Forbidden proxy response to reject unauthorized `$connect` handshakes.
    pub fn forbidden() -> Self {
        Self { status_code: 403 }
    }
}

/// Metadata for a Guest currently seated or waiting in a room.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StoredGuest {
    pub peer_id: String,
    pub connection_id: String,
    pub name: String,
    pub avatar: String,
}

/// Incoming JSON commands sent by browsers over the signaling WebSocket.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum ClientRequest {
    CreateRoom {
        peer_id: String,
        #[serde(default)]
        room_code: Option<String>,
    },
    JoinRoom {
        room_code: String,
        peer_id: String,
        name: String,
        #[serde(default)]
        avatar: String,
    },
    CloseRoom {
        room_code: String,
        peer_id: String,
    },
    Signal {
        target_connection_id: String,
        payload: Value,
    },
    Ping,
}

/// Outgoing JSON events pushed to browsers via the API Gateway Management API.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerEvent {
    RoomCreated {
        room_code: String,
        connection_id: String,
    },
    RoomJoined {
        room_code: String,
        host_connection_id: String,
        connection_id: String,
    },
    HostReconnected {
        room_code: String,
        host_connection_id: String,
    },
    PeerJoined {
        room_code: String,
        peer_id: String,
        peer_connection_id: String,
        name: String,
        avatar: String,
    },
    PeerDisconnected {
        peer_id: String,
        connection_id: String,
    },
    Signal {
        from_connection_id: String,
        payload: Value,
    },
    Pong,
    Error {
        message: String,
    },
}

/// Generates a 4-character room code using unambiguous uppercase letters and digits.
pub fn generate_room_code<R: Rng>(rng: &mut R) -> String {
    let mut code = String::with_capacity(ROOM_CODE_LENGTH);
    for _ in 0..ROOM_CODE_LENGTH {
        let idx = rng.gen_range(0..ROOM_CODE_ALPHABET.len());
        code.push(char::from(ROOM_CODE_ALPHABET[idx]));
    }
    code
}

/// Normalizes a user-supplied room code to trimmed uppercase ASCII characters.
pub fn normalize_room_code(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .map(|ch| ch.to_ascii_uppercase())
        .collect()
}

/// Returns true if a normalized room code has the expected length and valid characters.
pub fn is_valid_room_code(code: &str) -> bool {
    code.len() == ROOM_CODE_LENGTH && code.bytes().all(|byte| ROOM_CODE_ALPHABET.contains(&byte))
}

/// Returns true when a raw WebSocket payload fits within `MAX_WS_BODY_BYTES`.
pub fn is_within_body_limit(body: &str) -> bool {
    body.len() <= MAX_WS_BODY_BYTES
}

/// Returns true when `peer_id` contains 1..=64 safe ASCII identifier bytes.
pub fn is_valid_peer_id(peer_id: &str) -> bool {
    !peer_id.is_empty()
        && peer_id.len() <= MAX_PEER_ID_LEN
        && peer_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

/// Strips control characters, trims whitespace, and caps player display names at 24 characters.
pub fn sanitize_player_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|ch| !ch.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_PLAYER_NAME_CHARS)
        .collect();
    if cleaned.is_empty() {
        "Giocatore".to_string()
    } else {
        cleaned
    }
}

/// Keeps only safe ASCII identifier characters for avatar IDs, capped at 32 characters.
pub fn sanitize_avatar_id(raw: &str) -> String {
    raw.chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(MAX_AVATAR_ID_CHARS)
        .collect()
}

/// Checks the HTTP `Origin` header against the configured allowlist during `$connect`.
pub fn is_origin_allowed(headers: &HashMap<String, String>, allowed_origins: &[String]) -> bool {
    if allowed_origins.is_empty() {
        return true;
    }
    let Some(origin) = headers
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case("origin"))
        .map(|(_, val)| val.trim().trim_end_matches('/'))
    else {
        return false;
    };
    allowed_origins
        .iter()
        .any(|allowed| allowed.trim_end_matches('/').eq_ignore_ascii_case(origin))
}

/// Authorizes WebRTC/relay signals strictly between the Host and a Guest in the same room.
pub fn can_relay_signal(
    sender_room: &str,
    sender_role: &str,
    target_room: &str,
    target_role: &str,
) -> bool {
    !sender_room.is_empty()
        && sender_room == target_room
        && (sender_role == "host" || target_role == "host")
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    #[test]
    fn generates_and_validates_unambiguous_room_codes() {
        let mut rng = StdRng::seed_from_u64(42);
        for _ in 0..20 {
            let code = generate_room_code(&mut rng);
            assert!(is_valid_room_code(&code));
        }
        assert_eq!(normalize_room_code(" k7-p2 "), "K7P2");
        assert!(!is_valid_room_code("IO01"));
        assert!(!is_valid_room_code("ABC"));
        assert!(!is_valid_room_code("ABCDE"));
    }

    #[test]
    fn roundtrips_critical_wire_messages() {
        let reclaim: ClientRequest = serde_json::from_str(
            r#"{"action":"create_room","peer_id":"host-1","room_code":"K7P2"}"#,
        )
        .expect("reclaim create_room");
        assert_eq!(
            reclaim,
            ClientRequest::CreateRoom {
                peer_id: "host-1".to_string(),
                room_code: Some("K7P2".to_string()),
            }
        );

        let close: ClientRequest = serde_json::from_str(
            r#"{"action":"close_room","room_code":"K7P2","peer_id":"host-1"}"#,
        )
        .expect("close_room");
        assert_eq!(
            close,
            ClientRequest::CloseRoom {
                room_code: "K7P2".to_string(),
                peer_id: "host-1".to_string(),
            }
        );

        let signal: ClientRequest = serde_json::from_str(
            r#"{"action":"signal","target_connection_id":"c9","payload":{"kind":"ice","candidate":{"sdpMid":"0"}}}"#,
        )
        .expect("signal payload");
        assert!(matches!(signal, ClientRequest::Signal { .. }));

        let event = serde_json::to_value(ServerEvent::HostReconnected {
            room_code: "K7P2".to_string(),
            host_connection_id: "h2".to_string(),
        })
        .expect("serialize host_reconnected");
        assert_eq!(event["type"], "host_reconnected");
        assert_eq!(event["host_connection_id"], "h2");
    }

    #[test]
    fn enforces_payload_size_peer_id_and_input_sanitization() {
        assert!(is_within_body_limit(&"a".repeat(MAX_WS_BODY_BYTES)));
        assert!(!is_within_body_limit(&"a".repeat(MAX_WS_BODY_BYTES + 1)));

        assert!(is_valid_peer_id("550e8400-e29b-41d4-a716-446655440000"));
        assert!(!is_valid_peer_id(""));
        assert!(!is_valid_peer_id(&"x".repeat(65)));
        assert!(!is_valid_peer_id("peer/with space"));

        assert_eq!(sanitize_player_name("  \u{0000}\n  "), "Giocatore");
        let long_name = format!("A{}B", "é".repeat(30));
        assert_eq!(sanitize_player_name(&long_name).chars().count(), 24);
        assert_eq!(sanitize_avatar_id("../avatar-2?x=1"), "avatar-2x1");

        let allowed = vec!["https://opentabletops.com".to_string()];
        let mut ok_headers = HashMap::new();
        ok_headers.insert(
            "Origin".to_string(),
            "https://OPENTABLETOPS.com/".to_string(),
        );
        assert!(is_origin_allowed(&ok_headers, &allowed));

        let mut bad_headers = HashMap::new();
        bad_headers.insert("origin".to_string(), "https://evil.example".to_string());
        assert!(!is_origin_allowed(&bad_headers, &allowed));
        assert!(!is_origin_allowed(&HashMap::new(), &allowed));
    }

    #[test]
    fn authorizes_signal_relay_only_between_host_and_guest_in_same_room() {
        assert!(can_relay_signal("K7P2", "host", "K7P2", "guest"));
        assert!(can_relay_signal("K7P2", "guest", "K7P2", "host"));
        assert!(!can_relay_signal("K7P2", "guest", "K7P2", "guest"));
        assert!(!can_relay_signal("K7P2", "host", "ZZZZ", "guest"));
        assert!(!can_relay_signal("", "host", "", "guest"));
    }
}
