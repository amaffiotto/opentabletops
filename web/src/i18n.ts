import { computed, ref } from 'vue';

export type Locale = 'it' | 'en';

const LOCALE_STORAGE_KEY = 'opentabletop_locale';

/** Detects the preferred initial locale from storage or browser settings. */
function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') {
    return 'it';
  }
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'it' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
  const navLang = typeof navigator !== 'undefined' ? navigator.language?.toLowerCase() ?? '' : '';
  return navLang.startsWith('en') ? 'en' : 'it';
}

const currentLocale = ref<Locale>(detectInitialLocale());

/** Applies the active locale to the HTML document root element. */
function syncDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

syncDocumentLang(currentLocale.value);

/** Sets the active UI language and persists it in localStorage. */
export function setLocale(locale: Locale): void {
  currentLocale.value = locale;
  syncDocumentLang(locale);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors.
    }
  }
}

/** Toggles between Italian (`it`) and English (`en`). */
export function toggleLocale(): Locale {
  const next: Locale = currentLocale.value === 'it' ? 'en' : 'it';
  setLocale(next);
  return next;
}

const IT_MESSAGES = {
  rail: {
    soon: 'Presto',
    room: 'Stanza',
    directP2p: 'Connessione diretta',
    connected: 'Connesso',
    copyLink: 'Copia link',
    copied: 'Copiato',
    soundOn: 'Audio attivo',
    soundOff: 'Audio spento',
    enableSound: 'Attiva suoni',
    disableSound: 'Disattiva suoni',
    rules: 'Regole',
    leaveTable: 'Esci dal tavolo',
    chat: 'Chat',
    switchLangTitle: 'Switch to English',
  },
  lobby: {
    tabCreate: 'Crea stanza',
    tabJoin: 'Entra con codice',
    roomCodeLabel: 'Codice stanza (4 caratteri)',
    invitedTitle: 'Sei stato invitato al tavolo',
    homeTitle: 'Scala 40 con gli amici',
    invitedPrefix: 'Scegli nome e avatar per entrare nella stanza',
    homeSubtitle: 'Crea una stanza e manda il link agli altri giocatori.',
    yourName: 'Il tuo nome',
    namePlaceholder: 'Scrivi il tuo nome',
    offlineNotice: 'Server di connessione non configurato in questa build.',
    connecting: 'Connessione in corso…',
    joinRoom: 'Entra nella stanza',
    createRoom: 'Crea stanza',
    orCreateNew: 'Oppure crea una nuova stanza',
    haveCode: 'Hai già un codice stanza?',
    codePlaceholder: 'Es. K7P2',
    joinShort: 'Entra',
    changeAvatar: 'Cambia immagine profilo',
    mascotAlt: 'Logo OpenTableTops',
  },
  howToPlay: {
    heading: 'Come si gioca',
    stepsAria: 'Passaggi del gioco',
    stepLabel: (n: number, title: string) => `Passo ${n}: ${title}`,
    shareLink: 'Condividi il link',
    host: 'Host',
    guest: 'Ospite',
    ready: 'Pronti a giocare',
    openingBadge: 'Apertura: 46 punti',
    finishBadge: 'Ultima carta scartata: vittoria',
    fullRules: 'Regole complete',
    prevStep: 'Passaggio precedente',
    nextStep: 'Passaggio successivo',
  },
  waiting: {
    players: (count: number, max: number) => `Giocatori (${count}/${max})`,
    close: 'Chiudi',
    changeAvatar: 'Cambia avatar',
    you: '(tu)',
    organizer: 'Organizzatore',
    directP2p: 'Connessione diretta',
    connected: 'Connesso',
    hostBadge: 'Host',
    openSeat: 'Posto libero',
    inviteHeading: 'Invita gli altri giocatori',
    inviteSubtitle: 'Manda questo link su WhatsApp o Discord per entrare nella stanza.',
    roomCode: 'Codice stanza',
    shareLink: 'Condividi link',
    copy: 'Copia',
    copied: 'Copiato',
    copyInvite: 'Copia link d’invito',
    shareText: (code: string) => `Entra nella stanza ${code} di Scala 40:`,
    tipOpen: 'Apertura minima a 40 punti.',
    tipWin: 'Vince chi scarta l’ultima carta.',
    tipDeck: '2 mazzi francesi con 4 Jolly.',
    settingsHeading: 'Impostazioni partita',
    scoringToggle: 'Usa punteggio Scala 40',
    scoringHelp: '2–10 valore facciale, Fig. 10, A 11, Jolly 25.',
    limitLabel: 'Limite punti',
    limitNone: 'Nessuno',
    limitPts: (pts: number) => `${pts} pt`,
    scoringOffBadge: 'Punteggio disattivo',
    scoringOnBadge: (limit: number | null) =>
      limit ? `Punteggio attivo (${limit} pt)` : 'Punteggio attivo',
    startMatch: 'Inizia partita',
    needTwoPlayers: 'In attesa di almeno 2 giocatori per iniziare.',
    waitingHost: 'In attesa che l’host avvii la partita…',
    leaveRoom: 'Esci dalla stanza',
  },
  game: {
    jokerLabel: 'Jolly',
    actionBlocked: 'Azione non consentita',
    hostClosedHint: 'Torna alla home per creare una nuova stanza.',
    winnerTitle: (name: string) => `Vittoria di ${name}`,
    winnerHint: 'Premi «Gioca ancora» per la prossima mano.',
    turnOf: (name: string) => `Turno di ${name}`,
    waitHint: 'Attendi che completi la mossa.',
    yourTurnTitle: 'Tocca a te: pesca una carta',
    yourTurnBanner: 'È il tuo turno!',
    drawBannerSub: 'Pesca una carta',
    youDrew: 'Hai pescato',
    drawDeckOrDiscard: 'Tocca il mazzo o gli scarti.',
    drawDeckOnly: 'Tocca il mazzo.',
    jokerTurnTitle: 'Gioca il Jolly raccolto',
    jokerTurnHint: 'Inseriscilo sul tavolo prima di scartare.',
    playTurnTitle: 'Tocca a te: cala o scarta',
    playOpenedHint: 'Cala, attacca o scegli 1 carta e scarta.',
    playUnopenedHint: 'Apri con 40+ o scegli 1 carta e scarta.',
    rejectRoundOver: 'La mano è terminata: premi «Gioca ancora».',
    rejectNotYourTurn: 'Non è il tuo turno.',
    rejectAlreadyDrew: 'Hai già pescato in questo turno: cala o scarta.',
    rejectDiscardLocked: 'Puoi pescare dagli scarti solo dopo aver aperto a 40 punti.',
    rejectDiscardEmpty: 'Non ci sono carte negli scarti.',
    deckBlocked: 'Non puoi pescare ora',
    drawFromDeck: 'Pesca dal mazzo',
    deck: 'Mazzo',
    discardBlocked: 'Scarti bloccati',
    drawFromDiscard: 'Pesca dagli scarti',
    discardCount: (n: number) => `Scarti (${n})`,
    empty: 'Vuoto',
    attachHint: 'Tocca una serie illuminata di verde per accodare la carta.',
    swapJokerHint: 'Tocca il badge dorato per raccogliere il Jolly.',
    attachBadge: '+ Accoda qui',
    swapJokerBadge: '⇄ Prendi Jolly',
    mustUseJokerBanner:
      'Usa il Jolly raccolto dal tavolo in una combinazione o attaccalo prima di scartare.',
    openingLabel: 'Apertura:',
    clear: 'Annulla',
    sortBy: 'Ordina per:',
    sortSuit: 'Seme',
    sortRank: 'Valore',
    sortSuitAria: 'Ordina le carte per seme',
    sortRankAria: 'Ordina le carte per valore',
    moveLeftAria: 'Sposta carta a sinistra',
    moveRightAria: 'Sposta carta a destra',
    addGroup: '+ Gruppo',
    open40: 'Apri 40+',
    meld: 'Cala',
    discard: 'Scarta',
    newCard: 'Nuova',
    pts: 'pt',
    validSet: 'Tris valido',
    validRun: 'Scala valida',
    invalidMeld: 'Combinazione non valida',
    selectedValue: (pts: number, jokers: number) =>
      jokers > 0
        ? `Valore selezionato: ${pts} pt + ${jokers} Jolly`
        : `Valore selezionato: ${pts} pt`,
    openingProgress: (total: number) => `Apertura: ${total} / 40 pt`,
    playerFallback: 'Giocatore',
  },
  strip: {
    you: '(tu)',
    opened: 'Aperto',
    eliminated: 'Eliminato',
    away: 'Assente',
    offline: 'Disconnesso',
    online: 'In partita',
    points: (pts: number, limit: number | null) => (limit ? `${pts}/${limit} pt` : `${pts} pt`),
    winLoss: (w: number, l: number) => `${w}V ${l}S`,
    winStreak: (n: number) => `${n} di fila`,
    lossStreak: (n: number) => `${n} perse`,
    cardCount: (n: number) => `${n} ${n === 1 ? 'carta' : 'carte'}`,
  },
  chat: {
    title: 'Chat',
    close: 'Chiudi chat',
    empty: 'Nessun messaggio ancora. Saluta il tavolo!',
    placeholder: 'Scrivi un messaggio…',
    send: 'Invia',
    quickChips: ['GG', 'Bella!', '👋', '😅'] as string[],
  },
  roundOver: {
    youWon: 'Hai vinto la mano!',
    otherWon: (name: string) => `Ha vinto ${name}`,
    matchYouWon: 'Hai vinto la partita!',
    matchOtherWon: (name: string) => `${name} ha vinto la partita`,
    forfeited: (name: string) => `${name} ha abbandonato la mano.`,
    you: '(tu)',
    score: (w: number, l: number) => `${w}V - ${l}S`,
    roundPoints: (pts: number) => (pts === 0 ? '0 pt' : `+${pts} pt`),
    totalPoints: (pts: number, limit: number | null) =>
      limit ? `${pts} / ${limit} pt` : `${pts} pt`,
    eliminatedBadge: 'Eliminato',
    playAgain: 'Gioca ancora',
    requestRematch: 'Chiedi rivincita',
    acceptRematch: 'Accetta rivincita',
    declineRematch: 'Rifiuta',
    cancelRematch: 'Annulla',
    rematchIncoming: (name: string) => `${name} vuole giocare ancora!`,
    rematchWaiting: (accepted: number, total: number) =>
      `In attesa di risposta… (${accepted}/${total})`,
    rematchDeclined: (name: string) => `${name} ha rifiutato la rivincita.`,
    voteAccepted: 'Pronto ✓',
    voteDeclined: 'Rifiutato ✕',
    votePending: 'In attesa…',
    goHome: 'Torna alla home',
    streakLabel: (streak: number): string => {
      if (streak >= 2) {
        return `${streak} vittorie di fila`;
      }
      if (streak === 1) {
        return '1 vittoria di fila';
      }
      if (streak <= -2) {
        return `${Math.abs(streak)} sconfitte di fila`;
      }
      if (streak === -1) {
        return '1 sconfitta';
      }
      return '—';
    },
  },
  leaveModal: {
    title: 'Uscire dalla partita?',
    body: 'Se esci mentre la mano è in corso perderai automaticamente e la vittoria verrà assegnata all’altro giocatore.',
    keepPlaying: 'Continua a giocare',
    forfeitStay: 'Arrenditi e resta nella stanza',
    forfeitLeave: 'Esci alla home (sconfitta)',
  },
  rulesModal: {
    title: 'Regole della Scala 40',
    p1: 'Si gioca con 2 mazzi francesi e 4 Jolly (108 carte). Ogni giocatore riceve 13 carte; chi scarta l’ultima carta vince il round.',
    openingLabel: 'Apertura:',
    p2: 'per calare la prima volta devi totalizzare almeno 40 punti con uno o più gruppi validi (tris/poker di semi diversi o scale dello stesso seme).',
    valuesLabel: 'Valori:',
    p3: 'le figure valgono 10, l’Asso vale 11 nei tris e in Q-K-A oppure 1 in A-2-3. Il Jolly assume il valore della carta che sostituisce.',
    afterLabel: 'Dopo l’apertura:',
    p4: 'puoi pescare dagli scarti, attaccare carte alle combinazioni sul tavolo e recuperare un Jolly sostituendolo con la carta esatta (da rigiocare nello stesso turno).',
    close: 'Chiudi',
  },
  footer: {
    madeByPrefix: 'Made by ',
    madeBySuffix: ' with ❤️',
    artworkBy: 'Artwork by Nina',
    reportBug: 'Segnala un bug',
    github: 'GitHub',
    bugSubject: '[Bug] opentabletops.com',
    bugBody: (context: string) =>
      `Ciao Andrea,\n\nho trovato un problema su opentabletops.com:\n- Cosa stavo facendo:\n- Cosa è successo:\n\n---\nContesto tecnico: ${context}\n`,
  },
  legal: {
    privacyLink: 'Privacy',
    termsLink: 'Termini',
    privacyTab: 'Privacy & Cookie',
    termsTab: 'Termini e Condizioni',
    updatedAt: 'Ultimo aggiornamento: Dicembre 2026',
    privacySections: [
      {
        heading: '1. Titolare del trattamento',
        body: 'Andrea Maffiotto — contatto privacy e segnalazioni: info@amaffiotto.dev.',
      },
      {
        heading: '2. Nessun cookie di tracciamento o banner',
        body: 'opentabletops.com non utilizza cookie di profilazione, analytics di terze parti o pubblicità. Per questo, secondo le Linee guida del Garante Privacy italiano (10 giugno 2021), non è necessario alcun banner di consenso ai cookie.',
      },
      {
        heading: '3. Archiviazione locale tecnica (localStorage / sessionStorage)',
        body: 'Salviamo esclusivamente nel tuo browser: nome visualizzato, avatar scelto, lingua (IT/EN), stato muto audio e dati temporanei della stanza (scadenza 2 ore) per consentire la riconnessione in caso di refresh o cambio app su mobile.',
      },
      {
        heading: '4. Dati tecnici di rete, font e chat P2P',
        body: 'I font sono ospitati localmente sul sito (nessuna chiamata a Google Fonts). Per collegare i giocatori transitano temporaneamente gli indirizzi IP su infrastruttura AWS (CloudFront, API Gateway WebSocket, Lambda, DynamoDB in eu-central-1 con TTL 2 ore e log tecnici CloudWatch per 7 giorni) e sui server STUN pubblici (Google/Cloudflare) necessari a stabilire la connessione WebRTC P2P. I messaggi di chat restano effimeri in memoria durante la partita e non vengono salvati su alcun database.',
      },
      {
        heading: '5. Diritti GDPR (Artt. 15–22)',
        body: 'Puoi richiedere informazioni, rettifica o cancellazione di eventuali dati di contatto inviando un’email a info@amaffiotto.dev. Non creiamo account né profili utente.',
      },
    ],
    termsSections: [
      {
        heading: '1. Servizio gratuito e ricreativo',
        body: 'opentabletops.com è un progetto gratuito e open source per giocare a carte classiche tra amici. Non prevede denaro reale, scommesse, acquisti né premi e non costituisce gioco d’azzardo.',
      },
      {
        heading: '2. Stanze private e condotta in chat',
        body: 'Le stanze sono accessibili solo tramite link d’invito. È vietato inviare contenuti illegali, offensivi o molestie in chat. Per segnalare abusi o problemi tecnici scrivi a info@amaffiotto.dev.',
      },
      {
        heading: '3. Disponibilità e assenza di garanzie',
        body: 'Il servizio è fornito “così com’è” senza garanzie di continuità assoluta; eventuali aggiornamenti o interruzioni possono avvenire senza preavviso.',
      },
      {
        heading: '4. Licenze e crediti',
        body: 'Il codice sorgente è rilasciato sotto licenza GNU AGPL-3.0. Mascotte granchio realizzata da Nina (@ninaconlaennee). Mazzo di carte vettoriali francesi basato su SVG-cards di David Bellot e Huub de Beer (licenza LGPL-2.1).',
      },
    ],
  },
};

type Messages = typeof IT_MESSAGES;

const EN_MESSAGES: Messages = {
  rail: {
    soon: 'Soon',
    room: 'Room',
    directP2p: 'Direct P2P',
    connected: 'Connected',
    copyLink: 'Copy link',
    copied: 'Copied',
    soundOn: 'Sound on',
    soundOff: 'Sound muted',
    enableSound: 'Enable sound',
    disableSound: 'Mute sound',
    rules: 'Rules',
    leaveTable: 'Leave table',
    chat: 'Chat',
    switchLangTitle: 'Passa all’italiano',
  },
  lobby: {
    tabCreate: 'Create room',
    tabJoin: 'Join with code',
    roomCodeLabel: 'Room code (4 characters)',
    invitedTitle: 'You were invited to a table',
    homeTitle: 'Scala 40 with friends',
    invitedPrefix: 'Pick your name and avatar to join room',
    homeSubtitle: 'Create a room and send the link to your friends.',
    yourName: 'Your name',
    namePlaceholder: 'Enter your name',
    offlineNotice: 'Signaling server is not configured in this build.',
    connecting: 'Connecting…',
    joinRoom: 'Join room',
    createRoom: 'Create room',
    orCreateNew: 'Or create a new room',
    haveCode: 'Have a room code?',
    codePlaceholder: 'E.g. K7P2',
    joinShort: 'Join',
    changeAvatar: 'Change avatar',
    mascotAlt: 'OpenTableTops logo',
  },
  howToPlay: {
    heading: 'How to play',
    stepsAria: 'Game steps',
    stepLabel: (n: number, title: string) => `Step ${n}: ${title}`,
    shareLink: 'Share link',
    host: 'Host',
    guest: 'Guest',
    ready: 'Ready to play',
    openingBadge: 'Opening: 46 pts',
    finishBadge: 'Discard last card: win',
    fullRules: 'Full rules',
    prevStep: 'Previous step',
    nextStep: 'Next step',
  },
  waiting: {
    players: (count: number, max: number) => `Players (${count}/${max})`,
    close: 'Close',
    changeAvatar: 'Change avatar',
    you: '(you)',
    organizer: 'Host',
    directP2p: 'Direct P2P',
    connected: 'Connected',
    hostBadge: 'Host',
    openSeat: 'Open seat',
    inviteHeading: 'Invite other players',
    inviteSubtitle: 'Send this link on WhatsApp or Discord to join the room.',
    roomCode: 'Room code',
    shareLink: 'Share link',
    copy: 'Copy',
    copied: 'Copied',
    copyInvite: 'Copy invite link',
    shareText: (code: string) => `Join my Scala 40 room ${code}:`,
    tipOpen: 'Minimum 40-point opening.',
    tipWin: 'Discard your last card to win.',
    tipDeck: '2 French decks with 4 Jokers.',
    settingsHeading: 'Match settings',
    scoringToggle: 'Enable Scala 40 scoring',
    scoringHelp: '2–10 face value, Face 10, A 11, Joker 25.',
    limitLabel: 'Point limit',
    limitNone: 'None',
    limitPts: (pts: number) => `${pts} pts`,
    scoringOffBadge: 'Scoring off',
    scoringOnBadge: (limit: number | null) =>
      limit ? `Scoring on (${limit} pts)` : 'Scoring on',
    startMatch: 'Start match',
    needTwoPlayers: 'Waiting for at least 2 players to start.',
    waitingHost: 'Waiting for the host to start the match…',
    leaveRoom: 'Leave room',
  },
  game: {
    jokerLabel: 'Joker',
    actionBlocked: 'Action not allowed',
    hostClosedHint: 'Return home to create a new room.',
    winnerTitle: (name: string) => `${name} wins`,
    winnerHint: 'Press «Play again» for the next hand.',
    turnOf: (name: string) => `${name}’s turn`,
    waitHint: 'Wait for them to finish their move.',
    yourTurnTitle: 'Your turn: draw a card',
    yourTurnBanner: 'Your turn!',
    drawBannerSub: 'Draw a card',
    youDrew: 'You drew',
    drawDeckOrDiscard: 'Tap the deck or discard pile.',
    drawDeckOnly: 'Tap the deck.',
    jokerTurnTitle: 'Play the recovered Joker',
    jokerTurnHint: 'Place it on the table before discarding.',
    playTurnTitle: 'Your turn: meld or discard',
    playOpenedHint: 'Meld, attach, or select 1 card to discard.',
    playUnopenedHint: 'Open with 40+ or select 1 card to discard.',
    rejectRoundOver: 'This hand is over: press «Play again».',
    rejectNotYourTurn: 'It is not your turn.',
    rejectAlreadyDrew: 'You already drew this turn: meld or discard.',
    rejectDiscardLocked: 'You can only draw from discards after opening with 40 points.',
    rejectDiscardEmpty: 'The discard pile is empty.',
    deckBlocked: 'Cannot draw now',
    drawFromDeck: 'Draw from deck',
    deck: 'Deck',
    discardBlocked: 'Discards locked',
    drawFromDiscard: 'Draw discard',
    discardCount: (n: number) => `Discard (${n})`,
    empty: 'Empty',
    attachHint: 'Tap a green-glowing meld to attach your card.',
    swapJokerHint: 'Tap the gold badge to recover the Joker.',
    attachBadge: '+ Attach here',
    swapJokerBadge: '⇄ Swap Joker',
    mustUseJokerBanner:
      'Use the Joker recovered from the table in a meld or attach it before discarding.',
    openingLabel: 'Opening:',
    clear: 'Clear',
    sortBy: 'Sort by:',
    sortSuit: 'Suit',
    sortRank: 'Rank',
    sortSuitAria: 'Sort cards by suit',
    sortRankAria: 'Sort cards by value',
    moveLeftAria: 'Move card left',
    moveRightAria: 'Move card right',
    addGroup: '+ Group',
    open40: 'Open 40+',
    meld: 'Meld',
    discard: 'Discard',
    newCard: 'New',
    pts: 'pts',
    validSet: 'Valid set',
    validRun: 'Valid run',
    invalidMeld: 'Invalid meld',
    selectedValue: (pts: number, jokers: number) =>
      jokers > 0 ? `Selected value: ${pts} pts + ${jokers} Joker` : `Selected value: ${pts} pts`,
    openingProgress: (total: number) => `Opening: ${total} / 40 pts`,
    playerFallback: 'Player',
  },
  strip: {
    you: '(you)',
    opened: 'Opened',
    eliminated: 'Eliminated',
    away: 'Away',
    offline: 'Offline',
    online: 'In game',
    points: (pts: number, limit: number | null) => (limit ? `${pts}/${limit} pts` : `${pts} pts`),
    winLoss: (w: number, l: number) => `${w}W ${l}L`,
    winStreak: (n: number) => `${n} streak`,
    lossStreak: (n: number) => `${n} lost`,
    cardCount: (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`,
  },
  chat: {
    title: 'Chat',
    close: 'Close chat',
    empty: 'No messages yet. Say hi to the table!',
    placeholder: 'Write a message…',
    send: 'Send',
    quickChips: ['GG', 'Nice!', '👋', '😅'] as string[],
  },
  roundOver: {
    youWon: 'You won the hand!',
    otherWon: (name: string) => `${name} won`,
    matchYouWon: 'You won the match!',
    matchOtherWon: (name: string) => `${name} won the match`,
    forfeited: (name: string) => `${name} forfeited the hand.`,
    you: '(you)',
    score: (w: number, l: number) => `${w}W - ${l}L`,
    roundPoints: (pts: number) => (pts === 0 ? '0 pts' : `+${pts} pts`),
    totalPoints: (pts: number, limit: number | null) =>
      limit ? `${pts} / ${limit} pts` : `${pts} pts`,
    eliminatedBadge: 'Eliminated',
    playAgain: 'Play again',
    requestRematch: 'Request rematch',
    acceptRematch: 'Accept rematch',
    declineRematch: 'Decline',
    cancelRematch: 'Cancel',
    rematchIncoming: (name: string) => `${name} wants to play again!`,
    rematchWaiting: (accepted: number, total: number) =>
      `Waiting for reply… (${accepted}/${total})`,
    rematchDeclined: (name: string) => `${name} declined the rematch.`,
    voteAccepted: 'Ready ✓',
    voteDeclined: 'Declined ✕',
    votePending: 'Waiting…',
    goHome: 'Back to home',
    streakLabel: (streak: number): string => {
      if (streak >= 2) {
        return `${streak} wins in a row`;
      }
      if (streak === 1) {
        return '1 win in a row';
      }
      if (streak <= -2) {
        return `${Math.abs(streak)} losses in a row`;
      }
      if (streak === -1) {
        return '1 loss';
      }
      return '—';
    },
  },
  leaveModal: {
    title: 'Leave the match?',
    body: 'Leaving while a hand is in progress counts as an automatic loss and awards the win to the other player.',
    keepPlaying: 'Keep playing',
    forfeitStay: 'Forfeit and stay in room',
    forfeitLeave: 'Leave to home (loss)',
  },
  rulesModal: {
    title: 'Scala 40 Rules',
    p1: 'Played with 2 French decks and 4 Jokers (108 cards). Each player is dealt 13 cards; discarding your last card wins the round.',
    openingLabel: 'Opening:',
    p2: 'your first meld must total at least 40 points using valid sets (distinct suits) or runs (consecutive same-suit cards).',
    valuesLabel: 'Values:',
    p3: 'face cards are 10, Ace is 11 in sets and Q-K-A or 1 in A-2-3. A Joker takes the value of the card it replaces.',
    afterLabel: 'After opening:',
    p4: 'you may draw from the discard pile, attach cards to table melds, and swap out a Joker with the exact card it represents (must be played the same turn).',
    close: 'Close',
  },
  footer: {
    madeByPrefix: 'Made by ',
    madeBySuffix: ' with ❤️',
    artworkBy: 'Artwork by Nina',
    reportBug: 'Report a bug',
    github: 'GitHub',
    bugSubject: '[Bug] opentabletops.com',
    bugBody: (context: string) =>
      `Hi Andrea,\n\nI found an issue on opentabletops.com:\n- What I was doing:\n- What happened:\n\n---\nTechnical context: ${context}\n`,
  },
  legal: {
    privacyLink: 'Privacy',
    termsLink: 'Terms',
    privacyTab: 'Privacy & Cookies',
    termsTab: 'Terms of Service',
    updatedAt: 'Last updated: December 2026',
    privacySections: [
      {
        heading: '1. Data controller',
        body: 'Andrea Maffiotto — privacy and contact email: info@amaffiotto.dev.',
      },
      {
        heading: '2. No tracking cookies or consent banner',
        body: 'opentabletops.com uses zero profiling cookies, third-party analytics, or advertising trackers. Under EU GDPR and Italian Garante Privacy guidelines, no cookie consent banner is required.',
      },
      {
        heading: '3. Technical local storage',
        body: 'We store only functional preferences in your browser: nickname, chosen avatar, language (IT/EN), audio mute toggle, and temporary room state (2-hour expiry) for seamless mobile reconnection.',
      },
      {
        heading: '4. Network transit, fonts, and ephemeral chat',
        body: 'Fonts are self-hosted with no external requests to Google Fonts. IP addresses transit temporarily through AWS (CloudFront, API Gateway WebSocket, Lambda, DynamoDB in eu-central-1 with 2h TTL and 7-day CloudWatch logs) and public WebRTC STUN servers (Google/Cloudflare) to establish peer-to-peer links. Chat messages live only in browser memory during the session and are never stored on a server.',
      },
      {
        heading: '5. GDPR rights (Arts. 15–22)',
        body: 'No user accounts or profiles are created. For any privacy inquiry or request, contact info@amaffiotto.dev.',
      },
    ],
    termsSections: [
      {
        heading: '1. Free recreational game',
        body: 'opentabletops.com is a free, open-source platform to play classic card games with friends. No real money, wagering, purchases, or prizes are involved.',
      },
      {
        heading: '2. Private rooms and chat conduct',
        body: 'Rooms are invite-only. Illegal content, harassment, or abuse in chat are prohibited. Report issues or abuse to info@amaffiotto.dev.',
      },
      {
        heading: '3. Service availability',
        body: 'The platform is provided “as is” without warranty of uninterrupted availability.',
      },
      {
        heading: '4. Licenses and credits',
        body: 'Source code is licensed under GNU AGPL-3.0. Crab mascot artwork by Nina (@ninaconlaennee). Vector French playing cards powered by SVG-cards by David Bellot and Huub de Beer (LGPL-2.1).',
      },
    ],
  },
};

const EXACT_ERROR_MAP: Record<string, string> = {
  'Non è il turno di questo giocatore': 'It is not your turn.',
  'Azione non valida nella fase corrente': 'Invalid action in the current phase.',
  'Nessuna carta disponibile nel tallone': 'No cards left in the deck.',
  'Non ci sono carte negli scarti': 'The discard pile is empty.',
  'Non puoi pescare dagli scarti prima di aver aperto':
    'You cannot draw from the discard pile before opening.',
  "Hai già effettuato l'apertura": 'You have already opened.',
  'Devi prima aprire con almeno 40 punti': 'You must open with at least 40 points first.',
  'Combinazione non valida secondo le regole della Scala 40':
    'Invalid card combination for Scala 40.',
  'Devi conservare almeno una carta in mano per lo scarto finale':
    'You must keep at least one card in hand to discard.',
  'Impossibile attaccare la carta alla combinazione scelta':
    'Cannot attach this card to the chosen meld.',
  'Impossibile sostituire il Jolly con la carta indicata':
    'Cannot replace the Joker with the selected card.',
  'Devi prima giocare il Jolly raccolto dal tavolo prima di scartare':
    'You must play the recovered Joker before discarding.',
  'La partita non è ancora terminata': 'The round is not finished yet.',
  'Riconnessione alla stanza in corso…': 'Reconnecting to room…',
  'L’host ha chiuso la stanza.': 'The host closed the room.',
  'La partita è già in corso.': 'The match is already in progress.',
  'Impossibile collegarsi al server di connessione. Riprova tra poco.':
    'Could not reach the signaling server. Please try again shortly.',
  'Errore di rete sul canale di connessione.': 'Network error on the signaling channel.',
};

/** Translates Italian backend/network error messages into English when `locale === 'en'`. */
export function translateErrorMessage(raw: string, locale: Locale): string {
  if (locale === 'it') {
    return raw;
  }
  const exact = EXACT_ERROR_MAP[raw];
  if (exact) {
    return exact;
  }
  const openingMatch = /^Apertura non valida: servono almeno 40 punti, totalizzati (\d+)$/.exec(
    raw,
  );
  if (openingMatch) {
    return `Invalid opening: at least 40 points required (you have ${openingMatch[1]}).`;
  }
  const roomMatch = /^Stanza ([A-Z0-9]+) non trovata o scaduta\.$/i.exec(raw);
  if (roomMatch) {
    return `Room ${roomMatch[1]} not found or expired.`;
  }
  const disconnectMatch = /^(.+) si è disconnesso\. Può rientrare usando lo stesso link\.$/.exec(
    raw,
  );
  if (disconnectMatch) {
    return `${disconnectMatch[1]} disconnected. They can rejoin using the same link.`;
  }
  return raw;
}

/** Exposes reactive locale state, translation dictionary, and toggle controls. */
export function useI18n() {
  const t = computed<Messages>(() =>
    currentLocale.value === 'en' ? EN_MESSAGES : IT_MESSAGES,
  );
  return {
    locale: currentLocale,
    t,
    setLocale,
    toggleLocale,
  };
}
