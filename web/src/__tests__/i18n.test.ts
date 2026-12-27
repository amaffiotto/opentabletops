import { describe, expect, it } from 'vitest';
import { translateErrorMessage } from '../i18n';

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
});
