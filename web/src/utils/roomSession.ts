import type { LobbyPlayer } from '../network/protocol';
import type { GameAction, MatchSettings, PlayerInfo } from '../types/scala40';

const TAB_ROOM_KEY = 'opentabletop_tab_room';
const SHARED_ROOM_KEY = 'opentabletop_active_room';
const ROOM_PEERS_KEY = 'opentabletop_room_peers';
const CLAIM_CHANNEL_NAME = 'opentabletop_room_claim';
const ROOM_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

/** Deterministic journal allowing the Host to reconstruct an active match after reload. */
export interface PersistedMatchJournal {
  players: PlayerInfo[];
  seed: string;
  settings?: MatchSettings;
  actions: Array<{ playerId: string; action: GameAction }>;
}

/** Snapshot of an active room session persisted across mobile backgrounding and reloads. */
export interface PersistedRoomSession {
  roomCode: string;
  role: 'host' | 'guest';
  peerId: string;
  name: string;
  avatar: string;
  lobbyPlayers: LobbyPlayer[];
  match: PersistedMatchJournal | null;
  savedAt: number;
}

type ClaimMessage =
  | { type: 'who_owns'; roomCode: string; peerId: string }
  | { type: 'i_own'; roomCode: string; peerId: string };

/** Reads and validates a persisted session from a Web Storage backend. */
function readSessionFrom(storage: Storage | null, key: string, now: number): PersistedRoomSession | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedRoomSession>;
    if (
      typeof parsed.roomCode !== 'string' ||
      typeof parsed.peerId !== 'string' ||
      (parsed.role !== 'host' && parsed.role !== 'guest') ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    if (now - parsed.savedAt > ROOM_SESSION_TTL_MS) {
      storage.removeItem(key);
      return null;
    }
    return {
      roomCode: parsed.roomCode,
      role: parsed.role,
      peerId: parsed.peerId,
      name: typeof parsed.name === 'string' ? parsed.name : 'Giocatore',
      avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '',
      lobbyPlayers: Array.isArray(parsed.lobbyPlayers) ? parsed.lobbyPlayers : [],
      match: parsed.match ?? null,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

/** Persists the active room session into both tab storage and shared localStorage. */
export function savePersistedRoomSession(session: PersistedRoomSession): void {
  if (typeof window === 'undefined') {
    return;
  }
  const serialized = JSON.stringify(session);
  try {
    window.sessionStorage.setItem(TAB_ROOM_KEY, serialized);
  } catch {
    // Ignore private browsing restrictions.
  }
  try {
    window.localStorage.setItem(SHARED_ROOM_KEY, serialized);
  } catch {
    // Ignore private browsing restrictions.
  }
}

/** Clears the persisted room session from both tab and shared browser storage. */
export function clearPersistedRoomSession(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.removeItem(TAB_ROOM_KEY);
  } catch {
    // Ignore storage errors.
  }
  try {
    window.localStorage.removeItem(SHARED_ROOM_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/** Loads the active room session bound to the current browser tab, if unexpired. */
export function loadTabRoomSession(now: number = Date.now()): PersistedRoomSession | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return readSessionFrom(window.sessionStorage, TAB_ROOM_KEY, now);
}

/** Loads the last active room session across browser restarts, if unexpired. */
export function loadSharedRoomSession(now: number = Date.now()): PersistedRoomSession | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return readSessionFrom(window.localStorage, SHARED_ROOM_KEY, now);
}

/** Remembers the peer ID used in a specific room so reopening an invite link reclaims the seat. */
export function rememberPeerIdForRoom(
  roomCode: string,
  peerId: string,
  now: number = Date.now(),
): void {
  if (typeof window === 'undefined' || !roomCode || !peerId) {
    return;
  }
  const normalized = roomCode.trim().toUpperCase();
  const map = readRoomPeersMap(now);
  map[normalized] = { peerId, savedAt: now };
  try {
    window.localStorage.setItem(ROOM_PEERS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors in private browsing modes.
  }
}

/** Loads the remembered peer ID for `roomCode` if it was saved within the session TTL. */
export function loadPeerIdForRoom(roomCode: string, now: number = Date.now()): string | null {
  if (typeof window === 'undefined' || !roomCode) {
    return null;
  }
  const normalized = roomCode.trim().toUpperCase();
  const entry = readRoomPeersMap(now)[normalized];
  return entry ? entry.peerId : null;
}

/** Reads and prunes expired entries from the room-to-peerId localStorage registry. */
function readRoomPeersMap(now: number): Record<string, { peerId: string; savedAt: number }> {
  const result: Record<string, { peerId: string; savedAt: number }> = {};
  if (typeof window === 'undefined') {
    return result;
  }
  try {
    const raw = window.localStorage.getItem(ROOM_PEERS_KEY);
    if (!raw) {
      return result;
    }
    const parsed = JSON.parse(raw) as Record<string, { peerId?: unknown; savedAt?: unknown }>;
    for (const [code, entry] of Object.entries(parsed)) {
      if (
        typeof entry?.peerId === 'string' &&
        typeof entry?.savedAt === 'number' &&
        now - entry.savedAt <= ROOM_SESSION_TTL_MS
      ) {
        result[code] = { peerId: entry.peerId, savedAt: entry.savedAt };
      }
    }
  } catch {
    return {};
  }
  return result;
}

/** Checks whether another open tab currently owns the same room and peer ID. */
export function isRoomClaimedByAnotherTab(
  roomCode: string,
  peerId: string,
  timeoutMs = 80,
): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const channel = new BroadcastChannel(CLAIM_CHANNEL_NAME);
    let settled = false;

    const finish = (claimed: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      channel.close();
      resolve(claimed);
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    channel.onmessage = (event: MessageEvent<ClaimMessage>) => {
      const msg = event.data;
      if (msg?.type === 'i_own' && msg.roomCode === roomCode && msg.peerId === peerId) {
        finish(true);
      }
    };
    channel.postMessage({ type: 'who_owns', roomCode, peerId } satisfies ClaimMessage);
  });
}

/** Responds to ownership probes from other tabs so multi-tab desktop testing stays isolated. */
export function startRoomOwnershipResponder(
  getActive: () => { roomCode: string | null; peerId: string },
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => undefined;
  }
  const channel = new BroadcastChannel(CLAIM_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<ClaimMessage>) => {
    const msg = event.data;
    if (msg?.type !== 'who_owns') {
      return;
    }
    const active = getActive();
    if (active.roomCode && active.roomCode === msg.roomCode && active.peerId === msg.peerId) {
      channel.postMessage({
        type: 'i_own',
        roomCode: active.roomCode,
        peerId: active.peerId,
      } satisfies ClaimMessage);
    }
  };
  return () => {
    channel.close();
  };
}
