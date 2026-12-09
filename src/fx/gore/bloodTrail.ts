/**
 * Which pieces have blood on them. A piece that kills becomes bloody; its next move consumes the
 * flag (leaving a trail). Killing again on that move re-marks it. Pure state, no rendering.
 */
export class BloodTrail {
  private bloody = new Set<number>();

  markKill(id: number): void {
    this.bloody.add(id);
  }

  isBloody(id: number): boolean {
    return this.bloody.has(id);
  }

  /** The piece moves: returns whether it was bloody (and should leave a trail), clearing the flag. */
  consumeMove(id: number): boolean {
    return this.bloody.delete(id);
  }

  clear(): void {
    this.bloody.clear();
  }
}
