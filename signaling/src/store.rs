//! DynamoDB persistence layer for ephemeral rooms and WebSocket connections.

use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use aws_sdk_dynamodb::types::AttributeValue;
use aws_sdk_dynamodb::Client;

use crate::error::SignalingError;
use crate::protocol::StoredGuest;

const ITEM_TTL_SECONDS: u64 = 7200;

/// Metadata associated with an active WebSocket connection.
#[derive(Debug, Clone)]
pub struct ConnectionRecord {
    pub room_code: String,
    pub peer_id: String,
    pub role: String,
    pub host_connection_id: String,
}

/// Host and seated Guest metadata stored for an active signaling room.
#[derive(Debug, Clone)]
pub struct RoomRecord {
    pub host_connection_id: String,
    pub host_peer_id: String,
    pub guests: Vec<StoredGuest>,
}

/// DynamoDB repository storing room and connection items with a 2-hour TTL.
#[derive(Clone)]
pub struct SignalingStore {
    client: Client,
    table_name: String,
}

impl SignalingStore {
    /// Creates a new store backed by the given DynamoDB client and table name.
    pub fn new(client: Client, table_name: String) -> Self {
        Self { client, table_name }
    }

    /// Saves or refreshes the host entry and seated guest list for `room_code`.
    pub async fn put_room(
        &self,
        room_code: &str,
        host_connection_id: &str,
        host_peer_id: &str,
        guests: &[StoredGuest],
    ) -> Result<(), SignalingError> {
        let ttl = expiry_timestamp();
        let guests_json = serde_json::to_string(guests)?;
        self.client
            .put_item()
            .table_name(&self.table_name)
            .item("pk", AttributeValue::S(room_pk(room_code)))
            .item(
                "host_connection_id",
                AttributeValue::S(host_connection_id.to_string()),
            )
            .item("host_peer_id", AttributeValue::S(host_peer_id.to_string()))
            .item("guests_json", AttributeValue::S(guests_json))
            .item("ttl", AttributeValue::N(ttl.to_string()))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;
        Ok(())
    }

    /// Looks up the active host and guest list for `room_code`, returning `None` if not found.
    pub async fn get_room_host(
        &self,
        room_code: &str,
    ) -> Result<Option<RoomRecord>, SignalingError> {
        let output = self
            .client
            .get_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(room_pk(room_code)))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;

        let Some(item) = output.item else {
            return Ok(None);
        };
        let Some(host_connection_id) = read_string_attr(&item, "host_connection_id") else {
            return Ok(None);
        };
        let host_peer_id = read_string_attr(&item, "host_peer_id").unwrap_or_default();
        let guests = read_string_attr(&item, "guests_json")
            .and_then(|raw| serde_json::from_str::<Vec<StoredGuest>>(&raw).ok())
            .unwrap_or_default();

        Ok(Some(RoomRecord {
            host_connection_id,
            host_peer_id,
            guests,
        }))
    }

    /// Deletes a room item explicitly when its Host closes the room.
    pub async fn delete_room(&self, room_code: &str) -> Result<(), SignalingError> {
        self.client
            .delete_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(room_pk(room_code)))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;
        Ok(())
    }

    /// Saves metadata for an active WebSocket connection.
    pub async fn put_connection(
        &self,
        connection_id: &str,
        room_code: &str,
        peer_id: &str,
        role: &str,
        host_connection_id: &str,
    ) -> Result<(), SignalingError> {
        let ttl = expiry_timestamp();
        self.client
            .put_item()
            .table_name(&self.table_name)
            .item("pk", AttributeValue::S(conn_pk(connection_id)))
            .item("room_code", AttributeValue::S(room_code.to_string()))
            .item("peer_id", AttributeValue::S(peer_id.to_string()))
            .item("role", AttributeValue::S(role.to_string()))
            .item(
                "host_connection_id",
                AttributeValue::S(host_connection_id.to_string()),
            )
            .item("ttl", AttributeValue::N(ttl.to_string()))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;
        Ok(())
    }

    /// Looks up metadata for an active WebSocket connection without deleting it.
    pub async fn get_connection(
        &self,
        connection_id: &str,
    ) -> Result<Option<ConnectionRecord>, SignalingError> {
        let output = self
            .client
            .get_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(conn_pk(connection_id)))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;

        Ok(output.item.as_ref().map(parse_connection_record))
    }

    /// Fetches and deletes the stored metadata for a disconnecting connection.
    pub async fn delete_connection(
        &self,
        connection_id: &str,
    ) -> Result<Option<ConnectionRecord>, SignalingError> {
        let key = conn_pk(connection_id);
        let output = self
            .client
            .get_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(key.clone()))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;

        self.client
            .delete_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(key))
            .send()
            .await
            .map_err(|err| SignalingError::DynamoDb(err.to_string()))?;

        Ok(output.item.as_ref().map(parse_connection_record))
    }
}

/// Converts a raw DynamoDB connection item map into a typed `ConnectionRecord`.
fn parse_connection_record(item: &HashMap<String, AttributeValue>) -> ConnectionRecord {
    ConnectionRecord {
        room_code: read_string_attr(item, "room_code").unwrap_or_default(),
        peer_id: read_string_attr(item, "peer_id").unwrap_or_default(),
        role: read_string_attr(item, "role").unwrap_or_default(),
        host_connection_id: read_string_attr(item, "host_connection_id").unwrap_or_default(),
    }
}

/// Formats the partition key for a room item.
fn room_pk(room_code: &str) -> String {
    format!("ROOM#{room_code}")
}

/// Formats the partition key for a connection item.
fn conn_pk(connection_id: &str) -> String {
    format!("CONN#{connection_id}")
}

/// Computes the Unix epoch expiration timestamp two hours from now.
fn expiry_timestamp() -> u64 {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    now.saturating_add(ITEM_TTL_SECONDS)
}

/// Extracts a string attribute from a DynamoDB item map if present.
fn read_string_attr(item: &HashMap<String, AttributeValue>, key: &str) -> Option<String> {
    item.get(key).and_then(|val| val.as_s().ok()).cloned()
}
