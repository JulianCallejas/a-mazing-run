import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, MathUtils, NormalBlending, ShaderMaterial, type Mesh } from 'three';
import { createRandom } from '../../core/random';
import { QUALITY } from '../../art/quality';
import { setUniform } from './uniforms';
import { weatherSignals } from './weatherSignals';

/**
 * Drifting white mist: large soft puffs that wrap around the hero at body height, so in the
 * ground views you walk through them. Each puff is a camera-facing quad built in the vertex
 * shader; the shape (soft disc broken up by slow noise) is procedural, so there is no texture.
 */

const BOX = 14;
const COUNT = QUALITY.name === 'mobile' ? 18 : 40;
/** Puffs live between these heights: the hero's legs to just above its head. */
const MIN_Y = 0.25;
const MAX_Y = 1.6;
const MIN_SIZE = 1.6;
const MAX_SIZE = 3.4;
/** Peak opacity of a single puff; they overlap, so this stays low. */
const PUFF_ALPHA = 0.2;
/** Camera heights between which the puffs fade out (the aerial view stays clean). */
const FADE_FROM = 3;
const FADE_SPAN = 6;

const f = (n: number) => n.toFixed(2);

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCenter;
  attribute vec2 aCorner;
  attribute vec3 aSeed;
  varying vec2 vCorner;
  varying float vSeed;
  varying float vDistanceFade;
  void main() {
    vec3 p = position;
    p.x += uTime * (0.1 + aSeed.x * 0.12);
    p.z += uTime * (0.05 + aSeed.y * 0.08);
    p.y += sin(uTime * 0.25 + aSeed.z * 12.0) * 0.12;
    vec2 rel = mod(p.xz - uCenter.xz + ${f(BOX / 2)}, ${f(BOX)}) - ${f(BOX / 2)};
    p = vec3(uCenter.x + rel.x, p.y, uCenter.z + rel.y);

    float size = ${f(MIN_SIZE)} + aSeed.z * ${f(MAX_SIZE - MIN_SIZE)};
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // Puffs shrink out at the edge of the box instead of popping when they wrap.
    float edge = 1.0 - smoothstep(${f(BOX * 0.32)}, ${f(BOX * 0.5)}, max(abs(rel.x), abs(rel.y)));
    // And fade when they are right in front of the lens.
    vDistanceFade = edge * smoothstep(0.3, 1.4, -mv.z);
    mv.xy += aCorner * size * 0.5;
    vCorner = aCorner;
    vSeed = aSeed.x;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vCorner;
  varying float vSeed;
  varying float vDistanceFade;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    float d = length(vCorner);
    float disc = smoothstep(1.0, 0.15, d);
    vec2 q = vCorner * 1.6 + vSeed * 40.0 + vec2(uTime * 0.03, -uTime * 0.02);
    float cloud = 0.35 + 0.65 * (0.6 * valueNoise(q) + 0.4 * valueNoise(q * 2.3 + 7.0));
    float a = disc * cloud * uOpacity * vDistanceFade;
    gl_FragColor = vec4(vec3(0.82, 0.86, 0.9), a);
  }
`;

const buildGeometry = () => {
  const random = createRandom(23);
  const positions = new Float32Array(COUNT * 4 * 3);
  const corners = new Float32Array(COUNT * 4 * 2);
  const seeds = new Float32Array(COUNT * 4 * 3);
  const index: number[] = [];
  const quad: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = 0; i < COUNT; i++) {
    const x = random() * BOX;
    const y = MIN_Y + random() * (MAX_Y - MIN_Y);
    const z = random() * BOX;
    const seed = [random(), random(), random()];
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      positions.set([x, y, z], v * 3);
      corners.set(quad[k], v * 2);
      seeds.set(seed, v * 3);
    }
    const base = i * 4;
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corners, 2));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));
  geometry.setIndex(index);
  return geometry;
};

interface MistPuffsProps {
  /** 0..1; 0 renders nothing. */
  density: number;
  /** Point the puffs wrap around. */
  focus: { x: number; z: number };
}

const MistPuffs = ({ density, focus }: MistPuffsProps) => {
  const meshRef = useRef<Mesh>(null);
  const resources = useMemo(
    () => ({
      geometry: buildGeometry(),
      material: new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uCenter: { value: [0, 0, 0] }, uOpacity: { value: 0 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      resources.geometry.dispose();
      resources.material.dispose();
    },
    [resources],
  );

  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime;
    // Mist banks: the same slow swell that tightens the fog (WeatherFog), so a thick bank
    // is denser smoke and shorter sight at once.
    const bank = 0.55 + 0.45 * weatherSignals.gust;
    const ground = MathUtils.clamp(1 - (camera.position.y - FADE_FROM) / FADE_SPAN, 0, 1);
    setUniform(meshRef.current, 'uTime', t);
    setUniform(meshRef.current, 'uCenter', [focus.x, 0, focus.z]);
    setUniform(meshRef.current, 'uOpacity', PUFF_ALPHA * density * bank * ground);
  });

  if (density <= 0) return null;
  return <mesh ref={meshRef} geometry={resources.geometry} material={resources.material} frustumCulled={false} renderOrder={5} />;
};

export default MistPuffs;
