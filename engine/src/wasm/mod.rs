//! Thin wasm-bindgen adapter exposing the Scala 40 engine to the browser Host.

use wasm_bindgen::prelude::*;

use crate::core::PlayerInfo;
use crate::games::scala40::{GameAction, Scala40Game};

/// Browser-callable wrapper around the authoritative `Scala40Game` engine.
#[wasm_bindgen]
pub struct WasmScala40Engine {
    game: Scala40Game,
}

#[wasm_bindgen]
impl WasmScala40Engine {
    /// Creates a new Scala 40 match from a JSON array of `PlayerInfo` objects and an RNG seed.
    #[wasm_bindgen(constructor)]
    pub fn new(players_json: &str, seed: u64) -> Result<WasmScala40Engine, JsValue> {
        let players: Vec<PlayerInfo> = serde_json::from_str(players_json).map_err(to_js_error)?;
        let game = Scala40Game::new(players, seed).map_err(to_js_error)?;
        Ok(Self { game })
    }

    /// Applies a JSON-encoded `GameAction` submitted by `player_id`.
    pub fn apply_action(&mut self, player_id: &str, action_json: &str) -> Result<(), JsValue> {
        let action: GameAction = serde_json::from_str(action_json).map_err(to_js_error)?;
        self.game
            .apply_action(player_id, action)
            .map_err(to_js_error)
    }

    /// Returns the JSON-encoded filtered `PlayerView` safe to transmit to `player_id`.
    pub fn view_for(&self, player_id: &str) -> Result<String, JsValue> {
        let view = self.game.view_for(player_id).map_err(to_js_error)?;
        serde_json::to_string(&view).map_err(to_js_error)
    }
}

/// Converts any displayable Rust error into a JavaScript string error.
fn to_js_error(err: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&err.to_string())
}
