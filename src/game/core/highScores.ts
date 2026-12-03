import { GAME_CONFIG } from '../../utils/constants';
import { createCookieStorage, createReplicatedStorage } from '../../utils/persistentStorage';
import type { CameraMode } from './controls';
import { calculateScore, type Difficulty, type ViewTimes, type VisualEffect } from './scoring';

export const HIGH_SCORES_STORAGE_KEY = 'amazing-run-scores';
export const MAX_HIGH_SCORES = 20;

export interface ScoreEntry {
  id: string;
  score: number;
  time: number;
  /** Fastest possible escape of that maze, in seconds. */
  optimalTime: number;
  difficulty: Difficulty;
  visualEffect: VisualEffect;
  date: string;
  playerName?: string;
  /** Treasure base points collected (before multipliers); absent on entries saved before treasures. */
  treasureBase?: number;
  treasuresFound?: number;
  treasuresTotal?: number;
  /** Seconds spent in each camera view; when absent the view multiplier is neutral (×1). */
  viewTimes?: ViewTimes;
}

export interface FinishedRun {
  time: number;
  optimalTime: number;
  difficulty: Difficulty;
  visualEffect: VisualEffect;
  playerName?: string;
  treasureBase?: number;
  treasuresFound?: number;
  treasuresTotal?: number;
  viewTimes?: ViewTimes;
}

/** Minimal subset of the Web Storage API, injectable for tests. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface HighScoreStoreDeps {
  storage: KeyValueStorage | null;
  now?: () => Date;
  createId?: () => string;
}

const isDifficulty = (value: unknown): value is Difficulty =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAME_CONFIG.DIFFICULTY, value);

const isVisualEffect = (value: unknown): value is VisualEffect =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAME_CONFIG.VISUAL_EFFECTS, value);

const VIEW_ORDER: readonly CameraMode[] = ['first-person', 'third-person', 'aerial'];

/** Accepts view times only when all three are finite and non-negative; otherwise the entry stays neutral. */
const toViewTimes = (value: unknown): ViewTimes | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const out = {} as ViewTimes;
  for (const view of VIEW_ORDER) {
    const seconds = v[view];
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return undefined;
    out[view] = seconds;
  }
  return out;
};

/** Validates untrusted persisted data; returns a clean copy or null. */
const toScoreEntry = (value: unknown): ScoreEntry | null => {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.id !== 'string' ||
    typeof v.score !== 'number' ||
    !Number.isFinite(v.score) ||
    typeof v.time !== 'number' ||
    !Number.isFinite(v.time) ||
    typeof v.optimalTime !== 'number' ||
    !Number.isFinite(v.optimalTime) ||
    v.optimalTime <= 0 ||
    !isDifficulty(v.difficulty) ||
    !isVisualEffect(v.visualEffect) ||
    typeof v.date !== 'string'
  ) {
    return null;
  }
  const entry: ScoreEntry = {
    id: v.id,
    score: v.score,
    time: v.time,
    optimalTime: v.optimalTime,
    difficulty: v.difficulty,
    visualEffect: v.visualEffect,
    date: v.date,
  };
  if (typeof v.playerName === 'string') entry.playerName = v.playerName;
  const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined);
  const treasureBase = count(v.treasureBase);
  const treasuresFound = count(v.treasuresFound);
  const treasuresTotal = count(v.treasuresTotal);
  if (treasureBase !== undefined) entry.treasureBase = treasureBase;
  if (treasuresFound !== undefined) entry.treasuresFound = treasuresFound;
  if (treasuresTotal !== undefined) entry.treasuresTotal = treasuresTotal;
  const viewTimes = toViewTimes(v.viewTimes);
  if (viewTimes) entry.viewTimes = viewTimes;
  return entry;
};

/** Bumped whenever the scoring formula changes incompatibly; rankings in any other format are erased on read. */
const COMPACT_PREFIX = 'v3~';
const ENTRY_SEPARATOR = '~';
const FIELD_SEPARATOR = '*';
const MAX_NAME_LENGTH = 12;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
/** Characters that survive cookie encoding untouched and cannot clash with the separators. */
const safeToken = (text: string) => text.replace(/[^A-Za-z0-9._-]/g, '_');

/**
 * Compact text form used for persistence, small enough for 20 entries to fit
 * a cookie (~4 KB): `v3~` then entries joined by `~`, fields by `*`:
 * id, time, optimalTime, difficulty, visualEffect, epoch seconds, treasureBase,
 * treasuresFound, treasuresTotal, name (ASCII letters, digits and `._-`, 12 max), then the seconds spent in
 * first person, third person and the aerial view (all empty when unknown). The score is not stored: it is
 * recomputed from the other fields on read, like the rest of the formula.
 */
export const encodeScores = (entries: ScoreEntry[]): string =>
  COMPACT_PREFIX +
  entries
    .map((e) =>
      [
        safeToken(e.id),
        round2(e.time),
        round2(e.optimalTime),
        e.difficulty,
        e.visualEffect,
        Math.floor(Date.parse(e.date) / 1000) || 0,
        e.treasureBase ?? '',
        e.treasuresFound ?? '',
        e.treasuresTotal ?? '',
        e.playerName ? safeToken(e.playerName.slice(0, MAX_NAME_LENGTH)) : '',
        ...(e.viewTimes ? VIEW_ORDER.map((view) => round1(e.viewTimes![view])) : ['', '', '']),
      ].join(FIELD_SEPARATOR),
    )
    .join(ENTRY_SEPARATOR);

const optionalCount = (field: string | undefined): number | undefined =>
  field === undefined || field === '' ? undefined : Number(field);

/** Empty fields mean unknown; anything else is validated later by `toViewTimes`. */
const fromCompactViews = (fields: string[]): Record<string, number> | undefined =>
  fields.length < VIEW_ORDER.length || fields.slice(0, VIEW_ORDER.length).some((f) => f === '')
    ? undefined
    : Object.fromEntries(VIEW_ORDER.map((view, i) => [view, Number(fields[i])]));

const fromCompact = (text: string): unknown => {
  const [id, time, optimalTime, difficulty, visualEffect, seconds, base, found, total, name, ...views] =
    text.split(FIELD_SEPARATOR);
  const epoch = Number(seconds);
  const date = new Date(epoch * 1000);
  return {
    id,
    score: 0, // recomputed by rescore()
    time: Number(time),
    optimalTime: Number(optimalTime),
    difficulty,
    visualEffect,
    date: seconds !== '' && !Number.isNaN(date.getTime()) ? date.toISOString() : '',
    playerName: name || undefined,
    treasureBase: optionalCount(base),
    treasuresFound: optionalCount(found),
    treasuresTotal: optionalCount(total),
    viewTimes: fromCompactViews(views),
  };
};

/** True when the stored text is in the current format; anything else belongs to an earlier version. */
const isCurrentFormat = (raw: string): boolean => raw.startsWith(COMPACT_PREFIX);

/** Parses the compact form; entries that fail validation are dropped. */
export const decodeScores = (raw: string): ScoreEntry[] =>
  raw
    .slice(COMPACT_PREFIX.length)
    .split(ENTRY_SEPARATOR)
    .filter(Boolean)
    .map(fromCompact)
    .map(toScoreEntry)
    .filter((e): e is ScoreEntry => e !== null);

/** Scores are derived from time + settings, so recompute to follow the current formula. */
const rescore = (entry: ScoreEntry): ScoreEntry =>
  entry.time > 0
    ? {
        ...entry,
        score: calculateScore(
          entry.time,
          entry.optimalTime,
          entry.difficulty,
          entry.visualEffect,
          entry.treasureBase ?? 0,
          entry.viewTimes,
        ),
      }
    : entry;

const byScoreDesc = (a: ScoreEntry, b: ScoreEntry) => b.score - a.score;

export const createHighScoreStore = ({
  storage,
  now = () => new Date(),
  createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
}: HighScoreStoreDeps) => {
  const read = (): ScoreEntry[] => {
    try {
      const raw = storage?.getItem(HIGH_SCORES_STORAGE_KEY);
      if (!raw) return [];
      if (!isCurrentFormat(raw)) {
        // Rankings from an earlier version were scored with another formula: erase them.
        storage?.removeItem(HIGH_SCORES_STORAGE_KEY);
        return [];
      }
      return decodeScores(raw)
        .map(rescore)
        .sort(byScoreDesc)
        .slice(0, MAX_HIGH_SCORES);
    } catch {
      return [];
    }
  };

  const write = (entries: ScoreEntry[]): void => {
    try {
      storage?.setItem(HIGH_SCORES_STORAGE_KEY, encodeScores(entries));
    } catch {
      // Storage can be unavailable (private mode, quota). Scores are a
      // convenience, so the run result is still returned to the caller.
    }
  };

  return {
    getTopScores: read,

    saveScore(run: FinishedRun): ScoreEntry {
      const entry: ScoreEntry = {
        id: createId(),
        score: calculateScore(
          round2(run.time),
          round2(run.optimalTime),
          run.difficulty,
          run.visualEffect,
          run.treasureBase ?? 0,
          run.viewTimes,
        ),
        time: round2(run.time),
        optimalTime: round2(run.optimalTime),
        difficulty: run.difficulty,
        visualEffect: run.visualEffect,
        date: now().toISOString(),
      };
      if (run.playerName) entry.playerName = run.playerName;
      if (run.treasureBase !== undefined) entry.treasureBase = run.treasureBase;
      if (run.treasuresFound !== undefined) entry.treasuresFound = run.treasuresFound;
      if (run.treasuresTotal !== undefined) entry.treasuresTotal = run.treasuresTotal;
      if (run.viewTimes) entry.viewTimes = { ...run.viewTimes };

      write([...read(), entry].sort(byScoreDesc).slice(0, MAX_HIGH_SCORES));
      return entry;
    },

    /** Rewrites the stored scores so cookie expiry is renewed on every visit. */
    refresh(): void {
      const scores = read();
      if (scores.length > 0) write(scores);
    },

    isHighScore(score: number): boolean {
      const scores = read();
      return scores.length < MAX_HIGH_SCORES || score > scores[scores.length - 1].score;
    },

    clear(): void {
      try {
        storage?.removeItem(HIGH_SCORES_STORAGE_KEY);
      } catch {
        // Nothing to clear when storage is unavailable.
      }
    },
  };
};

export type HighScoreStore = ReturnType<typeof createHighScoreStore>;

/**
 * Removes rankings in an earlier format from every store. Done per store because the replicated
 * storage hides unusable values, so the copies would otherwise linger unseen in the cookie and localStorage.
 */
export const eraseOutdatedScores = (stores: KeyValueStorage[]): void => {
  for (const store of stores) {
    try {
      const raw = store.getItem(HIGH_SCORES_STORAGE_KEY);
      if (raw && !isCurrentFormat(raw)) store.removeItem(HIGH_SCORES_STORAGE_KEY);
    } catch {
      // An unavailable store has nothing we can erase.
    }
  }
};

const browserStorage = (): KeyValueStorage | null => {
  try {
    if (typeof window === 'undefined') return null;
    const stores = [
      createCookieStorage({
        doc: document,
        path: import.meta.env.BASE_URL,
        secure: window.location.protocol === 'https:',
      }),
      window.localStorage,
    ];
    eraseOutdatedScores(stores);
    return createReplicatedStorage(
      stores,
      // A damaged cookie must not hide intact scores in localStorage.
      (raw) => decodeScores(raw).length > 0,
    );
  } catch {
    return null;
  }
};

/** App-wide store: a long-lived cookie, mirrored to localStorage (which also holds pre-cookie scores). */
export const highScores = createHighScoreStore({ storage: browserStorage() });
highScores.refresh();
