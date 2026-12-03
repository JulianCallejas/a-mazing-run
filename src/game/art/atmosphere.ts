import type { VisualEffect } from '../core/scoring';

/** Normalized direction from the maze toward the moon (also the shadow light). */
export const MOON_DIRECTION: [number, number, number] = [-0.55, 0.62, -0.56];

/** What the weather does to the image itself, on top of the 3D fog and particles. */
export interface LensStyle {
  /** Edge darkening; the clear night keeps the original subtle vignette. */
  vignette: number;
  /** Lowers colour saturation. */
  desaturate: number;
  /** Darkens the whole image. */
  darken: number;
  /** Washes the image toward the fog colour (lower contrast). */
  haze: number;
  /** Rain droplets that bead and slide on the lens. */
  drops: number;
  /** Frost creeping in from the screen edges; grows with snow gusts. */
  frost: number;
}

/** Lighting and weather preset for each visual effect option. */
export interface Atmosphere {
  /**
   * Fog colour plus the near/far distances of the aerial map view, measured from the
   * camera (which hovers far above the hero there). `groundColor` is the fog colour in the
   * first- and third-person views, where it can differ without touching the map view.
   */
  fog: { color: string; groundColor: string; near: number; far: number };
  /**
   * How far the hero can see in the first- and third-person views, measured from the
   * hero. Lower is harder: this is what the weather multiplier in the score pays for.
   */
  visibility: { near: number; far: number };
  /** Gusts (snow) or mist banks (fog): at their peak the visible distance shrinks by `depth` (0..1); 0 disables them. */
  gust: { depth: number; period: number };
  /** Extra visible distance at the peak of a lightning flash; 0 disables it. */
  flashReveal: number;
  /** Multiplies the hero's lantern reach; dense fog swallows the light. */
  lanternReach: number;
  /** Screen-space finish applied in the ground views (see PostFX). All values are 0..1. */
  lens: LensStyle;
  /** 0..1 density of the drifting mist puffs around the hero; 0 disables them. */
  mist: number;
  /** Multiplies the size of the torch halos: moist air scatters their light into a wider glow. */
  torchHalo: number;
  sky: { zenith: string; horizon: string; stars: number };
  moon: { color: string; intensity: number };
  hemisphere: { sky: string; ground: string; intensity: number };
  torch: { color: string; intensity: number };
  exposure: number;
  /** Multiplies floor roughness (wet floors are glossier). */
  floorRoughness: number;
  weather: 'none' | 'snow' | 'rain';
  lightning: boolean;
  /** Snow settles on wall tops, battlements and the outer ground. */
  snowCover: boolean;
}

export const ATMOSPHERES: Record<VisualEffect, Atmosphere> = {
  NONE: {
    fog: { color: '#0b1020', groundColor: '#0b1020', near: 16, far: 46 },
    visibility: { near: 16, far: 46 },
    gust: { depth: 0, period: 1 },
    flashReveal: 0,
    lanternReach: 1,
    lens: { vignette: 0.55, desaturate: 0, darken: 0, haze: 0, drops: 0, frost: 0 },
    mist: 0,
    torchHalo: 1,
    sky: { zenith: '#04060f', horizon: '#1b2440', stars: 1 },
    moon: { color: '#a9bcff', intensity: 2.3 },
    hemisphere: { sky: '#6a7cab', ground: '#2e241b', intensity: 1.0 },
    torch: { color: '#ff9a4a', intensity: 5 },
    exposure: 1.2,
    floorRoughness: 1,
    weather: 'none',
    lightning: false,
    snowCover: false,
  },
  FOG: {
    fog: { color: '#1c222b', groundColor: '#9aa5b1', near: 2.5, far: 15 },
    visibility: { near: 0.5, far: 6 },
    gust: { depth: 0.25, period: 19 },
    flashReveal: 0,
    lanternReach: 0.7,
    lens: { vignette: 0.7, desaturate: 0.15, darken: 0, haze: 0.3, drops: 0, frost: 0 },
    mist: 1,
    torchHalo: 2.2,
    sky: { zenith: '#151a22', horizon: '#2a313c', stars: 0 },
    moon: { color: '#9aa7bd', intensity: 1.0 },
    hemisphere: { sky: '#7b8797', ground: '#2e2820', intensity: 1.05 },
    torch: { color: '#ffa055', intensity: 6 },
    exposure: 1.1,
    floorRoughness: 0.95,
    weather: 'none',
    lightning: false,
    snowCover: false,
  },
  SNOW: {
    fog: { color: '#7d8aa0', groundColor: '#7d8aa0', near: 4, far: 19 },
    visibility: { near: 1, far: 9 },
    gust: { depth: 0.35, period: 14 },
    flashReveal: 0,
    lanternReach: 0.9,
    lens: { vignette: 0.6, desaturate: 0.05, darken: 0, haze: 0.1, drops: 0, frost: 0.55 },
    mist: 0,
    torchHalo: 1.3,
    sky: { zenith: '#3a4458', horizon: '#8d9ab0', stars: 0 },
    moon: { color: '#d8e4ff', intensity: 1.3 },
    hemisphere: { sky: '#c3d0e6', ground: '#4a4744', intensity: 0.8 },
    torch: { color: '#ffa860', intensity: 4.5 },
    exposure: 1.0,
    floorRoughness: 1,
    weather: 'snow',
    lightning: false,
    snowCover: true,
  },
  RAIN: {
    fog: { color: '#10161f', groundColor: '#10161f', near: 5, far: 21 },
    visibility: { near: 1.5, far: 12 },
    gust: { depth: 0, period: 1 },
    flashReveal: 14,
    lanternReach: 0.9,
    lens: { vignette: 0.65, desaturate: 0.25, darken: 0.12, haze: 0, drops: 0.85, frost: 0 },
    mist: 0,
    torchHalo: 1.3,
    sky: { zenith: '#05080d', horizon: '#1a2330', stars: 0 },
    moon: { color: '#8fa3c2', intensity: 1.1 },
    hemisphere: { sky: '#4a5b78', ground: '#1a1611', intensity: 0.85 },
    torch: { color: '#ff9445', intensity: 5.5 },
    exposure: 1.1,
    floorRoughness: 0.45,
    weather: 'rain',
    lightning: true,
    snowCover: false,
  },
};

/**
 * Fog distances for the current camera. In the ground views the hero's visibility radius is
 * shifted by the camera-to-hero distance, so the same weather hides the same amount of maze
 * from first person, third person and any blend between them. The aerial map uses its own
 * camera-measured values.
 */
export const fogRange = (
  atmosphere: Atmosphere,
  cameraDistance: number,
  aerialBlend: number,
  /** `gust` and `flash` are 0..1 intensities from `gustAmount()` and the lightning strobe. */
  pulse: { gust: number; flash: number } = { gust: 0, flash: 0 },
): { near: number; far: number } => {
  const t = Math.min(1, Math.max(0, aerialBlend));
  const mix = (ground: number, aerial: number) => ground + (aerial - ground) * t;
  // Gusts and banks belong to the ground views; the aerial map keeps steady fog.
  const shrink = 1 - atmosphere.gust.depth * pulse.gust * (1 - t);
  const reveal = atmosphere.flashReveal * pulse.flash;
  return {
    near: mix(atmosphere.visibility.near + cameraDistance, atmosphere.fog.near) * shrink,
    far: mix(atmosphere.visibility.far + cameraDistance, atmosphere.fog.far) * shrink + reveal,
  };
};

/**
 * Slow, irregular 0..1 gust intensity: two out-of-phase waves, so the whiteout comes and
 * goes without a fixed rhythm. Deterministic in time, so it needs no random state.
 */
export const gustAmount = (time: number, period: number): number => {
  const tau = Math.PI * 2;
  const wave = Math.sin((time * tau) / period) * Math.sin((time * tau) / (period * 0.37) + 1.3);
  return Math.min(1, Math.max(0, wave * 0.5 + 0.5) ** 2);
};
