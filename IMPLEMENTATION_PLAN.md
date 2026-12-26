# IMPLEMENTATION_PLAN.md — opentabletop.gg

Piano di implementazione passo-passo per lanciare la prima versione web di **opentabletop.gg** (MVP **Scala 40** tra amici, architettura **AWS Serverless + WebRTC P2P**).

---

## 1. Specifiche MVP — Scala 40 (Versione Amici)

Per arrivare velocemente a giocare, l'MVP usa le regole classiche della Scala 40 **senza punteggio cumulativo a 101/201**: **chi finisce per primo le carte vince il round**, poi l'Host può avviare subito una nuova partita.

### Mazzo e Distribuzione
- **Giocatori:** 2–4 giocatori (estendibile facilmente a 6).
- **Mazzo:** 2 mazzi francesi da 52 carte + 4 Jolly (**108 carte totali**).
- **Inizio partita:** 13 carte a ciascun giocatore, 1 carta scoperta nel pozzo degli scarti, resto nel tallone coperto.
- **Esaurimento tallone:** quando il tallone termina, gli scarti (tranne l'ultima carta in cima) vengono rimescolati automaticamente per formare un nuovo tallone.

### Svolgimento del Turno
Ogni turno è diviso in **3 fasi**:
1. **Pesca (obbligatoria):**
   - Pesca 1 carta dal **tallone**.
   - Oppure pesca la carta in cima agli **scarti** *(solo se il giocatore ha già aperto in un turno precedente)*.
2. **Azioni sul tavolo (facoltative, ripetibili nel turno):**
   - **Apertura (prima calata):** una o più combinazioni valide la cui somma sia **>= 40 punti**, usando solo carte dalla propria mano.
   - **Calate successive (dopo l'apertura):** calare nuove combinazioni valide senza minimo di punti.
   - **Attacchi (dopo l'apertura):** aggiungere carte valide a combinazioni già presenti sul tavolo.
   - **Sostituzione Jolly (dopo l'apertura):** riprendere un Jolly dal tavolo sostituendolo con la carta esatta che rappresenta; il Jolly recuperato va giocato nello stesso turno.
3. **Scarto (obbligatorio):**
   - Il giocatore scarta 1 carta per concludere il turno.
   - **Vittoria:** se dopo lo scarto (o scartando l'ultima carta rimasta) il giocatore ha **0 carte in mano**, la partita termina e viene proclamato vincitore, con bottone *"Nuova Partita"* per l'Host.

### Combinazioni Valide e Valore Carte (per Apertura >= 40)
- **Tris / Poker:** 3 o 4 carte dello stesso valore con **semi tutti diversi** (massimo 1 Jolly).
- **Scala:** almeno 3 carte consecutive dello stesso seme (`A-2-3-...` oppure `...-Q-K-A`; non è ammesso il giro `K-A-2`). Massimo 1 Jolly non adiacente a un altro Jolly.
- **Valori per il conteggio dei 40 punti:**
  - `2`..`10` = valore facciale.
  - `J`, `Q`, `K` = **10 punti**.
  - `A` = **11 punti** (in Tris/Poker o scala alta `Q-K-A`), **1 punto** (in scala bassa `A-2-3`).
  - `Jolly` = assume il valore della carta che sostituisce nella combinazione.

---

## 2. Architettura Tecnica Sintetica

- **Frontend (`web/`):** Vue 3 + TypeScript + Vite + Tailwind CSS.
  - Layout a 2 colonne stile Chess.com (tavolo pulito a sinistra/centro, cronologia mosse/giocatori/chat a destra).
  - Topologia P2P a stella: l'Host esegue il motore WASM e invia a ogni peer la propria **vista filtrata** (`PlayerView`).
- **Motore di Gioco (`engine/`):** Rust compilato in WebAssembly (`wasm-pack`).
  - Stato completo nel browser dell'Host; ogni giocatore invia solo intenti (`GameAction`).
  - Separato tra `core/` (generico) e `games/scala40/` (regole specifiche).
- **Signaling Serverless (`signaling/`):** Rust su AWS Lambda (`provided.al2023`, ARM64 con `cargo-lambda`).
  - 3 azioni WebSocket: `create_room`, `join_room`, `signal` (inoltro SDP/ICE) + pulizia `$disconnect`.
  - Stato effimero su DynamoDB (`Rooms` e `Connections`) con TTL automatico di 2 ore.
- **Infrastruttura (`infra/`):** Terraform.
  - Route 53 (`opentabletop.gg`) + ACM (`us-east-1`) + CloudFront + S3 privato (OAC) per il sito.
  - API Gateway WebSocket + Lambda + DynamoDB + CloudWatch Logs (retention 7 giorni) per il signaling.

---

## 3. Fasi di Sviluppo

### Fase 0 — Setup Ambiente, AWS SSO e Repository
- [x] Inizializzare repository Git e `.gitignore` (Rust, Node, Terraform `.tfstate`/`.tfvars`).
- [x] Configurare **AWS IAM Identity Center (SSO)** + **Budget Alert** e verificare `aws sts get-caller-identity`.
- [x] Verificare toolchain locale: `rustup` (+ target `wasm32-unknown-unknown`), `wasm-pack`, `node`, `terraform`, `aws-cli` (`cargo-lambda` in Fase 3).

### Fase 1 — Motore Rust Scala 40 (`engine/`)
- [x] Creare modulo `core/` (`Suit`, `Rank`, `Card`, `Deck`, `PlayerId`).
- [x] Implementare validazione combinazioni Scala 40 (tris, poker, scale, gestione Asso e Jolly, calcolo punti apertura >= 40).
- [x] Implementare state machine completa della partita (`Scala40Game`: pesca, cala, attacca, sostituisci Jolly, scarta, vittoria, nuova partita).
- [x] Implementare generazione della vista filtrata `PlayerView` (nasconde le carte degli avversari).
- [x] Scrivere suite di unit test (`cargo test`) su tutti i casi limite (Jolly, Asso alto/basso, rimescolamento scarti, chiusura).
- [x] Esporre API minimale via `wasm-bindgen` e compilare con `wasm-pack`.

### Fase 2 — Frontend UI Stile Chess.com (`web/`)
- [x] Setup Vue 3 + TypeScript + Vite + Tailwind CSS + caricamento modulo WASM.
- [x] Design system dark minimalista (ardesia + feltro verde opaco) e carte SVG nitide e leggibili.
- [x] Lobby stile Gartic Phone (`LobbyEntry.vue` + `WaitingRoom.vue`) con scelta nome e 6 immagini profilo placeholder (`web/public/avatars/`).
- [x] Tavolo di gioco: mano scrollabile con drag & drop, banner azioni e feedback sonoro/visivo di blocco, combinazioni sul panno e foglio mosse laterale.
- [x] Suite di test Vitest (`cards`, `avatars`, `network`, `wasmEngine`) e modalità prova locale.

### Fase 3 — Signaling Serverless Rust + Infrastruttura Terraform (`signaling/` & `infra/`)
- [x] Scrivere Lambda Rust per API Gateway WebSocket (`$connect`, `$disconnect`, `create_room`, `join_room`, `signal`, `ping`).
- [x] Scrivere moduli Terraform in `infra/`:
  - `frontend.tf`: S3 privato + OAC + CloudFront HTTPS (Route 53 + ACM opzionali quando `domain_name` è impostato).
  - `signaling.tf`: DynamoDB (con TTL 2h) + IAM Role minimo + Lambda Rust ARM64 + API Gateway WebSocket + CloudWatch Log Groups (7 giorni).
  - `github_oidc.tf`: ruolo OIDC per auto-deploy GitHub Actions su push `main`.
- [x] Eseguire `terraform plan` e `terraform apply` con profilo AWS SSO.

### Fase 4 — Rete P2P WebRTC e Primo Test Online tra Amici
- [x] Integrare client WebSocket e gestore WebRTC DataChannels (topologia a stella + fallback relay trasparente su WebSocket) in `web/src/network/`.
- [x] Configurare STUN pubblico (Google/Cloudflare) e reconnect per tab (`peer_id` in `sessionStorage`).
- [x] Configurare pipeline GitHub Actions CI + OIDC auto-deploy (`.github/workflows/ci.yml`).
- [x] Build frontend → upload su S3 → invalidazione CloudFront → primo test online 2 giocatori!

### Fase 5 — Evoluzioni Future (Post-MVP)
- Punteggio cumulativo Scala 40 (101 / 201) e regole personalizzabili nella lobby.
- Secondo gioco: **Poker (Texas Hold'em)** riutilizzando `engine/src/core` e la stessa rete P2P.
- Terzo gioco: **Scopa** (mazzo 40 carte italiane regionali).
- Server dedicati / community stile Minecraft in Rust (riutilizzando lo stesso crate `engine/` nativo).
