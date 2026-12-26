//! Entrypoint for the opentabletops.com WebSocket signaling AWS Lambda.

mod error;
mod handlers;
mod protocol;
mod store;

use std::env;

use lambda_runtime::{service_fn, Error, LambdaEvent};

use crate::error::SignalingError;
use crate::handlers::{handle_event, AppState};
use crate::protocol::{WsProxyEvent, WsProxyResponse};
use crate::store::SignalingStore;

/// Initializes AWS SDK clients and runs the Lambda runtime loop.
#[tokio::main]
async fn main() -> Result<(), Error> {
    let table_name =
        env::var("TABLE_NAME").map_err(|_| SignalingError::MissingEnv("TABLE_NAME"))?;
    let allowed_origins = parse_allowed_origins(&env::var("ALLOWED_ORIGINS").unwrap_or_default());
    let aws_config = aws_config::load_from_env().await;
    let dynamo_client = aws_sdk_dynamodb::Client::new(&aws_config);
    let state = AppState {
        store: SignalingStore::new(dynamo_client, table_name),
        aws_config,
        allowed_origins,
    };

    lambda_runtime::run(service_fn(|event: LambdaEvent<WsProxyEvent>| async {
        dispatch(&state, event).await
    }))
    .await
}

/// Parses a comma-separated `ALLOWED_ORIGINS` environment string into trimmed entries.
fn parse_allowed_origins(raw: &str) -> Vec<String> {
    raw.split(',')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(str::to_string)
        .collect()
}

/// Adapts a `LambdaEvent` into our typed signaling handler.
async fn dispatch(
    state: &AppState,
    event: LambdaEvent<WsProxyEvent>,
) -> Result<WsProxyResponse, Error> {
    handle_event(state, event.payload).await.map_err(Into::into)
}
