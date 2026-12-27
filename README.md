<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-crab-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="web/public/logo-crab.png" />
    <img src="web/public/logo-crab.png" alt="OpenTableTops" width="560" />
  </picture>
</p>

*Artwork made by my loving girlfriend Nina <3 [@ninaconlaennee](https://www.instagram.com/ninaconlaennee/)

# opentabletops.com

A minimalist, Chess.com-inspired web platform for playing classic card games with friends — live at **[https://opentabletops.com](https://opentabletops.com)**, starting with **Scala 40**, with **Poker** and **Scopa** planned next.

Create a room, share the invite link, and play immediately with no accounts required. The authoritative game engine is written in **Rust**, compiled to **WebAssembly**, and runs directly in the room Host's browser over **WebRTC P2P** with a lightweight serverless **AWS** WebSocket signaling layer (and seamless relay fallback when direct P2P is blocked).

## Features

- **Zero-account multiplayer lobbies:** Create a table and share a 4-character invite link via WhatsApp, Discord, or the native mobile share sheet (`navigator.share`).
- **Mobile-resilient sessions:** Automatic signaling reconnection on mobile background resume, waiting-guest replay, and deterministic Host match recovery across browser reloads.
- **Pure Rust Scala 40 engine:** 2 French decks + 4 Jokers (108 cards), 40-point opening, sets and same-suit runs, Ace low/high, Joker recovery, automatic discard reshuffle, forfeit, and session win/loss streaks.
- **Clear, responsive tabletop UI:** Dark mode inspired by Chess.com, drag-and-drop and mobile card reordering, live selected-card point counter, glowing green attach hints (`+ Attach here` / `⇄ Swap Joker`), animated drawn-card flip, floating turn alert + chime, and synthesized tabletop sound cues.
- **Bilingual interface:** Full **English** and **Italian** support (including engine/network error translation) with a one-click switcher in the navigation rail.

## Architecture, Fair Play & Security

- **Filtered state propagation:** During a match, the room Host executes `Scala40Game` in WebAssembly and sends each Guest only a filtered `PlayerView`. Unseen deck cards and opponents' hands are never transmitted over the wire, and every action is validated strictly by the Rust engine.
- **Ready for dedicated servers:** `engine/src/core` and `engine/src/games/*` contain zero DOM, WebRTC, or AWS dependencies. The exact same crate compiles natively for future authoritative multiplayer servers and ranked matchmaking (similar to Lichess's open-source model), eliminating Host visibility when playing against strangers.
- **Serverless anti-abuse & cost guardrails:** API Gateway WebSocket throttling (`20 req/s`, burst `40`), strict `Origin` verification on `$connect` (`403` for unauthorized origins), 16 KB pre-parse frame cap, `peer_id` validation and name/avatar sanitization, room-isolated `Host ↔ Guest` signal relay, 3-second Lambda timeout, 2-hour DynamoDB TTL, 7-day CloudWatch log retention, and CloudFront HSTS, CSP, `DENY` frame protection, `nosniff`, and 5-minute 403/404 error caching.

## Repository Structure

```text
opentabletops.com/
├── .github/
│   └── workflows/
│       └── ci.yml                       # CI checks + OIDC auto-deploy (S3/CloudFront & Lambda)
├── AGENTS.md                            # Coding standards, architecture rules, and AWS guidelines
├── Cargo.toml                           # Rust workspace root (engine + signaling)
├── LICENSE                              # GNU Affero General Public License v3.0 (source code)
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
│       └── meld_exhaustive_tests.rs
├── signaling/                           # AWS Lambda WebSocket signaling server (Rust, ARM64)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs                      # Lambda runtime entrypoint & ALLOWED_ORIGINS loader
│       ├── handlers.rs                  # $connect, $disconnect, create/join/close room, signal
│       ├── protocol.rs                  # Wire protocol, Origin/size/ID guards & sanitization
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
│       └── __tests__/                   # Focused Vitest test suite
│           ├── assets.test.ts
│           ├── i18n.test.ts
│           ├── meldPoints.test.ts
│           ├── network.test.ts
│           ├── roomSession.test.ts
│           └── wasmEngine.test.ts
└── infra/                               # Terraform AWS serverless infrastructure
    ├── versions.tf
    ├── variables.tf
    ├── frontend.tf                      # Private S3 + OAC + CloudFront + Route 53 + ACM + CSP
    ├── signaling.tf                     # API Gateway WebSocket (throttled) + Lambda + DynamoDB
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

Copy `web/.env.example` to `web/.env.local` and set `VITE_SIGNALING_WS_URL` to connect to your deployed WebSocket signaling endpoint.

## Credits & License

- **Artwork:** The **OpenTableTop** crab mascot logo and brand illustrations were created by **[@ninaconlaennee](https://www.instagram.com/ninaconlaennee/)**.
- **Playing Card Artwork:** Vector French playing cards (`web/public/svg-cards.svg`) are from **[SVG-cards](https://github.com/htdebeer/SVG-cards)** by David Bellot & Huub de Beer, licensed under **LGPL-2.1** (`web/public/LICENSE-SVG-CARDS.txt`).
- **Source Code License:** Licensed under the **[GNU Affero General Public License v3.0 (`AGPL-3.0-only`)](./LICENSE)** — anyone running a modified version as a network service must also make their source code available under the same license.
- **Brand & Artwork Notice:** The `opentabletops.com` / `OpenTableTop` name and the original crab artwork by [@ninaconlaennee](https://www.instagram.com/ninaconlaennee/) are not licensed under the AGPL for impersonation or unauthorized re-branding of forks; please replace them with your own name and artwork if you deploy a derivative site.
