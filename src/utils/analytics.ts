/** Public GA4 Measurement ID (it ships in every page of the site, so it is not a secret). */
export const GA_MEASUREMENT_ID = 'G-F31DSYLL22';

export type EventParams = Record<string, string | number | boolean>;

interface AnalyticsEnv {
  window: { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown>;
  document: {
    createElement: (tag: 'script') => { async: boolean; src: string };
    head: { appendChild: (node: never) => unknown };
  };
}

/**
 * Regions where analytics storage starts denied until the visitor accepts: EEA, UK, Switzerland
 * and Brazil (LGPD).
 * Google resolves the visitor's region from the IP on its side, so this holds even when the
 * page cannot tell where the visitor is.
 */
export const CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH', 'BR',
];

/**
 * Minimal GA4 client in Consent Mode "advanced": gtag.js loads on `init()` with defaults
 * (denied inside CONSENT_REGIONS, granted elsewhere, advertising always denied). While
 * analytics storage is denied Google receives cookieless pings and stores nothing on the device.
 * `track()` is a silent no-op before `init()`, so dev builds and `?debug` sessions never touch Google.
 * Events carry game settings only, never personal data.
 */
export const createAnalytics = (measurementId: string, env: AnalyticsEnv | null) => {
  let loaded = false;

  return {
    /** False where analytics can never run (dev, ?debug, SSR): the consent UI stays hidden there. */
    enabled: env !== null && measurementId !== '',

    /** Loads gtag.js once, with consent defaults set before anything is measured. */
    init(): void {
      if (loaded || !env || !measurementId) return;
      try {
        const win = env.window;
        win.dataLayer = win.dataLayer || [];
        const layer = win.dataLayer;
        // gtag.js only understands `arguments` objects, not plain arrays, on the data layer.
        win.gtag = function gtag() {
          // eslint-disable-next-line prefer-rest-params
          layer.push(arguments);
        };
        win.gtag('js', new Date());
        const noAds = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
        // The regional default must be declared first; Google applies the most specific match.
        win.gtag('consent', 'default', { ...noAds, analytics_storage: 'denied', region: CONSENT_REGIONS });
        win.gtag('consent', 'default', { ...noAds, analytics_storage: 'granted' });
        win.gtag('config', measurementId, {
          // No advertising features: this site only measures its own usage.
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        });
        const script = env.document.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
        env.document.head.appendChild(script as never);
        loaded = true;
      } catch {
        // Analytics must never break the game.
      }
    },

    /** Applies the visitor's choice: cookies allowed (true) or cookieless pings only (false). */
    setConsent(granted: boolean): void {
      if (!loaded || !env) return;
      try {
        env.window.gtag?.('consent', 'update', { analytics_storage: granted ? 'granted' : 'denied' });
      } catch {
        // Analytics must never break the game.
      }
    },

    track(name: string, params: EventParams = {}): void {
      if (!loaded || !env) return;
      try {
        env.window.gtag?.('event', name, params);
      } catch {
        // Analytics must never break the game.
      }
    },
  };
};

const browserEnv = (): AnalyticsEnv | null => {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    // Only real visits count: not `vite dev`, not QA sessions opened with ?debug.
    if (!import.meta.env.PROD) return null;
    if (new URLSearchParams(window.location.search).has('debug')) return null;
    return { window: window as unknown as AnalyticsEnv['window'], document: document as unknown as AnalyticsEnv['document'] };
  } catch {
    return null;
  }
};

export const analytics = createAnalytics(GA_MEASUREMENT_ID, browserEnv());
