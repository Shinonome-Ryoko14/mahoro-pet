import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Emotion, Gesture, Pack } from '@mahoro/protocol';
import type { BehaviorState, LookPose, Live2DModel } from '@mahoro/pet-core';
import { PetController } from '@mahoro/pet-core';

export interface PetDebugSnapshot {
  state: BehaviorState;
  expression: Emotion;
  following: boolean;
  fps: number;
  look: LookPose;
  parameters: Record<string, number | null>;
}

export type PreviewControls = Pick<
  Live2DModel,
  'previewOptions' | 'previewMotion' | 'previewExpression' | 'previewParameter' | 'endPreview'
>;
export interface PetStageHandle {
  preview(): PreviewControls | null;
  startSpeaking(): void;
  stopSpeaking(): void;
  applyControl(emotion: Emotion, gesture: Gesture, intensity: number): void;
  setMouthOpen(value: number): void;
  getState(): BehaviorState;
  getDebug(): PetDebugSnapshot | null;
  setGlobalPointer(x: number, y: number): void;
}

export interface PetStageProps {
  bubble?: React.ReactNode;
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
  { bubble, pack, packBaseUrl, shaderPath, scale = 1, ...callbacks },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<PetController | null>(null);
  const dragOriginRef = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(
    null,
  );
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const [loading, setLoading] = useState(true);
  const [fps, setFps] = useState(0);
  const [state, setState] = useState<BehaviorState>('idle');

  useImperativeHandle(
    ref,
    () => ({
      preview: () => controllerRef.current?.model ?? null,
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
    const stage = canvas.parentElement!;
    stage.style.removeProperty('--head-top');
    let previousTop: number | undefined;
    const controller = new PetController({
      onVisibleTop(value) {
        if (previousTop === value || disposed) return;
        previousTop = value;
        stage.style.setProperty('--head-top', value * 100 + '%');
      },
      canvas,
      pack,
      packBaseUrl,
      shaderPath,
      onStateChange: (next) => {
        if (disposed) return;
        setState(next);
        callbacksRef.current.onStateChange?.(next);
      },
      onLoadProgress: (message, progress) => {
        if (!disposed) callbacksRef.current.onProgress?.(message, progress);
      },
      onWarnings: (warnings) => {
        if (disposed) return;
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
        if (!document.hidden) controller.start();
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
      else if (controller.model.isLoaded) controller.start();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(statsTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      resizeObserver.disconnect();
      dragOriginRef.current = null;
      controller.destroy();
      controllerRef.current = null;
    };
  }, [pack, packBaseUrl, shaderPath]);

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    controllerRef.current?.handlePointerMove(event.clientX, event.clientY);
    const origin = dragOriginRef.current;
    if (origin && origin.id === event.pointerId) {
      const dx = event.screenX - origin.x;
      const dy = event.screenY - origin.y;
      if (origin.dragging || Math.hypot(dx, dy) > 6) {
        controllerRef.current?.dragPointer();
        callbacksRef.current.onDragWindow?.(dx, dy);
        dragOriginRef.current = {
          id: event.pointerId,
          dragging: true,
          x: event.screenX,
          y: event.screenY,
        };
      }
    }
  };
  const handlePointerLeave = () => controllerRef.current?.handlePointerLeave();
  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary || event.button !== 0 || dragOriginRef.current) return;
    controllerRef.current?.handlePointerDown();
    dragOriginRef.current = {
      id: event.pointerId,
      dragging: false,
      x: event.screenX,
      y: event.screenY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragOriginRef.current?.id !== event.pointerId) return;
    controllerRef.current?.handlePointerUp(event.clientX, event.clientY);
    dragOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const cancelPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragOriginRef.current?.id !== event.pointerId) return;
    dragOriginRef.current = null;
    controllerRef.current?.cancelPointer();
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
        onPointerCancel={cancelPointer}
        onLostPointerCapture={cancelPointer}
        aria-label={`${pack.displayName} Live2D character`}
      />
      {!loading && bubble}
      <div className="pet-stage-badges">
        <span className={`state-badge state-${state}`}>{state}</span>
        <span className="fps-badge">{fps} fps</span>
      </div>
      {loading && <div className="pet-loading">loading model…</div>}
    </div>
  );
});
