/**
 * Per-frame weather values shared between scene components (Lighting writes, WeatherFog reads).
 * A plain module object: a React prop could not be mutated from a frame loop, and only one
 * scene is ever mounted at a time.
 */
export const weatherSignals = {
  /** 0..1 lightning flash intensity of the current frame. */
  flash: 0,
};
