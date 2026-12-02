import type { CameraPresetId, Orientation } from '@/state';

/** §2.5 camera presets. Units: board square = 1, board centred at origin, White at +z. */
export interface CameraPreset {
  readonly id: CameraPresetId;
  readonly label: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fov: number;
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'broadcast',
    label: 'Standard Broadcast',
    position: [0, 10.5, 10.5],
    target: [0, 0, 0.3],
    fov: 40,
  },
  {
    id: 'player',
    label: 'Player Perspective',
    position: [0, 6, 10],
    target: [0, 0, -0.3],
    fov: 48,
  },
  { id: 'top-down', label: 'Top-Down Hybrid', position: [0, 15, 2], target: [0, 0, 0], fov: 38 },
  {
    id: 'low-angle',
    label: 'Dramatic Low-Angle',
    position: [7.5, 2, 7.5],
    target: [0, 0.3, 0],
    fov: 45,
  },
];

const DEFAULT_PRESET = CAMERA_PRESETS[0] as CameraPreset;

/**
 * The preset as seen from the bottom player's side: for a flipped board (Black at the bottom)
 * the camera goes round to the other side, mirroring x and z.
 */
export function presetFor(id: CameraPresetId, orientation: Orientation): CameraPreset {
  const preset = CAMERA_PRESETS.find((p) => p.id === id) ?? DEFAULT_PRESET;
  if (orientation === 'white') return preset;
  const [px, py, pz] = preset.position;
  const [tx, ty, tz] = preset.target;
  return { ...preset, position: [-px, py, -pz], target: [-tx, ty, -tz] };
}
