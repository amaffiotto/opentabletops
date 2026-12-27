/** Subtle Chess.com-style Web Audio API feedback sounds with mute persistence. */

const MUTE_STORAGE_KEY = 'opentabletop_sound_muted';

let sharedAudioContext: AudioContext | null = null;
let cachedMuted: boolean | null = null;

/** Returns whether sound effects are currently muted. */
export function isSoundMuted(): boolean {
  if (cachedMuted !== null) {
    return cachedMuted;
  }
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    cachedMuted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    cachedMuted = false;
  }
  return cachedMuted;
}

/** Toggles sound mute state, persists it in localStorage, and returns the new value. */
export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  cachedMuted = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }
  return next;
}

/** Returns or lazily initializes the browser AudioContext when sound is enabled. */
function getAudioContext(): AudioContext | null {
  if (isSoundMuted() || typeof window === 'undefined') {
    return null;
  }
  const AudioCtx = window.AudioContext;
  if (!AudioCtx) {
    return null;
  }
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume();
  }
  return sharedAudioContext;
}

/** Plays a short filtered white-noise brush resembling card stock movement. */
function playPaperBrush(
  ctx: AudioContext,
  startOffsetSec: number,
  durationSec: number,
  filterFreqHz: number,
  peakGain: number,
): void {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreqHz;
  filter.Q.value = 1.6;

  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffsetSec;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(start);
  source.stop(start + durationSec + 0.01);
}

/** Plays a soft muted tonal tap reminiscent of Chess.com piece placement. */
function playSoftTap(
  ctx: AudioContext,
  startOffsetSec: number,
  freqStartHz: number,
  freqEndHz: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'triangle',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffsetSec;

  osc.type = type;
  osc.frequency.setValueAtTime(freqStartHz, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEndHz), start + durationSec);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.01);
}

/** Plays a faint tactile tick when selecting or deselecting a card. */
export function playSelectTick(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 520, 310, 0.022, 0.018, 'sine');
}

/** Plays a soft brushed slide when drawing a card from the deck or discard pile. */
export function playCardDrawSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playPaperBrush(ctx, 0, 0.055, 1350, 0.04);
}

/** Plays a gentle snap as a newly drawn card flips face-up. */
export function playCardFlipSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playPaperBrush(ctx, 0, 0.042, 1850, 0.032);
  playSoftTap(ctx, 0.01, 320, 190, 0.032, 0.018, 'sine');
}

/** Plays a muted wooden/felt thud when discarding a card onto the pile. */
export function playCardDiscardSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 220, 110, 0.055, 0.055, 'triangle');
  playPaperBrush(ctx, 0, 0.035, 980, 0.022);
}

/** Plays two warm taps when opening, playing a meld, attaching, or swapping a Joker. */
export function playMeldSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 240, 135, 0.048, 0.05, 'triangle');
  playSoftTap(ctx, 0.068, 290, 165, 0.052, 0.052, 'triangle');
}

/** Plays a clear, warm two-note chime when the turn rotates to the local player. */
export function playTurnChime(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 659.25, 659.25, 0.15, 0.115, 'triangle');
  playSoftTap(ctx, 0, 659.25, 659.25, 0.15, 0.06, 'sine');
  playSoftTap(ctx, 0.095, 880, 880, 0.24, 0.115, 'triangle');
  playSoftTap(ctx, 0.095, 880, 880, 0.24, 0.06, 'sine');
}

/** Plays an understated warm triad when winning a hand. */
export function playWinSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 440, 440, 0.14, 0.038, 'sine');
  playSoftTap(ctx, 0.09, 554.37, 554.37, 0.16, 0.04, 'sine');
  playSoftTap(ctx, 0.18, 659.25, 659.25, 0.24, 0.042, 'sine');
}

/** Plays a gentle muted downward two-note cue on defeat or forfeit. */
export function playLossSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 329.63, 329.63, 0.14, 0.032, 'sine');
  playSoftTap(ctx, 0.11, 246.94, 230, 0.22, 0.034, 'sine');
}

/** Plays a subtle soft pop when a new chat message arrives from another player. */
export function playChatSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 580, 740, 0.055, 0.028, 'sine');
}

/** Plays a gentle double ping reminding a player to discard after inactivity. */
export function playReminderChime(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  playSoftTap(ctx, 0, 523.25, 523.25, 0.14, 0.08, 'sine');
  playSoftTap(ctx, 0.18, 523.25, 493.88, 0.18, 0.08, 'triangle');
}

/** Plays a short double low beep indicating a blocked or invalid action. */
export function playErrorBeep(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.setValueAtTime(145, now + 0.08);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.075, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.2);
}
