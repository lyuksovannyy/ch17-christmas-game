import { describe, expect, it } from 'vitest';
import { cartoon2d, roleFx } from './index';

describe('cartoon2d fx dispatch', () => {
  it('has a move + kill for every role', () => {
    expect(Object.keys(roleFx).sort()).toEqual(['bishop', 'king', 'knight', 'pawn', 'queen', 'rook']);
    for (const fx of Object.values(roleFx)) {
      expect(typeof fx.move).toBe('function');
      expect(typeof fx.kill).toBe('function');
    }
  });

  it('identifies as the cartoon set and implements the full Fx2D contract', () => {
    expect(cartoon2d.id).toBe('cartoon');
    expect(typeof cartoon2d.play).toBe('function');
    expect(typeof cartoon2d.destroy).toBe('function');
    expect(typeof cartoon2d.reset).toBe('function');
    expect(typeof cartoon2d.reject).toBe('function');
  });
});
