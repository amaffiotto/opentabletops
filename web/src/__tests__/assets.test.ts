import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AVATAR_CATALOG } from '../utils/avatars';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const LOGO_FILES = ['logo-crab.png', 'logo-crab-dark.png', 'logo-crab-icon.png', 'favicon.png'];

/** Asserts that a PNG under `public/` exists, has a valid header, and includes an alpha channel. */
function assertTransparentPng(relativePath: string): void {
  const fullPath = resolve(process.cwd(), 'public', relativePath);
  expect(existsSync(fullPath), `Missing PNG asset: ${fullPath}`).toBe(true);
  const bytes = readFileSync(fullPath);
  expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  expect(bytes[25]).toBe(6);
}

describe('public brand and avatar assets', () => {
  it('ships valid RGBA logos/favicon and backs every avatar entry with a file', () => {
    for (const file of LOGO_FILES) {
      assertTransparentPng(file);
    }
    const ids = new Set(AVATAR_CATALOG.map((entry) => entry.id));
    expect(ids.size).toBe(AVATAR_CATALOG.length);
    for (const avatar of AVATAR_CATALOG) {
      const diskPath = resolve(process.cwd(), 'public', avatar.src.replace(/^\//, ''));
      expect(existsSync(diskPath), `Missing avatar asset: ${diskPath}`).toBe(true);
    }
  });
});
