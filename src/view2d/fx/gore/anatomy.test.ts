import { describe, expect, it } from 'vitest';
import { shatterBursts } from './anatomy';

describe('shatterBursts', () => {
  it('plain mode: blood spray + bone shards, no organs', () => {
    const bursts = shatterBursts({ x: 2, y: 2 }, { x: 0, y: 2 }, 3, false);
    expect(bursts).toHaveLength(2);
    expect(bursts.every((b) => b.count > 0)).toBe(true);
  });

  it('anatomy mode adds a bigger, extra organ burst', () => {
    const plain = shatterBursts({ x: 2, y: 2 }, { x: 0, y: 2 }, 3, false);
    const anatomy = shatterBursts({ x: 2, y: 2 }, { x: 0, y: 2 }, 3, true);
    expect(anatomy).toHaveLength(3);
    expect(anatomy[0].count).toBeGreaterThan(plain[0].count);
  });

  it('blasts away from the origin', () => {
    const [spray] = shatterBursts({ x: 2, y: 2 }, { x: 0, y: 2 }, 3, false);
    expect(spray.dir).toEqual({ x: 1, y: 0 });
  });
});
