# AGENTS.md — opentabletops.com

Istruzioni operative e standard di codice per qualsiasi agente AI o sviluppatore che lavora su **opentabletops.com**.

---

## 1. Visione del Progetto

**opentabletops.com** è una piattaforma web per giochi di carte classici (a partire da **Scala 40**, poi **Poker**, **Scopa**, ecc.) con:
- **Interfaccia minimalista stile Chess.com** (dark mode pulita, layout a 2 colonne, zero rumore visivo, responsiva PC/mobile).
- **Architettura Zero-Server di Gioco (P2P WebRTC)**: l'Host della stanza esegue il motore di gioco autorevole direttamente nel proprio browser via **Rust → WebAssembly**.
- **Infrastruttura AWS Serverless** gestita interamente con **Terraform** (Route 53, ACM, CloudFront, S3 privato con OAC, API Gateway WebSocket, Lambda in Rust, DynamoDB con TTL).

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
│   │   ├── games/scala40/    # Regole pure Scala 40 (nessuna dipendenza da rete/DOM)
│   │   └── wasm/             # Wrapper sottile wasm-bindgen verso il frontend
│   └── tests/                # Test esaustivi di regole e flussi di gioco
├── signaling/                # Crate Rust: AWS Lambda WebSocket (ARM64 + DynamoDB TTL)
│   └── src/                  # main, handlers, protocol, store, error
├── web/                      # Frontend Vue 3 + TypeScript + Vite + Tailwind CSS v4
│   ├── public/               # Loghi PNG trasparenti (light/dark/icon/favicon) e avatar
│   └── src/
│       ├── i18n.ts           # Supporto bilingue IT/EN e traduzione errori
│       ├── components/       # Componenti UI piccoli e riutilizzabili
│       ├── network/          # Trasporto WebRTC P2P + WebSocket signaling + auto-reconnect
│       ├── stores/           # Stato reattivo UI e persistenza sessione (gameStore.ts)
│       ├── types/            # Tipi TypeScript specchio del crate Rust
│       ├── utils/            # Helper carte, punti/validazione meld, suoni, sessione
│       └── __tests__/        # Suite Vitest (engine WASM, rete, i18n, branding, punti)
└── infra/                    # Codice Terraform AWS (S3, CloudFront, API GW, Lambda, OIDC)
```

### Regola Architetturale Fondamentale
Il crate `engine/src/core` e `engine/src/games/*` **NON devono mai dipendere** da `web-sys`, `js-sys`, WebRTC o AWS. Devono restare Rust puro così da poter essere compilati sia in **WASM** (oggi nel browser Host) sia in un **eseguibile nativo server** (domani).

---

## 3. Standard di Scrittura del Codice (OBBLIGATORI)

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
   - **Rust:** niente `.unwrap()` / `.expect()` nel codice di produzione (usare `Result<T, E>` e tipi di errore espliciti con `thiserror`). Validare sempre con:
     - `cargo fmt --check`
     - `cargo clippy --all-targets -- -D warnings`
     - `cargo test`
   - **TypeScript / Vue:** `strict: true`, nessun `any` implicito o esplicito. Validare con `npm run type-check` / `vue-tsc --noEmit`.
   - **Terraform:** eseguire sempre `terraform fmt -check` e `terraform validate`; nessuna modifica applicata senza prima verificare `terraform plan`.

---

## 4. Sicurezza & AWS

- **Mai committare** segreti, chiavi AWS, `*.tfstate`, `*.tfstate.backup`, `*.tfvars` con dati sensibili o file `.env`.
- Usare sempre profili **AWS IAM Identity Center (SSO)** (`AWS_PROFILE=opentabletop-dev`) e mai l'account Root.
- Mantenere tutti i servizi AWS nella regione principale scelta (es. `eu-south-1` Milano o `eu-central-1` Francoforte), **eccetto il certificato ACM per CloudFront** che per vincolo AWS deve risiedere in `us-east-1`.
- Impostare sempre **retention esplicita (7 giorni)** sui Log Group di CloudWatch e **TTL (2 ore)** sugli item effimeri di DynamoDB per mantenere i costi vicini a zero.
