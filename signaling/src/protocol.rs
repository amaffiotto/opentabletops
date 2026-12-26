//! Wire protocol and API Gateway WebSocket proxy event types.

use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::Value;

const ROOM_CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH: usize = 4;

/// Minimal representation of an API Gateway v2 WebSocket Lambda proxy event.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsProxyEvent {
    pub request_context: WsRequestContext,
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

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    #[test]
    fn generates_valid_four_char_room_codes() {
        let mut rng = StdRng::seed_from_u64(42);
        for _ in 0..20 {
            let code = generate_room_code(&mut rng);
            assert!(is_valid_room_code(&code));
        }
    }

    #[test]
    fn deserializes_client_requests() {
        let raw = r#"{"action":"join_room","room_code":"k7p2","peer_id":"p1","name":"Giulia","avatar":"avatar-2"}"#;
        let parsed: ClientRequest = serde_json::from_str(raw).expect("valid join_room json");
        assert_eq!(
            parsed,
            ClientRequest::JoinRoom {
                room_code: "k7p2".to_string(),
                peer_id: "p1".to_string(),
                name: "Giulia".to_string(),
                avatar: "avatar-2".to_string(),
            }
        );

        let ping: ClientRequest =
            serde_json::from_str(r#"{"action":"ping"}"#).expect("valid ping json");
        assert_eq!(ping, ClientRequest::Ping);
    }

    #[test]
    fn serializes_server_events_with_type_tag() {
        let event = ServerEvent::RoomCreated {
            room_code: "K7P2".to_string(),
            connection_id: "conn-1".to_string(),
        };
        let json = serde_json::to_string(&event).expect("serialize room_created");
        assert!(json.contains(r#""type":"room_created""#));
        assert!(json.contains(r#""room_code":"K7P2""#));
    }

    #[test]
    fn normalizes_room_codes_cleanly() {
        assert_eq!(normalize_room_code(" k7-p2 "), "K7P2");
        assert!(is_valid_room_code("K7P2"));
        assert!(!is_valid_room_code("IO01"));
        assert!(!is_valid_room_code(""));
        assert!(!is_valid_room_code("ABC"));
        assert!(!is_valid_room_code("ABCDE"));
    }

    #[test]
    fn deserializes_create_room_with_and_without_room_code() {
        let bare: ClientRequest =
            serde_json::from_str(r#"{"action":"create_room","peer_id":"host-1"}"#)
                .expect("create_room without code");
        assert_eq!(
            bare,
            ClientRequest::CreateRoom {
                peer_id: "host-1".to_string(),
                room_code: None,
            }
        );

        let reclaim: ClientRequest = serde_json::from_str(
            r#"{"action":"create_room","peer_id":"host-1","room_code":"K7P2"}"#,
        )
        .expect("create_room with code");
        assert_eq!(
            reclaim,
            ClientRequest::CreateRoom {
                peer_id: "host-1".to_string(),
                room_code: Some("K7P2".to_string()),
            }
        );
    }

    #[test]
    fn join_room_defaults_missing_avatar_and_signal_preserves_nested_payload() {
        let join: ClientRequest = serde_json::from_str(
            r#"{"action":"join_room","room_code":"K7P2","peer_id":"p2","name":"Luca"}"#,
        )
        .expect("join_room default avatar");
        assert_eq!(
            join,
            ClientRequest::JoinRoom {
                room_code: "K7P2".to_string(),
                peer_id: "p2".to_string(),
                name: "Luca".to_string(),
                avatar: String::new(),
            }
        );

        let signal: ClientRequest = serde_json::from_str(
            r#"{"action":"signal","target_connection_id":"c9","payload":{"kind":"ice","candidate":{"sdpMid":"0"}}}"#,
        )
        .expect("signal payload");
        match signal {
            ClientRequest::Signal {
                target_connection_id,
                payload,
            } => {
                assert_eq!(target_connection_id, "c9");
                assert_eq!(payload["kind"], "ice");
                assert_eq!(payload["candidate"]["sdpMid"], "0");
            }
            _ => panic!("expected Signal variant"),
        }
    }

    #[test]
    fn rejects_unknown_client_action() {
        let invalid = r#"{"action":"drop_table"}"#;
        assert!(serde_json::from_str::<ClientRequest>(invalid).is_err());
    }

    #[test]
    fn deserializes_ws_proxy_event_and_serializes_ok_response() {
        let connect_raw = r#"{
            "requestContext": {
                "connectionId": "conn-abc",
                "routeKey": "$connect",
                "domainName": "example.execute-api.eu-central-1.amazonaws.com",
                "stage": "prod"
            }
        }"#;
        let event: WsProxyEvent = serde_json::from_str(connect_raw).expect("valid connect event");
        assert_eq!(event.request_context.connection_id, "conn-abc");
        assert_eq!(event.request_context.route_key, "$connect");
        assert!(event.body.is_none());

        let resp_json = serde_json::to_string(&WsProxyResponse::ok()).expect("serialize ok");
        assert_eq!(resp_json, r#"{"statusCode":200}"#);
    }

    #[test]
    fn deserializes_close_room_and_roundtrips_stored_guest() {
        let close: ClientRequest =
            serde_json::from_str(r#"{"action":"close_room","room_code":"K7P2","peer_id":"h1"}"#)
                .expect("valid close_room");
        assert_eq!(
            close,
            ClientRequest::CloseRoom {
                room_code: "K7P2".to_string(),
                peer_id: "h1".to_string(),
            }
        );

        let guest = StoredGuest {
            peer_id: "g1".to_string(),
            connection_id: "conn-g1".to_string(),
            name: "Giulia".to_string(),
            avatar: "avatar-2".to_string(),
        };
        let encoded = serde_json::to_string(&guest).expect("serialize stored guest");
        let decoded: StoredGuest =
            serde_json::from_str(&encoded).expect("deserialize stored guest");
        assert_eq!(decoded, guest);
    }

    #[test]
    fn serializes_all_server_event_variants() {
        let events = [
            (
                ServerEvent::RoomJoined {
                    room_code: "K7P2".to_string(),
                    host_connection_id: "h1".to_string(),
                    connection_id: "g1".to_string(),
                },
                "room_joined",
            ),
            (
                ServerEvent::HostReconnected {
                    room_code: "K7P2".to_string(),
                    host_connection_id: "h2".to_string(),
                },
                "host_reconnected",
            ),
            (
                ServerEvent::PeerJoined {
                    room_code: "K7P2".to_string(),
                    peer_id: "p2".to_string(),
                    peer_connection_id: "g1".to_string(),
                    name: "Giulia".to_string(),
                    avatar: "avatar-2".to_string(),
                },
                "peer_joined",
            ),
            (
                ServerEvent::PeerDisconnected {
                    peer_id: "p2".to_string(),
                    connection_id: "g1".to_string(),
                },
                "peer_disconnected",
            ),
            (
                ServerEvent::Signal {
                    from_connection_id: "g1".to_string(),
                    payload: serde_json::json!({"kind":"wire"}),
                },
                "signal",
            ),
            (ServerEvent::Pong, "pong"),
            (
                ServerEvent::Error {
                    message: "errore".to_string(),
                },
                "error",
            ),
        ];

        for (event, expected_type) in events {
            let value = serde_json::to_value(&event).expect("serialize variant");
            assert_eq!(value["type"], expected_type);
        }
    }
}
