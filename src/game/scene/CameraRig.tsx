import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { GameEngine } from '../core/engine';
import type { CameraMode } from '../core/controls';
import { equivalentYaw, forwardFromYaw, occludedDistance } from '../core/cameraMath';

/** Mutable camera intent shared with the input layer (no React state). */
export interface CameraRigState {
  /** Quarter turns from north; unbounded so turns always animate the short way. */
  yawIndex: number;
  /** Desired third-person distance behind the player. */
  zoom: number;
}

export const MIN_ZOOM = 2;
export const MAX_ZOOM = 7;

interface CameraRigProps {
  engine: GameEngine;
  mode: CameraMode;
  rig: CameraRigState;
}

const THIRD_PERSON_FOV = 68;
const AERIAL_FOV = 50;
/** Damping rate of the blend into first person; the hero's body fades out on the same curve. */
export const FIRST_PERSON_BLEND_RATE = 5;
const FIRST_PERSON_FOV = 74;
/** Eye level of the hero (head height); walls are 2 units tall. */
const FIRST_PERSON_EYE = 1;
const FIRST_PERSON_LOOK_AHEAD = 3;
/** Wall height in world units (walls are 1 × 2 × 1). */
const WALL_TOP = 2;
/** Height the sight line must reach on the character (torso), so most of the body stays visible. */
const SIGHT_TARGET_Y = 0.7;
const SIGHT_MARGIN = 0.35;
const CHASE_BASE_HEIGHT = 2.3;
const CHASE_HEIGHT_PER_ZOOM = 0.45;
const MAX_CHASE_HEIGHT = 7;

/**
 * Single owner of the camera. First person: eye-level view from the hero's head.
 * Third-person: damped follow behind the player,
 * animated 90° turns, and climbs over walls that would block the view.
 * Aerial: north-up overview. Switching modes blends the rigs smoothly.
 */
const CameraRig = ({ engine, mode, rig }: CameraRigProps) => {
  const canvas = useThree((s) => s.gl.domElement);

  const initialSmooth = () => ({
    yaw: rig.yawIndex * (Math.PI / 2),
    blend: mode === 'aerial' ? 1 : 0,
    first: mode === 'first-person' ? 1 : 0,
    zoom: rig.zoom,
    edge: rig.zoom,
    horizontal: rig.zoom,
    height: CHASE_BASE_HEIGHT + rig.zoom * CHASE_HEIGHT_PER_ZOOM,
    initialized: false,
  });
  const smooth = useRef(initialSmooth());
  const currentEngine = useRef(engine);
  const vectors = useRef({
    third: new Vector3(),
    thirdLook: new Vector3(),
    aerial: new Vector3(),
    aerialLook: new Vector3(),
    first: new Vector3(),
    firstLook: new Vector3(),
    target: new Vector3(),
    look: new Vector3(),
    smoothedLook: new Vector3(),
  });

  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      rig.zoom = MathUtils.clamp(rig.zoom + Math.sign(event.deltaY) * 0.5, MIN_ZOOM, MAX_ZOOM);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvas, rig]);

  useFrame((state, rawDelta) => {
    const camera = state.camera as PerspectiveCamera;
    const dt = Math.min(rawDelta, 0.1);
    // A new run reuses this rig: snap to its start instead of easing from the old run's
    // camera pose (remounting by key left the previous rig ticking alongside this one).
    if (currentEngine.current !== engine) {
      currentEngine.current = engine;
      smooth.current = initialSmooth();
    }
    const s = smooth.current;
    const v = vectors.current;
    const player = engine.player.position;
    const { grid, width, height } = engine.maze;

    // Aerial is north-up: swing the chase yaw to north (shortest way) so the view never
    // sweeps through an arbitrary angle while controls are already absolute.
    const desiredYaw = mode === 'aerial' ? 0 : rig.yawIndex * (Math.PI / 2);
    s.yaw = MathUtils.damp(s.yaw, equivalentYaw(desiredYaw, s.yaw), 9, dt);
    s.blend = MathUtils.damp(s.blend, mode === 'aerial' ? 1 : 0, 4.5, dt);
    s.first = MathUtils.damp(s.first, mode === 'first-person' ? 1 : 0, FIRST_PERSON_BLEND_RATE, dt);
    s.zoom = MathUtils.damp(s.zoom, rig.zoom, 8, dt);

    const forward = forwardFromYaw(s.yaw);
    const back = { x: -forward.x, z: -forward.z };
    // Distance behind the player to the first wall edge (ground-plane march).
    const free = occludedDistance(grid, player, back, s.zoom, 0, 0.3);
    // React fast when a wall appears behind, relax slowly to avoid popping.
    s.edge = MathUtils.damp(s.edge, free, free < s.edge ? 25 : 4, dt);

    // The chase camera flies above the wall tops, so side walls never block it.
    // When a wall stands behind the player (corners, junctions) it climbs until
    // the sight line to the head clears that wall's edge (similar triangles);
    // only past MAX_CHASE_HEIGHT does it move closer horizontally.
    const openHeight = CHASE_BASE_HEIGHT + s.zoom * CHASE_HEIGHT_PER_ZOOM;
    const blockedBehind = s.edge < s.zoom - 0.01;
    const clearHeight = blockedBehind
      ? SIGHT_TARGET_Y + (WALL_TOP + SIGHT_MARGIN - SIGHT_TARGET_Y) * (s.zoom / Math.max(s.edge, 0.3))
      : 0;
    const targetHeight = Math.min(Math.max(openHeight, clearHeight), MAX_CHASE_HEIGHT);
    const horizontal =
      clearHeight > MAX_CHASE_HEIGHT
        ? Math.max(0.6, ((MAX_CHASE_HEIGHT - SIGHT_TARGET_Y) * Math.max(s.edge, 0.3)) / (WALL_TOP + SIGHT_MARGIN - SIGHT_TARGET_Y))
        : s.zoom;
    s.height = MathUtils.damp(s.height, targetHeight, 7, dt);
    s.horizontal = MathUtils.damp(s.horizontal, horizontal, 7, dt);
    v.third.set(player.x + back.x * s.horizontal, s.height, player.z + back.z * s.horizontal);

    // Look ahead down the corridor; look at the player when the view is steep.
    const steepness = MathUtils.clamp((s.height - openHeight) / (MAX_CHASE_HEIGHT - openHeight), 0, 1);
    const lookAhead = MathUtils.lerp(1.6, 0.2, steepness);
    v.thirdLook.set(player.x + forward.x * lookAhead, 0.6, player.z + forward.z * lookAhead);

    const aerialHeight = 8 + Math.max(width, height) * 0.32;
    v.aerial.set(player.x, aerialHeight, player.z + aerialHeight * 0.12);
    v.aerialLook.set(player.x, 0, player.z);

    const t = MathUtils.smootherstep(s.blend, 0, 1);
    v.target.lerpVectors(v.third, v.aerial, t);
    v.look.lerpVectors(v.thirdLook, v.aerialLook, t);

    // First person: eye level on the hero, looking down the facing direction.
    const f = MathUtils.smootherstep(s.first, 0, 1);
    v.first.set(player.x + forward.x * 0.05, FIRST_PERSON_EYE, player.z + forward.z * 0.05);
    v.firstLook.set(
      player.x + forward.x * FIRST_PERSON_LOOK_AHEAD,
      FIRST_PERSON_EYE - 0.05,
      player.z + forward.z * FIRST_PERSON_LOOK_AHEAD,
    );
    v.target.lerp(v.first, f);
    v.look.lerp(v.firstLook, f);

    if (!s.initialized) {
      camera.position.copy(v.target);
      v.smoothedLook.copy(v.look);
      s.initialized = true;
    } else {
      // Eye-level view tracks tightly so the lens never lags behind into a wall at corners.
      const follow = 1 - Math.exp(-MathUtils.lerp(14, 40, f) * dt);
      camera.position.lerp(v.target, follow);
      v.smoothedLook.lerp(v.look, follow);
    }
    camera.lookAt(v.smoothedLook);

    const fov = MathUtils.lerp(MathUtils.lerp(THIRD_PERSON_FOV, AERIAL_FOV, t), FIRST_PERSON_FOV, f);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return null;
};

export default CameraRig;
