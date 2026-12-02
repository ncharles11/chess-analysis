import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { CanvasTexture, Color as ThreeColor, SRGBColorSpace, type Group, type Mesh } from 'three';
import type { Classification, Square } from '@/domain';
import { CLASSIFICATION_STYLES } from '@/shared/theme/classificationStyles';
import { squareToWorld } from './boardGeometry';
import type { DramaticMoment } from './broadcastMoments';
import { prefersReducedMotion } from './renderQuality';

const CHECK_COLOR = '#ff3b30';
/** Over 1 so the bloom pass picks the rings up (tone mapping off on these materials). */
const GLOW_INTENSITY = 2.4;
const PULSE_SPEED = 3.2;
const PULSE_AMPLITUDE = 0.08;
const BADGE_HEIGHT = 1.55;
const BADGE_SCALE = 0.6;
const BADGE_BOB_AMPLITUDE = 0.05;
const BADGE_BOB_SPEED = 2.2;
const BADGE_TEXTURE_SIZE = 128;

const glow = (hex: string): ThreeColor => new ThreeColor(hex).multiplyScalar(GLOW_INTENSITY);

/** A pulsing emissive ring on a square (Brilliant / Critical / Blunder / Check). */
function GlowRing({ square, color }: { square: Square; color: string }) {
  const ref = useRef<Mesh>(null);
  const [x, z] = squareToWorld(square);
  useFrame(({ clock }) => {
    if (!ref.current || prefersReducedMotion()) return;
    const s = 1 + Math.sin(clock.elapsedTime * PULSE_SPEED) * PULSE_AMPLITUDE;
    ref.current.scale.set(s, s, 1);
  });
  return (
    <mesh ref={ref} position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.36, 0.47, 48]} />
      <meshBasicMaterial
        color={glow(color)}
        toneMapped={false}
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * Classification badge as a canvas texture (§2.2 colour + symbol). A sprite, not a DOM overlay:
 * it stays anchored in the scene from every camera angle, and avoids drei <Html>, whose
 * separate React root renders empty under React 19 StrictMode.
 */
const badgeTextures = new Map<Classification, CanvasTexture>();
function badgeTexture(classification: Classification): CanvasTexture | null {
  const cached = badgeTextures.get(classification);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = BADGE_TEXTURE_SIZE;
  canvas.height = BADGE_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const { color, symbol } = CLASSIFICATION_STYLES[classification];
  const c = BADGE_TEXTURE_SIZE / 2;
  ctx.beginPath();
  ctx.arc(c, c, c - 8, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${symbol.length > 1 ? 50 : 60}px Inter, ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, c, c + 3);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  badgeTextures.set(classification, texture);
  return texture;
}

/** Floating badge above the destination square, always drawn on top of the pieces. */
function BadgeSprite({
  classification,
  square,
}: {
  classification: Classification;
  square: Square;
}) {
  const ref = useRef<Group>(null);
  const texture = badgeTexture(classification);
  const [x, z] = squareToWorld(square);
  useFrame(({ clock }) => {
    if (ref.current && !prefersReducedMotion()) {
      ref.current.position.y =
        BADGE_HEIGHT + Math.sin(clock.elapsedTime * BADGE_BOB_SPEED) * BADGE_BOB_AMPLITUDE;
    }
  });
  if (!texture) return null;
  return (
    <group ref={ref} position={[x, BADGE_HEIGHT, z]}>
      <sprite scale={[BADGE_SCALE, BADGE_SCALE, 1]} renderOrder={10}>
        <spriteMaterial map={texture} depthTest={false} transparent toneMapped={false} />
      </sprite>
    </group>
  );
}

interface MomentHighlightsProps {
  readonly from: Square | null;
  readonly to: Square | null;
  readonly classification: Classification | null;
  readonly moment: DramaticMoment | null;
  readonly checkedKing: Square | null;
}

/** Last move tint + badge, glow ring on dramatic moves, red glow under a checked king. */
export function MomentHighlights({
  from,
  to,
  classification,
  moment,
  checkedKing,
}: MomentHighlightsProps) {
  if (!from || !to) return null;
  const color = classification ? CLASSIFICATION_STYLES[classification].color : '#ffffff';
  const ringed = moment === 'brilliant' || moment === 'critical' || moment === 'blunder';
  return (
    <group>
      {[from, to].map((square) => {
        const [x, z] = squareToWorld(square);
        return (
          <mesh key={square} position={[x, 0.026, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.96, 0.96]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={classification ? 0.4 : 0.16}
              depthWrite={false}
            />
          </mesh>
        );
      })}
      {ringed && <GlowRing square={to} color={color} />}
      {checkedKing && <GlowRing square={checkedKing} color={CHECK_COLOR} />}
      {classification && <BadgeSprite classification={classification} square={to} />}
    </group>
  );
}
