import { describe, expect, it } from 'vitest';
import { ATMOSPHERES, fogRange } from './atmosphere';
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
