import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, Fog, MathUtils } from 'three';
import { fogRange, gustAmount, type Atmosphere } from '../../art/atmosphere';
import type { CameraMode } from '../../core/controls';
import { weatherSignals } from './weatherSignals';

/** Same damping rate as the camera rig's aerial blend, so fog and view change together. */
const AERIAL_BLEND_RATE = 4.5;
/** Height of the hero's head, used as the point whose distance to the camera sets the fog offset. */
const HERO_HEAD_Y = 1;

interface WeatherFogProps {
  atmosphere: Atmosphere;
  cameraMode: CameraMode;
  /** The hero (or menu focus point) the visibility radius is measured from. */
  focus: { x: number; z: number };
}

/**
 * Scene fog whose distances follow the camera: the weather's visibility radius is
 * measured from the hero in first and third person, and from the camera in the aerial map.
 * Snow gusts and lightning flashes briefly change it, and the colour eases between the
 * ground-view and aerial-map fog colours.
 */
const WeatherFog = ({ atmosphere, cameraMode, focus }: WeatherFogProps) => {
  const fog = useRef<Fog>(null);
  const aerialBlend = useRef(cameraMode === 'aerial' ? 1 : 0);
  const colors = useMemo(
    () => ({ ground: new Color(atmosphere.fog.groundColor), aerial: new Color(atmosphere.fog.color) }),
    [atmosphere.fog.groundColor, atmosphere.fog.color],
  );

  useFrame(({ camera, clock }, delta) => {
    aerialBlend.current = MathUtils.damp(aerialBlend.current, cameraMode === 'aerial' ? 1 : 0, AERIAL_BLEND_RATE, Math.min(delta, 0.1));
    if (!fog.current) return;
    const dx = camera.position.x - focus.x;
    const dy = camera.position.y - HERO_HEAD_Y;
    const dz = camera.position.z - focus.z;
    const gust = atmosphere.gust.depth > 0 ? gustAmount(clock.elapsedTime, atmosphere.gust.period) : 0;
    weatherSignals.gust = gust;
    const range = fogRange(atmosphere, Math.hypot(dx, dy, dz), aerialBlend.current, {
      gust,
      flash: weatherSignals.flash,
    });
    fog.current.color.copy(colors.ground).lerp(colors.aerial, MathUtils.clamp(aerialBlend.current, 0, 1));
    fog.current.near = range.near;
    fog.current.far = range.far;
  });

  return <fog ref={fog} attach="fog" args={[atmosphere.fog.groundColor, atmosphere.visibility.near, atmosphere.visibility.far]} />;
};

export default WeatherFog;
