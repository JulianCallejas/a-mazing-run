/**
 * Per-frame weather values shared between scene components (Lighting and WeatherFog write; WeatherFog and PostFX read).
 * A plain module object: a React prop could not be mutated from a frame loop, and only one
 * scene is ever mounted at a time.
 */
export const weatherSignals = {
  /** 0..1 lightning flash intensity of the current frame. */
  flash: 0,
  /** 0..1 snow gust intensity of the current frame. */
  gust: 0,
};
