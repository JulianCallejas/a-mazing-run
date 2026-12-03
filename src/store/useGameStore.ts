import { create } from 'zustand';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import { GAME_CONFIG } from '../utils/constants';
import { nextCameraMode, type CameraMode } from '../game/core/controls';
import type { Difficulty, VisualEffect } from '../game/core/scoring';

/**
 * App-level settings only. Per-frame game state lives in the engine
 * (src/game/core/engine.ts) so React never re-renders on every frame.
 */
export interface SettingsState {
  difficulty: Difficulty;
  visualEffect: VisualEffect;
  cameraMode: CameraMode;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  musicEnabled: boolean;
  soundVolume: number;
  musicVolume: number;
}

interface SettingsActions {
  toggleVibration: () => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setVisualEffect: (effect: VisualEffect) => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => void;
  toggleSound: () => void;
  toggleMusic: () => void;
  setSoundVolume: (volume: number) => void;
  setMusicVolume: (volume: number) => void;
}

export const initialSettings: SettingsState = {
  difficulty: 'MEDIUM',
  visualEffect: 'NONE',
  cameraMode: 'first-person',
  soundEnabled: true,
  vibrationEnabled: true,
  musicEnabled: true,
  soundVolume: 0.7,
  musicVolume: 0.5,
};

const CAMERA_MODES: readonly CameraMode[] = ['first-person', 'third-person', 'aerial'];

const clampVolume = (volume: number) => Math.min(1, Math.max(0, volume));

export const SETTINGS_STORAGE_KEY = 'amazing-run-settings';

const isKey = (record: object, value: unknown): value is string =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(record, value);

/**
 * Keeps only well-formed saved settings, so a stale, edited or damaged entry can
 * never put the store into an unknown state; anything invalid falls back to defaults.
 */
export const sanitizeSettings = (raw: unknown): Partial<SettingsState> => {
  if (typeof raw !== 'object' || raw === null) return {};
  const saved = raw as Record<string, unknown>;
  const out: Partial<SettingsState> = {};
  if (isKey(GAME_CONFIG.DIFFICULTY, saved.difficulty)) out.difficulty = saved.difficulty as Difficulty;
  if (isKey(GAME_CONFIG.VISUAL_EFFECTS, saved.visualEffect)) out.visualEffect = saved.visualEffect as VisualEffect;
  if (CAMERA_MODES.includes(saved.cameraMode as CameraMode)) out.cameraMode = saved.cameraMode as CameraMode;
  for (const key of ['soundEnabled', 'vibrationEnabled', 'musicEnabled'] as const) {
    if (typeof saved[key] === 'boolean') out[key] = saved[key];
  }
  for (const key of ['soundVolume', 'musicVolume'] as const) {
    const value = saved[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = clampVolume(value);
  }
  return out;
};

/** localStorage can be missing or throw (private mode, blocked site data); persistence is then skipped. */
const settingsStorage = createJSONStorage<SettingsState>(() => {
  try {
    return window.localStorage;
  } catch {
    return undefined as unknown as Storage;
  }
});

const SETTINGS_KEYS = Object.keys(initialSettings) as (keyof SettingsState)[];

const useGameStore = create<SettingsState & SettingsActions>()(
  devtools(
    persist(
    (set) => ({
      ...initialSettings,
      setDifficulty: (difficulty) => set({ difficulty }, false, 'setDifficulty'),
      setVisualEffect: (visualEffect) => set({ visualEffect }, false, 'setVisualEffect'),
      setCameraMode: (cameraMode) => set({ cameraMode }, false, 'setCameraMode'),
      toggleCameraMode: () =>
        set((s) => ({ cameraMode: nextCameraMode(s.cameraMode) }), false, 'toggleCameraMode'),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled }), false, 'toggleSound'),
      toggleVibration: () => set((s) => ({ vibrationEnabled: !s.vibrationEnabled }), false, 'toggleVibration'),
      toggleMusic: () => set((s) => ({ musicEnabled: !s.musicEnabled }), false, 'toggleMusic'),
      setSoundVolume: (v) => set({ soundVolume: clampVolume(v) }, false, 'setSoundVolume'),
      setMusicVolume: (v) => set({ musicVolume: clampVolume(v) }, false, 'setMusicVolume'),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: settingsStorage,
      partialize: (state) =>
        Object.fromEntries(SETTINGS_KEYS.map((key) => [key, state[key]])) as unknown as SettingsState,
      merge: (persisted, current) => ({ ...current, ...sanitizeSettings(persisted) }),
    },
    ),
    { name: 'a-mazing-run', enabled: import.meta.env.DEV },
  ),
);

export default useGameStore;
