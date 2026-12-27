import { computed, reactive } from 'vue';
import initWasm, { WasmScala40Engine } from '../wasm/opentabletop_engine';
import { P2PRoomClient } from '../network/p2pRoom';
import type {
  ChatMessage,
  LobbyPlayer,
  PeerTransport,
  PresenceStatus,
  RematchVote,
  WireMessage,
} from '../network/protocol';
import type { GameAction, MatchSettings, PlayerInfo, PlayerView } from '../types/scala40';
import { DEFAULT_AVATAR_ID } from '../utils/avatars';
import {
  clearPersistedRoomSession,
  isRoomClaimedByAnotherTab,
  loadPeerIdForRoom,
  loadSharedRoomSession,
  loadTabRoomSession,
  rememberPeerIdForRoom,
  savePersistedRoomSession,
  startRoomOwnershipResponder,
  type PersistedMatchJournal,
  type PersistedRoomSession,
} from '../utils/roomSession';
import { playChatSound } from '../utils/sound';
import { isKnownAppPath } from '../utils/routing';

const SIGNALING_WS_URL = (import.meta.env.VITE_SIGNALING_WS_URL as string | undefined) ?? '';
const NAME_STORAGE_KEY = 'opentabletop_player_name';
const AVATAR_STORAGE_KEY = 'opentabletop_player_avatar';
const PEER_ID_STORAGE_KEY = 'opentabletop_peer_id';
const MAX_CHAT_MESSAGES = 80;
const MAX_CHAT_LENGTH = 200;
const CHAT_RATE_LIMIT_MS = 300;
const HEARTBEAT_INTERVAL_MS = 15_000;
const STALE_PEER_MS = 40_000;

export type AppMode = 'idle' | 'online-lobby' | 'online-game';
export type PlayerRole = 'host' | 'guest';

interface StoreState {
  wasmReady: boolean;
  mode: AppMode;
  role: PlayerRole;
  connecting: boolean;
  onlineEnabled: boolean;
  inviteRoomCode: string | null;
  roomCode: string | null;
  myPeerId: string;
  myName: string;
  myAvatar: string;
  lobbyPlayers: LobbyPlayer[];
  matchSettings: MatchSettings;
  presenceByPlayerId: Record<string, PresenceStatus>;
  rematchVotes: Record<string, RematchVote>;
  chatMessages: ChatMessage[];
  unreadChatCount: number;
  chatOpen: boolean;
  activeViewerId: string;
  view: PlayerView | null;
  errorMessage: string | null;
  hostNotice: string | null;
}

let engineInstance: WasmScala40Engine | null = null;
let wasmInitPromise: Promise<void> | null = null;
let roomClient: P2PRoomClient | null = null;
let currentMatchJournal: PersistedMatchJournal | null = null;
let resumeAttempted = false;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let visibilityBound = false;

const seatIdByTransportPeerId = new Map<string, string>();
const transportPeerIdBySeatId = new Map<string, string>();
const lastHeartbeatBySeat = new Map<string, number>();
const lastChatAtBySeat = new Map<string, number>();

const state = reactive<StoreState>({
  wasmReady: false,
  mode: 'idle',
  role: 'host',
  connecting: false,
  onlineEnabled: SIGNALING_WS_URL.length > 0,
  inviteRoomCode: readInviteCodeFromUrl(),
  roomCode: null,
  myPeerId: loadOrCreatePeerId(),
  myName: safeStorageGet(localStorage, NAME_STORAGE_KEY) ?? '',
  myAvatar: safeStorageGet(localStorage, AVATAR_STORAGE_KEY) ?? DEFAULT_AVATAR_ID,
  lobbyPlayers: [],
  matchSettings: { scoring_enabled: true, point_limit: null },
  presenceByPlayerId: {},
  rematchVotes: {},
  chatMessages: [],
  unreadChatCount: 0,
  chatOpen: false,
  activeViewerId: '',
  view: null,
  errorMessage: null,
  hostNotice: null,
});

if (typeof window !== 'undefined') {
  startRoomOwnershipResponder(() => ({ roomCode: state.roomCode, peerId: state.myPeerId }));
  bindPresenceLifecycle();
  if (SIGNALING_WS_URL.length > 0 && isKnownAppPath(window.location.pathname)) {
    void tryAutoResumeSession();
  }
}

/** Reads a valid 4-character `?room=XXXX` invite code from the browser URL. */
function readInviteCodeFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  if (!raw) {
    return null;
  }
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.length === 4 ? cleaned : null;
}

/** Updates or clears the `?room=` query parameter without reloading the page. */
function syncUrlRoomParam(roomCode: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  const url = new URL(window.location.href);
  if (roomCode) {
    url.searchParams.set('room', roomCode);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', url.toString());
}

/** Loads a persistent per-tab peer ID from sessionStorage or creates a fresh UUID. */
function loadOrCreatePeerId(): string {
  if (typeof window === 'undefined') {
    return 'peer-local';
  }
  const existing = safeStorageGet(sessionStorage, PEER_ID_STORAGE_KEY);
  if (existing) {
    return existing;
  }
  const generated = crypto.randomUUID();
  safeStorageSet(sessionStorage, PEER_ID_STORAGE_KEY, generated);
  return generated;
}

/** Reads a key from Web Storage safely, returning null if blocked. */
function safeStorageGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a key to Web Storage safely, ignoring quota or privacy restrictions. */
function safeStorageSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage errors in private browsing modes.
  }
}

/** Loads and initializes the Rust WebAssembly module once. */
async function ensureWasmInitialized(): Promise<void> {
  if (state.wasmReady) {
    return;
  }
  if (!wasmInitPromise) {
    wasmInitPromise = initWasm().then(() => {
      state.wasmReady = true;
    });
  }
  await wasmInitPromise;
}

/** Generates a 64-bit BigInt seed using the browser crypto API. */
function generateRandomSeed(): bigint {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  const high = BigInt(bytes[0] ?? 1) << 32n;
  const low = BigInt(bytes[1] ?? 1);
  return high | low;
}

/** Formats unknown WASM or network error values into a readable message. */
function extractErrorMessage(err: unknown): string {
  if (typeof err === 'string') {
    return err;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Errore imprevisto nel motore di gioco';
}

/** Returns `'away'` when the current tab is hidden, otherwise `'online'`. */
function localVisibilityState(): 'online' | 'away' {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return 'away';
  }
  return 'online';
}

/** Strips control characters, trims whitespace, and caps a chat message length. */
function sanitizeChatText(raw: string): string {
  return Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
}

/** Binds document visibility listeners once to report online/away presence accurately. */
function bindPresenceLifecycle(): void {
  if (visibilityBound || typeof document === 'undefined') {
    return;
  }
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (state.mode === 'idle' || !roomClient) {
      return;
    }
    if (state.role === 'host') {
      setPresenceStatus(state.myPeerId, localVisibilityState());
      broadcastPresenceSync();
      return;
    }
    roomClient.sendToHost({
      type: 'presence_ping',
      state: localVisibilityState(),
    });
  });
}

/** Starts the lightweight P2P-only heartbeat timer for zero-cost presence checks. */
function startHeartbeatLoop(): void {
  stopHeartbeatLoop();
  heartbeatTimer = setInterval(() => {
    if (state.mode === 'idle' || !roomClient) {
      return;
    }
    if (state.role === 'guest') {
      const hostLink = state.lobbyPlayers.find((p) => p.id === state.myPeerId);
      // Send heartbeats only over direct P2P DataChannel so AWS signaling cost stays $0.
      if (hostLink?.transport === 'p2p') {
        roomClient.sendToHost({ type: 'presence_ping', state: localVisibilityState() });
      }
      return;
    }
    pruneStalePeerPresence();
  }, HEARTBEAT_INTERVAL_MS);
}

/** Stops the active presence heartbeat timer. */
function stopHeartbeatLoop(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

/** Marks P2P-only peers as offline if their heartbeat has timed out without signaling backup. */
function pruneStalePeerPresence(): void {
  const now = Date.now();
  let changed = false;
  for (const player of state.lobbyPlayers) {
    if (player.is_host) {
      continue;
    }
    const lastSeen = lastHeartbeatBySeat.get(player.id) ?? 0;
    const transportId = resolveTransportPeerId(player.id);
    const hasLink = roomClient?.hasActivePeer(transportId) ?? false;
    if (!hasLink && state.presenceByPlayerId[player.id] !== 'offline') {
      state.presenceByPlayerId[player.id] = 'offline';
      changed = true;
    } else if (
      lastSeen > 0 &&
      now - lastSeen > STALE_PEER_MS &&
      player.transport === 'p2p' &&
      !hasLink &&
      state.presenceByPlayerId[player.id] !== 'offline'
    ) {
      state.presenceByPlayerId[player.id] = 'offline';
      changed = true;
    }
  }
  if (changed) {
    broadcastPresenceSync();
  }
}

/** Sets a player's presence status and updates last-seen timestamp when active. */
function setPresenceStatus(seatId: string, status: PresenceStatus): void {
  state.presenceByPlayerId[seatId] = status;
  if (status !== 'offline') {
    lastHeartbeatBySeat.set(seatId, Date.now());
  }
}

/** Persists the user's preferred profile name and avatar for future visits. */
function saveLocalProfile(name: string, avatar: string): void {
  state.myName = name;
  state.myAvatar = avatar;
  safeStorageSet(localStorage, NAME_STORAGE_KEY, name);
  safeStorageSet(localStorage, AVATAR_STORAGE_KEY, avatar);
}

/** Clears seat-to-transport remapping tables when starting or leaving a room. */
function resetHostMappings(): void {
  seatIdByTransportPeerId.clear();
  transportPeerIdBySeatId.clear();
  lastHeartbeatBySeat.clear();
  lastChatAtBySeat.clear();
}

/** Resolves a transport peer ID to its authoritative match seat ID. */
function resolveSeatId(transportPeerId: string): string {
  return seatIdByTransportPeerId.get(transportPeerId) ?? transportPeerId;
}

/** Resolves an authoritative seat ID to the currently attached transport peer ID. */
function resolveTransportPeerId(seatId: string): string {
  return transportPeerIdBySeatId.get(seatId) ?? seatId;
}

/** Saves the current active room snapshot so mobile close/reload restores seamlessly. */
function persistCurrentSession(): void {
  if (!state.roomCode || state.mode === 'idle') {
    return;
  }
  rememberPeerIdForRoom(state.roomCode, state.myPeerId);
  savePersistedRoomSession({
    roomCode: state.roomCode,
    role: state.role,
    peerId: state.myPeerId,
    name: state.myName,
    avatar: state.myAvatar,
    lobbyPlayers: state.lobbyPlayers.map((p) => ({ ...p })),
    match: currentMatchJournal,
    savedAt: Date.now(),
  });
}

/** Records a successfully applied match action into the replay journal and persists it. */
function recordMatchAction(playerId: string, action: GameAction): void {
  if (!currentMatchJournal) {
    return;
  }
  currentMatchJournal.actions.push({ playerId, action });
  persistCurrentSession();
}

/** Checks tab and shared storage once on load to reclaim a room after mobile browser close. */
async function tryAutoResumeSession(): Promise<void> {
  if (resumeAttempted) {
    return;
  }
  resumeAttempted = true;

  const tabSession = loadTabRoomSession();
  if (tabSession && (!state.inviteRoomCode || state.inviteRoomCode === tabSession.roomCode)) {
    await resumePersistedSession(tabSession);
    return;
  }

  const shared = loadSharedRoomSession();
  if (!shared || (state.inviteRoomCode && state.inviteRoomCode !== shared.roomCode)) {
    return;
  }
  const claimedElsewhere = await isRoomClaimedByAnotherTab(shared.roomCode, shared.peerId);
  if (!claimedElsewhere && state.mode === 'idle') {
    await resumePersistedSession(shared);
  }
}

/** Restores either a Host or Guest room session from a saved snapshot. */
async function resumePersistedSession(session: PersistedRoomSession): Promise<void> {
  state.myPeerId = session.peerId;
  safeStorageSet(sessionStorage, PEER_ID_STORAGE_KEY, session.peerId);
  saveLocalProfile(session.name, session.avatar);
  state.role = session.role;
  state.errorMessage = null;
  state.hostNotice = null;
  state.connecting = true;

  if (session.role === 'guest') {
    await joinOnlineRoom(session.roomCode, session.name, session.avatar);
    return;
  }

  try {
    await ensureWasmInitialized();
    resetHostMappings();
    state.roomCode = session.roomCode;
    state.inviteRoomCode = session.roomCode;
    state.lobbyPlayers =
      session.lobbyPlayers.length > 0
        ? session.lobbyPlayers.map((p) => ({ ...p }))
        : [
            {
              id: session.peerId,
              name: session.name,
              avatar: session.avatar,
              is_host: true,
              transport: 'host',
            },
          ];
    setPresenceStatus(session.peerId, localVisibilityState());
    for (const player of state.lobbyPlayers) {
      if (!player.is_host) {
        state.presenceByPlayerId[player.id] = 'offline';
      }
    }

    if (session.match) {
      replayHostMatchJournal(session.match, session.peerId);
    } else {
      state.mode = 'online-lobby';
    }
    syncUrlRoomParam(session.roomCode);

    roomClient?.disconnect();
    roomClient = createRoomClient();
    startHeartbeatLoop();
    await roomClient.hostRoom(SIGNALING_WS_URL, state.myPeerId, session.roomCode);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Reconstructs the Host WASM engine deterministically from a persisted action journal. */
function replayHostMatchJournal(journal: PersistedMatchJournal, hostPeerId: string): void {
  engineInstance?.free();
  const settings = journal.settings ?? { scoring_enabled: false, point_limit: null };
  state.matchSettings = { ...settings };
  const rebuilt = new WasmScala40Engine(
    JSON.stringify(journal.players),
    BigInt(journal.seed),
    JSON.stringify(settings),
  );
  for (const entry of journal.actions) {
    rebuilt.apply_action(entry.playerId, JSON.stringify(entry.action));
  }
  engineInstance = rebuilt;
  currentMatchJournal = {
    players: journal.players.map((p) => ({ ...p })),
    seed: journal.seed,
    settings: { ...settings },
    actions: [...journal.actions],
  };
  state.mode = 'online-game';
  state.activeViewerId = hostPeerId;
  state.view = JSON.parse(rebuilt.view_for(hostPeerId)) as PlayerView;
}

/** Lazily creates the P2P room transport wired to reactive store handlers. */
function createRoomClient(): P2PRoomClient {
  return new P2PRoomClient({
    onRoomCreated: (roomCode) => {
      const sameRoom = state.roomCode === roomCode && state.mode !== 'idle';
      state.connecting = false;
      state.errorMessage = null;
      state.roomCode = roomCode;
      state.inviteRoomCode = roomCode;
      if (!sameRoom) {
        state.mode = 'online-lobby';
        state.lobbyPlayers = [
          {
            id: state.myPeerId,
            name: state.myName,
            avatar: state.myAvatar,
            is_host: true,
            transport: 'host',
          },
        ];
        state.presenceByPlayerId = { [state.myPeerId]: localVisibilityState() };
      }
      syncUrlRoomParam(roomCode);
      persistCurrentSession();
    },
    onRoomJoined: (roomCode) => {
      const keepMatchView = state.roomCode === roomCode && state.view !== null;
      const sameLobby = state.roomCode === roomCode && state.mode === 'online-lobby';
      state.connecting = false;
      state.errorMessage = null;
      state.roomCode = roomCode;
      state.inviteRoomCode = roomCode;
      if (keepMatchView) {
        state.mode = 'online-game';
      } else if (!sameLobby) {
        state.mode = 'online-lobby';
        state.lobbyPlayers = [
          {
            id: state.myPeerId,
            name: state.myName,
            avatar: state.myAvatar,
            is_host: false,
            transport: 'relay',
          },
        ];
      }
      syncUrlRoomParam(roomCode);
      persistCurrentSession();
      sendGuestSyncRequest();
    },
    onPeerJoined: (peerId, name, avatar, transport) => {
      handleHostPeerJoined(peerId, name, avatar, transport);
    },
    onPeerTransportChange: (peerId, transport) => {
      handleTransportUpdate(peerId, transport);
    },
    onPeerChannelOpen: (peerId) => {
      handlePeerChannelOpen(peerId);
    },
    onPeerDisconnected: (peerId) => {
      handleHostPeerDisconnected(peerId);
    },
    onHostConnectionLost: () => {
      handleGuestHostLost();
    },
    onWireMessage: (fromPeerId, message) => {
      handleWireMessage(fromPeerId, message);
    },
    onError: (message) => {
      state.connecting = false;
      state.errorMessage = message;
    },
  });
}

/** Sends a `sync_request` from Guest to Host so reconnects immediately resume live state. */
function sendGuestSyncRequest(): void {
  if (state.role !== 'guest' || !roomClient) {
    return;
  }
  roomClient.sendToHost({
    type: 'sync_request',
    peer_id: state.myPeerId,
    name: state.myName,
    avatar: state.myAvatar,
  });
}

/** Re-syncs state immediately when a direct WebRTC DataChannel finishes opening. */
function handlePeerChannelOpen(peerId: string): void {
  if (state.role === 'guest') {
    sendGuestSyncRequest();
    return;
  }
  const seatId = resolveSeatId(peerId);
  if (state.lobbyPlayers.some((p) => p.id === seatId)) {
    setPresenceStatus(seatId, 'online');
    broadcastPresenceSync();
    sendFullStateToSeat(seatId);
  }
}

/** Marks the Host as offline locally on the Guest when both WS and DataChannel drop. */
function handleGuestHostLost(): void {
  if (state.role !== 'guest') {
    return;
  }
  const hostEntry = state.lobbyPlayers.find((p) => p.is_host);
  if (hostEntry) {
    state.presenceByPlayerId[hostEntry.id] = 'offline';
  }
}

/** Finds an existing offline seated player matching a reconnecting peer in a live match. */
function findReclaimableSeatId(peerId: string, name: string): string | null {
  if (state.lobbyPlayers.some((p) => p.id === peerId)) {
    return peerId;
  }
  const mapped = seatIdByTransportPeerId.get(peerId);
  if (mapped && state.lobbyPlayers.some((p) => p.id === mapped)) {
    return mapped;
  }
  const offlineGuests = state.lobbyPlayers.filter(
    (p) => !p.is_host && state.presenceByPlayerId[p.id] === 'offline',
  );
  const cleanName = name.trim().toLowerCase();
  if (cleanName) {
    const byName = offlineGuests.find((p) => p.name.trim().toLowerCase() === cleanName);
    if (byName) {
      return byName.id;
    }
  }
  if (offlineGuests.length === 1) {
    return offlineGuests[0]?.id ?? null;
  }
  return null;
}

/** Binds a transport peer ID to a match seat ID and notifies the Guest if remapped. */
function bindTransportToSeat(transportPeerId: string, seatId: string): void {
  if (transportPeerId !== seatId) {
    seatIdByTransportPeerId.set(transportPeerId, seatId);
    transportPeerIdBySeatId.set(seatId, transportPeerId);
    roomClient?.sendToPeer(transportPeerId, { type: 'seat_assigned', seat_id: seatId });
    return;
  }
  transportPeerIdBySeatId.set(seatId, seatId);
}

/** Adds or reconnects a Guest peer on the Host and pushes the latest lobby or match state. */
function handleHostPeerJoined(
  peerId: string,
  name: string,
  avatar: string,
  transport: PeerTransport,
): void {
  if (state.role !== 'host') {
    return;
  }

  if (state.mode === 'online-game' && engineInstance) {
    const seatId = findReclaimableSeatId(peerId, name);
    if (!seatId) {
      roomClient?.sendToPeer(peerId, {
        type: 'action_error',
        message: 'La partita è già in corso.',
      });
      return;
    }
    bindTransportToSeat(peerId, seatId);
    const seated = state.lobbyPlayers.find((p) => p.id === seatId);
    if (seated) {
      seated.transport = transport;
    }
    setPresenceStatus(seatId, 'online');
    if (state.errorMessage?.includes('disconnesso')) {
      state.errorMessage = null;
    }
    broadcastLobbySync();
    broadcastPresenceSync();
    sendFullStateToSeat(seatId);
    persistCurrentSession();
    return;
  }

  const existing = state.lobbyPlayers.find((p) => p.id === peerId);
  if (existing) {
    existing.name = name;
    existing.avatar = avatar;
    existing.transport = transport;
  } else if (state.lobbyPlayers.length < 4) {
    state.lobbyPlayers.push({
      id: peerId,
      name,
      avatar,
      is_host: false,
      transport,
    });
  }
  setPresenceStatus(peerId, 'online');
  broadcastLobbySync();
  broadcastPresenceSync();
  sendChatHistoryToSeat(peerId);
  persistCurrentSession();
}

/** Sends the complete live state snapshot (view, lobby, rematch, presence, chat) to one seat. */
function sendFullStateToSeat(seatId: string): void {
  if (!roomClient || !state.roomCode) {
    return;
  }
  const transportId = resolveTransportPeerId(seatId);
  roomClient.sendToPeer(transportId, {
    type: 'lobby_sync',
    room_code: state.roomCode,
    host_id: state.myPeerId,
    players: state.lobbyPlayers.map((p) => ({ ...p })),
    settings: { ...state.matchSettings },
  });
  roomClient.sendToPeer(transportId, {
    type: 'presence_sync',
    statuses: { ...state.presenceByPlayerId },
  });
  pushViewToSeat(seatId);
  if (state.view && state.view.phase === 'game_over') {
    roomClient.sendToPeer(transportId, {
      type: 'rematch_sync',
      round_number: state.view.round_number,
      votes: { ...state.rematchVotes },
    });
  }
  sendChatHistoryToSeat(seatId);
}

/** Updates a peer's transport indicator (`p2p` vs `relay`) and syncs lobby display. */
function handleTransportUpdate(peerId: string, transport: PeerTransport): void {
  const targetId = state.role === 'host' ? resolveSeatId(peerId) : state.myPeerId;
  const entry = state.lobbyPlayers.find((p) => p.id === targetId);
  if (!entry) {
    return;
  }
  entry.transport = transport;
  if (state.role === 'host' && state.mode === 'online-lobby') {
    broadcastLobbySync();
  }
}

/** Handles Guest disconnects cleanly in lobby or mid-match and broadcasts offline presence. */
function handleHostPeerDisconnected(peerId: string): void {
  if (state.role !== 'host') {
    return;
  }
  const seatId = resolveSeatId(peerId);
  if (state.mode === 'online-lobby') {
    state.lobbyPlayers = state.lobbyPlayers.filter((p) => p.id !== seatId);
    delete state.presenceByPlayerId[seatId];
    broadcastLobbySync();
    broadcastPresenceSync();
    persistCurrentSession();
    return;
  }
  setPresenceStatus(seatId, 'offline');
  broadcastPresenceSync();
  if (state.mode === 'online-game' && state.view && state.view.phase !== 'game_over') {
    const disconnectedName = state.lobbyPlayers.find((p) => p.id === seatId)?.name ?? 'Un giocatore';
    state.errorMessage = `${disconnectedName} si è disconnesso. Può rientrare usando lo stesso link.`;
  }
}

/** Routes incoming P2P/relay wire messages with sender authentication for both roles. */
function handleWireMessage(fromPeerId: string, message: WireMessage): void {
  if (state.role === 'guest' && fromPeerId !== '__host__') {
    return;
  }
  if (state.role === 'guest') {
    handleGuestWireMessage(message);
    return;
  }
  handleHostWireMessage(fromPeerId, message);
}

/** Handles authoritative Host-to-Guest wire messages. */
function handleGuestWireMessage(message: WireMessage): void {
  switch (message.type) {
    case 'lobby_sync':
      state.roomCode = message.room_code;
      state.lobbyPlayers = message.players;
      state.matchSettings = { ...message.settings };
      persistCurrentSession();
      return;
    case 'seat_assigned':
      state.myPeerId = message.seat_id;
      state.activeViewerId = message.seat_id;
      safeStorageSet(sessionStorage, PEER_ID_STORAGE_KEY, message.seat_id);
      if (state.roomCode) {
        rememberPeerIdForRoom(state.roomCode, message.seat_id);
      }
      roomClient?.updateGuestPeerId(message.seat_id);
      persistCurrentSession();
      return;
    case 'presence_sync':
      state.presenceByPlayerId = { ...message.statuses };
      return;
    case 'rematch_sync':
      if (state.view && message.round_number === state.view.round_number) {
        state.rematchVotes = { ...message.votes };
      }
      return;
    case 'chat_broadcast':
      appendChatMessage(message.message);
      return;
    case 'chat_history':
      state.chatMessages = message.messages.slice(-MAX_CHAT_MESSAGES);
      return;
    case 'player_view': {
      const roundChanged = state.view !== null && state.view.round_number !== message.view.round_number;
      state.view = message.view;
      state.activeViewerId = state.myPeerId;
      state.mode = 'online-game';
      state.errorMessage = null;
      if (roundChanged || message.view.phase !== 'game_over') {
        state.rematchVotes = {};
      }
      persistCurrentSession();
      return;
    }
    case 'action_error':
      state.errorMessage = message.message;
      return;
    case 'host_closing':
      state.hostNotice = message.message;
      return;
    default:
      return;
  }
}

/** Handles authenticated Guest-to-Host wire messages. */
function handleHostWireMessage(fromPeerId: string, message: WireMessage): void {
  const seatId = resolveSeatId(fromPeerId);
  switch (message.type) {
    case 'sync_request':
      handleHostPeerJoined(fromPeerId, message.name, message.avatar, 'relay');
      return;
    case 'presence_ping':
      if (state.lobbyPlayers.some((p) => p.id === seatId)) {
        setPresenceStatus(seatId, message.state);
        broadcastPresenceSync();
      }
      return;
    case 'profile_update': {
      const target = state.lobbyPlayers.find((p) => p.id === seatId && !p.is_host);
      if (target) {
        const cleanName = message.name.trim().slice(0, 20);
        const cleanAvatar = message.avatar.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
        if (cleanName) {
          target.name = cleanName;
        }
        if (cleanAvatar) {
          target.avatar = cleanAvatar;
        }
        broadcastLobbySync();
        persistCurrentSession();
      }
      return;
    }
    case 'rematch_vote':
      applyRematchVote(seatId, message.status);
      return;
    case 'chat_send':
      handleHostChatSend(seatId, message.text);
      return;
    case 'game_action':
      applyHostAction(seatId, message.action);
      return;
    default:
      return;
  }
}

/** Broadcasts the authoritative waiting room roster and settings to all connected Guests. */
function broadcastLobbySync(): void {
  if (!roomClient || !state.roomCode || state.role !== 'host') {
    return;
  }
  roomClient.broadcastToGuests({
    type: 'lobby_sync',
    room_code: state.roomCode,
    host_id: state.myPeerId,
    players: state.lobbyPlayers.map((p) => ({ ...p })),
    settings: { ...state.matchSettings },
  });
}

/** Broadcasts real-time presence statuses to all connected Guests. */
function broadcastPresenceSync(): void {
  if (!roomClient || state.role !== 'host') {
    return;
  }
  roomClient.broadcastToGuests({
    type: 'presence_sync',
    statuses: { ...state.presenceByPlayerId },
  });
}

/** Broadcasts current rematch vote map for the active ended round. */
function broadcastRematchSync(): void {
  if (!roomClient || !state.view || state.role !== 'host') {
    return;
  }
  roomClient.broadcastToGuests({
    type: 'rematch_sync',
    round_number: state.view.round_number,
    votes: { ...state.rematchVotes },
  });
}

/** Sends a single seated player's filtered `PlayerView` from the Host engine. */
function pushViewToSeat(seatId: string): void {
  if (!engineInstance || !roomClient) {
    return;
  }
  try {
    const view = JSON.parse(engineInstance.view_for(seatId)) as PlayerView;
    const transportId = resolveTransportPeerId(seatId);
    roomClient.sendToPeer(transportId, { type: 'player_view', view });
  } catch {
    // Peer is not a seated player in this round.
  }
}

/** Refreshes the Host's own view and sends filtered views to every seated Guest. */
function broadcastAllViews(): void {
  if (!engineInstance) {
    return;
  }
  const hostJson = engineInstance.view_for(state.myPeerId);
  state.view = JSON.parse(hostJson) as PlayerView;
  state.activeViewerId = state.myPeerId;

  for (const player of state.lobbyPlayers) {
    if (!player.is_host) {
      pushViewToSeat(player.id);
    }
  }
}

/** Sends recent chat history to a single joining or reconnecting seat. */
function sendChatHistoryToSeat(seatId: string): void {
  if (!roomClient || state.chatMessages.length === 0) {
    return;
  }
  const transportId = resolveTransportPeerId(seatId);
  roomClient.sendToPeer(transportId, {
    type: 'chat_history',
    messages: state.chatMessages.slice(-MAX_CHAT_MESSAGES),
  });
}

/** Appends a chat message, updates unread counter when closed, and plays a soft pop sound. */
function appendChatMessage(message: ChatMessage): void {
  if (state.chatMessages.some((entry) => entry.id === message.id)) {
    return;
  }
  state.chatMessages.push(message);
  if (state.chatMessages.length > MAX_CHAT_MESSAGES) {
    state.chatMessages.splice(0, state.chatMessages.length - MAX_CHAT_MESSAGES);
  }
  if (message.sender_id !== state.myPeerId && !state.chatOpen) {
    state.unreadChatCount += 1;
    playChatSound();
  }
}

/** Validates, rate-limits, stores, and broadcasts a chat message on the Host. */
function handleHostChatSend(seatId: string, rawText: string): void {
  if (!roomClient) {
    return;
  }
  const text = sanitizeChatText(rawText);
  if (!text) {
    return;
  }
  const now = Date.now();
  const prevAt = lastChatAtBySeat.get(seatId) ?? 0;
  if (now - prevAt < CHAT_RATE_LIMIT_MS) {
    return;
  }
  lastChatAtBySeat.set(seatId, now);

  const sender = state.lobbyPlayers.find((p) => p.id === seatId);
  if (!sender) {
    return;
  }
  const message: ChatMessage = {
    id: crypto.randomUUID(),
    sender_id: seatId,
    sender_name: sender.name,
    sender_avatar: sender.avatar,
    text,
    timestamp: now,
  };
  appendChatMessage(message);
  roomClient.broadcastToGuests({ type: 'chat_broadcast', message });
}

/** Applies a rematch vote on the Host and starts the next hand only once all players accept. */
function applyRematchVote(seatId: string, status: RematchVote | 'cancel'): void {
  if (!engineInstance || !state.view || state.view.phase !== 'game_over') {
    return;
  }
  if (!state.view.players.some((p) => p.id === seatId)) {
    return;
  }

  if (status === 'cancel') {
    delete state.rematchVotes[seatId];
  } else {
    state.rematchVotes[seatId] = status;
  }
  broadcastRematchSync();

  const allAccepted = state.view.players.every((p) => state.rematchVotes[p.id] === 'accepted');
  if (!allAccepted) {
    return;
  }
  try {
    engineInstance.apply_action(state.myPeerId, JSON.stringify({ type: 'start_new_round' }));
    recordMatchAction(state.myPeerId, { type: 'start_new_round' });
    state.rematchVotes = {};
    broadcastAllViews();
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Applies a Guest's action on the Host engine, returning an error to that Guest if invalid. */
function applyHostAction(seatId: string, action: GameAction): void {
  if (!engineInstance || !roomClient) {
    return;
  }
  if (action.type === 'start_new_round') {
    applyRematchVote(seatId, 'accepted');
    return;
  }
  try {
    engineInstance.apply_action(seatId, JSON.stringify(action));
    recordMatchAction(seatId, action);
    broadcastAllViews();
  } catch (err: unknown) {
    const transportId = resolveTransportPeerId(seatId);
    roomClient.sendToPeer(transportId, {
      type: 'action_error',
      message: extractErrorMessage(err),
    });
  }
}

/** Opens a new online room as Host and enters the waiting room. */
async function createOnlineRoom(name: string, avatar: string): Promise<void> {
  if (!state.onlineEnabled) {
    return;
  }
  resetHostMappings();
  state.errorMessage = null;
  state.hostNotice = null;
  state.connecting = true;
  state.role = 'host';
  state.chatMessages = [];
  state.unreadChatCount = 0;
  state.rematchVotes = {};
  currentMatchJournal = null;
  saveLocalProfile(name, avatar);

  try {
    await ensureWasmInitialized();
    roomClient?.disconnect();
    roomClient = createRoomClient();
    startHeartbeatLoop();
    await roomClient.hostRoom(SIGNALING_WS_URL, state.myPeerId);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Joins an existing online room as Guest, reclaiming a remembered seat UUID when unused. */
async function joinOnlineRoom(roomCode: string, name: string, avatar: string): Promise<void> {
  if (!state.onlineEnabled) {
    return;
  }
  const normalizedCode = roomCode.trim().toUpperCase();
  const rememberedPeerId = loadPeerIdForRoom(normalizedCode);
  if (rememberedPeerId && rememberedPeerId !== state.myPeerId) {
    const claimedElsewhere = await isRoomClaimedByAnotherTab(normalizedCode, rememberedPeerId);
    if (!claimedElsewhere) {
      state.myPeerId = rememberedPeerId;
      safeStorageSet(sessionStorage, PEER_ID_STORAGE_KEY, rememberedPeerId);
    }
  }

  state.errorMessage = null;
  state.hostNotice = null;
  state.connecting = true;
  state.role = 'guest';
  state.rematchVotes = {};
  currentMatchJournal = null;
  saveLocalProfile(name, avatar);
  rememberPeerIdForRoom(normalizedCode, state.myPeerId);

  try {
    roomClient?.disconnect();
    roomClient = createRoomClient();
    startHeartbeatLoop();
    await roomClient.joinRoom(SIGNALING_WS_URL, normalizedCode, state.myPeerId, name, avatar);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Updates configurable match settings in the waiting room (Host only). */
function updateMatchSettings(partial: Partial<MatchSettings>): void {
  if (state.role !== 'host' || state.mode !== 'online-lobby') {
    return;
  }
  const next: MatchSettings = {
    scoring_enabled: partial.scoring_enabled ?? state.matchSettings.scoring_enabled,
    point_limit:
      partial.point_limit !== undefined ? partial.point_limit : state.matchSettings.point_limit,
  };
  if (!next.scoring_enabled) {
    next.point_limit = null;
  }
  state.matchSettings = next;
  broadcastLobbySync();
  persistCurrentSession();
}

/** Updates your profile avatar while waiting in the online lobby and broadcasts it. */
function updateLobbyAvatar(avatar: string): void {
  saveLocalProfile(state.myName || 'Giocatore', avatar);
  const selfEntry = state.lobbyPlayers.find((p) => p.id === state.myPeerId);
  if (selfEntry) {
    selfEntry.avatar = avatar;
  }
  if (state.role === 'host') {
    broadcastLobbySync();
    persistCurrentSession();
    return;
  }
  roomClient?.updateGuestProfile(state.myName, avatar);
  roomClient?.sendToHost({
    type: 'profile_update',
    peer_id: state.myPeerId,
    name: state.myName,
    avatar,
  });
  persistCurrentSession();
}

/** Starts an online Scala 40 match (Host only) with all seated lobby players and settings. */
async function startOnlineMatch(): Promise<void> {
  if (state.role !== 'host' || state.lobbyPlayers.length < 2) {
    return;
  }
  state.errorMessage = null;
  state.hostNotice = null;
  state.rematchVotes = {};
  try {
    await ensureWasmInitialized();
    const players: PlayerInfo[] = state.lobbyPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
    }));
    const seed = generateRandomSeed();
    const settings = { ...state.matchSettings };
    engineInstance?.free();
    engineInstance = new WasmScala40Engine(
      JSON.stringify(players),
      seed,
      JSON.stringify(settings),
    );
    currentMatchJournal = {
      players: players.map((p) => ({ ...p })),
      seed: seed.toString(),
      settings,
      actions: [],
    };
    state.mode = 'online-game';
    broadcastAllViews();
    persistCurrentSession();
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Dispatches a player action to the Host WASM engine or forwards it from Guest to Host. */
function dispatchAction(action: GameAction): boolean {
  state.errorMessage = null;

  if (state.mode !== 'online-game') {
    return false;
  }
  if (action.type === 'start_new_round') {
    voteRematch('accepted');
    return true;
  }
  if (state.role === 'guest') {
    roomClient?.sendToHost({
      type: 'game_action',
      player_id: state.myPeerId,
      action,
    });
    return true;
  }
  if (!engineInstance || !state.activeViewerId) {
    return false;
  }
  try {
    engineInstance.apply_action(state.activeViewerId, JSON.stringify(action));
    recordMatchAction(state.activeViewerId, action);
    broadcastAllViews();
    return true;
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
    return false;
  }
}

/** Submits a rematch vote (`accepted`, `declined`, or `cancel`) without jumping straight in. */
function voteRematch(status: RematchVote | 'cancel'): void {
  if (state.mode !== 'online-game' || !state.view || state.view.phase !== 'game_over') {
    return;
  }
  if (state.role === 'guest') {
    if (status === 'cancel') {
      delete state.rematchVotes[state.myPeerId];
    } else {
      state.rematchVotes[state.myPeerId] = status;
    }
    roomClient?.sendToHost({ type: 'rematch_vote', status });
    return;
  }
  applyRematchVote(state.myPeerId, status);
}

/** Sends a chat message to everyone in the current room over P2P/relay. */
function sendChatMessage(rawText: string): void {
  if (state.mode === 'idle' || !roomClient) {
    return;
  }
  const text = sanitizeChatText(rawText);
  if (!text) {
    return;
  }
  if (state.role === 'host') {
    handleHostChatSend(state.myPeerId, text);
    return;
  }
  roomClient.sendToHost({ type: 'chat_send', text });
}

/** Opens or closes the room chat panel and clears unread badges when opening. */
function setChatOpen(open: boolean): void {
  state.chatOpen = open;
  if (open) {
    state.unreadChatCount = 0;
  }
}

/** Forfeits the current hand (automatic loss) while staying in the room for Play Again. */
function forfeitAndStay(): void {
  if (state.mode !== 'online-game') {
    return;
  }
  dispatchAction({ type: 'forfeit' });
}

/** Forfeits the current hand, briefly flushes the message over the wire, then leaves to home. */
async function forfeitAndLeave(): Promise<void> {
  if (state.mode === 'online-game' && state.view?.phase !== 'game_over') {
    if (state.role === 'host' && engineInstance) {
      try {
        engineInstance.apply_action(state.myPeerId, JSON.stringify({ type: 'forfeit' }));
        recordMatchAction(state.myPeerId, { type: 'forfeit' });
        broadcastAllViews();
        roomClient?.broadcastToGuests({
          type: 'host_closing',
          message: 'L’host ha chiuso la stanza.',
        });
      } catch {
        // Proceed with leaving cleanly even if already ended.
      }
    } else if (state.role === 'guest') {
      roomClient?.sendToHost({
        type: 'game_action',
        player_id: state.myPeerId,
        action: { type: 'forfeit' },
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 140));
  }
  leaveTable();
}

/** Clears the current error message. */
function clearError(): void {
  state.errorMessage = null;
}

/** Clears an incoming invite code so the user can create a fresh room instead. */
function clearInviteCode(): void {
  state.inviteRoomCode = null;
  state.errorMessage = null;
  syncUrlRoomParam(null);
}

/** Explicitly closes the room on the server (if Host) and returns to the entry lobby. */
function leaveTable(): void {
  stopHeartbeatLoop();
  if (state.role === 'host' && state.roomCode) {
    roomClient?.closeRoom(state.roomCode, state.myPeerId);
  }
  roomClient?.disconnect();
  roomClient = null;
  engineInstance?.free();
  engineInstance = null;
  currentMatchJournal = null;
  resetHostMappings();
  clearPersistedRoomSession();
  state.mode = 'idle';
  state.role = 'host';
  state.connecting = false;
  state.roomCode = null;
  state.inviteRoomCode = null;
  state.lobbyPlayers = [];
  state.presenceByPlayerId = {};
  state.rematchVotes = {};
  state.chatMessages = [];
  state.unreadChatCount = 0;
  state.chatOpen = false;
  state.view = null;
  state.activeViewerId = '';
  state.errorMessage = null;
  state.hostNotice = null;
  syncUrlRoomParam(null);
}

/** Returns the reactive Scala 40 game store and room actions. */
export function useGameStore() {
  const isMyTurn = computed(
    () => state.view !== null && state.view.current_turn_player_id === state.activeViewerId,
  );
  const hasDirectP2p = computed(() =>
    state.lobbyPlayers.some((p) => p.transport === 'p2p'),
  );

  return {
    state,
    isMyTurn,
    hasDirectP2p,
    createOnlineRoom,
    joinOnlineRoom,
    updateMatchSettings,
    updateLobbyAvatar,
    startOnlineMatch,
    dispatchAction,
    voteRematch,
    sendChatMessage,
    setChatOpen,
    forfeitAndStay,
    forfeitAndLeave,
    clearError,
    clearInviteCode,
    leaveTable,
  };
}
