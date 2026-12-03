import { describe, expect, it } from 'vitest';
import { ATMOSPHERES, fogRange, gustAmount } from './atmosphere';
import { GAME_CONFIG } from '../../utils/constants';
import type { VisualEffect } from '../core/scoring';

const EFFECTS = Object.keys(ATMOSPHERES) as VisualEffect[];
const byDifficulty = [...EFFECTS].sort(
  (a, b) => GAME_CONFIG.VISUAL_EFFECTS[a].multiplier - GAME_CONFIG.VISUAL_EFFECTS[b].multiplier,
);

describe('weather visibility', () => {
  it('shrinks the hero visibility as the weather multiplier grows', () => {
    const far = byDifficulty.map((effect) => ATMOSPHERES[effect].visibility.far);
    expect(far).toEqual([...far].sort((a, b) => b - a));
    expect(new Set(far).size).toBe(far.length);
  });

  it('keeps near before far everywhere', () => {
    for (const effect of EFFECTS) {
      const { fog, visibility } = ATMOSPHERES[effect];
      expect(fog.near).toBeLessThan(fog.far);
      expect(visibility.near).toBeLessThan(visibility.far);
    }
  });
});

describe('fogRange', () => {
  it('hides the same amount around the hero in first person (distance 0) and third person', () => {
    const atmosphere = ATMOSPHERES.RAIN;
    const first = fogRange(atmosphere, 0, 0);
    expect(first).toEqual(atmosphere.visibility);
    const third = fogRange(atmosphere, 5, 0);
    expect(third.far - 5).toBe(first.far);
    expect(third.near - 5).toBe(first.near);
  });

  it('uses the aerial map values untouched, so the fog map view stays as it was', () => {
    expect(fogRange(ATMOSPHERES.FOG, 17, 1)).toEqual({ near: 2.5, far: 15 });
  });

  it('reduces rain and snow in the aerial view compared with before', () => {
    expect(ATMOSPHERES.RAIN.fog.far).toBeLessThan(24);
    expect(ATMOSPHERES.SNOW.fog.far).toBeLessThan(32);
  });

  it('blends between ground and aerial values and clamps the blend', () => {
    const atmosphere = ATMOSPHERES.SNOW;
    const half = fogRange(atmosphere, 10, 0.5);
    expect(half.far).toBeCloseTo((atmosphere.visibility.far + 10 + atmosphere.fog.far) / 2);
    expect(fogRange(atmosphere, 10, 3)).toEqual(fogRange(atmosphere, 10, 1));
    expect(fogRange(atmosphere, 10, -1)).toEqual(fogRange(atmosphere, 10, 0));
  });
});

describe('gusts and lightning', () => {
  it('only fog banks and snow gusts shrink visibility, and only rain has a flash reveal', () => {
    const gusty = EFFECTS.filter((effect) => ATMOSPHERES[effect].gust.depth > 0);
    const flashy = EFFECTS.filter((effect) => ATMOSPHERES[effect].flashReveal > 0);
    expect(gusty).toEqual(['FOG', 'SNOW']);
    expect(flashy).toEqual(['RAIN']);
  });

  it('a gust at its peak shrinks snow visibility by its depth, never below zero', () => {
    const snow = ATMOSPHERES.SNOW;
    const calm = fogRange(snow, 0, 0, { gust: 0, flash: 0 });
    const peak = fogRange(snow, 0, 0, { gust: 1, flash: 0 });
    expect(peak.far).toBeCloseTo(calm.far * (1 - snow.gust.depth));
    expect(peak.far).toBeGreaterThan(0);
  });

  it('a lightning flash adds its reveal distance, and nothing without rain', () => {
    const rain = ATMOSPHERES.RAIN;
    const dark = fogRange(rain, 0, 0, { gust: 0, flash: 0 });
    const lit = fogRange(rain, 0, 0, { gust: 0, flash: 1 });
    expect(lit.far - dark.far).toBe(rain.flashReveal);
    expect(fogRange(ATMOSPHERES.FOG, 0, 0, { gust: 0, flash: 1 })).toEqual(ATMOSPHERES.FOG.visibility);
  });

  it('gustAmount stays within 0..1 and actually varies', () => {
    const samples = Array.from({ length: 200 }, (_, i) => gustAmount(i * 0.5, 14));
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(Math.max(...samples)).toBeGreaterThan(0.5);
    expect(Math.min(...samples)).toBeLessThan(0.1);
  });
});

describe('lantern reach', () => {
  it('is full on a clear night and shortest in fog', () => {
    expect(ATMOSPHERES.NONE.lanternReach).toBe(1);
    const reach = byDifficulty.map((effect) => ATMOSPHERES[effect].lanternReach);
    expect(reach).toEqual([...reach].sort((a, b) => b - a));
    expect(ATMOSPHERES.FOG.lanternReach).toBeLessThan(ATMOSPHERES.SNOW.lanternReach);
  });
});

describe('lens style', () => {
  it('keeps every value within 0..1', () => {
    for (const effect of EFFECTS) {
      for (const value of Object.values(ATMOSPHERES[effect].lens)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it('gives each weather its own signature and the clear night none', () => {
    const { NONE, FOG, SNOW, RAIN } = ATMOSPHERES;
    expect({ ...NONE.lens, vignette: 0 }).toEqual({ vignette: 0, desaturate: 0, darken: 0, haze: 0, drops: 0, frost: 0 });
    expect(RAIN.lens.drops).toBeGreaterThan(0);
    expect(SNOW.lens.frost).toBeGreaterThan(0);
    expect(FOG.lens.haze).toBeGreaterThan(SNOW.lens.haze);
    expect([FOG.lens.drops, FOG.lens.frost, SNOW.lens.drops, RAIN.lens.frost]).toEqual([0, 0, 0, 0]);
  });
});

describe('ground fog colour', () => {
  const luminance = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  };

  it('makes the fog pale in the ground views while the map view keeps its colour', () => {
    expect(luminance(ATMOSPHERES.FOG.fog.groundColor)).toBeGreaterThan(luminance(ATMOSPHERES.FOG.fog.color) * 3);
    expect(ATMOSPHERES.FOG.fog.color).toBe('#1c222b');
  });

  it('leaves the other weathers unchanged', () => {
    for (const effect of ['NONE', 'SNOW', 'RAIN'] as const) {
      expect(ATMOSPHERES[effect].fog.groundColor).toBe(ATMOSPHERES[effect].fog.color);
    }
  });
});

describe('mist puffs', () => {
  it('only the fog weather has them, at a valid density', () => {
    for (const effect of EFFECTS) {
      const { mist } = ATMOSPHERES[effect];
      expect(mist).toBeGreaterThanOrEqual(0);
      expect(mist).toBeLessThanOrEqual(1);
    }
    expect(EFFECTS.filter((effect) => ATMOSPHERES[effect].mist > 0)).toEqual(['FOG']);
  });
});

describe('mist banks', () => {
  it('a thick bank tightens the fog by its depth without touching the aerial colour', () => {
    const fog = ATMOSPHERES.FOG;
    const clear = fogRange(fog, 0, 0, { gust: 0, flash: 0 });
    const bank = fogRange(fog, 0, 0, { gust: 1, flash: 0 });
    expect(bank.far).toBeCloseTo(clear.far * (1 - fog.gust.depth));
    expect(bank.far).toBeGreaterThan(fog.visibility.far * 0.5);
  });
});

describe('aerial fog stays steady', () => {
  it('ignores gusts and banks in the aerial view', () => {
    for (const effect of EFFECTS) {
      const steady = fogRange(ATMOSPHERES[effect], 15, 1, { gust: 0, flash: 0 });
      expect(fogRange(ATMOSPHERES[effect], 15, 1, { gust: 1, flash: 0 })).toEqual(steady);
    }
  });
});

describe('torch halo', () => {
  it('is unchanged on a clear night and widest in fog', () => {
    expect(ATMOSPHERES.NONE.torchHalo).toBe(1);
    const halos = EFFECTS.map((effect) => ATMOSPHERES[effect].torchHalo);
    expect(Math.min(...halos)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...halos)).toBe(ATMOSPHERES.FOG.torchHalo);
  });
});
