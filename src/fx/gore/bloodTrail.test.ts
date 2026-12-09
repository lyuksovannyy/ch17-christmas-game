import { describe, expect, it } from 'vitest';
import { BloodTrail } from './bloodTrail';

describe('BloodTrail', () => {
  it('a quiet piece leaves no trail', () => {
    const t = new BloodTrail();
    expect(t.consumeMove(1)).toBe(false);
  });

  it('kill marks the piece; its next move consumes the flag once', () => {
    const t = new BloodTrail();
    t.markKill(1);
    expect(t.isBloody(1)).toBe(true);
    expect(t.consumeMove(1)).toBe(true);
    expect(t.isBloody(1)).toBe(false);
    expect(t.consumeMove(1)).toBe(false);
  });

  it("other pieces' moves do not consume the flag", () => {
    const t = new BloodTrail();
    t.markKill(1);
    expect(t.consumeMove(2)).toBe(false);
    expect(t.isBloody(1)).toBe(true);
  });

  it('killing again on the trail move re-marks the piece', () => {
    const t = new BloodTrail();
    t.markKill(1);
    expect(t.consumeMove(1)).toBe(true);
    t.markKill(1);
    expect(t.consumeMove(1)).toBe(true);
  });

  it('repeated kills do not stack', () => {
    const t = new BloodTrail();
    t.markKill(1);
    t.markKill(1);
    expect(t.consumeMove(1)).toBe(true);
    expect(t.consumeMove(1)).toBe(false);
  });

  it('clear wipes every piece', () => {
    const t = new BloodTrail();
    t.markKill(1);
    t.markKill(2);
    t.clear();
    expect(t.consumeMove(1)).toBe(false);
    expect(t.consumeMove(2)).toBe(false);
  });
});
