import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadBlob } from '@/shared/lib/downloadBlob';
import { paintBroadcastOverlay, type BroadcastOverlayData } from './broadcastOverlay';
import { canRecordCanvas, clipFileName, pickRecordingFormat } from './clipRecorder';

const FRAME_RATE = 30;
const VIDEO_BITS_PER_SECOND = 8_000_000;
/** Safety net: a forgotten recording stops by itself. */
const MAX_DURATION_MS = 5 * 60_000;
const MAX_CLIP_WIDTH = 1920;
const TICK_MS = 250;

export type RecorderStatus = 'idle' | 'recording' | 'unsupported';

interface Session {
  readonly recorder: MediaRecorder;
  readonly stream: MediaStream;
  frame: number;
  readonly autoStop: number;
}

/**
 * Records the 3D canvas to a video file (§2.5 clip export). Frames are composited onto a 2D
 * canvas with the broadcast HUD painted on top, so the exported clip keeps the overlay. The
 * WebGL canvas is created with `preserveDrawingBuffer` so it can be copied outside the render.
 */
export function useClipRecorder(
  getCanvas: () => HTMLCanvasElement | null,
  getOverlay: () => BroadcastOverlayData | null,
) {
  const [status, setStatus] = useState<RecorderStatus>(() =>
    canRecordCanvas() ? 'idle' : 'unsupported',
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Session | null>(null);

  const stop = useCallback(() => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    cancelAnimationFrame(current.frame);
    window.clearTimeout(current.autoStop);
    if (current.recorder.state !== 'inactive') current.recorder.stop();
  }, []);

  const start = useCallback(() => {
    const source = getCanvas();
    const format = pickRecordingFormat((t) => MediaRecorder.isTypeSupported(t));
    if (!source || !format || session.current) {
      if (!format) setError('This browser cannot record video.');
      return false;
    }
    const scale = Math.min(1, MAX_CLIP_WIDTH / source.width);
    const composite = document.createElement('canvas');
    // Even dimensions: H.264 encoders reject odd sizes.
    composite.width = Math.floor((source.width * scale) / 2) * 2;
    composite.height = Math.floor((source.height * scale) / 2) * 2;
    const ctx = composite.getContext('2d');
    if (!ctx) return false;

    const stream = composite.captureStream(FRAME_RATE);
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: format.mimeType,
        videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
      });
    } catch {
      setError('This browser cannot record video.');
      return false;
    }
    const chunks: Blob[] = [];
    const startedAt = performance.now();
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      setStatus('idle');
      setElapsedMs(0);
      if (chunks.length > 0) {
        downloadBlob(
          new Blob(chunks, { type: format.mimeType }),
          clipFileName(new Date(), format.extension),
        );
      }
    };

    const draw = () => {
      const live = session.current;
      if (!live) return;
      const canvas = getCanvas();
      if (canvas) {
        ctx.drawImage(canvas, 0, 0, composite.width, composite.height);
        const overlay = getOverlay();
        if (overlay) paintBroadcastOverlay(ctx, composite.width, composite.height, overlay);
      }
      live.frame = requestAnimationFrame(draw);
    };
    session.current = {
      recorder,
      stream,
      frame: requestAnimationFrame(draw),
      autoStop: window.setTimeout(stop, MAX_DURATION_MS),
    };
    recorder.start(1000);
    setError(null);
    setStatus('recording');
    const tick = window.setInterval(() => {
      if (!session.current) {
        window.clearInterval(tick);
        return;
      }
      setElapsedMs(performance.now() - startedAt);
    }, TICK_MS);
    return true;
  }, [getCanvas, getOverlay, stop]);

  // Unmount (leaving 3D) finishes the clip rather than losing it.
  useEffect(() => stop, [stop]);

  return { status, elapsedMs, error, start, stop };
}
