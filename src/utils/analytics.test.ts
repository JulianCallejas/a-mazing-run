import { describe, expect, it } from 'vitest';
import { CONSENT_REGIONS, createAnalytics } from './analytics';

const fakeEnv = () => {
  const appended: { src: string; async: boolean }[] = [];
  const win: { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown> = {};
  return {
    appended,
    win,
    env: {
      window: win,
      document: {
        createElement: () => ({ async: false, src: '' }),
        head: { appendChild: (node: never) => appended.push(node as { src: string; async: boolean }) },
      },
    },
  };
};

const queued = (win: { dataLayer?: unknown[] }) =>
  (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));

describe('createAnalytics', () => {
  it('is disabled and inert without an environment (dev, debug, SSR)', () => {
    const analytics = createAnalytics('G-TEST', null);
    expect(analytics.enabled).toBe(false);
    expect(() => {
      analytics.init();
      analytics.setConsent(true);
      analytics.track('game_start', { difficulty: 'EASY' });
    }).not.toThrow();
  });

  it('loads nothing and ignores events until init()', () => {
    const { env, win, appended } = fakeEnv();
    const analytics = createAnalytics('G-TEST', env);
    expect(analytics.enabled).toBe(true);
    analytics.track('game_start');
    analytics.setConsent(true);
    expect(win.dataLayer).toBeUndefined();
    expect(appended).toHaveLength(0);
  });

  it('loads gtag.js once, declaring consent defaults before config', () => {
    const { env, win, appended } = fakeEnv();
    const analytics = createAnalytics('G-TEST', env);
    analytics.init();
    analytics.init();
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({ async: true, src: 'https://www.googletagmanager.com/gtag/js?id=G-TEST' });
    const noAds = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
    const entries = queued(win);
    expect(entries.map((e) => e[0])).toEqual(['js', 'consent', 'consent', 'config']);
    // Most specific (regional) default first, then the global one.
    expect(entries[1]).toEqual(['consent', 'default', { ...noAds, analytics_storage: 'denied', region: CONSENT_REGIONS }]);
    expect(entries[2]).toEqual(['consent', 'default', { ...noAds, analytics_storage: 'granted' }]);
    expect(entries[3]).toEqual([
      'config',
      'G-TEST',
      { allow_google_signals: false, allow_ad_personalization_signals: false },
    ]);
  });

  it('covers the EEA, the UK, Switzerland and Brazil', () => {
    expect(CONSENT_REGIONS).toEqual(expect.arrayContaining(['ES', 'DE', 'FR', 'IS', 'NO', 'GB', 'CH', 'BR']));
    expect(CONSENT_REGIONS).not.toContain('US');
    expect(CONSENT_REGIONS).not.toContain('AR');
  });

  it('queues events as arguments objects with their parameters', () => {
    const { env, win } = fakeEnv();
    const analytics = createAnalytics('G-TEST', env);
    analytics.init();
    analytics.track('game_start', { difficulty: 'HARD', weather: 'FOG' });
    const last = (win.dataLayer ?? []).at(-1) as ArrayLike<unknown>;
    expect(Array.isArray(last)).toBe(false);
    expect(Array.from(last)).toEqual(['event', 'game_start', { difficulty: 'HARD', weather: 'FOG' }]);
  });

  it('updates analytics storage on the visitor choice without reloading the script', () => {
    const { env, win, appended } = fakeEnv();
    const analytics = createAnalytics('G-TEST', env);
    analytics.init();
    analytics.setConsent(true);
    expect(queued(win).at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
    analytics.setConsent(false);
    expect(queued(win).at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    expect(appended).toHaveLength(1);
  });
});
