import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HOW_TO_PLAY_STEPS,
  SAMPLE_JOKER_RUN,
  SAMPLE_RUN_CARDS,
  SAMPLE_SET_CARDS,
  getHowToPlaySteps,
  nextHowToPlayIndex,
  prevHowToPlayIndex,
} from '../utils/howToPlay';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Verifies a PNG file exists, has a valid IHDR header, and carries an RGBA alpha channel. */
function assertTransparentPng(relativePath: string): void {
  const fullPath = resolve(process.cwd(), 'public', relativePath);
  expect(existsSync(fullPath), `Missing PNG asset: ${fullPath}`).toBe(true);

  const bytes = readFileSync(fullPath);
  expect(bytes.length).toBeGreaterThan(33);
  expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const colorType = bytes[25];

  expect(width).toBeGreaterThan(0);
  expect(height).toBeGreaterThan(0);
  expect(colorType).toBe(6);
}

describe('brand logo assets', () => {
  it('ships transparent RGBA PNG files for light/dark banners, rail icon, and favicon', () => {
    assertTransparentPng('logo-crab.png');
    assertTransparentPng('logo-crab-dark.png');
    assertTransparentPng('logo-crab-icon.png');
    assertTransparentPng('favicon.png');
  });
});

describe('how to play guide data', () => {
  it('defines three ordered steps in both Italian and English', () => {
    expect(HOW_TO_PLAY_STEPS).toHaveLength(3);
    expect(getHowToPlaySteps('it').map((s) => s.stepNumber)).toEqual([1, 2, 3]);
    expect(getHowToPlaySteps('en').map((s) => s.stepNumber)).toEqual([1, 2, 3]);

    for (const step of [...getHowToPlaySteps('it'), ...getHowToPlaySteps('en')]) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.description.length).toBeGreaterThan(0);
    }
    expect(SAMPLE_RUN_CARDS).toHaveLength(3);
    expect(SAMPLE_SET_CARDS).toHaveLength(3);
    expect(SAMPLE_JOKER_RUN).toHaveLength(4);
  });

  it('wraps step navigation cleanly in both directions', () => {
    expect(nextHowToPlayIndex(0)).toBe(1);
    expect(nextHowToPlayIndex(1)).toBe(2);
    expect(nextHowToPlayIndex(2)).toBe(0);
    expect(prevHowToPlayIndex(0)).toBe(2);
    expect(prevHowToPlayIndex(2)).toBe(1);
  });
});
