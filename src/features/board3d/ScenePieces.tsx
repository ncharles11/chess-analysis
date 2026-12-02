import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Group, type Material } from 'three';
import type { Color, TrackedPiece } from '@/domain';
import { squareToWorld } from './boardGeometry';
import { pieceGeometry } from './pieceGeometries';
import { prefersReducedMotion } from './renderQuality';

/** Exponential smoothing rates (1/s): higher = snappier. */
const PIECE_SPEED = 9;
const TOPPLE_SPEED = 2.6;
/** Pieces hop while travelling: lift = distance × factor, capped. */
const HOP_FACTOR = 0.22;
const MAX_HOP = 0.55;
const SETTLED = 0.002;
/** A toppled king lies on its side: tilt angle and the lift that keeps it above the board. */
const TOPPLE_ANGLE = Math.PI / 2 - 0.12;
const TOPPLE_LIFT = 0.3;

/** Glossy black against satin ivory: the contrast reads on camera even in low light. */
const PIECE_MATERIALS = {
  w: { color: '#ece6d6', roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.6, sheen: 0.35 },
  b: { color: '#121419', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0 },
} as const;

function PieceMaterial({ color, transparent = false }: { color: Color; transparent?: boolean }) {
  const m = PIECE_MATERIALS[color];
  return (
    <meshPhysicalMaterial
      color={m.color}
      roughness={m.roughness}
      metalness={0.04}
      clearcoat={m.clearcoat}
      clearcoatRoughness={m.clearcoatRoughness}
      sheen={m.sheen}
      transparent={transparent}
    />
  );
}

/** Knights face the opponent: the geometry faces −z (towards Black) by default. */
const knightYaw = (piece: TrackedPiece): number =>
  piece.type === 'n' && piece.color === 'b' ? Math.PI : 0;

/** A piece that eases (with a small hop) to its square; a toppled king tips over its foot. */
function Piece({
  piece,
  toppled,
  instant,
}: {
  piece: TrackedPiece;
  toppled: boolean;
  instant: boolean;
}) {
  const ref = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const [x, z] = squareToWorld(piece.square);
  const target = useMemo(() => new Vector3(x, 0, z), [x, z]);
  // Tip away from the board's centre line so the king falls into free space.
  const tipDirection = piece.color === 'w' ? 1 : -1;

  useFrame((_, delta) => {
    const group = ref.current;
    if (group) {
      const flat = new Vector3(group.position.x, 0, group.position.z);
      const remaining = flat.distanceTo(target);
      if (instant || remaining < SETTLED) {
        group.position.copy(target);
      } else {
        flat.lerp(target, 1 - Math.exp(-PIECE_SPEED * delta));
        group.position.set(flat.x, Math.min(MAX_HOP, remaining * HOP_FACTOR), flat.z);
      }
    }
    const t = tilt.current;
    if (t) {
      const goal = toppled ? TOPPLE_ANGLE * tipDirection : 0;
      const k = instant ? 1 : 1 - Math.exp(-TOPPLE_SPEED * delta);
      t.rotation.x += (goal - t.rotation.x) * k;
      t.position.y = TOPPLE_LIFT * Math.abs(Math.sin(t.rotation.x));
    }
  });

  return (
    <group ref={ref} position={[x, 0, z]}>
      <group ref={tilt}>
        <mesh
          geometry={pieceGeometry(piece.type)}
          rotation={[0, knightYaw(piece), 0]}
          position={[0, 0.02, 0]}
          castShadow
          receiveShadow
        >
          <PieceMaterial color={piece.color} />
        </mesh>
      </group>
    </group>
  );
}

const CAPTURE_DELAY_S = 0.16;
const CAPTURE_LIFETIME_S = 1.5;
const GRAVITY = -14;
const KNOCK_SPEED = 3.4;
const KNOCK_LIFT = 4.2;
const KNOCK_SPIN = 7;

/**
 * A captured piece knocked off the board: it waits for the attacker to arrive, flies outwards
 * with a spin under gravity, and fades away. Purely visual (no physics engine dependency).
 */
function CapturedPiece({ piece }: { piece: TrackedPiece }) {
  const ref = useRef<Group>(null);
  const elapsed = useRef(0);
  const [x, z] = squareToWorld(piece.square);
  // Away from the board's centre; a piece on the centre files flies to its owner's side.
  const direction = useMemo(() => {
    const away = new Vector3(x, 0, z === 0 ? (piece.color === 'w' ? 1 : -1) : z);
    return away.lengthSq() < 1e-6 ? new Vector3(0, 0, 1) : away.normalize();
  }, [x, z, piece.color]);

  useFrame((_, delta) => {
    const group = ref.current;
    if (!group) return;
    elapsed.current += delta;
    const t = elapsed.current - CAPTURE_DELAY_S;
    if (t <= 0) return;
    if (t > CAPTURE_LIFETIME_S) {
      group.visible = false;
      return;
    }
    group.position.set(
      x + direction.x * KNOCK_SPEED * t,
      Math.max(-0.4, KNOCK_LIFT * t + 0.5 * GRAVITY * t * t),
      z + direction.z * KNOCK_SPEED * t,
    );
    group.rotation.set(direction.z * KNOCK_SPIN * t, 0, -direction.x * KNOCK_SPIN * t);
    const opacity = Math.max(0, 1 - t / CAPTURE_LIFETIME_S);
    group.traverse((child) => {
      const material = (child as { material?: Material }).material;
      if (material) material.opacity = opacity;
    });
  });

  return (
    <group ref={ref} position={[x, 0, z]}>
      <mesh
        geometry={pieceGeometry(piece.type)}
        rotation={[0, knightYaw(piece), 0]}
        position={[0, 0.02, 0]}
        castShadow
      >
        <PieceMaterial color={piece.color} transparent />
      </mesh>
    </group>
  );
}

interface ScenePiecesProps {
  readonly pieces: readonly TrackedPiece[];
  readonly captured: readonly TrackedPiece[];
  /** Cursor of the position shown: restarts capture animations when it changes. */
  readonly cursor: number;
  /** Colour whose king topples (checkmate / resignation at the final position). */
  readonly toppledKing: Color | null;
}

export function ScenePieces({ pieces, captured, cursor, toppledKing }: ScenePiecesProps) {
  const instant = prefersReducedMotion();
  return (
    <group>
      {pieces.map((p) => (
        <Piece
          key={p.id}
          piece={p}
          instant={instant}
          toppled={toppledKing !== null && p.type === 'k' && p.color === toppledKing}
        />
      ))}
      {!instant && captured.map((p) => <CapturedPiece key={`${p.id}@${cursor}`} piece={p} />)}
    </group>
  );
}
