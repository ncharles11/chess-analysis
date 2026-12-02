import { MeshReflectorMaterial, RoundedBox } from '@react-three/drei';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { FILES, isDarkSquare } from './boardGeometry';
import type { QualitySettings } from './renderQuality';

const BOARD_COLORS = {
  frame: '#0d1017',
  dark: '#1d222d',
  light: '#56607a',
  label: '#8b95a7',
} as const;

const CHECKER_TEXTURE_SIZE = 1024;
const SQUARE_PX = CHECKER_TEXTURE_SIZE / 8;
const GRAIN_STRENGTH = 10;

/**
 * The 64 squares as ONE texture (one draw call, and the reflector needs a single surface).
 * Canvas row 0 is rank 8 (the plane's top edge faces −z, Black's side); a1 is dark.
 */
let checkerTexture: CanvasTexture | null = null;
function boardTexture(): CanvasTexture | null {
  if (checkerTexture) return checkerTexture;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = CHECKER_TEXTURE_SIZE;
  canvas.height = CHECKER_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      ctx.fillStyle = isDarkSquare(file, 7 - row) ? BOARD_COLORS.dark : BOARD_COLORS.light;
      ctx.fillRect(file * SQUARE_PX, row * SQUARE_PX, SQUARE_PX, SQUARE_PX);
    }
  }
  // Faint grain so the surface reads as lacquered wood rather than flat plastic.
  const image = ctx.getImageData(0, 0, CHECKER_TEXTURE_SIZE, CHECKER_TEXTURE_SIZE);
  for (let i = 0; i < image.data.length; i += 4) {
    const noise = (Math.random() - 0.5) * GRAIN_STRENGTH;
    image.data[i] = (image.data[i] ?? 0) + noise;
    image.data[i + 1] = (image.data[i + 1] ?? 0) + noise;
    image.data[i + 2] = (image.data[i + 2] ?? 0) + noise;
  }
  ctx.putImageData(image, 0, 0);
  checkerTexture = new CanvasTexture(canvas);
  checkerTexture.colorSpace = SRGBColorSpace;
  checkerTexture.anisotropy = 8;
  return checkerTexture;
}

/** Coordinate label texture (drawn once per glyph, no font download). */
const labelTextures = new Map<string, CanvasTexture>();
function labelTexture(text: string): CanvasTexture | null {
  const cached = labelTextures.get(text);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = BOARD_COLORS.label;
  ctx.font = '600 40px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 32, 34);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  labelTextures.set(text, texture);
  return texture;
}

function Label({ text, position }: { text: string; position: readonly [number, number, number] }) {
  const texture = labelTexture(text);
  if (!texture) return null;
  return (
    <mesh position={[...position]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.32, 0.32]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  );
}

const COORDINATE_OFFSET = 4.22;
const SURFACE_Y = 0.021;

/**
 * Dark lacquered board (§2.5): beveled frame, glossy playing surface that mirrors the pieces
 * (MeshReflectorMaterial at medium/high quality), coordinates on all four sides, and a matte
 * studio floor that catches the spotlight's pool of light and the board's shadow.
 */
export function StudioBoard({ quality }: { quality: QualitySettings }) {
  const texture = boardTexture();
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.39, 0]} receiveShadow>
        <circleGeometry args={[30, 64]} />
        <meshStandardMaterial color="#0a0b10" roughness={0.95} />
      </mesh>
      <RoundedBox
        args={[9, 0.36, 9]}
        radius={0.14}
        smoothness={4}
        position={[0, -0.2, 0]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color={BOARD_COLORS.frame}
          roughness={0.35}
          clearcoat={0.8}
          clearcoatRoughness={0.2}
        />
      </RoundedBox>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, SURFACE_Y, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        {quality.reflections ? (
          <MeshReflectorMaterial
            map={texture}
            resolution={quality.reflectionResolution}
            blur={[400, 120]}
            mixBlur={0.9}
            mixStrength={1.4}
            mixContrast={1}
            mirror={0.55}
            depthScale={0.6}
            minDepthThreshold={0.3}
            maxDepthThreshold={1.4}
            roughness={0.42}
            metalness={0.15}
          />
        ) : (
          <meshPhysicalMaterial
            map={texture}
            roughness={0.3}
            clearcoat={0.7}
            clearcoatRoughness={0.15}
          />
        )}
      </mesh>
      {FILES.map((f, i) => (
        <group key={f}>
          <Label text={f} position={[i - 3.5, 0, COORDINATE_OFFSET]} />
          <Label text={f} position={[i - 3.5, 0, -COORDINATE_OFFSET]} />
          <Label text={String(i + 1)} position={[-COORDINATE_OFFSET, 0, 3.5 - i]} />
          <Label text={String(i + 1)} position={[COORDINATE_OFFSET, 0, 3.5 - i]} />
        </group>
      ))}
    </group>
  );
}

/**
 * Studio lighting: a warm key spotlight from White's side (soft PCF shadows), a cool rim light
 * from behind to separate the dark pieces from the dark background, and a low fill.
 */
export function StudioLights({ quality }: { quality: QualitySettings }) {
  const mapSize: [number, number] = [quality.shadowMapSize, quality.shadowMapSize];
  return (
    <>
      <ambientLight intensity={0.18} />
      <hemisphereLight args={['#bcd0ff', '#07080b', 0.25]} />
      <spotLight
        position={[4, 12, 6]}
        angle={0.5}
        penumbra={0.9}
        intensity={220}
        color="#fff1dc"
        castShadow
        shadow-mapSize={mapSize}
        shadow-bias={-0.0003}
        shadow-radius={6}
      />
      <spotLight position={[-6, 7, -8]} angle={0.6} penumbra={1} intensity={120} color="#7fa6ff" />
      <pointLight position={[0, 3, 9]} intensity={8} color="#ffffff" />
    </>
  );
}
