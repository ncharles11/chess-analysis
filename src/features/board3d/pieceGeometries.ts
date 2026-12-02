import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceSymbol } from '@/domain';

/**
 * Procedural Staunton-style pieces (no model download, no asset pipeline): a lathe profile
 * per piece, plus extra parts for the king's cross, the rook's battlements, the bishop's
 * finial and the knight's head. Units: a board square is 1; pieces stand on y = 0.
 */
const LATHE_SEGMENTS = 48;

/** Profile points as [radius, height] pairs, bottom to top. */
type Profile = readonly (readonly [number, number])[];

/** Shared base: a wide foot with a bevel, so every piece reads as one set. */
const BASE: Profile = [
  [0, 0],
  [0.34, 0],
  [0.36, 0.03],
  [0.34, 0.08],
  [0.29, 0.11],
  [0.3, 0.14],
  [0.24, 0.17],
];

const PROFILES: Readonly<Record<Exclude<PieceSymbol, 'n'>, Profile>> = {
  p: [
    ...BASE,
    [0.15, 0.24],
    [0.12, 0.38],
    [0.18, 0.41],
    [0.12, 0.44],
    [0.14, 0.5],
    [0.15, 0.56],
    [0.13, 0.62],
    [0.08, 0.66],
    [0, 0.67],
  ],
  r: [
    ...BASE,
    [0.22, 0.24],
    [0.19, 0.5],
    [0.24, 0.56],
    [0.27, 0.6],
    [0.27, 0.74],
    [0.2, 0.74],
    [0.2, 0.68],
    [0, 0.68],
  ],
  b: [
    ...BASE,
    [0.16, 0.26],
    [0.11, 0.5],
    [0.2, 0.54],
    [0.12, 0.58],
    [0.15, 0.66],
    [0.17, 0.76],
    [0.13, 0.86],
    [0.06, 0.92],
    [0, 0.93],
  ],
  q: [
    ...BASE,
    [0.19, 0.26],
    [0.12, 0.6],
    [0.24, 0.66],
    [0.15, 0.7],
    [0.17, 0.8],
    [0.25, 0.94],
    [0.2, 0.96],
    [0.1, 0.94],
    [0, 0.95],
  ],
  k: [
    ...BASE,
    [0.2, 0.26],
    [0.13, 0.64],
    [0.25, 0.7],
    [0.16, 0.74],
    [0.18, 0.86],
    [0.23, 0.98],
    [0.16, 1.0],
    [0, 1.0],
  ],
};

const lathe = (profile: Profile): BufferGeometry =>
  new LatheGeometry(
    profile.map(([r, h]) => new Vector2(r, h)),
    LATHE_SEGMENTS,
  );

/** Merges parts after dropping their attributes down to what every part has (position + normal). */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const normalised = parts.map((g) => {
    const geometry = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
    }
    return geometry;
  });
  const merged = mergeGeometries(normalised);
  merged.computeVertexNormals();
  return merged;
}

function kingGeometry(): BufferGeometry {
  const vertical = new BoxGeometry(0.06, 0.22, 0.06).translate(0, 1.1, 0);
  const horizontal = new BoxGeometry(0.18, 0.06, 0.06).translate(0, 1.12, 0);
  return merge([lathe(PROFILES.k), vertical, horizontal]);
}

function queenGeometry(): BufferGeometry {
  const orb = new SphereGeometry(0.07, 16, 12).translate(0, 1.0, 0);
  return merge([lathe(PROFILES.q), orb]);
}

function bishopGeometry(): BufferGeometry {
  const finial = new SphereGeometry(0.045, 12, 10).translate(0, 0.96, 0);
  return merge([lathe(PROFILES.b), finial]);
}

/** Four merlons around the rook's top ring. */
function rookGeometry(): BufferGeometry {
  const merlons = [0, 1, 2, 3].map((i) =>
    new BoxGeometry(0.1, 0.08, 0.1)
      .translate(0.2, 0.78, 0)
      .rotateY((i * Math.PI) / 2 + Math.PI / 4),
  );
  return merge([lathe(PROFILES.r), ...merlons]);
}

/** Knight: lathe base + an extruded horse-head silhouette, facing −z (Black's side) by default. */
function knightGeometry(): BufferGeometry {
  const base = lathe([...BASE, [0.22, 0.24], [0.2, 0.3], [0, 0.3]]);
  const head = new Shape();
  // Silhouette in the z/y plane (z = forward), traced counter-clockwise.
  head.moveTo(-0.2, 0.28);
  head.lineTo(0.2, 0.28);
  head.bezierCurveTo(0.16, 0.45, 0.06, 0.52, 0.1, 0.6);
  head.lineTo(0.3, 0.66);
  head.bezierCurveTo(0.34, 0.74, 0.3, 0.8, 0.22, 0.84);
  head.lineTo(0.04, 0.92);
  head.lineTo(0.0, 1.0);
  head.lineTo(-0.06, 0.9);
  head.bezierCurveTo(-0.22, 0.82, -0.26, 0.6, -0.2, 0.28);
  const extruded = new ExtrudeGeometry(head, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 12,
  });
  // The shape is drawn in x/y; turn it so "forward" points along −z and centre its thickness.
  extruded.translate(0, 0, -0.09).rotateY(Math.PI / 2);
  const mane = new CylinderGeometry(0.16, 0.2, 0.08, 24).translate(0, 0.3, 0);
  return merge([base, mane, extruded]);
}

const BUILDERS: Readonly<Record<PieceSymbol, () => BufferGeometry>> = {
  p: () => lathe(PROFILES.p),
  r: rookGeometry,
  n: knightGeometry,
  b: bishopGeometry,
  q: queenGeometry,
  k: kingGeometry,
};

const cache = new Map<PieceSymbol, BufferGeometry>();

/** One shared geometry per piece type (built lazily, reused by every piece of that type). */
export function pieceGeometry(type: PieceSymbol): BufferGeometry {
  let geometry = cache.get(type);
  if (!geometry) {
    geometry = BUILDERS[type]();
    cache.set(type, geometry);
  }
  return geometry;
}
