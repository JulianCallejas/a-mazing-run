import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { classifySwipe, swipeToAction, isCameraRelative, type CameraMode, type Swipe } from '../../game/core/controls';
import type { GameIntents } from '../../game/scene/useGameInput';
import { buzz } from '../../utils/haptics';

interface TouchControlsProps {
  intents: RefObject<GameIntents | null>;
  mode: CameraMode;
  vibrationEnabled: boolean;
  /** Identity of the current run; a new one always starts with a clean gesture. */
  runId: number;
  /** Gestures are only captured while a run is ready/playing, so overlays stay tappable. */
  active: boolean;
}

/** A touch shorter than this that never became a swipe is a tap (stop). */
const TAP_MAX_MS = 300;
const MOVE_SOURCE = 'touch-swipe';
const ARROWS = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight } as const;

const isCoarsePointer = () => {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
};

interface Gesture {
  pointerId: number;
  originX: number;
  originY: number;
  startedAt: number;
  acted: boolean;
  turned: boolean;
}

/**
 * Full-screen swipe layer for touch devices. Swipe sets the direction (it keeps
 * going after you lift the finger); tap stops. First/third person view: up/down walk
 * forward/back, left/right turn once per gesture. Map view: the swipe is the
 * absolute direction. Emits the same intents as the keyboard.
 */
const TouchControls = ({ intents, mode, active, vibrationEnabled, runId }: TouchControlsProps) => {
  const [enabled] = useState(isCoarsePointer);
  const gesture = useRef<Gesture | null>(null);
  const [flash, setFlash] = useState<{ id: number; swipe: Swipe; x: number; y: number } | null>(null);
  const [showHint, setShowHint] = useState(true);
  const flashId = useRef(0);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 420);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // The layer unmounts its <div> when a run ends mid-touch (caught by a guardian with the finger
  // still down), so pointerup/cancel never arrive. A stale gesture would then make onDown bail
  // forever and swallow every input of the next run: drop it when the layer goes inactive and
  // whenever a new run starts (a restart while playing never toggles `active`).
  useEffect(() => {
    gesture.current = null;
  }, [active, runId]);

  if (!enabled || !active) return null;

  const apply = (swipe: Swipe, x: number, y: number) => {
    const g = gesture.current;
    if (!g) return;
    const action = swipeToAction(swipe, mode);
    if (action.type === 'move') {
      intents.current?.moveStart(MOVE_SOURCE, action.move);
    } else if (action.type === 'turn') {
      if (g.turned) return;
      g.turned = true;
      intents.current?.turn(action.quarterTurns);
    }
    g.acted = true;
    // Re-anchor so the next direction change is measured from here, without lifting the finger.
    g.originX = x;
    g.originY = y;
    setShowHint(false);
    setFlash({ id: ++flashId.current, swipe, x, y });
    if (vibrationEnabled) buzz();
  };

  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    // Ignore extra fingers only while the tracked pointer is genuinely still held by this layer.
    if (current && event.currentTarget.hasPointerCapture(current.pointerId)) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer may already be gone; the gesture still works without capture */
    }
    gesture.current = {
      pointerId: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      startedAt: performance.now(),
      acted: false,
      turned: false,
    };
  };

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const swipe = classifySwipe(event.clientX - g.originX, event.clientY - g.originY);
    if (swipe) apply(swipe, event.clientX, event.clientY);
  };

  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (!g.acted && performance.now() - g.startedAt <= TAP_MAX_MS) {
      intents.current?.moveEnd(MOVE_SOURCE);
    }
  };

  const onCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null;
  };

  const Arrow = flash ? ARROWS[flash.swipe] : null;

  return (
    <div
      className="absolute inset-0 z-[7] touch-none select-none [-webkit-touch-callout:none]"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      onLostPointerCapture={onCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {Arrow && flash && (
        <Arrow
          key={flash.id}
          aria-hidden="true"
          className="pointer-events-none absolute w-10 h-10 -translate-x-1/2 -translate-y-1/2 text-gold-400/60 animate-ping"
          style={{ left: flash.x, top: flash.y, animationIterationCount: 1, animationDuration: '420ms' }}
        />
      )}
      {showHint && (
        <p className="pointer-events-none absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-sm text-parchment-100/70">
          {isCameraRelative(mode)
            ? 'Swipe up/down to walk, sideways to turn, tap to stop'
            : 'Swipe to move in that direction, tap to stop'}
        </p>
      )}
    </div>
  );
};

export default TouchControls;
