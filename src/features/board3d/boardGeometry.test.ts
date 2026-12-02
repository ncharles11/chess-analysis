import { describe, expect, it } from 'vitest';
import { isDarkSquare, squareToWorld } from './boardGeometry';
import { CAMERA_PRESETS, presetFor } from './cameraPresets';

describe('3D board geometry', () => {
  it('maps squares to world coordinates with White (rank 1) at +z', () => {
    expect(squareToWorld('a1')).toEqual([-3.5, 3.5]);
    expect(squareToWorld('h8')).toEqual([3.5, -3.5]);
    expect(squareToWorld('e4')).toEqual([0.5, 0.5]);
    expect(() => squareToWorld('i9')).toThrow(RangeError);
  });

  it('a1 is a dark square, h1 a light one', () => {
    expect(isDarkSquare(0, 0)).toBe(true);
    expect(isDarkSquare(7, 0)).toBe(false);
  });
});

describe('camera presets (§2.5)', () => {
  it('defines the four required presets', () => {
    expect(CAMERA_PRESETS.map((p) => p.label)).toEqual([
      'Standard Broadcast',
      'Player Perspective',
      'Top-Down Hybrid',
      'Dramatic Low-Angle',
    ]);
  });

  it('mirrors the camera to Black’s side when the board is flipped', () => {
    expect(presetFor('player', 'white').position).toEqual([0, 6, 10]);
    expect(presetFor('player', 'black')).toMatchObject({
      position: [-0, 6, -10],
      target: [-0, 0, 0.3],
    });
    expect(presetFor('low-angle', 'black').position).toEqual([-7.5, 2, -7.5]);
  });
});
