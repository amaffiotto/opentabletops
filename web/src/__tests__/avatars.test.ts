import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_CATALOG,
  DEFAULT_AVATAR_ID,
  nextAvatarId,
  resolveAvatarSrc,
} from '../utils/avatars';

describe('placeholder profile avatars', () => {
  it('defines 6 unique avatar entries backed by existing files under public/', () => {
    expect(AVATAR_CATALOG).toHaveLength(6);
    const ids = new Set(AVATAR_CATALOG.map((item) => item.id));
    expect(ids.size).toBe(6);

    for (const option of AVATAR_CATALOG) {
      const diskPath = resolve(process.cwd(), 'public', option.src.replace(/^\//, ''));
      expect(existsSync(diskPath), `Missing avatar asset: ${diskPath}`).toBe(true);
    }
  });

  it('resolves known avatar IDs and falls back cleanly on unknown values', () => {
    expect(resolveAvatarSrc('avatar-3')).toBe('/avatars/avatar-3.svg');
    expect(resolveAvatarSrc(undefined)).toBe(resolveAvatarSrc(DEFAULT_AVATAR_ID));
    expect(resolveAvatarSrc('does-not-exist')).toBe('/avatars/avatar-1.svg');
  });

  it('cycles through every avatar and wraps back to the first one', () => {
    let current = DEFAULT_AVATAR_ID;
    const visited = new Set<string>([current]);

    for (let i = 0; i < AVATAR_CATALOG.length - 1; i++) {
      current = nextAvatarId(current);
      visited.add(current);
    }

    expect(visited.size).toBe(AVATAR_CATALOG.length);
    expect(nextAvatarId(current)).toBe(DEFAULT_AVATAR_ID);
  });
});
