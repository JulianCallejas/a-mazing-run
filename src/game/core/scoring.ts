import { GAME_CONFIG } from '../../utils/constants';
import type { CameraMode } from './controls';

export type Difficulty = keyof typeof GAME_CONFIG.DIFFICULTY;
export type VisualEffect = keyof typeof GAME_CONFIG.VISUAL_EFFECTS;

/** Seconds of active play spent in each camera view. */
export type ViewTimes = Record<CameraMode, number>;

export const emptyViewTimes = (): ViewTimes => ({ 'first-person': 0, 'third-person': 0, aerial: 0 });

/**
 * Average view weight, weighted by the time spent in each view. Neutral (1)
 * when per-view time is unknown (entries saved before views were tracked).
 */
export const viewMultiplier = (viewTimes?: ViewTimes): number => {
  if (!viewTimes) return 1;
  const weights = GAME_CONFIG.SCORING.VIEW_MULTIPLIERS;
  let total = 0;
  let weighted = 0;
  for (const view of Object.keys(weights) as CameraMode[]) {
    const seconds = viewTimes[view];
    if (!Number.isFinite(seconds) || seconds <= 0) continue;
    total += seconds;
    weighted += seconds * weights[view];
  }
  return total > 0 ? weighted / total : 1;
};

/**
 * Score for a winning run:
 * round(1000 × difficultyMultiplier × weatherMultiplier × viewMultiplier × efficiency)
 * + round(treasureBasePoints × difficultyMultiplier × weatherMultiplier × viewMultiplier), where
 * efficiency = optimalTime / time (capped at 1) compares the run against the
 * fastest possible escape of that very maze, so maze luck cancels out.
 * Detours to collect treasures lower efficiency, which is the trade-off.
 * viewMultiplier rewards time spent in the harder views (see `viewMultiplier`).
 */
export const calculateScore = (
  timeInSeconds: number,
  optimalTimeInSeconds: number,
  difficulty: Difficulty,
  visualEffect: VisualEffect,
  treasureBasePoints = 0,
  viewTimes?: ViewTimes,
): number => {
  if (!Number.isFinite(treasureBasePoints) || treasureBasePoints < 0) {
    throw new RangeError('Treasure points must be a non-negative, finite number');
  }
  if (!Number.isFinite(timeInSeconds) || timeInSeconds <= 0) {
    throw new RangeError('Run time must be a positive, finite number of seconds');
  }
  if (!Number.isFinite(optimalTimeInSeconds) || optimalTimeInSeconds <= 0) {
    throw new RangeError('Optimal time must be a positive, finite number of seconds');
  }
  const efficiency = Math.min(1, optimalTimeInSeconds / timeInSeconds);
  const multiplier = GAME_CONFIG.SCORING.MULTIPLIERS[difficulty];
  const conditions = GAME_CONFIG.VISUAL_EFFECTS[visualEffect].multiplier * viewMultiplier(viewTimes);
  const escape = Math.round(GAME_CONFIG.SCORING.BASE_SCORE * multiplier * conditions * efficiency);
  return escape + Math.round(treasureBasePoints * multiplier * conditions);
};

export const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};
