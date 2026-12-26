<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-crab-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="web/public/logo-crab.png" />
    <img src="web/public/logo-crab.png" alt="OpenTableTop" width="540" />
  </picture>
</p>

# opentabletop.gg

A minimalist, Chess.com-inspired web platform for playing classic card games with friends — starting with **Scala 40**, with **Poker** and **Scopa** planned next.

Create a room, share the invite link, and play immediately with no accounts required. The authoritative game engine is written in **Rust**, compiled to **WebAssembly**, and runs directly in the room Host's browser over **WebRTC P2P** with a lightweight serverless **AWS** WebSocket signaling layer (and seamless relay fallback when P2P is blocked).

## Features

- **Zero-account multiplayer lobbies:** Create a table and share a 4-character invite link via WhatsApp, Discord, or the native mobile share sheet.
- **Host-authoritative Rust → WebAssembly engine:** Pure Rust Scala 40 rules (2 French decks + 4 Jokers, 40-point opening, Ace low/high, Joker recovery, deck reshuffle, forfeit, and session win/loss streaks).
- **WebRTC P2P with resilient fallback:** Direct browser-to-browser data channels with automatic AWS WebSocket relay fallback, mobile background auto-reconnect, and deterministic room recovery across browser reloads.
- **Clear, responsive tabletop UI:** Dark mode inspired by Chess.com, drag-and-drop / mobile card reordering, live selected card point counter, glowing green attach hints, animated drawn-card flip, turn sound + floating turn alert, and subtle synthesized audio cues.
- **Bilingual interface:** Full **English** and **Italian** support with a one-click switcher in the navigation rail.

## Repository Structure

```text
opentabletop.gg/
├── .github/
│   └── workflows/
│       └── ci.yml                       # CI checks + OIDC auto-deploy (S3/CloudFront & Lambda)
├── AGENTS.md                            # Coding standards, architecture rules, and AWS guidelines
├── Cargo.toml                           # Rust workspace root (engine + signaling)
├── README.md                            # Project overview and setup guide
├── engine/                              # Pure Rust game engine crate (compiles to WASM or native)
│   ├── Cargo.toml
│   ├── src/
│   │   ├── lib.rs
│   │   ├── core/                        # Reusable card primitives
│   │   │   ├── card.rs                  # Suit, Rank, Card
│   │   │   ├── deck.rs                  # Generic multi-deck shoe & deterministic shuffle
│   │   │   ├── player.rs                # PlayerId, PlayerInfo (name + avatar)
│   │   │   └── mod.rs
│   │   ├── games/
│   │   │   ├── mod.rs
│   │   │   └── scala40/                 # Pure Scala 40 rules (no DOM/network deps)
│   │   │       ├── action.rs            # GameAction, TurnPhase
│   │   │       ├── error.rs             # Explicit Scala40Error enum
│   │   │       ├── game.rs              # Authoritative Scala40Game state machine
│   │   │       ├── meld.rs              # Set/Run validation, scoring, attach & Joker swap
│   │   │       ├── view.rs              # Filtered PlayerView (hides opponents' cards)
│   │   │       └── mod.rs
│   │   └── wasm/
│   │       └── mod.rs                   # Thin wasm-bindgen adapter for the Host browser
│   └── tests/
│       ├── game_flow_exhaustive_tests.rs
│       ├── meld_exhaustive_tests.rs
│       └── scala40_tests.rs
├── signaling/                           # AWS Lambda WebSocket signaling server (Rust, ARM64)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs                      # Lambda runtime entrypoint
│       ├── handlers.rs                  # $connect, $disconnect, create/join/close room, signal
│       ├── protocol.rs                  # API Gateway proxy & JSON wire protocol types
│       ├── store.rs                     # DynamoDB room & connection persistence (2h TTL)
│       └── error.rs                     # SignalingError enum
├── web/                                 # Vue 3 + TypeScript + Vite + Tailwind CSS v4 frontend
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── .env.example
│   ├── public/
│   │   ├── favicon.png                  # Compact crab browser favicon
│   │   ├── logo-crab.png                # Full logo for light backgrounds
│   │   ├── logo-crab-dark.png           # Full logo for dark backgrounds
│   │   ├── logo-crab-icon.png           # Compact crab icon for the navigation rail
│   │   └── avatars/                     # Placeholder profile avatars (avatar-1..6.svg)
│   └── src/
│       ├── main.ts
│       ├── App.vue                      # Root layout, match orchestration & turn alert logic
│       ├── i18n.ts                      # English / Italian translations & error translator
│       ├── style.css                    # Design tokens, felt board, animations & scrollbars
│       ├── vite-env.d.ts
│       ├── components/                  # Small, reusable Vue UI components
│       │   ├── AvatarSelector.vue
│       │   ├── DeckAndDiscard.vue
│       │   ├── DrawnCardOverlay.vue
│       │   ├── HowToPlayPanel.vue
│       │   ├── LeaveConfirmModal.vue
│       │   ├── LeftRail.vue
│       │   ├── LobbyEntry.vue
│       │   ├── PlayerHand.vue
│       │   ├── PlayerStrip.vue
│       │   ├── PlayingCard.vue
│       │   ├── RoundOverOverlay.vue
│       │   ├── RulesModal.vue
│       │   ├── SuitIcon.vue
│       │   ├── TableMelds.vue
│       │   ├── TurnBannerOverlay.vue
│       │   └── WaitingRoom.vue
│       ├── network/                     # WebRTC P2P + WebSocket signaling & auto-reconnect
│       │   ├── p2pRoom.ts
│       │   ├── protocol.ts
│       │   └── signalingClient.ts
│       ├── stores/
│       │   └── gameStore.ts             # Reactive game/lobby state & session recovery
│       ├── types/
│       │   └── scala40.ts               # Strict TypeScript mirrors of Rust engine types
│       ├── utils/
│       │   ├── avatars.ts
│       │   ├── cards.ts
│       │   ├── howToPlay.ts
│       │   ├── meldPoints.ts            # Client-side meld validation & live point counter
│       │   ├── roomSession.ts           # Tab/browser session persistence & replay journal
│       │   └── sound.ts                 # Web Audio API synthesized tabletop sound effects
│       └── __tests__/                   # Vitest unit, branding, i18n, WASM & network tests
│           ├── avatars.test.ts
│           ├── branding.test.ts
│           ├── cards.test.ts
│           ├── i18n.test.ts
│           ├── meldPoints.test.ts
│           ├── network.test.ts
│           ├── roomSession.test.ts
│           ├── sound.test.ts
│           └── wasmEngine.test.ts
└── infra/                               # Terraform AWS serverless infrastructure
    ├── versions.tf
    ├── variables.tf
    ├── frontend.tf                      # Private S3 + OAC + CloudFront (+ optional Route 53/ACM)
    ├── signaling.tf                     # API Gateway WebSocket + Lambda + DynamoDB + Logs
    ├── github_oidc.tf                   # GitHub Actions OIDC deploy role
    └── outputs.tf
```

## Local Development & Testing

### Prerequisites

- Rust toolchain (`stable`) with `wasm32-unknown-unknown` target and [`wasm-pack`](https://rustwasm.github.io/wasm-pack/)
- Node.js 22+ and npm

### Rust Engine & Signaling Checks

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

### Build WebAssembly & Run Frontend

```bash
wasm-pack build engine --target web --out-dir ../web/src/wasm -- --features wasm
cd web
npm install
npm test
npm run build
npm run dev
```

Configure `web/.env.local` from `web/.env.example` with `VITE_SIGNALING_WS_URL` to connect to your deployed WebSocket signaling endpoint.

## Credits

- Artwork and **OpenTableTop** crab mascot logo by **[@Ninazza](https://github.com/Ninazza)**.
