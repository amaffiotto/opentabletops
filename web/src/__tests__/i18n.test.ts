import { describe, expect, it } from 'vitest';
import { setLocale, toggleLocale, translateErrorMessage, useI18n } from '../i18n';

describe('bilingual i18n support', () => {
  it('switches cleanly between Italian and English UI copy', () => {
    const { locale, t } = useI18n();
    setLocale('it');
    expect(locale.value).toBe('it');
    expect(t.value.game.yourTurnBanner).toBe('È il tuo turno!');

    toggleLocale();
    expect(locale.value).toBe('en');
    expect(t.value.game.yourTurnBanner).toBe('Your turn!');
    expect(t.value.game.attachBadge).toBe('+ Attach here');

    setLocale('it');
  });

  it('translates Scala 40 engine and room errors into English when locale is en', () => {
    expect(translateErrorMessage('Apertura non valida: servono almeno 40 punti, totalizzati 34', 'it')).toBe(
      'Apertura non valida: servono almeno 40 punti, totalizzati 34',
    );
    expect(translateErrorMessage('Apertura non valida: servono almeno 40 punti, totalizzati 34', 'en')).toBe(
      'Invalid opening: at least 40 points required (you have 34).',
    );
    expect(translateErrorMessage('Stanza K7P2 non trovata o scaduta.', 'en')).toBe(
      'Room K7P2 not found or expired.',
    );
    expect(translateErrorMessage('Non è il turno di questo giocatore', 'en')).toBe(
      'It is not your turn.',
    );
    expect(translateErrorMessage('Marco si è disconnesso. Può rientrare usando lo stesso link.', 'en')).toBe(
      'Marco disconnected. They can rejoin using the same link.',
    );
  });
});
