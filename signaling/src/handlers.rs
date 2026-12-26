//! Route dispatchers for API Gateway WebSocket lifecycle and signaling commands.

use aws_config::SdkConfig;
use aws_sdk_apigatewaymanagement::primitives::Blob;
use aws_sdk_apigatewaymanagement::Client as ManagementClient;
use rand::rngs::OsRng;

use crate::error::SignalingError;
use crate::protocol::{
    can_relay_signal, generate_room_code, is_origin_allowed, is_valid_peer_id, is_valid_room_code,
    is_within_body_limit, normalize_room_code, sanitize_avatar_id, sanitize_player_name,
    ClientRequest, ServerEvent, StoredGuest, WsProxyEvent, WsProxyResponse,
};
use crate::store::SignalingStore;

const MAX_CODE_ATTEMPTS: usize = 5;
const MAX_STORED_GUESTS: usize = 6;
const MAX_CONN_ID_LEN: usize = 64;

/// Shared runtime dependencies passed to every Lambda invocation.
#[derive(Clone)]
pub struct AppState {
    pub store: SignalingStore,
    pub aws_config: SdkConfig,
    pub allowed_origins: Vec<String>,
}

/// Dispatches an incoming API Gateway WebSocket proxy event to the appropriate route handler.
pub async fn handle_event(
    state: &AppState,
    event: WsProxyEvent,
) -> Result<WsProxyResponse, SignalingError> {
    let route = event.request_context.route_key.as_str();
    match route {
        "$connect" => {
            if !is_origin_allowed(&event.headers, &state.allowed_origins) {
                return Ok(WsProxyResponse::forbidden());
            }
            Ok(WsProxyResponse::ok())
        }
        "$disconnect" => handle_disconnect(state, &event).await,
        _ => handle_message(state, &event).await,
    }
}

/// Cleans up disconnecting connections and notifies the room Host when a Guest leaves.
async fn handle_disconnect(
    state: &AppState,
    event: &WsProxyEvent,
) -> Result<WsProxyResponse, SignalingError> {
    let connection_id = &event.request_context.connection_id;
    let Some(record) = state.store.delete_connection(connection_id).await? else {
        return Ok(WsProxyResponse::ok());
    };

    if record.role != "guest" {
        return Ok(WsProxyResponse::ok());
    }

    let mut host_connection_id = record.host_connection_id.clone();
    if !record.room_code.is_empty() {
        if let Some(mut room) = state.store.get_room_host(&record.room_code).await? {
            host_connection_id = room.host_connection_id.clone();
            let before = room.guests.len();
            room.guests.retain(|g| g.connection_id != *connection_id);
            if room.guests.len() != before {
                state
                    .store
                    .put_room(
                        &record.room_code,
                        &room.host_connection_id,
                        &room.host_peer_id,
                        &room.guests,
                    )
                    .await?;
            }
        }
    }

    if !host_connection_id.is_empty() {
        let mgmt = build_management_client(state, event);
        let notice = ServerEvent::PeerDisconnected {
            peer_id: record.peer_id,
            connection_id: connection_id.clone(),
        };
        let _ = send_event(&mgmt, &host_connection_id, &notice).await;
    }
    Ok(WsProxyResponse::ok())
}

/// Parses and executes a JSON signaling command from the `$default` route.
async fn handle_message(
    state: &AppState,
    event: &WsProxyEvent,
) -> Result<WsProxyResponse, SignalingError> {
    let mgmt = build_management_client(state, event);
    let sender_id = &event.request_context.connection_id;
    let body = event.body.as_deref().unwrap_or("");
    if !is_within_body_limit(body) {
        let err = ServerEvent::Error {
            message: "Messaggio troppo grande.".to_string(),
        };
        let _ = send_event(&mgmt, sender_id, &err).await;
        return Ok(WsProxyResponse::ok());
    }

    let request: ClientRequest = match serde_json::from_str(body) {
        Ok(req) => req,
        Err(_) => {
            let err = ServerEvent::Error {
                message: "Messaggio di signaling non valido.".to_string(),
            };
            let _ = send_event(&mgmt, sender_id, &err).await;
            return Ok(WsProxyResponse::ok());
        }
    };

    match request {
        ClientRequest::CreateRoom { peer_id, room_code } => {
            handle_create_room(state, &mgmt, sender_id, &peer_id, room_code.as_deref()).await?;
        }
        ClientRequest::JoinRoom {
            room_code,
            peer_id,
            name,
            avatar,
        } => {
            handle_join_room(
                state, &mgmt, sender_id, &room_code, &peer_id, &name, &avatar,
            )
            .await?;
        }
        ClientRequest::CloseRoom { room_code, peer_id } => {
            handle_close_room(state, &room_code, &peer_id).await?;
        }
        ClientRequest::Signal {
            target_connection_id,
            payload,
        } => {
            handle_signal(state, &mgmt, sender_id, &target_connection_id, payload).await?;
        }
        ClientRequest::Ping => {
            let _ = send_event(&mgmt, sender_id, &ServerEvent::Pong).await;
        }
    }

    Ok(WsProxyResponse::ok())
}

/// Relays a signaling frame only between the Host and a Guest seated in the same room.
async fn handle_signal(
    state: &AppState,
    mgmt: &ManagementClient,
    sender_id: &str,
    target_connection_id: &str,
    payload: serde_json::Value,
) -> Result<(), SignalingError> {
    if sender_id == target_connection_id
        || target_connection_id.is_empty()
        || target_connection_id.len() > MAX_CONN_ID_LEN
    {
        return Ok(());
    }

    let (Some(sender), Some(target)) = (
        state.store.get_connection(sender_id).await?,
        state.store.get_connection(target_connection_id).await?,
    ) else {
        return Ok(());
    };

    if !can_relay_signal(
        &sender.room_code,
        &sender.role,
        &target.room_code,
        &target.role,
    ) {
        return Ok(());
    }

    let relay = ServerEvent::Signal {
        from_connection_id: sender_id.to_string(),
        payload,
    };
    if send_event(mgmt, target_connection_id, &relay)
        .await
        .is_err()
    {
        let err = ServerEvent::Error {
            message: "L'altro giocatore non è al momento raggiungibile.".to_string(),
        };
        let _ = send_event(mgmt, sender_id, &err).await;
    }
    Ok(())
}

/// Deletes a room when explicitly closed by its owning Host `peer_id`.
async fn handle_close_room(
    state: &AppState,
    raw_room_code: &str,
    peer_id: &str,
) -> Result<(), SignalingError> {
    if !is_valid_peer_id(peer_id) {
        return Ok(());
    }
    let room_code = normalize_room_code(raw_room_code);
    let Some(room) = state.store.get_room_host(&room_code).await? else {
        return Ok(());
    };
    if room.host_peer_id == peer_id {
        state.store.delete_room(&room_code).await?;
    }
    Ok(())
}

/// Creates a new room or reclaims an existing room owned by the same Host `peer_id`.
async fn handle_create_room(
    state: &AppState,
    mgmt: &ManagementClient,
    sender_id: &str,
    peer_id: &str,
    requested_code: Option<&str>,
) -> Result<(), SignalingError> {
    if !is_valid_peer_id(peer_id) {
        let err = ServerEvent::Error {
            message: "Identificativo giocatore non valido.".to_string(),
        };
        let _ = send_event(mgmt, sender_id, &err).await;
        return Ok(());
    }
    let room_code = pick_room_code(&state.store, peer_id, requested_code).await?;
    let existing = state.store.get_room_host(&room_code).await?;
    let prior_guests = match existing {
        Some(room) if room.host_peer_id == peer_id => room.guests,
        _ => Vec::new(),
    };

    state
        .store
        .put_room(&room_code, sender_id, peer_id, &prior_guests)
        .await?;
    state
        .store
        .put_connection(sender_id, &room_code, peer_id, "host", sender_id)
        .await?;

    let created = ServerEvent::RoomCreated {
        room_code: room_code.clone(),
        connection_id: sender_id.to_string(),
    };
    let _ = send_event(mgmt, sender_id, &created).await;

    if !prior_guests.is_empty() {
        sync_reconnected_host_with_guests(
            state,
            mgmt,
            &room_code,
            sender_id,
            peer_id,
            prior_guests,
        )
        .await?;
    }
    Ok(())
}

/// Re-links waiting or seated Guests to a Host who reconnected after mobile backgrounding.
async fn sync_reconnected_host_with_guests(
    state: &AppState,
    mgmt: &ManagementClient,
    room_code: &str,
    host_connection_id: &str,
    host_peer_id: &str,
    prior_guests: Vec<StoredGuest>,
) -> Result<(), SignalingError> {
    let original_len = prior_guests.len();
    let mut live_guests = Vec::with_capacity(original_len);

    for guest in prior_guests {
        if guest.connection_id == host_connection_id {
            continue;
        }
        let reconnect_notice = ServerEvent::HostReconnected {
            room_code: room_code.to_string(),
            host_connection_id: host_connection_id.to_string(),
        };
        if send_event(mgmt, &guest.connection_id, &reconnect_notice)
            .await
            .is_err()
        {
            continue;
        }
        state
            .store
            .put_connection(
                &guest.connection_id,
                room_code,
                &guest.peer_id,
                "guest",
                host_connection_id,
            )
            .await?;
        let peer_notice = ServerEvent::PeerJoined {
            room_code: room_code.to_string(),
            peer_id: guest.peer_id.clone(),
            peer_connection_id: guest.connection_id.clone(),
            name: guest.name.clone(),
            avatar: guest.avatar.clone(),
        };
        let _ = send_event(mgmt, host_connection_id, &peer_notice).await;
        live_guests.push(guest);
    }

    if live_guests.len() != original_len {
        state
            .store
            .put_room(room_code, host_connection_id, host_peer_id, &live_guests)
            .await?;
    }
    Ok(())
}

/// Joins an existing room, persists the Guest entry, and notifies the Host if reachable.
#[allow(clippy::too_many_arguments)]
async fn handle_join_room(
    state: &AppState,
    mgmt: &ManagementClient,
    sender_id: &str,
    raw_room_code: &str,
    peer_id: &str,
    name: &str,
    avatar: &str,
) -> Result<(), SignalingError> {
    if !is_valid_peer_id(peer_id) {
        let err = ServerEvent::Error {
            message: "Identificativo giocatore non valido.".to_string(),
        };
        let _ = send_event(mgmt, sender_id, &err).await;
        return Ok(());
    }
    let clean_name = sanitize_player_name(name);
    let clean_avatar = sanitize_avatar_id(avatar);
    let room_code = normalize_room_code(raw_room_code);
    let Some(room) = state.store.get_room_host(&room_code).await? else {
        let err = ServerEvent::Error {
            message: format!("Stanza {room_code} non trovata o scaduta."),
        };
        let _ = send_event(mgmt, sender_id, &err).await;
        return Ok(());
    };

    let mut guests = room.guests;
    guests.retain(|g| g.peer_id != peer_id);
    if guests.len() < MAX_STORED_GUESTS {
        guests.push(StoredGuest {
            peer_id: peer_id.to_string(),
            connection_id: sender_id.to_string(),
            name: clean_name.clone(),
            avatar: clean_avatar.clone(),
        });
    }

    state
        .store
        .put_room(
            &room_code,
            &room.host_connection_id,
            &room.host_peer_id,
            &guests,
        )
        .await?;
    state
        .store
        .put_connection(
            sender_id,
            &room_code,
            peer_id,
            "guest",
            &room.host_connection_id,
        )
        .await?;

    let joined = ServerEvent::RoomJoined {
        room_code: room_code.clone(),
        host_connection_id: room.host_connection_id.clone(),
        connection_id: sender_id.to_string(),
    };
    let _ = send_event(mgmt, sender_id, &joined).await;

    let peer_notice = ServerEvent::PeerJoined {
        room_code,
        peer_id: peer_id.to_string(),
        peer_connection_id: sender_id.to_string(),
        name: clean_name,
        avatar: clean_avatar,
    };
    // Best-effort: if the Host is temporarily backgrounded on mobile, sync happens on reconnect.
    let _ = send_event(mgmt, &room.host_connection_id, &peer_notice).await;
    Ok(())
}

/// Reuses a requested room code when unoccupied or owned by `peer_id`, else generates a fresh code.
async fn pick_room_code(
    store: &SignalingStore,
    peer_id: &str,
    requested_code: Option<&str>,
) -> Result<String, SignalingError> {
    if let Some(raw) = requested_code {
        let candidate = normalize_room_code(raw);
        if is_valid_room_code(&candidate) {
            let existing = store.get_room_host(&candidate).await?;
            let can_reuse = match existing {
                None => true,
                Some(room) => room.host_peer_id == peer_id,
            };
            if can_reuse {
                return Ok(candidate);
            }
        }
    }

    for _ in 0..MAX_CODE_ATTEMPTS {
        let candidate = generate_room_code(&mut OsRng);
        if store.get_room_host(&candidate).await?.is_none() {
            return Ok(candidate);
        }
    }
    Ok(generate_room_code(&mut OsRng))
}

/// Constructs an API Gateway Management API client scoped to the invoking stage endpoint.
fn build_management_client(state: &AppState, event: &WsProxyEvent) -> ManagementClient {
    let endpoint = format!(
        "https://{}/{}",
        event.request_context.domain_name, event.request_context.stage
    );
    let config = aws_sdk_apigatewaymanagement::config::Builder::from(&state.aws_config)
        .endpoint_url(endpoint)
        .build();
    ManagementClient::from_conf(config)
}

/// Serializes and sends a `ServerEvent` payload to a single WebSocket connection.
async fn send_event(
    mgmt: &ManagementClient,
    connection_id: &str,
    event: &ServerEvent,
) -> Result<(), SignalingError> {
    let bytes = serde_json::to_vec(event)?;
    mgmt.post_to_connection()
        .connection_id(connection_id)
        .data(Blob::new(bytes))
        .send()
        .await
        .map_err(|err| SignalingError::PostToConnection(err.to_string()))?;
    Ok(())
}
