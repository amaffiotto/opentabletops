import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPersistedRoomSession,
  isRoomClaimedByAnotherTab,
  loadPeerIdForRoom,
  loadSharedRoomSession,
  loadTabRoomSession,
  rememberPeerIdForRoom,
  savePersistedRoomSession,
  startRoomOwnershipResponder,
  type PersistedRoomSession,
} from '../utils/roomSession';

class MemoryStorage {
  private readonly store = new Map<string, string>();

  /** Reads a stored key or returns null. */
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  /** Stores a string value under `key`. */
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  /** Removes `key` from memory storage. */
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

class MockBroadcastChannel {
  static channels = new Map<string, Set<MockBroadcastChannel>>();

  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;

  /** Registers this mock channel endpoint under `name`. */
  constructor(public readonly name: string) {
    const group = MockBroadcastChannel.channels.get(name) ?? new Set();
    group.add(this);
    MockBroadcastChannel.channels.set(name, group);
  }

  /** Delivers a message asynchronously to all other endpoints with the same channel name. */
  postMessage(data: unknown): void {
    const group = MockBroadcastChannel.channels.get(this.name);
    if (!group) {
      return;
    }
    for (const peer of group) {
      if (peer === this) {
        continue;
      }
      queueMicrotask(() => {
        peer.onmessage?.({ data } as MessageEvent<unknown>);
      });
    }
  }

  /** Removes this endpoint from the shared channel registry. */
  close(): void {
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

/** Builds a valid sample room session for storage tests. */
function makeSession(savedAt: number): PersistedRoomSession {
  return {
    roomCode: 'K7P2',
    role: 'host',
    peerId: 'host-uuid-1',
    name: 'Marco',
    avatar: 'avatar-1',
    lobbyPlayers: [
      {
        id: 'host-uuid-1',
        name: 'Marco',
        avatar: 'avatar-1',
        is_host: true,
        transport: 'host',
      },
    ],
    match: null,
    savedAt,
  };
}

describe('room session persistence', () => {
  beforeEach(() => {
    MockBroadcastChannel.channels.clear();
    const fakeWindow = {
      sessionStorage: new MemoryStorage(),
      localStorage: new MemoryStorage(),
    };
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('saves, loads, expires, and clears sessions across tab and shared storage', () => {
    const now = 1_700_000_000_000;
    const session = makeSession(now);

    savePersistedRoomSession(session);
    expect(loadTabRoomSession(now + 1000)).toEqual(session);
    expect(loadSharedRoomSession(now + 1000)).toEqual(session);

    // Expired after 2-hour TTL.
    const afterTtl = now + 2 * 60 * 60 * 1000 + 1;
    expect(loadTabRoomSession(afterTtl)).toBeNull();
    expect(loadSharedRoomSession(afterTtl)).toBeNull();

    savePersistedRoomSession(session);
    clearPersistedRoomSession();
    expect(loadTabRoomSession(now)).toBeNull();
    expect(loadSharedRoomSession(now)).toBeNull();
  });

  it('detects whether another open tab currently owns the room', async () => {
    expect(await isRoomClaimedByAnotherTab('K7P2', 'host-uuid-1', 30)).toBe(false);

    const stopResponder = startRoomOwnershipResponder(() => ({
      roomCode: 'K7P2',
      peerId: 'host-uuid-1',
    }));

    expect(await isRoomClaimedByAnotherTab('K7P2', 'host-uuid-1', 50)).toBe(true);
    expect(await isRoomClaimedByAnotherTab('ZZZZ', 'host-uuid-1', 30)).toBe(false);

    stopResponder();
    expect(await isRoomClaimedByAnotherTab('K7P2', 'host-uuid-1', 30)).toBe(false);
  });

  it('remembers and expires peer IDs per room code so reopened invite links reclaim seats', () => {
    const now = 1_700_000_000_000;
    rememberPeerIdForRoom('k7p2', 'guest-seat-1', now);
    expect(loadPeerIdForRoom('K7P2', now + 5_000)).toBe('guest-seat-1');
    expect(loadPeerIdForRoom('ZZZZ', now + 5_000)).toBeNull();
    expect(loadPeerIdForRoom('K7P2', now + 2 * 60 * 60 * 1000 + 1)).toBeNull();
  });
});
