import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AVATAR_CATALOG } from '../utils/avatars';
import { cardSvgSymbolId } from '../utils/cardSvg';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const LOGO_FILES = ['logo-crab.png', 'logo-crab-dark.png', 'logo-crab-icon.png', 'favicon.png'];
const REQUIRED_SVG_SYMBOLS = [
  'club_1',
  'heart_queen',
  'spade_1',
  'joker_red',
  'joker_black',
  'alternate-back',
];

/** Asserts that a PNG under `public/` exists, has a valid header, and includes an alpha channel. */
function assertTransparentPng(relativePath: string): void {
  const fullPath = resolve(process.cwd(), 'public', relativePath);
  expect(existsSync(fullPath), `Missing PNG asset: ${fullPath}`).toBe(true);
  const bytes = readFileSync(fullPath);
  expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  expect(bytes[25]).toBe(6);
}

describe('public brand, avatar, and SVG card assets', () => {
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

  it('ships SVG-cards sprite with license and maps cards to valid symbol IDs', () => {
    const svgPath = resolve(process.cwd(), 'public', 'svg-cards.svg');
    const licensePath = resolve(process.cwd(), 'public', 'LICENSE-SVG-CARDS.txt');
    expect(existsSync(svgPath)).toBe(true);
    expect(existsSync(licensePath)).toBe(true);

    const svgContent = readFileSync(svgPath, 'utf-8');
    for (const symbolId of REQUIRED_SVG_SYMBOLS) {
      expect(svgContent, `Missing SVG symbol: ${symbolId}`).toContain(`id="${symbolId}"`);
    }

    expect(cardSvgSymbolId({ id: 1, kind: { type: 'standard', suit: 'hearts', rank: 'queen' } })).toBe('heart_queen');
    expect(cardSvgSymbolId({ id: 2, kind: { type: 'standard', suit: 'spades', rank: 'ace' } })).toBe('spade_1');
    expect(cardSvgSymbolId({ id: 3, kind: { type: 'standard', suit: 'clubs', rank: 'ten' } })).toBe('club_10');
    expect(cardSvgSymbolId({ id: 4, kind: { type: 'joker' } })).toBe('joker_red');
    expect(cardSvgSymbolId({ id: 5, kind: { type: 'joker' } })).toBe('joker_black');
  });

  it('ships valid PWA manifest, launcher icons, and service worker', () => {
    const manifestPath = resolve(process.cwd(), 'public', 'manifest.webmanifest');
    const swPath = resolve(process.cwd(), 'public', 'sw.js');
    const appleIconPath = resolve(process.cwd(), 'public', 'icons', 'apple-touch-icon.png');
    expect(existsSync(manifestPath)).toBe(true);
    expect(existsSync(swPath)).toBe(true);
    expect(existsSync(appleIconPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as {
      display: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) {
      const iconPath = resolve(process.cwd(), 'public', icon.src.replace(/^\//, ''));
      expect(existsSync(iconPath), `Missing PWA icon: ${iconPath}`).toBe(true);
      const bytes = readFileSync(iconPath);
      expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
    }
  });

  it('ships SEO crawler files, 1200x630 og-image, and index.html structured metadata', () => {
    const robotsPath = resolve(process.cwd(), 'public', 'robots.txt');
    const sitemapPath = resolve(process.cwd(), 'public', 'sitemap.xml');
    const ogPath = resolve(process.cwd(), 'public', 'og-image.png');
    const indexPath = resolve(process.cwd(), 'index.html');

    expect(readFileSync(robotsPath, 'utf-8')).toContain(
      'Sitemap: https://opentabletops.com/sitemap.xml',
    );
    expect(readFileSync(sitemapPath, 'utf-8')).toContain('<loc>https://opentabletops.com/</loc>');

    const ogBytes = readFileSync(ogPath);
    expect(Array.from(ogBytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
    expect(ogBytes.readUInt32BE(16)).toBe(1200);
    expect(ogBytes.readUInt32BE(20)).toBe(630);

    const html = readFileSync(indexPath, 'utf-8');
    expect(html).toContain('<link rel="canonical" href="https://opentabletops.com/" />');
    expect(html).toContain('property="og:image" content="https://opentabletops.com/og-image.png"');
    expect(html).toContain('application/ld+json');
  });
});
