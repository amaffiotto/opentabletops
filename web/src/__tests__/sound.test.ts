import { describe, expect, it } from 'vitest';
import {
  isSoundMuted,
  playCardDiscardSound,
  playCardDrawSound,
  playCardFlipSound,
  playErrorBeep,
  playLossSound,
  playMeldSound,
  playSelectTick,
  playTurnChime,
  playWinSound,
  toggleSoundMuted,
} from '../utils/sound';

describe('sound feedback helpers', () => {
  it('toggles mute state cleanly and invokes all cues without throwing in headless env', () => {
    const initial = isSoundMuted();
    const toggled = toggleSoundMuted();
    expect(toggled).toBe(!initial);
    expect(isSoundMuted()).toBe(toggled);

    expect(() => playSelectTick()).not.toThrow();
    expect(() => playCardDrawSound()).not.toThrow();
    expect(() => playCardFlipSound()).not.toThrow();
    expect(() => playCardDiscardSound()).not.toThrow();
    expect(() => playMeldSound()).not.toThrow();
    expect(() => playTurnChime()).not.toThrow();
    expect(() => playWinSound()).not.toThrow();
    expect(() => playLossSound()).not.toThrow();
    expect(() => playErrorBeep()).not.toThrow();

    expect(toggleSoundMuted()).toBe(initial);
  });
});
