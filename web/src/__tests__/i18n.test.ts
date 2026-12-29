import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setLocale, translateErrorMessage, useI18n } from '../i18n';
import { buildBugReportMailto } from '../utils/bugReport';
import { isKnownAppPath } from '../utils/routing';

describe('error message translation', () => {
  it('translates dynamic Scala 40 engine and room errors into English while preserving Italian', () => {
    expect(
      translateErrorMessage('Apertura non valida: servono almeno 40 punti, totalizzati 34', 'it'),
    ).toBe('Apertura non valida: servono almeno 40 punti, totalizzati 34');
    expect(
      translateErrorMessage('Apertura non valida: servono almeno 40 punti, totalizzati 34', 'en'),
    ).toBe('Invalid opening: at least 40 points required (you have 34).');
    expect(translateErrorMessage('Stanza K7P2 non trovata o scaduta.', 'en')).toBe(
      'Room K7P2 not found or expired.',
    );
    expect(
      translateErrorMessage('Marco si è disconnesso. Può rientrare usando lo stesso link.', 'en'),
    ).toBe('Marco disconnected. They can rejoin using the same link.');
    expect(translateErrorMessage('La partita è già in corso.', 'en')).toBe(
      'The match is already in progress.',
    );
  });

  it('has an English translation for every Blackjack engine error', () => {
    const path = resolve(process.cwd(), '../engine/src/games/blackjack/error.rs');
    const messages = [...readFileSync(path, 'utf-8').matchAll(/#\[error\("(.+)"\)\]/g)].map(
      (match) => match[1]!.replace('{0}', 'p1'),
    );

    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      expect(translateErrorMessage(message, 'en'), message).not.toBe(message);
    }
  });

  it('builds a properly encoded mailto link to info@amaffiotto.dev for bug reports', () => {
    const url = buildBugReportMailto('[Bug] opentabletops.com', 'Line 1\nLine 2');
    expect(url.startsWith('mailto:info@amaffiotto.dev?')).toBe(true);
    expect(url).toContain('subject=%5BBug%5D%20opentabletops.com');
    expect(url).toContain('body=Line%201%0ALine%202');
    expect(url).not.toContain('+');
  });

  it('recognizes only root and index.html as valid app paths', () => {
    expect(isKnownAppPath('/')).toBe(true);
    expect(isKnownAppPath('/index.html')).toBe(true);
    expect(isKnownAppPath('')).toBe(true);
    expect(isKnownAppPath('/missing')).toBe(false);
    expect(isKnownAppPath('/rooms/K7P2')).toBe(false);
  });

  it('provides distinct Blackjack and Scala 40 rules in both IT and EN locales', () => {
    const { t } = useI18n();
    setLocale('it');
    expect(t.value.rulesModal.blackjack.title).toBeTruthy();
    expect(t.value.rulesModal.blackjack.title).not.toBe(t.value.rulesModal.title);
    expect(t.value.rulesModal.blackjack.p1).toContain('21');

    setLocale('en');
    expect(t.value.rulesModal.blackjack.title).toBeTruthy();
    expect(t.value.rulesModal.blackjack.title).not.toBe(t.value.rulesModal.title);
    expect(t.value.rulesModal.blackjack.p1).toContain('21');
    expect(t.value.waiting.openingHintToggle).toBeTruthy();
    setLocale('it');
    expect(t.value.waiting.openingHintToggle).toBeTruthy();
  });
});
