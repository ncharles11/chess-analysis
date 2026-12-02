import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { DEFAULT_POSITION } from 'chess.js';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trackPieces, type Square } from '@/domain';
import { useAnalysisActions, useAnalysisStore, useBroadcastStore } from '@/state';
import {
  capturedAt,
  checkedKingSquare,
  dramaticMomentOf,
  gameEndAt,
  shotOn,
  type CameraShot,
} from './broadcastMoments';
import { buildOverlayData, type BroadcastOverlayData } from './broadcastOverlay';
import { BroadcastHud } from './BroadcastHud';
import { BroadcastToolbar } from './BroadcastToolbar';
import { CameraDirector } from './CameraDirector';
import { presetFor } from './cameraPresets';
import { MomentHighlights } from './MomentHighlights';
import { QUALITY_SETTINGS } from './renderQuality';
import { ScenePieces } from './ScenePieces';
import { StudioBoard, StudioLights } from './StudioBoard';
import { useClipRecorder } from './useClipRecorder';
import { useFullscreen } from './useFullscreen';

// postprocessing (~300 KB) is fetched only when a quality level that uses it is selected.
const SceneEffects = lazy(() => import('./SceneEffects'));

/** After the last move of a recorded autoplay, keep filming the king topple. */
const RECORD_END_HOLD_MS = 3000;
const BACKGROUND = '#05060a';

/** Everything the scene shows at the cursor, derived from the store. */
function useSceneModel() {
  const game = useAnalysisStore((s) => s.game);
  const analysis = useAnalysisStore((s) => s.analysis);
  const cursor = useAnalysisStore((s) => s.cursor);
  // No game loaded: the empty-state board shows the initial position, like Board2D.
  const frames = useMemo(
    () => (game ? trackPieces(game.initialFen, game.plies) : trackPieces(DEFAULT_POSITION, [])),
    [game],
  );
  return useMemo(() => {
    const ply = game && cursor > 0 ? game.plies[cursor - 1] : undefined;
    const classification = ply ? (analysis?.plies[ply.index]?.result.classification ?? null) : null;
    const moment = ply ? dramaticMomentOf(classification ?? undefined, ply.fenAfter) : null;
    const checkedKing = ply ? checkedKingSquare(ply.fenAfter) : null;
    const to = ply ? (ply.uci.slice(2, 4) as Square) : null;
    // Camera cuts on critical moments and mate only; a plain check just glows.
    const shot: CameraShot | null =
      ply && to && moment && moment !== 'check'
        ? shotOn(moment === 'checkmate' && checkedKing ? checkedKing : to, ply.color, moment)
        : null;
    const end = game ? gameEndAt(game, cursor) : null;
    return {
      cursor,
      pieces: frames[cursor] ?? frames[0] ?? [],
      captured: capturedAt(frames, cursor),
      from: ply ? (ply.uci.slice(0, 2) as Square) : null,
      to,
      classification,
      moment,
      checkedKing,
      shot,
      end,
      overlay: game ? buildOverlayData(game, analysis, cursor) : null,
    };
  }, [game, analysis, cursor, frames]);
}

/**
 * Cinematic broadcast board (§2.5). Lazy-loaded (default export) so three.js and the
 * post-processing stack stay out of the initial bundle; reads the SAME store cursor as Board2D,
 * so the 2D/3D toggle is lossless. Studio lighting with soft shadows, a reflective lacquered
 * board, glossy/matte procedural pieces, capture and king-topple animations, glowing highlights,
 * automatic camera shots, a Liquid Glass HUD, showcase fullscreen and clip export.
 */
export default function Board3D() {
  const presetId = useAnalysisStore((s) => s.cameraPreset);
  const orientation = useAnalysisStore((s) => s.orientation);
  const quality = QUALITY_SETTINGS[useBroadcastStore((s) => s.quality)];
  const hud = useBroadcastStore((s) => s.hud);
  const autoplay = useBroadcastStore((s) => s.autoplay);
  const { setAutoplay, setHud } = useBroadcastStore((s) => s.actions);
  const { goToStart } = useAnalysisActions();
  const scene = useSceneModel();
  const initial = presetFor(presetId, orientation);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<BroadcastOverlayData | null>(null);
  useEffect(() => {
    overlayRef.current = hud ? scene.overlay : null;
  }, [hud, scene.overlay]);

  const fullscreen = useFullscreen(containerRef);
  const recorder = useClipRecorder(
    useCallback(() => canvasRef.current, []),
    useCallback(() => overlayRef.current, []),
  );
  const [recordingAutoplay, setRecordingAutoplay] = useState(false);

  const rewindAndPlay = () => {
    const { cursor, game } = useAnalysisStore.getState();
    if (game && cursor >= game.plies.length) goToStart();
    setAutoplay(true);
  };
  const showcase = () => {
    setHud(true);
    void fullscreen.enter().catch(() => undefined);
    rewindAndPlay();
  };
  const recordAutoplay = () => {
    goToStart();
    if (recorder.start()) {
      setRecordingAutoplay(true);
      setAutoplay(true);
    }
  };

  // The autoplay that was being recorded reached the end: hold on the final position, then save.
  const { stop: stopRecording } = recorder;
  useEffect(() => {
    if (!recordingAutoplay || autoplay) return;
    const timer = window.setTimeout(() => {
      setRecordingAutoplay(false);
      stopRecording();
    }, RECORD_END_HOLD_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [recordingAutoplay, autoplay, stopRecording]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-black shadow-2xl ${fullscreen.isFullscreen ? 'h-full' : 'aspect-square rounded-xl'}`}
    >
      <Canvas
        ref={canvasRef}
        shadows
        dpr={[...quality.dpr]}
        // Clip export copies the canvas outside the render loop.
        gl={{ preserveDrawingBuffer: true, antialias: !quality.postprocessing }}
        camera={{ position: [...initial.position], fov: initial.fov }}
        aria-label="3D chessboard"
      >
        <color attach="background" args={[BACKGROUND]} />
        <fog attach="fog" args={[BACKGROUND, 16, 34]} />
        <StudioLights key={quality.shadowMapSize} quality={quality} />
        <StudioBoard quality={quality} />
        <ScenePieces
          pieces={scene.pieces}
          captured={scene.captured}
          cursor={scene.cursor}
          toppledKing={scene.end?.loser ?? null}
        />
        <MomentHighlights
          from={scene.from}
          to={scene.to}
          classification={scene.classification}
          moment={scene.moment}
          checkedKing={scene.checkedKing}
        />
        <OrbitControls
          makeDefault
          enablePan={false}
          minDistance={3}
          maxDistance={22}
          maxPolarAngle={Math.PI / 2.05}
          target={[...initial.target]}
        />
        <CameraDirector shot={scene.shot} holdShot={scene.moment === 'checkmate'} />
        {quality.postprocessing && (
          <Suspense fallback={null}>
            <SceneEffects quality={quality} />
          </Suspense>
        )}
      </Canvas>
      {hud && scene.overlay && <BroadcastHud data={scene.overlay} />}
      <BroadcastToolbar
        fullscreenSupported={fullscreen.supported}
        isFullscreen={fullscreen.isFullscreen}
        onShowcase={showcase}
        onExitFullscreen={() => {
          setAutoplay(false);
          void fullscreen.exit();
        }}
        recorder={recorder}
        onRecord={() => {
          recorder.start();
        }}
        onRecordAutoplay={recordAutoplay}
        onStopRecording={() => {
          setRecordingAutoplay(false);
          recorder.stop();
        }}
      />
    </div>
  );
}
