import { create } from 'zustand';

/**
 * Rendering budget of the cinematic 3D board (§2.5):
 *  - low:    no post-processing, no reflections, 1× pixel ratio (laptops on battery);
 *  - medium: reflections + bloom + vignette;
 *  - high:   + depth of field, 2048 shadow maps and up to 2× pixel ratio.
 */
export type RenderQuality = 'low' | 'medium' | 'high';
export const RENDER_QUALITIES: readonly RenderQuality[] = ['low', 'medium', 'high'];

/** Autoplay speeds offered in the broadcast controls (ms per move). */
export const AUTOPLAY_INTERVALS_MS = [800, 1500, 2500, 4000] as const;
export const DEFAULT_AUTOPLAY_INTERVAL_MS = 1500;

export interface BroadcastState {
  readonly quality: RenderQuality;
  /** Steps through the game on a timer (works in 2D and 3D, stops at the end). */
  readonly autoplay: boolean;
  readonly autoplayIntervalMs: number;
  /** Automatic camera moves on critical moments and checkmate. */
  readonly autoCamera: boolean;
  /** The floating HUD (players, clocks, moves, eval) over the 3D board. */
  readonly hud: boolean;
  readonly actions: {
    setQuality: (quality: RenderQuality) => void;
    setAutoplay: (on: boolean) => void;
    setAutoplayInterval: (ms: number) => void;
    setAutoCamera: (on: boolean) => void;
    setHud: (on: boolean) => void;
  };
}

/** Laptops and phones start at medium; the user can go up or down. */
const defaultQuality = (): RenderQuality =>
  typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 4) >= 8 ? 'high' : 'medium';

export const useBroadcastStore = create<BroadcastState>()((set) => ({
  quality: defaultQuality(),
  autoplay: false,
  autoplayIntervalMs: DEFAULT_AUTOPLAY_INTERVAL_MS,
  autoCamera: true,
  hud: true,
  actions: {
    setQuality: (quality) => set({ quality }),
    setAutoplay: (autoplay) => set({ autoplay }),
    setAutoplayInterval: (autoplayIntervalMs) => set({ autoplayIntervalMs }),
    setAutoCamera: (autoCamera) => set({ autoCamera }),
    setHud: (hud) => set({ hud }),
  },
}));
