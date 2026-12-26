//! Explicit error types for Scala 40 rule enforcement.

use thiserror::Error;

/// All domain errors that can occur during a Scala 40 game.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum Scala40Error {
    #[error("Scala 40 richiede tra 2 e 6 giocatori, ricevuti {0}")]
    InvalidPlayerCount(usize),

    #[error("ID giocatore duplicato: {0}")]
    DuplicatePlayerId(String),

    #[error("Giocatore sconosciuto: {0}")]
    UnknownPlayer(String),

    #[error("Non è il turno di questo giocatore")]
    NotPlayersTurn,

    #[error("Azione non valida nella fase corrente")]
    InvalidPhase,

    #[error("La carta {0} non è presente nella mano del giocatore")]
    CardNotInHand(u16),

    #[error("Carta duplicata {0} nella stessa azione")]
    DuplicateCardInAction(u16),

    #[error("Nessuna carta disponibile nel tallone")]
    DeckEmpty,

    #[error("Non ci sono carte negli scarti")]
    DiscardPileEmpty,

    #[error("Non puoi pescare dagli scarti prima di aver aperto")]
    CannotDrawDiscardBeforeOpening,

    #[error("Hai già effettuato l'apertura")]
    AlreadyOpened,

    #[error("Devi prima aprire con almeno 40 punti")]
    MustOpenFirst,

    #[error("Apertura non valida: servono almeno 40 punti, totalizzati {0}")]
    OpeningBelowThreshold(u32),

    #[error("Combinazione non valida secondo le regole della Scala 40")]
    InvalidMeld,

    #[error("Devi conservare almeno una carta in mano per lo scarto finale")]
    MustKeepCardToDiscard,

    #[error("Combinazione sul tavolo {0} non trovata")]
    MeldNotFound(u32),

    #[error("Impossibile attaccare la carta alla combinazione scelta")]
    CannotAttachCard,

    #[error("Impossibile sostituire il Jolly con la carta indicata")]
    CannotReplaceJoker,

    #[error("Devi prima giocare il Jolly raccolto dal tavolo prima di scartare")]
    MustUseRecoveredJoker,

    #[error("La partita non è ancora terminata")]
    GameNotFinished,
}
