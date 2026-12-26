//! Explicit error types for the WebSocket signaling Lambda.

use thiserror::Error;

/// Domain and infrastructure errors returned by the signaling handler.
#[derive(Debug, Error)]
pub enum SignalingError {
    #[error("Variabile d'ambiente mancante: {0}")]
    MissingEnv(&'static str),

    #[error("Errore DynamoDB: {0}")]
    DynamoDb(String),

    #[error("Errore serializzazione JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Errore invio messaggio WebSocket: {0}")]
    PostToConnection(String),
}
