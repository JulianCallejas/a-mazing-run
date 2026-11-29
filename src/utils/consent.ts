import { useSyncExternalStore } from 'react';

export type ConsentChoice = 'granted' | 'denied';

export const CONSENT_STORAGE_KEY = 'amazing-run-analytics-consent';

interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const isChoice = (value: unknown): value is ConsentChoice => value === 'granted' || value === 'denied';

/**
 * The visitor's analytics decision, persisted so the banner asks only once.
 * `null` means undecided; any unreadable or unexpected stored value counts as undecided.
 */
export const createConsentStore = (storage: ConsentStorage | null) => {
  const listeners = new Set<() => void>();

  const read = (): ConsentChoice | null => {
    try {
      const value = storage?.getItem(CONSENT_STORAGE_KEY);
      return isChoice(value) ? value : null;
    } catch {
      return null;
    }
  };

  // Mirrored in memory so a blocked or full storage still honours the choice for this visit.
  let current = read();

  return {
    get: (): ConsentChoice | null => current,
    set(choice: ConsentChoice): void {
      current = choice;
      try {
        storage?.setItem(CONSENT_STORAGE_KEY, choice);
      } catch {
        // The choice still applies to this visit; the banner will ask again next time.
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

const browserStorage = (): ConsentStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export const consent = createConsentStore(browserStorage());

export const useConsent = (): ConsentChoice | null => useSyncExternalStore(consent.subscribe, consent.get);
