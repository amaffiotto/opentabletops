import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { initSync, WasmBlackjackEngine, WasmScala40Engine } from '../wasm/opentabletop_engine';
import type { BlackjackView } from '../types/blackjack';
import type { PlayerInfo, PlayerView } from '../types/scala40';

beforeAll(() => {
  const wasmPath = resolve(process.cwd(), 'src/wasm/opentabletop_engine_bg.wasm');
  const bytes = readFileSync(wasmPath);
  initSync({ module: bytes });
});

describe('Rust WASM Scala 40 bridge', () => {
  it('deals 13 cards per player, preserves avatars, and enforces turn rotation', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Marco', avatar: 'avatar-1' },
      { id: 'p2', name: 'Giulia', avatar: 'avatar-2' },
      { id: 'p3', name: 'Luca', avatar: 'avatar-3' },
    ];
    const engine = new WasmScala40Engine(JSON.stringify(players), 42n);

    const p1View = JSON.parse(engine.view_for('p1')) as PlayerView;
    expect(p1View.my_hand).toHaveLength(13);
    expect(p1View.deck_count).toBe(108 - 39 - 1);
    expect(p1View.players.map((p) => p.avatar)).toEqual(['avatar-1', 'avatar-2', 'avatar-3']);

    // Out-of-turn action must throw a clear Italian error string.
    expect(() =>
      engine.apply_action('p2', JSON.stringify({ type: 'draw_from_deck' })),
    ).toThrow(/turno/i);

    engine.apply_action('p1', JSON.stringify({ type: 'draw_from_deck' }));
    const afterDraw = JSON.parse(engine.view_for('p1')) as PlayerView;
    expect(afterDraw.my_hand).toHaveLength(14);
    expect(afterDraw.phase).toBe('play');

    const discardId = afterDraw.my_hand[0]?.id;
    expect(discardId).toBeDefined();
    engine.apply_action('p1', JSON.stringify({ type: 'discard', card_id: discardId }));

    const p2View = JSON.parse(engine.view_for('p2')) as PlayerView;
    expect(p2View.current_turn_player_id).toBe('p2');
    expect(p2View.phase).toBe('draw');
    expect(p2View.discard_top?.id).toBe(discardId);

    // Forfeiting out of turn in a 3-player game keeps the round live and tracks loss/streak.
    engine.apply_action('p3', JSON.stringify({ type: 'forfeit' }));
    const afterForfeit = JSON.parse(engine.view_for('p1')) as PlayerView;
    expect(afterForfeit.phase).toBe('draw');
    expect(afterForfeit.forfeited_player_id).toBe('p3');
    expect(afterForfeit.players[2]?.losses).toBe(1);
    expect(afterForfeit.players[2]?.streak).toBe(-1);
    engine.free();
  });

  it('supports optional MatchSettings scoring and point limits', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Marco', avatar: 'avatar-1' },
      { id: 'p2', name: 'Giulia', avatar: 'avatar-2' },
    ];
    const engine = new WasmScala40Engine(
      JSON.stringify(players),
      7n,
      JSON.stringify({ scoring_enabled: true, point_limit: 101, opening_hint_enabled: false }),
    );

    const view = JSON.parse(engine.view_for('p1')) as PlayerView;
    expect(view.scoring_enabled).toBe(true);
    expect(view.point_limit).toBe(101);
    expect(view.players[0]?.total_points).toBe(0);
    expect(view.match_winner_id).toBeNull();

    engine.apply_action('p2', JSON.stringify({ type: 'forfeit' }));
    const ended = JSON.parse(engine.view_for('p1')) as PlayerView;
    expect(ended.players[0]?.last_round_points).toBe(0);
    expect(ended.players[1]?.total_points).toBeGreaterThan(0);
    engine.free();
  });
});

describe('Rust WASM Blackjack bridge', () => {
  it('supports multiplayer players, custom settings, hidden hole card, and resolution', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Andrea', avatar: 'avatar-1' },
      { id: 'p2', name: 'Giulia', avatar: 'avatar-2' },
    ];
    const bj = new WasmBlackjackEngine(
      JSON.stringify(players),
      123n,
      JSON.stringify({ starting_balance: 500, winning_target: 1500 }),
    );
    const initial = JSON.parse(bj.view_for('p1')) as BlackjackView;
    expect(initial.settings.starting_balance).toBe(500);
    expect(initial.settings.winning_target).toBe(1500);
    expect(initial.shoe_remaining).toBe(312);
    expect(initial.seats).toHaveLength(2);

    bj.apply_action('p1', JSON.stringify({ type: 'place_bet', bet: 50 }));
    bj.apply_action('p2', JSON.stringify({ type: 'place_bet', bet: 100 }));

    while ((JSON.parse(bj.view_for('p1')) as BlackjackView).phase === 'insurance') {
      const cur = JSON.parse(bj.view_for('p1')) as BlackjackView;
      const target = cur.seats[0]?.insurance_decided ? 'p2' : 'p1';
      bj.apply_action(target, JSON.stringify({ type: 'decline_insurance' }));
    }

    const mid = JSON.parse(bj.view_for('p1')) as BlackjackView;
    if (mid.phase === 'player_turn') {
      expect(mid.dealer_hole_hidden).toBe(true);
      expect(mid.dealer_cards).toHaveLength(1);
    }

    while ((JSON.parse(bj.view_for('p1')) as BlackjackView).phase === 'player_turn') {
      const cur = JSON.parse(bj.view_for('p1')) as BlackjackView;
      const activeId = cur.seats[cur.active_seat_index]?.id ?? 'p1';
      bj.apply_action(activeId, JSON.stringify({ type: 'stand' }));
    }

    const over = JSON.parse(bj.view_for('p1')) as BlackjackView;
    expect(over.phase).toBe('round_over');
    expect(over.dealer_hole_hidden).toBe(false);
    expect(over.seats[0]?.hands[0]?.outcome).not.toBeNull();
    expect(over.seats[1]?.hands[0]?.outcome).not.toBeNull();
    bj.free();
  });
});
