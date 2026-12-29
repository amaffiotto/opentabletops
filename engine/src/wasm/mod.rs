//! Thin wasm-bindgen adapters exposing the Scala 40 and Blackjack engines to the browser.

use wasm_bindgen::prelude::*;

use crate::core::PlayerInfo;
use crate::games::blackjack::{BlackjackAction, BlackjackGame, BlackjackSettings};
use crate::games::scala40::{GameAction, MatchSettings, Scala40Game};

/// Browser-callable wrapper around the authoritative `Scala40Game` engine.
#[wasm_bindgen]
pub struct WasmScala40Engine {
    game: Scala40Game,
}

#[wasm_bindgen]
impl WasmScala40Engine {
    /// Creates a new Scala 40 match from JSON players, an RNG seed, and optional `MatchSettings`.
    #[wasm_bindgen(constructor)]
    pub fn new(
        players_json: &str,
        seed: u64,
        settings_json: Option<String>,
    ) -> Result<WasmScala40Engine, JsValue> {
        let players: Vec<PlayerInfo> = serde_json::from_str(players_json).map_err(to_js_error)?;
        let settings: MatchSettings = match settings_json {
            Some(raw) if !raw.trim().is_empty() => {
                serde_json::from_str(&raw).map_err(to_js_error)?
            }
            _ => MatchSettings::default(),
        };
        let game = Scala40Game::new_with_settings(players, seed, settings).map_err(to_js_error)?;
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

/// Browser-callable wrapper around the multiplayer `BlackjackGame` engine.
#[wasm_bindgen]
pub struct WasmBlackjackEngine {
    game: BlackjackGame,
}

#[wasm_bindgen]
impl WasmBlackjackEngine {
    /// Creates a new 1–3 player Blackjack table from JSON players, seed, and optional settings.
    #[wasm_bindgen(constructor)]
    pub fn new(
        players_json: &str,
        seed: u64,
        settings_json: Option<String>,
    ) -> Result<WasmBlackjackEngine, JsValue> {
        let players: Vec<PlayerInfo> = serde_json::from_str(players_json).map_err(to_js_error)?;
        let settings: BlackjackSettings = match settings_json {
            Some(raw) if !raw.trim().is_empty() => {
                serde_json::from_str(&raw).map_err(to_js_error)?
            }
            _ => BlackjackSettings::default(),
        };
        let game = BlackjackGame::new(players, seed, settings).map_err(to_js_error)?;
        Ok(Self { game })
    }

    /// Applies a JSON-encoded `BlackjackAction` submitted by `player_id`.
    pub fn apply_action(&mut self, player_id: &str, action_json: &str) -> Result<(), JsValue> {
        let action: BlackjackAction = serde_json::from_str(action_json).map_err(to_js_error)?;
        self.game
            .apply_action(player_id, action)
            .map_err(to_js_error)
    }

    /// Returns the JSON-encoded client-safe `BlackjackView` for `player_id`.
    pub fn view_for(&self, player_id: &str) -> Result<String, JsValue> {
        let view = self.game.view_for(player_id).map_err(to_js_error)?;
        serde_json::to_string(&view).map_err(to_js_error)
    }
}

/// Converts any displayable Rust error into a JavaScript string error.
fn to_js_error(err: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&err.to_string())
}
