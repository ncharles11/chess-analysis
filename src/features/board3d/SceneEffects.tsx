import { Bloom, DepthOfField, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { QualitySettings } from './renderQuality';

const BLOOM = { intensity: 0.55, luminanceThreshold: 0.92, luminanceSmoothing: 0.2 } as const;
const VIGNETTE = { offset: 0.28, darkness: 0.62 } as const;
/** Subtle: the board stays sharp, only the far background and close foreground soften. */
const DOF = { worldFocusRange: 7, bokehScale: 1.8 } as const;
const FOCUS_TARGET: [number, number, number] = [0, 0, 0];

/**
 * Post-processing (§2.5): bloom on the glowing highlights and badges, vignette, and depth of
 * field at high quality. Two explicit trees: the composer does not accept null children.
 * Default export: loaded on demand (its own chunk), never at the "low" quality level.
 */
export default function SceneEffects({ quality }: { quality: QualitySettings }) {
  if (!quality.postprocessing) return null;
  if (quality.depthOfField) {
    return (
      <EffectComposer multisampling={quality.multisampling}>
        <DepthOfField target={FOCUS_TARGET} {...DOF} />
        <Bloom mipmapBlur {...BLOOM} />
        <Vignette {...VIGNETTE} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={quality.multisampling}>
      <Bloom mipmapBlur {...BLOOM} />
      <Vignette {...VIGNETTE} />
    </EffectComposer>
  );
}
