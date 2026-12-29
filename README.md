<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-crab-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="web/public/logo-crab.png" />
    <img src="web/public/logo-crab.png" alt="OpenTableTops" width="560" />
  </picture>
</p>

*Artwork made by my loving girlfriend Nina <3 [@ninaconlaennee](https://www.instagram.com/ninaconlaennee/)

# opentabletops.com

A minimalist, Chess.com-inspired web platform for playing classic card games with friends — live at **[https://opentabletops.com](https://opentabletops.com)**, with **Scala 40** and **Blackjack** playable today and **Poker** and **Scopa** planned next.

Create a room, share the invite link, and play immediately with no accounts required. The authoritative game engines are written in **Rust**, compiled to **WebAssembly**, and run directly in the room Host's browser over **WebRTC P2P** with a lightweight serverless **AWS** WebSocket signaling layer (and seamless relay fallback when direct P2P is blocked).

## Features

- **Zero-account multiplayer lobbies:** Create a table and share a 4-character invite link via WhatsApp, Discord, or the native mobile share sheet (`navigator.share`).
- **Mobile-resilient sessions:** Automatic signaling reconnection on mobile background resume, waiting-guest replay, and deterministic Scala 40 Host recovery across browser reloads (Blackjack tables are not persisted).
- **Scala 40 (2–4 players):** 2 French decks + 4 Jokers (108 cards), 40-point opening, sets and same-suit runs, Ace low/high, Joker recovery, automatic discard reshuffle, forfeit, win/loss streaks, and optional point scoring with a 101 or 201 elimination limit.
- **Bots and opening hint:** Fill Scala 40 seats with bots, and optionally show a suggested 40-point opening.
- **Blackjack (1–3 players):** 6-deck shoe, 3:2 naturals, dealer stands on all 17s, double down, one split, insurance, Host-configurable starting chips and winning target. Chips are virtual; no real money is involved.
- **Room chat and presence:** Host-moderated chat sidebar (`C` to toggle) and online/away/offline indicators.
- **Clear, responsive tabletop UI:** Dark mode inspired by Chess.com, drag-and-drop and mobile card reordering, live selected-card point counter, attach and Joker-swap hints, animated card draw, turn alert and discard reminder, and synthesized sound cues.
- **Installable PWA:** Web app manifest and service worker.
- **Bilingual interface:** **English** and **Italian**, with a one-click switcher in the navigation rail.

## Architecture, Fair Play & Security

- **Filtered state propagation:** During a match, the room Host executes `Scala40Game` or `BlackjackGame` in WebAssembly and sends each Guest only a filtered `PlayerView` or `BlackjackView`. Unseen deck cards, opponents' Scala 40 hands, and the dealer's hole card are never transmitted to Guests, and every action is validated by the Rust engine. The Host's browser holds the full game state, so play with people you trust.
- **Ready for dedicated servers:** `engine/src/core` and `engine/src/games/*` contain zero DOM, WebRTC, or AWS dependencies. The exact same crate compiles natively for future authoritative multiplayer servers and ranked matchmaking (similar to Lichess's open-source model), eliminating Host visibility when playing against strangers.
- **Serverless anti-abuse & cost guardrails:** API Gateway WebSocket throttling (`100 req/s`, burst `200`), strict `Origin` verification on `$connect` (`403` for unauthorized origins), 16 KB pre-parse frame cap, `peer_id` validation and name/avatar sanitization, room-isolated `Host ↔ Guest` signal relay, 3-second Lambda timeout, 2-hour DynamoDB TTL, 7-day CloudWatch log retention, and CloudFront HSTS, CSP, `DENY` frame protection, `nosniff`, and 5-minute 403/404 error caching.

## Repository Structure

```text
opentabletops.com/
├── .github/
│   └── workflows/
│       └── ci.yml                       # CI checks + OIDC auto-deploy (S3/CloudFront & Lambda)
├── AGENTS.md                            # Agent rules, codebase context, coding standards, AWS guidelines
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
│   │   │   ├── blackjack/               # Pure Blackjack rules
│   │   │   │   ├── action.rs            # Actions, phases, settings, outcomes
│   │   │   │   ├── error.rs             # Explicit BlackjackError enum
│   │   │   │   ├── game.rs              # Authoritative BlackjackGame state machine
│   │   │   │   └── mod.rs
│   │   │   └── scala40/                 # Pure Scala 40 rules (no DOM/network deps)
│   │   │       ├── action.rs            # GameAction, TurnPhase
│   │   │       ├── error.rs             # Explicit Scala40Error enum
│   │   │       ├── game.rs              # Authoritative Scala40Game state machine
│   │   │       ├── meld.rs              # Set/Run validation, scoring, attach & Joker swap
│   │   │       ├── view.rs              # Filtered PlayerView (hides opponents' cards)
│   │   │       └── mod.rs
│   │   └── wasm/
│   │       └── mod.rs                   # Thin wasm-bindgen adapters for the Host browser
│   └── tests/
│       ├── blackjack_tests.rs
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
│   │   ├── favicon.png, logo-crab*.png  # Brand artwork
│   │   ├── og-image.png                 # Social preview image
│   │   ├── icons/                       # PWA and Apple touch icons
│   │   ├── avatars/                     # Profile avatars (avatar-1..6.svg)
│   │   ├── svg-cards.svg                # Playing card artwork (+ LICENSE-SVG-CARDS.txt)
│   │   ├── manifest.webmanifest, sw.js  # PWA manifest and service worker
│   │   └── robots.txt, sitemap.xml      # SEO
│   └── src/
│       ├── main.ts                      # App mount, fonts, service worker registration
│       ├── App.vue                      # Root layout, Scala 40 match UI & turn alerts
│       ├── i18n.ts                      # English / Italian translations & error translator
│       ├── style.css                    # Design tokens, felt board, animations & scrollbars
│       ├── vite-env.d.ts
│       ├── components/                  # Vue UI components
│       │   ├── AppFooter.vue
│       │   ├── AvatarSelector.vue
│       │   ├── BlackjackCard.vue
│       │   ├── BlackjackPreviewPanel.vue
│       │   ├── BlackjackTable.vue
│       │   ├── ChatPanel.vue
│       │   ├── DeckAndDiscard.vue
│       │   ├── DrawnCardOverlay.vue
│       │   ├── HowToPlayPanel.vue
│       │   ├── LeaveConfirmModal.vue
│       │   ├── LeftRail.vue
│       │   ├── LegalModal.vue
│       │   ├── LobbyEntry.vue
│       │   ├── NotFoundPage.vue
│       │   ├── PlayerHand.vue
│       │   ├── PlayerStrip.vue
│       │   ├── PlayingCard.vue
│       │   ├── RoundOverOverlay.vue
│       │   ├── RulesModal.vue
│       │   ├── TableMelds.vue
│       │   ├── TurnBannerOverlay.vue
│       │   ├── UiIcon.vue
│       │   └── WaitingRoom.vue
│       ├── network/                     # WebRTC P2P + WebSocket signaling & auto-reconnect
│       │   ├── p2pRoom.ts
│       │   ├── protocol.ts
│       │   └── signalingClient.ts
│       ├── stores/
│       │   └── gameStore.ts             # Game/lobby state, bots, chat & session recovery
│       ├── types/                       # Strict TypeScript mirrors of Rust engine types
│       │   ├── blackjack.ts
│       │   └── scala40.ts
│       ├── utils/
│       │   ├── avatars.ts
│       │   ├── blackjackScore.ts
│       │   ├── bugReport.ts
│       │   ├── cards.ts
│       │   ├── cardSvg.ts
│       │   ├── howToPlay.ts
│       │   ├── meldPoints.ts            # Client-side meld validation & live point counter
│       │   ├── roomSession.ts           # Tab/browser session persistence & replay journal
│       │   ├── routing.ts
│       │   ├── scala40Bot.ts            # Greedy Scala 40 bot
│       │   ├── scala40Solver.ts         # Opening and meld finder (hint and bot)
│       │   └── sound.ts                 # Web Audio API synthesized sound effects
│       └── __tests__/                   # Vitest suite
│           ├── assets.test.ts
│           ├── blackjackScore.test.ts
│           ├── hostResume.test.ts
│           ├── i18n.test.ts
│           ├── meldPoints.test.ts
│           ├── network.test.ts
│           ├── roomSession.test.ts
│           ├── scala40Solver.test.ts
│           └── wasmEngine.test.ts
└── infra/                               # Terraform AWS serverless infrastructure
    ├── versions.tf
    ├── variables.tf
    ├── frontend.tf                      # Private S3 + OAC + CloudFront + Route 53 + ACM + CSP
    ├── signaling.tf                     # API Gateway WebSocket (throttled) + Lambda + DynamoDB
    ├── monitoring.tf                    # Uptime probe, alarms, budget & dashboard
    ├── uptime_probe.py                  # Scheduled HTTPS health-check Lambda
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
cargo clippy -p opentabletop-engine --features wasm --all-targets -- -D warnings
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

Copy `web/.env.example` to `web/.env.local` and set `VITE_SIGNALING_WS_URL` to connect to your deployed WebSocket signaling endpoint. Without it, the app offers local play only (Scala 40 against bots, or solo Blackjack).

### Deployment & Monitoring

Pushes to `main` run CI and deploy the web app; the signaling Lambda is redeployed only when `signaling/` or `Cargo.toml` changes. Infrastructure is managed with Terraform in `infra/`, including a 5-minute uptime probe, downtime and Lambda error alarms, a monthly AWS budget alert, and a CloudWatch dashboard.

## Credits & License

- **Artwork:** The **OpenTableTop** crab mascot logo and brand illustrations were created by **[@ninaconlaennee](https://www.instagram.com/ninaconlaennee/)**.
- **Playing Card Artwork:** Vector French playing cards (`web/public/svg-cards.svg`) are from **[SVG-cards](https://github.com/htdebeer/SVG-cards)** by David Bellot & Huub de Beer, licensed under **LGPL-2.1** (`web/public/LICENSE-SVG-CARDS.txt`).
- **Source Code License:** Licensed under the **[GNU Affero General Public License v3.0 (`AGPL-3.0-only`)](./LICENSE)** — anyone running a modified version as a network service must also make their source code available under the same license.
- **Brand & Artwork Notice:** The `opentabletops.com` / `OpenTableTop` name and the original crab artwork by [@ninaconlaennee](https://www.instagram.com/ninaconlaennee/) are not licensed under the AGPL for impersonation or unauthorized re-branding of forks; please replace them with your own name and artwork if you deploy a derivative site.
