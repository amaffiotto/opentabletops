<p align="center">
  <img src="web/public/logo-crab.png" alt="opentabletop.gg" width="150" />
</p>

# opentabletop.gg

Piattaforma web minimalista per giocare ai giochi di carte classici tra amici, a partire da **Scala 40**.
Basta creare una stanza, scegliere nome e avatar e condividere il link: nessuna registrazione richiesta.
Il motore di gioco scritto in **Rust → WebAssembly** gira direttamente nel browser dell'host in **WebRTC P2P**, con signaling serverless su **AWS**.

## Struttura del repository

- `engine/` — Crate Rust puro (tipi generici delle carte + regole di Scala 40) compilato in WebAssembly.
- `signaling/` — AWS Lambda in Rust per API Gateway WebSocket (stanze, inviti e signaling WebRTC con DynamoDB TTL).
- `web/` — Frontend Vue 3, TypeScript, Vite e Tailwind CSS con UI responsive ispirata a Chess.com.
- `infra/` — Infrastruttura AWS serverless gestita con Terraform (S3, CloudFront, API Gateway, Lambda, DynamoDB, GitHub OIDC).

## Avvio rapido in locale

Test del workspace Rust (`engine` + `signaling`):

```bash
cargo test --workspace
```

Frontend e test unitari:

```bash
cd web
npm install
npm test
npm run dev
```

<!-- Aggiungi qui altre sezioni (roadmap, regole personalizzate, crediti, ecc.) -->
