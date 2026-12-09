import { describe, expect, it } from 'vitest';
import { cartoonFx, roleFx } from './index';

describe('cartoon fx dispatch', () => {
  it('has a move + kill for every role', () => {
    expect(Object.keys(roleFx).sort()).toEqual(['bishop', 'king', 'knight', 'pawn', 'queen', 'rook']);
    for (const fx of Object.values(roleFx)) {
      expect(typeof fx.move).toBe('function');
      expect(typeof fx.kill).toBe('function');
    }
  });

  it('identifies as the cartoon set', () => {
    expect(cartoonFx.id).toBe('cartoon');
  });
});
