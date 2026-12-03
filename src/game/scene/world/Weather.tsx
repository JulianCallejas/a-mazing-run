import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  NormalBlending,
  ShaderMaterial,
  type LineSegments,
  type Points,
} from 'three';
import { createRandom } from '../../core/random';
import { QUALITY } from '../../art/quality';
import { setUniform } from './uniforms';

/**
 * GPU weather: particles live in a box that wraps around the player inside
 * the vertex shader, so the field looks infinite with a fixed buffer and zero
 * per-frame CPU work beyond a few uniforms.
 *
 * Two layers: a wide sparse one for the overview, and a dense one hugging the
 * hero at eye level, because walls hide the wide one from the first-person view.
 */

interface Layer {
  /** Side of the square box that wraps around the focus point. */
  box: number;
  height: number;
}

const FAR_LAYER: Layer = { box: 22, height: 9 };
const NEAR_LAYER: Layer = { box: 7, height: 4 };

const glslFloat = (n: number) => n.toFixed(2);

const wrapChunk = ({ box }: Layer) => /* glsl */ `
  uniform float uTime;
  uniform float uFade;
  uniform vec3 uCenter;
  vec3 wrapAround(vec3 p) {
    vec2 rel = mod(p.xz - uCenter.xz + ${glslFloat(box / 2)}, ${glslFloat(box)}) - ${glslFloat(box / 2)};
    return vec3(uCenter.x + rel.x, p.y, uCenter.z + rel.y);
  }
`;

/** Fades particles passing right in front of the lens instead of popping into big blobs. */
const LENS_FADE = 'smoothstep(0.25, 1.0, -mv.z)';

interface SnowSize {
  base: number;
  spread: number;
  maxPx: number;
}

const snowVertex = (layer: Layer, size: SnowSize) => /* glsl */ `
  ${wrapChunk(layer)}
  uniform float uScale;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * (0.55 + aSeed * 0.4), ${glslFloat(layer.height)});
    p.x += sin(uTime * 0.8 + aSeed * 31.0) * 0.35;
    p.z += cos(uTime * 0.6 + aSeed * 17.0) * 0.35;
    p.x += uTime * 0.25;
    p = wrapAround(p);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vAlpha = smoothstep(0.0, 0.6, p.y) * smoothstep(${glslFloat(layer.height)}, ${glslFloat(layer.height - 2)}, p.y) * uFade * ${LENS_FADE};
    gl_PointSize = min((${glslFloat(size.base)} + aSeed * ${glslFloat(size.spread)}) * projectionMatrix[1][1] * uScale / -mv.z, ${glslFloat(size.maxPx)});
    gl_Position = projectionMatrix * mv;
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.1, d) * vAlpha * 0.9;
    gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), a);
  }
`;

interface RainStyle {
  /** Vertical length of a streak. */
  tail: number;
  /** Brightness multiplier. */
  alpha: number;
}

const rainVertex = (layer: Layer, rain: RainStyle) => /* glsl */ `
  ${wrapChunk(layer)}
  attribute float aSeed;
  attribute float aTail;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float speed = 11.0 + aSeed * 5.0;
    p.y = mod(p.y - uTime * speed, ${glslFloat(layer.height)});
    p.x += uTime * 1.2;
    p = wrapAround(p);
    p += vec3(-0.06, ${glslFloat(rain.tail)}, 0.0) * aTail;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vAlpha = (1.0 - aTail * 0.85) * smoothstep(0.0, 0.5, p.y) * uFade * ${LENS_FADE} * ${glslFloat(rain.alpha)};
    gl_Position = projectionMatrix * mv;
  }
`;

const RAIN_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vec3(0.55, 0.65, 0.8) * vAlpha * 0.32, vAlpha * 0.32);
  }
`;

const buildField = (count: number, seed: number, segments: boolean, layer: Layer) => {
  const random = createRandom(seed);
  const vertices = segments ? count * 2 : count;
  const positions = new Float32Array(vertices * 3);
  const seeds = new Float32Array(vertices);
  const tails = new Float32Array(vertices);
  for (let i = 0; i < count; i++) {
    const x = random() * layer.box;
    const y = random() * layer.height;
    const z = random() * layer.box;
    const s = random();
    const copies = segments ? 2 : 1;
    for (let k = 0; k < copies; k++) {
      const v = i * copies + k;
      positions.set([x, y, z], v * 3);
      seeds[v] = s;
      tails[v] = k;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('aTail', new BufferAttribute(tails, 1));
  return geometry;
};

const baseUniforms = (extra: Record<string, { value: unknown }> = {}) => ({
  uTime: { value: 0 },
  uFade: { value: 1 },
  uCenter: { value: [0, 0, 0] },
  ...extra,
});

/** Near-layer particle budget, halved on the mobile tier. */
const nearCount = (desktop: number) => (QUALITY.name === 'mobile' ? Math.round(desktop / 2) : desktop);

/** Camera heights between which the eye-level layer fades out (it is clutter in the aerial view). */
const NEAR_FADE_FROM = 3;
const NEAR_FADE_SPAN = 6;

interface WeatherProps {
  kind: 'none' | 'snow' | 'rain';
  /** Point the particle field wraps around. */
  focus: { x: number; z: number };
}

const makeSnow = (layer: Layer, count: number, seed: number, size: SnowSize) => ({
  geometry: buildField(count, seed, false, layer),
  material: new ShaderMaterial({
    uniforms: baseUniforms({ uScale: { value: 400 } }),
    vertexShader: snowVertex(layer, size),
    fragmentShader: SNOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  }),
});

const makeRain = (layer: Layer, count: number, seed: number, rain: RainStyle) => ({
  geometry: buildField(count, seed, true, layer),
  material: new ShaderMaterial({
    uniforms: baseUniforms(),
    vertexShader: rainVertex(layer, rain),
    fragmentShader: RAIN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }),
});

const Weather = ({ kind, focus }: WeatherProps) => {
  const drawingHeight = useThree((s) => s.size.height);
  const farRef = useRef<Points & LineSegments>(null);
  const nearRef = useRef<Points & LineSegments>(null);

  const resources = useMemo(() => {
    if (kind === 'snow') {
      return {
        far: makeSnow(FAR_LAYER, 2600, 5, { base: 0.035, spread: 0.03, maxPx: 7 }),
        near: makeSnow(NEAR_LAYER, nearCount(900), 11, { base: 0.05, spread: 0.07, maxPx: 14 }),
      };
    }
    if (kind === 'rain') {
      return {
        far: makeRain(FAR_LAYER, 2400, 9, { tail: 0.45, alpha: 1 }),
        near: makeRain(NEAR_LAYER, nearCount(800), 13, { tail: 0.8, alpha: 1.9 }),
      };
    }
    return null;
  }, [kind]);

  useFrame(({ clock, camera }) => {
    const center = [focus.x, 0, focus.z];
    const nearFade = MathUtils.clamp(1 - (camera.position.y - NEAR_FADE_FROM) / NEAR_FADE_SPAN, 0, 1);
    for (const [layer, fade] of [
      [farRef.current, 1],
      [nearRef.current, nearFade],
    ] as const) {
      setUniform(layer, 'uTime', clock.elapsedTime);
      setUniform(layer, 'uCenter', center);
      setUniform(layer, 'uScale', drawingHeight / 2);
      setUniform(layer, 'uFade', fade);
    }
  });

  if (!resources) return null;
  if (kind === 'rain') {
    return (
      <>
        <lineSegments ref={farRef} geometry={resources.far.geometry} material={resources.far.material} frustumCulled={false} />
        <lineSegments ref={nearRef} geometry={resources.near.geometry} material={resources.near.material} frustumCulled={false} />
      </>
    );
  }
  return (
    <>
      <points ref={farRef} geometry={resources.far.geometry} material={resources.far.material} frustumCulled={false} />
      <points ref={nearRef} geometry={resources.near.geometry} material={resources.near.material} frustumCulled={false} />
    </>
  );
};

export default Weather;
