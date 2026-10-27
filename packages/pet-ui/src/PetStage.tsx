import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Emotion, Gesture, Pack } from '@mahoro/protocol';
import type { BehaviorState, LookPose } from '@mahoro/pet-core';
import { PetController } from '@mahoro/pet-core';

export interface PetDebugSnapshot {
  state: BehaviorState;
  expression: Emotion;
  following: boolean;
  fps: number;
  look: LookPose;
  parameters: Record<string, number | null>;
}

export interface PetStageHandle {
  startSpeaking(): void;
  stopSpeaking(): void;
  applyControl(emotion: Emotion, gesture: Gesture, intensity: number): void;
  setMouthOpen(value: number): void;
  getState(): BehaviorState;
  getDebug(): PetDebugSnapshot | null;
  setGlobalPointer(x: number, y: number): void;
}

export interface PetStageProps {
  pack: Pack;
  /** URL of the pack directory (may be relative to the page). */
  packBaseUrl: string;
  shaderPath: string;
  scale?: number;
  onStateChange?: (state: BehaviorState) => void;
  onProgress?: (message: string, progress: number) => void;
  onWarnings?: (warnings: string[]) => void;
  onError?: (message: string) => void;
  onReady?: () => void;
  /** Move the host window while the user drags the character. */
  onDragWindow?: (dx: number, dy: number) => void;
}

/**
 * Canvas + controller host. The component is presentation-only: all pet behavior lives in
 * `PetController`, so the same stage can be embedded in the browser preview or Electron.
 */
export const PetStage = forwardRef<PetStageHandle, PetStageProps>(function PetStage(
  { pack, packBaseUrl, shaderPath, scale = 1, ...callbacks },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<PetController | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const [loading, setLoading] = useState(true);
  const [fps, setFps] = useState(0);
  const [state, setState] = useState<BehaviorState>('idle');

  useImperativeHandle(
    ref,
    () => ({
      startSpeaking: () => controllerRef.current?.startSpeaking(),
      stopSpeaking: () => controllerRef.current?.stopSpeaking(),
      applyControl: (emotion, gesture, intensity) =>
        controllerRef.current?.applyControl(emotion, gesture, intensity),
      setMouthOpen: (value) => controllerRef.current?.setMouthOpen(value),
      getState: () => controllerRef.current?.currentState ?? 'idle',
      getDebug: () => controllerRef.current?.getDebug() ?? null,
      setGlobalPointer: (x, y) => controllerRef.current?.setGlobalPointer(x, y),
    }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    setLoading(true);
    setState('idle');
    const controller = new PetController({
      canvas,
      pack,
      packBaseUrl,
      shaderPath,
      onStateChange: (next) => {
        if (disposed) return;
        setState(next);
        callbacksRef.current.onStateChange?.(next);
      },
      onLoadProgress: (message, progress) => callbacksRef.current.onProgress?.(message, progress),
      onWarnings: (warnings) => {
        if (warnings.length > 0) console.warn('[mahoro] model warnings', warnings);
        callbacksRef.current.onWarnings?.(warnings);
      },
    });
    controllerRef.current = controller;

    controller
      .load()
      .then(() => {
        if (disposed) return;
        setLoading(false);
        controller.start();
        callbacksRef.current.onProgress?.('ready', 1);
        callbacksRef.current.onReady?.();
      })
      .catch((error: unknown) => {
        if (disposed) return;
        setLoading(false);
        callbacksRef.current.onError?.(error instanceof Error ? error.message : String(error));
      });

    const resizeObserver = new ResizeObserver(() => controller.resize());
    resizeObserver.observe(canvas);

    const statsTimer = window.setInterval(() => setFps(controller.stats.fps), 1000);

    const onVisibility = () => {
      if (document.hidden) controller.stop();
      else controller.start();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(statsTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      resizeObserver.disconnect();
      controller.destroy();
      controllerRef.current = null;
    };
  }, [pack, packBaseUrl, shaderPath]);

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    controllerRef.current?.handlePointerMove(event.clientX, event.clientY);
    const origin = dragOriginRef.current;
    if (origin) {
      const dx = event.screenX - origin.x;
      const dy = event.screenY - origin.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        callbacksRef.current.onDragWindow?.(dx, dy);
        dragOriginRef.current = { x: event.screenX, y: event.screenY };
      }
    }
  };
  const handlePointerLeave = () => controllerRef.current?.handlePointerLeave();
  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    controllerRef.current?.handlePointerDown(event.clientX, event.clientY);
    dragOriginRef.current = { x: event.screenX, y: event.screenY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    controllerRef.current?.handlePointerUp(event.clientX, event.clientY);
    dragOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const effectiveScale = scale * pack.scale;

  return (
    <div
      className="pet-stage"
      style={{ '--pet-scale': effectiveScale } as CSSProperties}
      data-ready={!loading ? 'true' : 'false'}
    >
      <canvas
        ref={canvasRef}
        className="pet-canvas"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        aria-label={`${pack.displayName} Live2D character`}
      />
      <div className="pet-stage-badges">
        <span className={`state-badge state-${state}`}>{state}</span>
        <span className="fps-badge">{fps} fps</span>
      </div>
      {loading && <div className="pet-loading">loading model…</div>}
    </div>
  );
});
