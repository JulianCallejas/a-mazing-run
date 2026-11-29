import { describe, expect, it } from 'vitest';
import { needsConsentPrompt } from './region';

describe('needsConsentPrompt', () => {
  it('asks in European time zones, island territories and Brazil', () => {
    for (const zone of [
      'Europe/Madrid',
      'Europe/London',
      'Europe/Zurich',
      'Atlantic/Canary',
      'Atlantic/Reykjavik',
      'America/Sao_Paulo',
      'America/Manaus',
    ]) {
      expect(needsConsentPrompt(zone)).toBe(true);
    }
  });

  it('does not ask elsewhere', () => {
    for (const zone of ['America/Argentina/Buenos_Aires', 'America/Santiago', 'America/Mexico_City', 'America/New_York', 'Asia/Tokyo', 'UTC']) {
      expect(needsConsentPrompt(zone)).toBe(false);
    }
  });

  it('errs towards asking when the time zone is unknown', () => {
    expect(needsConsentPrompt('')).toBe(true);
  });
});
