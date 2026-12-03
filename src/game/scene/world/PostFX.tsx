import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, HalfFloatType, MathUtils, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { QUALITY } from '../../art/quality';
import type { LensStyle } from '../../art/atmosphere';
import { weatherSignals } from './weatherSignals';
import { setUniform } from './uniforms';

const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uVignette: { value: 0.55 },
    uDesat: { value: 0 },
    uDarken: { value: 0 },
    uHaze: { value: 0 },
    uHazeColor: { value: new Color('#000000') },
    uDrops: { value: 0 },
    uFrost: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAspect;
    uniform float uVignette;
    uniform float uDesat;
    uniform float uDarken;
    uniform float uHaze;
    uniform vec3 uHazeColor;
    uniform float uDrops;
    uniform float uFrost;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    // Droplets bead up, slide a little and dry out. Each one bends the image like a tiny lens.
    vec2 dropRefraction(vec2 uv) {
      vec2 offset = vec2(0.0);
      for (int layer = 0; layer < 2; layer++) {
        float scale = layer == 0 ? 8.0 : 14.0;
        vec2 p = uv * vec2(scale * uAspect, scale);
        vec2 id = floor(p);
        vec2 f = fract(p) - 0.5;
        float h = hash(id + float(layer) * 17.0);
        float h2 = hash(id.yx + 5.0 + float(layer));
        float life = fract(uTime * 0.06 * (0.5 + h2) + h);
        float alive = step(0.5, h) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.7, life);
        f.y += life * 0.5 - 0.25;
        f.x += (h2 - 0.5) * 0.4;
        float r = 0.15 + h * 0.08;
        float bead = smoothstep(r, r * 0.3, length(f * vec2(1.0, 0.8))) * alive;
        offset += f * bead * 0.06;
      }
      return offset;
    }

    void main() {
      vec2 uv = vUv + dropRefraction(vUv) * uDrops;
      vec4 c = texture2D(tDiffuse, uv);

      float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(c.rgb, vec3(luma), uDesat);
      c.rgb = mix(c.rgb, uHazeColor, uHaze);
      c.rgb *= 1.0 - uDarken;

      float d = distance(vUv, vec2(0.5));
      c.rgb *= mix(1.0, smoothstep(0.78, 0.33, d), uVignette);

      float crystals = 0.45 + 0.55 * valueNoise(vUv * vec2(uAspect, 1.0) * 11.0 + 3.0);
      float frost = clamp(uFrost * smoothstep(0.28, 0.72, d) * crystals, 0.0, 1.0);
      c.rgb = mix(c.rgb, vec3(0.62, 0.72, 0.85), frost * 0.75);

      gl_FragColor = c;
    }
  `,
};

/**
 * Bloom blurs across the whole frame, so a single NaN/Infinity pixel from any shader
 * would black out large areas. Comparisons with NaN are false, so those become 0.
 */
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: LensShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    float clean(float v) { return v >= 0.0 ? min(v, 64.0) : 0.0; }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(clean(c.r), clean(c.g), clean(c.b), clean(c.a));
    }
  `,
};

/**
 * Finishing pass: HDR render (MSAA) -> bloom on authored emissives only
 * (threshold 0.9) -> weather lens (vignette, rain drops, frost, haze) -> tone mapping/sRGB output.
 * Priority 1 makes this component own the frame's render call.
 */
/** Base vignette of a clear night; the weather lens blends away from it. */
const BASE_VIGNETTE = 0.55;
/** Camera heights between which the weather lens fades out (aerial view keeps the plain finish). */
const LENS_FADE_FROM = 3;
const LENS_FADE_SPAN = 6;

interface PostFXProps {
  lens: LensStyle;
  /** Fog colour the haze washes toward. */
  hazeColor: string;
}

const PostFX = ({ lens, hazeColor }: PostFXProps) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const composer = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    const fx = new EffectComposer(gl, target);
    fx.addPass(new RenderPass(scene, camera));
    // Mobile tier skips bloom to stay inside its draw-call budget.
    if (QUALITY.bloom) {
      fx.addPass(new ShaderPass(SanitizeShader));
      fx.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.45, 0.9));
    }
    const lensPass = new ShaderPass(LensShader);
    fx.addPass(lensPass);
    fx.addPass(new OutputPass());
    return fx;
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);
  }, [composer, size, dpr]);

  useEffect(() => () => composer.dispose(), [composer]);

  const lensPass = useRef<ShaderPass | null>(null);
  useEffect(() => {
    const found = composer.passes.find((pass) => (pass as ShaderPass).uniforms?.uVignette);
    lensPass.current = (found as ShaderPass | undefined) ?? null;
  }, [composer]);
  const haze = useMemo(() => new Color(hazeColor), [hazeColor]);

  useFrame(({ clock, camera: view, size: viewport }, delta) => {
    const pass = lensPass.current;
    if (pass) {
      const ground = MathUtils.clamp(1 - (view.position.y - LENS_FADE_FROM) / LENS_FADE_SPAN, 0, 1);
      setUniform(pass, 'uTime', clock.elapsedTime);
      setUniform(pass, 'uAspect', viewport.width / Math.max(1, viewport.height));
      setUniform(pass, 'uVignette', MathUtils.lerp(BASE_VIGNETTE, lens.vignette, ground));
      setUniform(pass, 'uDesat', lens.desaturate * ground);
      setUniform(pass, 'uDarken', lens.darken * ground);
      setUniform(pass, 'uHaze', lens.haze * (0.7 + 0.3 * weatherSignals.gust) * ground);
      setUniform(pass, 'uHazeColor', haze);
      setUniform(pass, 'uDrops', lens.drops * ground);
      setUniform(pass, 'uFrost', lens.frost * (0.45 + 0.55 * weatherSignals.gust) * ground);
    }
    composer.render(delta);
  }, 1);
  return null;
};

export default PostFX;
