import { describe, expect, it, vi } from 'vitest';
import { CONSENT_STORAGE_KEY, createConsentStore } from './consent';

const memoryStorage = (initial?: string) => {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(CONSENT_STORAGE_KEY, initial);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('createConsentStore', () => {
  it('starts undecided and persists a choice', () => {
    const storage = memoryStorage();
    const store = createConsentStore(storage);
    expect(store.get()).toBeNull();
    store.set('granted');
    expect(store.get()).toBe('granted');
    expect(createConsentStore(storage).get()).toBe('granted');
  });

  it('treats an unexpected stored value as undecided', () => {
    expect(createConsentStore(memoryStorage('maybe')).get()).toBeNull();
  });

  it('notifies subscribers until they unsubscribe', () => {
    const store = createConsentStore(memoryStorage());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set('denied');
    unsubscribe();
    store.set('granted');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('still honours the choice for this visit when storage throws or is missing', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const store = createConsentStore(broken);
    expect(store.get()).toBeNull();
    store.set('denied');
    expect(store.get()).toBe('denied');
    const none = createConsentStore(null);
    none.set('granted');
    expect(none.get()).toBe('granted');
  });
});
