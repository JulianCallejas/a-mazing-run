/** Vibration API support (absent on iOS Safari and most desktops). */
export const hapticsSupported = (): boolean => {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  } catch {
    return false;
  }
};

/** Short haptic tick; a no-op when unsupported. Haptics are optional, so failures are swallowed. */
export const buzz = (ms = 8): void => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* haptics are optional */
  }
};
