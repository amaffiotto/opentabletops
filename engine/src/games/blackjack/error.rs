//! Explicit error types returned by the pure Rust multiplayer Blackjack engine.

use thiserror::Error;

/// Errors produced when a Blackjack action or configuration is invalid.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum BlackjackError {
    #[error("Servono da 1 a 3 giocatori per il Blackjack")]
    InvalidPlayerCount,

    #[error("ID giocatore duplicato")]
    DuplicatePlayerId,

    #[error("Giocatore sconosciuto: {0}")]
    UnknownPlayer(String),

    #[error("Non è il turno di questo giocatore")]
    NotPlayersTurn,

    #[error("Impostazioni Blackjack non valide")]
    InvalidSettings,

    #[error("Hai già piazzato la puntata per questa mano")]
    AlreadyBet,

    #[error("Puntata non valida")]
    InvalidBet,

    #[error("Saldo fiches insufficiente")]
    InsufficientBalance,

    #[error("Azione non valida nella fase corrente")]
    InvalidPhase,

    #[error("Non puoi raddoppiare in questa situazione")]
    CannotDouble,

    #[error("Non puoi dividere (split) questa mano")]
    CannotSplit,

    #[error("Assicurazione non disponibile")]
    InsuranceUnavailable,

    #[error("Il sabot di carte è esaurito")]
    DeckEmpty,
}
