import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initSync, WasmScala40Engine } from '../wasm/opentabletop_engine';
import type { PlayerView } from '../types/scala40';

vi.mock('../network/p2pRoom', () => ({
  P2PRoomClient: class {
    hostRoom = vi.fn(async () => {});
    disconnect = vi.fn();
    sendToPeer = vi.fn();
    broadcastToGuests = vi.fn();
  },
}));

const PLAYERS = [
  { id: 'host', name: 'Marco', avatar: 'avatar-1' },
  { id: 'bot-1', name: 'Bot Sofia', avatar: 'avatar-2' },
];

/** Builds a minimal in-memory Web Storage stand-in. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  } as Storage;
}

/** Returns journal actions that end the Host's first turn, leaving the bot to play. */
function hostFirstTurn(seed: bigint): Array<{ playerId: string; action: object }> {
  const engine = new WasmScala40Engine(JSON.stringify(PLAYERS), seed);
  const draw = { type: 'draw_from_deck' };
  engine.apply_action('host', JSON.stringify(draw));
  const view = JSON.parse(engine.view_for('host')) as PlayerView;
  const discard = { type: 'discard', card_id: view.my_hand[0]!.id };
  engine.free();
  return [
    { playerId: 'host', action: draw },
    { playerId: 'host', action: discard },
  ];
}

beforeAll(() => {
  initSync({ module: readFileSync(resolve(process.cwd(), 'src/wasm/opentabletop_engine_bg.wasm')) });
  const url = 'https://opentabletops.com/?room=K7P2';
  vi.stubEnv('VITE_SIGNALING_WS_URL', 'wss://example.test');
  const session = memoryStorage();
  const local = memoryStorage();
  vi.stubGlobal('window', {
    location: { href: url, search: '?room=K7P2', pathname: '/' },
    history: { replaceState: vi.fn() },
    sessionStorage: session,
    localStorage: local,
  });
  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('localStorage', local);
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Host reload with bots', () => {
  it("resumes a bot's pending turn after replaying the match journal", async () => {
    sessionStorage.setItem(
      'opentabletop_tab_room',
      JSON.stringify({
        roomCode: 'K7P2',
        role: 'host',
        peerId: 'host',
        name: 'Marco',
        avatar: 'avatar-1',
        lobbyPlayers: [
          { ...PLAYERS[0], is_host: true, transport: 'host' },
          { ...PLAYERS[1], is_host: false, is_bot: true, transport: 'bot' },
        ],
        match: { players: PLAYERS, seed: '42', actions: hostFirstTurn(42n) },
        savedAt: Date.now(),
      }),
    );
    vi.useFakeTimers();

    const { useGameStore } = await import('../stores/gameStore');
    const { state } = useGameStore();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(state.mode).toBe('online-game');
    expect(state.view?.current_turn_player_id).toBe('host');
    expect(state.view?.phase).toBe('draw');
  });
});
