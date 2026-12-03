import { describe, expect, it } from 'vitest';
import { initialSettings, sanitizeSettings } from './useGameStore';
import { WEATHER_ORDER } from '../ui/options';
import { GAME_CONFIG } from '../utils/constants';

describe('sanitizeSettings', () => {
  it('keeps valid saved settings', () => {
    const saved = {
      difficulty: 'HARD',
      visualEffect: 'SNOW',
      cameraMode: 'aerial',
      soundEnabled: false,
      vibrationEnabled: false,
      musicEnabled: false,
      soundVolume: 0.2,
      musicVolume: 1,
    };
    expect(sanitizeSettings(saved)).toEqual(saved);
  });

  it('drops unknown or malformed values so defaults apply', () => {
    expect(
      sanitizeSettings({
        difficulty: 'IMPOSSIBLE',
        visualEffect: 'toString',
        cameraMode: 'orbit',
        soundEnabled: 'yes',
        soundVolume: Number.NaN,
      }),
    ).toEqual({});
  });

  it('clamps volumes and ignores non-objects', () => {
    expect(sanitizeSettings({ soundVolume: 9, musicVolume: -3 })).toEqual({ soundVolume: 1, musicVolume: 0 });
    expect(sanitizeSettings(null)).toEqual({});
    expect(sanitizeSettings('x')).toEqual({});
  });
});

describe('camera mode setting', () => {
  it('defaults to first person and accepts every known mode', () => {
    expect(initialSettings.cameraMode).toBe('first-person');
    for (const cameraMode of ['first-person', 'third-person', 'aerial']) {
      expect(sanitizeSettings({ cameraMode })).toEqual({ cameraMode });
    }
  });
});

describe('WEATHER_ORDER', () => {
  it('lists every effect once, from lowest to highest score multiplier', () => {
    expect(WEATHER_ORDER).toEqual(['NONE', 'RAIN', 'SNOW', 'FOG']);
    const multipliers = WEATHER_ORDER.map((key) => GAME_CONFIG.VISUAL_EFFECTS[key].multiplier);
    expect(multipliers).toEqual([...multipliers].sort((a, b) => a - b));
  });
});
