import { computed, reactive } from 'vue';
import initWasm, { WasmScala40Engine } from '../wasm/opentabletop_engine';
import { P2PRoomClient } from '../network/p2pRoom';
import type { LobbyPlayer, PeerTransport, WireMessage } from '../network/protocol';
import type { GameAction, PlayerInfo, PlayerView } from '../types/scala40';
import { DEFAULT_AVATAR_ID } from '../utils/avatars';

const SIGNALING_WS_URL = (import.meta.env.VITE_SIGNALING_WS_URL as string | undefined) ?? '';
const NAME_STORAGE_KEY = 'opentabletop_player_name';
const AVATAR_STORAGE_KEY = 'opentabletop_player_avatar';
const PEER_ID_STORAGE_KEY = 'opentabletop_peer_id';

export type AppMode = 'idle' | 'local' | 'online-lobby' | 'online-game';
export type PlayerRole = 'local' | 'host' | 'guest';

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
  autoFollowTurn: boolean;
  view: PlayerView | null;
  errorMessage: string | null;
}

let engineInstance: WasmScala40Engine | null = null;
let wasmInitPromise: Promise<void> | null = null;
let roomClient: P2PRoomClient | null = null;

const state = reactive<StoreState>({
  wasmReady: false,
  mode: 'idle',
  role: 'local',
  connecting: false,
  onlineEnabled: SIGNALING_WS_URL.length > 0,
  inviteRoomCode: readInviteCodeFromUrl(),
  roomCode: null,
  myPeerId: loadOrCreatePeerId(),
  myName: safeStorageGet(localStorage, NAME_STORAGE_KEY) ?? '',
  myAvatar: safeStorageGet(localStorage, AVATAR_STORAGE_KEY) ?? DEFAULT_AVATAR_ID,
  lobbyPlayers: [],
  activeViewerId: '',
  autoFollowTurn: true,
  view: null,
  errorMessage: null,
});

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

/** Lazily creates the P2P room transport wired to reactive store handlers. */
function createRoomClient(): P2PRoomClient {
  return new P2PRoomClient({
    onRoomCreated: (roomCode) => {
      state.connecting = false;
      state.roomCode = roomCode;
      state.inviteRoomCode = roomCode;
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
      syncUrlRoomParam(roomCode);
    },
    onRoomJoined: (roomCode) => {
      state.connecting = false;
      state.roomCode = roomCode;
      state.inviteRoomCode = roomCode;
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
      syncUrlRoomParam(roomCode);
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

/** Removes a Guest from the waiting room if they disconnect before the match starts. */
function handleHostPeerDisconnected(peerId: string): void {
  if (state.role !== 'host' || state.mode !== 'online-lobby') {
    return;
  }
  state.lobbyPlayers = state.lobbyPlayers.filter((p) => p.id !== peerId);
  broadcastLobbySync();
}

/** Routes incoming P2P/relay wire messages for both Host and Guest roles. */
function handleWireMessage(fromPeerId: string, message: WireMessage): void {
  if (message.type === 'lobby_sync' && state.role === 'guest') {
    state.roomCode = message.room_code;
    state.lobbyPlayers = message.players;
    return;
  }

  if (message.type === 'profile_update' && state.role === 'host') {
    const target = state.lobbyPlayers.find((p) => p.id === message.peer_id);
    if (target) {
      target.name = message.name;
      target.avatar = message.avatar;
      broadcastLobbySync();
    }
    return;
  }

  if (message.type === 'player_view' && state.role === 'guest') {
    state.view = message.view;
    state.activeViewerId = state.myPeerId;
    state.mode = 'online-game';
    state.errorMessage = null;
    return;
  }

  if (message.type === 'action_error' && state.role === 'guest') {
    state.errorMessage = message.message;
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
  if (action.type === 'start_new_round') {
    roomClient.sendToPeer(fromPeerId, {
      type: 'action_error',
      message: 'Solo l’host può avviare una nuova partita.',
    });
    return;
  }
  try {
    engineInstance.apply_action(fromPeerId, JSON.stringify(action));
    broadcastAllViews();
  } catch (err: unknown) {
    roomClient.sendToPeer(fromPeerId, {
      type: 'action_error',
      message: extractErrorMessage(err),
    });
  }
}

/** Refreshes the filtered view from the WASM engine in local hot-seat mode. */
function refreshLocalView(): void {
  if (!engineInstance || !state.activeViewerId) {
    state.view = null;
    return;
  }
  const parsed = JSON.parse(engineInstance.view_for(state.activeViewerId)) as PlayerView;
  if (state.autoFollowTurn && parsed.current_turn_player_id !== state.activeViewerId) {
    state.activeViewerId = parsed.current_turn_player_id;
    state.view = JSON.parse(engineInstance.view_for(state.activeViewerId)) as PlayerView;
    return;
  }
  state.view = parsed;
}

/** Opens a new online room as Host and enters the waiting room. */
async function createOnlineRoom(name: string, avatar: string): Promise<void> {
  if (!state.onlineEnabled) {
    return;
  }
  state.errorMessage = null;
  state.connecting = true;
  state.role = 'host';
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
  state.connecting = true;
  state.role = 'guest';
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
    return;
  }
  roomClient?.sendToHost({
    type: 'profile_update',
    peer_id: state.myPeerId,
    name: state.myName,
    avatar,
  });
}

/** Starts an online Scala 40 match (Host only) with all seated lobby players. */
async function startOnlineMatch(): Promise<void> {
  if (state.role !== 'host' || state.lobbyPlayers.length < 2) {
    return;
  }
  state.errorMessage = null;
  try {
    await ensureWasmInitialized();
    const players: PlayerInfo[] = state.lobbyPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
    }));
    engineInstance?.free();
    engineInstance = new WasmScala40Engine(JSON.stringify(players), generateRandomSeed());
    state.mode = 'online-game';
    broadcastAllViews();
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Launches a quick 2-player local offline practice match. */
async function startLocalPractice(): Promise<void> {
  roomClient?.disconnect();
  roomClient = null;
  state.errorMessage = null;
  state.role = 'local';
  state.roomCode = null;
  state.inviteRoomCode = null;
  syncUrlRoomParam(null);

  const players: PlayerInfo[] = [
    { id: 'p1', name: state.myName.trim() || 'Giocatore 1', avatar: state.myAvatar },
    { id: 'p2', name: 'Ospite', avatar: state.myAvatar === 'avatar-2' ? 'avatar-1' : 'avatar-2' },
  ];

  try {
    await ensureWasmInitialized();
    engineInstance?.free();
    engineInstance = new WasmScala40Engine(JSON.stringify(players), generateRandomSeed());
    state.activeViewerId = players[0]?.id ?? '';
    state.mode = 'local';
    refreshLocalView();
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
  }
}

/** Dispatches a player action to the local WASM engine or to the online Host. */
function dispatchAction(action: GameAction): boolean {
  state.errorMessage = null;

  if (state.mode === 'online-game' && state.role === 'guest') {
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
    if (state.mode === 'online-game') {
      broadcastAllViews();
    } else {
      refreshLocalView();
    }
    return true;
  } catch (err: unknown) {
    state.errorMessage = extractErrorMessage(err);
    return false;
  }
}

/** Switches active viewer perspective during local offline practice only. */
function setViewer(playerId: string): void {
  if (state.mode !== 'local') {
    return;
  }
  state.activeViewerId = playerId;
  state.errorMessage = null;
  refreshLocalView();
}

/** Toggles automatic turn view switching in local offline mode. */
function toggleAutoFollow(): void {
  if (state.mode !== 'local') {
    return;
  }
  state.autoFollowTurn = !state.autoFollowTurn;
  if (state.autoFollowTurn) {
    refreshLocalView();
  }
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

/** Leaves the current online room or local game and returns to the Gartic-Phone entry lobby. */
function leaveTable(): void {
  roomClient?.disconnect();
  roomClient = null;
  engineInstance?.free();
  engineInstance = null;
  state.mode = 'idle';
  state.role = 'local';
  state.connecting = false;
  state.roomCode = null;
  state.inviteRoomCode = null;
  state.lobbyPlayers = [];
  state.view = null;
  state.activeViewerId = '';
  state.errorMessage = null;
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
    startLocalPractice,
    dispatchAction,
    setViewer,
    toggleAutoFollow,
    clearError,
    clearInviteCode,
    leaveTable,
  };
}
