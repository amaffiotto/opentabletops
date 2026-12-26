import { computed, reactive } from 'vue';
import initWasm, { WasmScala40Engine } from '../wasm/opentabletop_engine';
import { P2PRoomClient } from '../network/p2pRoom';
import type { LobbyPlayer, PeerTransport, WireMessage } from '../network/protocol';
import type { GameAction, PlayerInfo, PlayerView } from '../types/scala40';
import { DEFAULT_AVATAR_ID } from '../utils/avatars';
import {
  clearPersistedRoomSession,
  isRoomClaimedByAnotherTab,
  loadSharedRoomSession,
  loadTabRoomSession,
  savePersistedRoomSession,
  startRoomOwnershipResponder,
  type PersistedMatchJournal,
  type PersistedRoomSession,
} from '../utils/roomSession';

const SIGNALING_WS_URL = (import.meta.env.VITE_SIGNALING_WS_URL as string | undefined) ?? '';
const NAME_STORAGE_KEY = 'opentabletop_player_name';
const AVATAR_STORAGE_KEY = 'opentabletop_player_avatar';
const PEER_ID_STORAGE_KEY = 'opentabletop_peer_id';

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
  activeViewerId: '',
  view: null,
  errorMessage: null,
  hostNotice: null,
});

if (typeof window !== 'undefined') {
  startRoomOwnershipResponder(() => ({ roomCode: state.roomCode, peerId: state.myPeerId }));
  if (SIGNALING_WS_URL.length > 0) {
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

/** Persists the user's preferred profile name and avatar for future visits. */
function saveLocalProfile(name: string, avatar: string): void {
  state.myName = name;
  state.myAvatar = avatar;
  safeStorageSet(localStorage, NAME_STORAGE_KEY, name);
  safeStorageSet(localStorage, AVATAR_STORAGE_KEY, avatar);
}

/** Saves the current active room snapshot so mobile close/reload restores seamlessly. */
function persistCurrentSession(): void {
  if (!state.roomCode || state.mode === 'idle') {
    return;
  }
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

    if (session.match) {
      replayHostMatchJournal(session.match, session.peerId);
    } else {
      state.mode = 'online-lobby';
    }
    syncUrlRoomParam(session.roomCode);

    roomClient?.disconnect();
    roomClient = createRoomClient();
    await roomClient.hostRoom(SIGNALING_WS_URL, state.myPeerId, session.roomCode);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Reconstructs the Host WASM engine deterministically from a persisted action journal. */
function replayHostMatchJournal(journal: PersistedMatchJournal, hostPeerId: string): void {
  engineInstance?.free();
  const rebuilt = new WasmScala40Engine(JSON.stringify(journal.players), BigInt(journal.seed));
  for (const entry of journal.actions) {
    rebuilt.apply_action(entry.playerId, JSON.stringify(entry.action));
  }
  engineInstance = rebuilt;
  currentMatchJournal = {
    players: journal.players.map((p) => ({ ...p })),
    seed: journal.seed,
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
      }
      syncUrlRoomParam(roomCode);
      persistCurrentSession();
    },
    onRoomJoined: (roomCode) => {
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
            is_host: false,
            transport: 'relay',
          },
        ];
      }
      syncUrlRoomParam(roomCode);
      persistCurrentSession();
    },
    onPeerJoined: (peerId, name, avatar, transport) => {
      handleHostPeerJoined(peerId, name, avatar, transport);
    },
    onPeerTransportChange: (peerId, transport) => {
      handleTransportUpdate(peerId, transport);
    },
    onPeerDisconnected: (peerId) => {
      handleHostPeerDisconnected(peerId);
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

/** Adds or updates a Guest peer on the Host and immediately pushes lobby or match state. */
function handleHostPeerJoined(
  peerId: string,
  name: string,
  avatar: string,
  transport: PeerTransport,
): void {
  if (state.role !== 'host') {
    return;
  }

  const existing = state.lobbyPlayers.find((p) => p.id === peerId);
  if (existing) {
    existing.name = name;
    existing.avatar = avatar;
    existing.transport = transport;
  } else if (state.mode === 'online-lobby' && state.lobbyPlayers.length < 4) {
    state.lobbyPlayers.push({
      id: peerId,
      name,
      avatar,
      is_host: false,
      transport,
    });
  }

  broadcastLobbySync();
  persistCurrentSession();

  if (state.mode === 'online-game' && engineInstance) {
    pushViewToPeer(peerId);
  }
}

/** Updates a peer's transport indicator (`p2p` vs `relay`) and syncs lobby display. */
function handleTransportUpdate(peerId: string, transport: PeerTransport): void {
  const targetId = state.role === 'host' ? peerId : state.myPeerId;
  const entry = state.lobbyPlayers.find((p) => p.id === targetId);
  if (!entry) {
    return;
  }
  entry.transport = transport;
  if (state.role === 'host' && state.mode === 'online-lobby') {
    broadcastLobbySync();
  }
}

/** Handles Guest disconnects cleanly in lobby or mid-match. */
function handleHostPeerDisconnected(peerId: string): void {
  if (state.role !== 'host') {
    return;
  }
  if (state.mode === 'online-lobby') {
    state.lobbyPlayers = state.lobbyPlayers.filter((p) => p.id !== peerId);
    broadcastLobbySync();
    persistCurrentSession();
    return;
  }
  if (state.mode === 'online-game' && state.view && state.view.phase !== 'game_over') {
    const disconnectedName = state.lobbyPlayers.find((p) => p.id === peerId)?.name ?? 'Un giocatore';
    state.errorMessage = `${disconnectedName} si è disconnesso. Può rientrare usando lo stesso link.`;
  }
}

/** Routes incoming P2P/relay wire messages with sender authentication for both roles. */
function handleWireMessage(fromPeerId: string, message: WireMessage): void {
  if (state.role === 'guest' && fromPeerId !== '__host__') {
    return;
  }

  if (message.type === 'lobby_sync' && state.role === 'guest') {
    state.roomCode = message.room_code;
    state.lobbyPlayers = message.players;
    persistCurrentSession();
    return;
  }

  if (message.type === 'profile_update' && state.role === 'host') {
    const target = state.lobbyPlayers.find((p) => p.id === fromPeerId && !p.is_host);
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

  if (message.type === 'player_view' && state.role === 'guest') {
    state.view = message.view;
    state.activeViewerId = state.myPeerId;
    state.mode = 'online-game';
    state.errorMessage = null;
    persistCurrentSession();
    return;
  }

  if (message.type === 'action_error' && state.role === 'guest') {
    state.errorMessage = message.message;
    return;
  }

  if (message.type === 'host_closing' && state.role === 'guest') {
    state.hostNotice = message.message;
    return;
  }

  if (message.type === 'game_action' && state.role === 'host') {
    applyHostAction(fromPeerId, message.action);
  }
}

/** Broadcasts the authoritative waiting room roster to all connected Guests. */
function broadcastLobbySync(): void {
  if (!roomClient || !state.roomCode || state.role !== 'host') {
    return;
  }
  roomClient.broadcastToGuests({
    type: 'lobby_sync',
    room_code: state.roomCode,
    host_id: state.myPeerId,
    players: state.lobbyPlayers.map((p) => ({ ...p })),
  });
}

/** Sends a single player's filtered `PlayerView` from the Host engine. */
function pushViewToPeer(peerId: string): void {
  if (!engineInstance || !roomClient) {
    return;
  }
  try {
    const view = JSON.parse(engineInstance.view_for(peerId)) as PlayerView;
    roomClient.sendToPeer(peerId, { type: 'player_view', view });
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
      pushViewToPeer(player.id);
    }
  }
}

/** Applies a Guest's action on the Host engine, returning an error to that Guest if invalid. */
function applyHostAction(fromPeerId: string, action: GameAction): void {
  if (!engineInstance || !roomClient) {
    return;
  }
  try {
    engineInstance.apply_action(fromPeerId, JSON.stringify(action));
    recordMatchAction(fromPeerId, action);
    broadcastAllViews();
  } catch (err: unknown) {
    roomClient.sendToPeer(fromPeerId, {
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
  state.errorMessage = null;
  state.hostNotice = null;
  state.connecting = true;
  state.role = 'host';
  currentMatchJournal = null;
  saveLocalProfile(name, avatar);

  try {
    await ensureWasmInitialized();
    roomClient?.disconnect();
    roomClient = createRoomClient();
    await roomClient.hostRoom(SIGNALING_WS_URL, state.myPeerId);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Joins an existing online room as Guest using the shared invite code. */
async function joinOnlineRoom(roomCode: string, name: string, avatar: string): Promise<void> {
  if (!state.onlineEnabled) {
    return;
  }
  state.errorMessage = null;
  state.hostNotice = null;
  state.connecting = true;
  state.role = 'guest';
  currentMatchJournal = null;
  saveLocalProfile(name, avatar);

  try {
    roomClient?.disconnect();
    roomClient = createRoomClient();
    await roomClient.joinRoom(SIGNALING_WS_URL, roomCode, state.myPeerId, name, avatar);
  } catch (err: unknown) {
    state.connecting = false;
    state.errorMessage = extractErrorMessage(err);
  }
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

/** Starts an online Scala 40 match (Host only) with all seated lobby players. */
async function startOnlineMatch(): Promise<void> {
  if (state.role !== 'host' || state.lobbyPlayers.length < 2) {
    return;
  }
  state.errorMessage = null;
  state.hostNotice = null;
  try {
    await ensureWasmInitialized();
    const players: PlayerInfo[] = state.lobbyPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
    }));
    const seed = generateRandomSeed();
    engineInstance?.free();
    engineInstance = new WasmScala40Engine(JSON.stringify(players), seed);
    currentMatchJournal = {
      players: players.map((p) => ({ ...p })),
      seed: seed.toString(),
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
  if (state.role === 'host' && state.roomCode) {
    roomClient?.closeRoom(state.roomCode, state.myPeerId);
  }
  roomClient?.disconnect();
  roomClient = null;
  engineInstance?.free();
  engineInstance = null;
  currentMatchJournal = null;
  clearPersistedRoomSession();
  state.mode = 'idle';
  state.role = 'host';
  state.connecting = false;
  state.roomCode = null;
  state.inviteRoomCode = null;
  state.lobbyPlayers = [];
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
    updateLobbyAvatar,
    startOnlineMatch,
    dispatchAction,
    forfeitAndStay,
    forfeitAndLeave,
    clearError,
    clearInviteCode,
    leaveTable,
  };
}
