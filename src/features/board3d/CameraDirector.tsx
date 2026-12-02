import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import { useAnalysisStore, useBroadcastStore } from '@/state';
import type { CameraShot } from './broadcastMoments';
import { presetFor } from './cameraPresets';
import { prefersReducedMotion } from './renderQuality';

const CAMERA_SPEED = 3.5;
/** Dramatic shots move a little slower, like a crane on a broadcast set. */
const SHOT_SPEED = 2.2;
const CAMERA_SETTLED = 0.01;
/** How long an automatic shot holds before the camera returns to the chosen preset. */
const SHOT_HOLD_MS = 2600;

interface ControlsLike {
  readonly target: Vector3;
  update(): void;
  addEventListener(type: 'start', listener: () => void): void;
  removeEventListener(type: 'start', listener: () => void): void;
}

interface Goal {
  readonly position: Vector3;
  readonly target: Vector3;
  readonly fov: number;
  readonly speed: number;
}

const goalOf = (shot: CameraShot, speed: number): Goal => ({
  position: new Vector3(...shot.position),
  target: new Vector3(...shot.target),
  fov: shot.fov,
  speed,
});

interface CameraDirectorProps {
  /** Shot for the move that led to the current position, if it is a dramatic one. */
  readonly shot: CameraShot | null;
  /** Checkmate: the shot stays until the user moves on. */
  readonly holdShot: boolean;
}

/**
 * Eases the camera to the selected preset and, with auto-camera on, cuts to a close shot when
 * the game steps FORWARD onto a critical moment (brilliant, critical, blunder, checkmate), then
 * returns to the preset. Grabbing the board (orbit) cancels any automatic move.
 */
export function CameraDirector({ shot, holdShot }: CameraDirectorProps) {
  const presetId = useAnalysisStore((s) => s.cameraPreset);
  const orientation = useAnalysisStore((s) => s.orientation);
  const cursor = useAnalysisStore((s) => s.cursor);
  const autoCamera = useBroadcastStore((s) => s.autoCamera);
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;
  const goal = useRef<Goal | null>(null);
  const previousCursor = useRef(cursor);
  const returnTimer = useRef<number | undefined>(undefined);

  // Preset (or orientation) chosen: go there.
  useEffect(() => {
    window.clearTimeout(returnTimer.current);
    goal.current = goalOf(presetFor(presetId, orientation), CAMERA_SPEED);
  }, [presetId, orientation]);

  // Forward step onto a dramatic moment: cut to the shot, then come back.
  useEffect(() => {
    const steppedForward = cursor === previousCursor.current + 1;
    previousCursor.current = cursor;
    if (!autoCamera || !steppedForward || !shot) return;
    window.clearTimeout(returnTimer.current);
    goal.current = goalOf(shot, SHOT_SPEED);
    if (holdShot) return;
    returnTimer.current = window.setTimeout(() => {
      returnTimer.current = undefined;
      goal.current = goalOf(presetFor(presetId, orientation), CAMERA_SPEED);
    }, SHOT_HOLD_MS);
  }, [cursor, shot, holdShot, autoCamera, presetId, orientation]);

  // Leaving a dramatic position (e.g. stepping back from a held mate shot): back to the preset.
  useEffect(() => {
    if (shot || !autoCamera) return;
    window.clearTimeout(returnTimer.current);
    returnTimer.current = undefined;
    goal.current = goalOf(presetFor(presetId, orientation), CAMERA_SPEED);
  }, [shot, autoCamera, presetId, orientation]);

  useEffect(() => () => window.clearTimeout(returnTimer.current), []);

  // The user takes over: stop steering the camera.
  useEffect(() => {
    if (!controls) return;
    const release = () => {
      goal.current = null;
      window.clearTimeout(returnTimer.current);
      returnTimer.current = undefined;
    };
    controls.addEventListener('start', release);
    return () => {
      controls.removeEventListener('start', release);
    };
  }, [controls]);

  // Mutate the camera through useFrame's state (the R3F idiom), never through a hook value.
  useFrame((state, delta) => {
    const g = goal.current;
    const camera = state.camera as PerspectiveCamera;
    if (!g || !controls) return;
    const t = prefersReducedMotion() ? 1 : 1 - Math.exp(-g.speed * delta);
    camera.position.lerp(g.position, t);
    controls.target.lerp(g.target, t);
    camera.fov += (g.fov - camera.fov) * t;
    camera.updateProjectionMatrix();
    controls.update();
    if (camera.position.distanceTo(g.position) < CAMERA_SETTLED) goal.current = null;
  });
  return null;
}
