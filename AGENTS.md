# AGENTS.md — opentabletops.com

Istruzioni operative e standard di codice per qualsiasi agente AI o sviluppatore che lavora su **opentabletops.com**.

---

## 0. Regola di Ingaggio (OBBLIGATORIA)

**Nessuna modifica alla codebase se non richiesta esplicitamente.**

- Vale per codice, configurazione, infrastruttura, dipendenze, documentazione, commit, push e deploy.
- Domande, spiegazioni, analisi e revisioni ricevono una risposta **senza toccare i file**.
- Problemi o miglioramenti notati lungo il percorso si **segnalano**, non si correggono di iniziativa.
- Una modifica richiesta resta nei limiti di ciò che è stato chiesto: niente refactoring o pulizie collaterali.

---

## 1. Visione del Progetto

**opentabletops.com** è una piattaforma web per giochi di carte classici. Oggi sono giocabili **Scala 40** e **Blackjack** (fiches virtuali, nessun denaro reale); **Poker** e **Scopa** sono pianificati.

- **Interfaccia minimalista stile Chess.com** (dark mode pulita, rail di navigazione laterale, zero rumore visivo, responsiva PC/mobile, installabile come PWA).
- **Architettura Zero-Server di Gioco (P2P WebRTC)**: l'Host della stanza esegue il motore di gioco autorevole direttamente nel proprio browser via **Rust → WebAssembly**.
- **Infrastruttura AWS Serverless** gestita interamente con **Terraform** (Route 53, ACM, CloudFront, S3 privato con OAC, API Gateway WebSocket, Lambda in Rust, DynamoDB con TTL, monitoraggio CloudWatch).

---

## 2. Struttura del Repository

```text
opentabletops.com/
├── .github/workflows/ci.yml  # CI checks + auto-deploy OIDC (S3/CloudFront & Lambda)
├── AGENTS.md                 # Questo file (regole e convenzioni)
├── Cargo.toml                # Workspace Rust (engine + signaling)
├── LICENSE                   # Licenza open-source GNU AGPLv3 (codice sorgente)
├── README.md                 # Panoramica del progetto in inglese e albero cartelle
├── engine/                   # Crate Rust: core carte + regole giochi (compila in WASM)
│   ├── src/
│   │   ├── core/             # Tipi generici riusabili (card, deck, player)
│   │   ├── games/scala40/    # Regole pure Scala 40 (game, meld, view, action, error)
│   │   ├── games/blackjack/  # Regole pure Blackjack (game, action, error)
│   │   └── wasm/             # Wrapper sottile wasm-bindgen (due engine)
│   └── tests/                # Test di regole e flussi (Scala 40 e Blackjack)
├── signaling/                # Crate Rust: AWS Lambda WebSocket (ARM64 + DynamoDB TTL)
│   └── src/                  # main, handlers, protocol, store, error
├── web/                      # Frontend Vue 3 + TypeScript + Vite + Tailwind CSS v4
│   ├── public/               # Loghi, icone, avatar, mazzo SVG, manifest, service worker, SEO
│   └── src/
│       ├── App.vue           # Layout radice e orchestrazione UI della partita Scala 40
│       ├── i18n.ts           # Supporto bilingue IT/EN e traduzione errori
│       ├── components/       # Componenti Vue (lobby, tavoli, chat, modali)
│       ├── network/          # Trasporto WebRTC P2P + WebSocket signaling + auto-reconnect
│       ├── stores/           # gameStore.ts: stato, lobby, bot, chat, persistenza
│       ├── types/            # Tipi TypeScript specchio del crate Rust
│       ├── utils/            # Carte, meld, solver e bot Scala 40, punteggio BJ, suoni, sessione
│       └── __tests__/        # Suite Vitest (engine WASM, rete, i18n, asset, punti, solver)
└── infra/                    # Terraform AWS (frontend, signaling, monitoring, OIDC)
```

### Regola Architetturale Fondamentale
Il crate `engine/src/core` e `engine/src/games/*` **NON devono mai dipendere** da `web-sys`, `js-sys`, WebRTC o AWS. Devono restare Rust puro così da poter essere compilati sia in **WASM** (oggi nel browser Host) sia in un **eseguibile nativo server** (domani).

---

## 3. Come Funziona

### Flusso di una partita
1. `web/src/stores/gameStore.ts` crea il motore WASM **solo sull'Host** (`WasmScala40Engine` o `WasmBlackjackEngine`).
2. I Guest inviano solo intenzioni (`game_action`, `blackjack_action`); il motore le valida.
3. L'Host manda a ogni seggio la propria vista filtrata (`PlayerView` / `BlackjackView`).
4. `web/src/network/p2pRoom.ts` usa il DataChannel WebRTC (topologia a stella) e, se non disponibile, il relay WebSocket. I tipi dei messaggi sono in `network/protocol.ts`.

`gameStore.ts` contiene anche presenza, bot, chat (gestita dall'Host), voti di rivincita e persistenza. `App.vue` contiene selezione carte, animazioni, banner di turno e promemoria.

### Persistenza e riconnessione
- L'Host Scala 40 salva **seed + journal delle azioni** (TTL 2 ore) e ricostruisce la partita rieseguendole. **Cambiare le regole o l'uso dell'RNG rompe le sessioni salvate.**
- Le partite Blackjack e le stanze locali (`BOTS`, `SOLO`) non vengono persistite.

### Logica duplicata da tenere allineata
| Sorgente | Copia da aggiornare insieme |
| --- | --- |
| `engine/src/games/scala40/meld.rs` | `web/src/utils/meldPoints.ts`, `scala40Solver.ts` |
| Tipi `serde` Rust | `web/src/types/*.ts` |
| Messaggi `#[error]` Rust e del signaling | `translateErrorMessage` in `web/src/i18n.ts` |

I messaggi d'errore sono scritti in italiano e tradotti in inglese per corrispondenza esatta della stringa.

### Limiti e dettagli
- Scala 40: il motore accetta 2–6 giocatori, la UI ne consente 4. Bot disponibili (`scala40Bot.ts`, eseguiti dall'Host).
- Blackjack: 1–3 giocatori, 6 mazzi, niente bot.
- `opening_hint_enabled` esiste solo nel frontend; il motore Rust non lo conosce.
- Se `VITE_SIGNALING_WS_URL` è vuoto, l'app offre solo il gioco locale (bot o Blackjack in solitario).

---

## 4. Comandi

```bash
# Rust
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p opentabletop-engine --features wasm --all-targets -- -D warnings
cargo test --workspace

# Web (la build WASM è necessaria prima di test e build)
wasm-pack build engine --target web --out-dir ../web/src/wasm -- --features wasm
cd web && npm install && npm test && npm run build

# Terraform
cd infra && terraform fmt -check -recursive && terraform validate
```

La CI (`.github/workflows/ci.yml`) esegue questi controlli, ma per Terraform solo `fmt -check`. Un push su `main` fa il deploy in produzione (web sempre, Lambda solo se cambia `signaling/` o `Cargo.toml`).

---

## 5. Standard di Scrittura del Codice (OBBLIGATORI)

1. **Leggibilità umana prima di tutto:**
   - Nomi espliciti e parlanti per tipi, variabili e funzioni.
   - Evitare annidamenti profondi: preferire *early returns* (`if ... { return ...; }`) e `match` puliti.
   - Evitare one-liner criptici o astrazioni premature.

2. **Funzioni corte:**
   - Ogni funzione fa **una sola cosa chiara** (target indicativo: **10–35 righe**).
   - Se una funzione cresce oltre ~40 righe, estrarre helper privati ben nominati.

3. **Commenti essenziali + Summary su ogni funzione:**
   - **Ogni funzione/metodo** (pubblico e privato) deve avere un breve doc-comment di riepilogo:
     - **Rust:** `/// Breve descrizione di cosa fa la funzione.`
     - **TypeScript / Vue:** `/** Breve descrizione di cosa fa la funzione. */`
   - **Evitare commenti inline superflui** dentro il corpo delle funzioni. Aggiungere un commento inline *solo* per spiegare un "perché" non ovvio (es. un vincolo di protocollo WebRTC o una regola ambigua).

4. **Tipizzazione rigorosa & Qualità:**
   - **Rust:** niente `.unwrap()` / `.expect()` nel codice di produzione (usare `Result<T, E>` e tipi di errore espliciti con `thiserror`). Validare sempre con `cargo fmt`, `cargo clippy` e `cargo test` (vedi sezione 4).
   - **TypeScript / Vue:** `strict: true`, nessun `any` implicito o esplicito. Validare con `npm run type-check` / `vue-tsc --noEmit`.
   - **Terraform:** eseguire sempre `terraform fmt -check` e `terraform validate`; nessuna modifica applicata senza prima verificare `terraform plan`.

Alcuni file sono già molto grandi (`gameStore.ts`, `BlackjackTable.vue`, `App.vue`, `scala40/game.rs`, `blackjack/game.rs`): non spezzarli senza una richiesta esplicita.

---

## 6. Sicurezza & AWS

- **Mai committare** segreti, chiavi AWS, `*.tfstate`, `*.tfstate.backup`, `*.tfvars` con dati sensibili o file `.env`. In locale esiste `infra/terraform.tfstate` (ignorato da git): non leggerne o copiarne il contenuto senza necessità.
- Usare sempre profili **AWS IAM Identity Center (SSO)** (`AWS_PROFILE=opentabletop-dev`) e mai l'account Root.
- Mantenere tutti i servizi AWS nella regione principale (oggi `eu-central-1` Francoforte), **eccetto il certificato ACM per CloudFront** che per vincolo AWS deve risiedere in `us-east-1`.
- Impostare sempre **retention esplicita (7 giorni)** sui Log Group di CloudWatch e **TTL (2 ore)** sugli item effimeri di DynamoDB per mantenere i costi vicini a zero.
- `Cargo.lock` è attualmente in `.gitignore`.
