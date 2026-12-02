import type { RenderQuality } from '@/state';

/** What each quality level turns on (see RenderQuality in the broadcast store). */
export interface QualitySettings {
  readonly dpr: readonly [number, number];
  readonly shadowMapSize: number;
  /** MeshReflectorMaterial on the board (an extra render of the scene per frame). */
  readonly reflections: boolean;
  readonly reflectionResolution: number;
  /** Bloom + vignette through @react-three/postprocessing. */
  readonly postprocessing: boolean;
  readonly depthOfField: boolean;
  readonly multisampling: number;
}

export const QUALITY_SETTINGS: Readonly<Record<RenderQuality, QualitySettings>> = {
  low: {
    dpr: [1, 1],
    shadowMapSize: 1024,
    reflections: false,
    reflectionResolution: 0,
    postprocessing: false,
    depthOfField: false,
    multisampling: 0,
  },
  medium: {
    dpr: [1, 1.5],
    shadowMapSize: 1024,
    reflections: true,
    reflectionResolution: 512,
    postprocessing: true,
    depthOfField: false,
    multisampling: 4,
  },
  high: {
    dpr: [1, 2],
    shadowMapSize: 2048,
    reflections: true,
    reflectionResolution: 1024,
    postprocessing: true,
    depthOfField: true,
    multisampling: 4,
  },
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
