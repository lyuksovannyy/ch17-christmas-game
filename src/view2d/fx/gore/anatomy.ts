import type { Burst2D } from '../../particles';
import type { P2 } from '../../sprites';
import { awayFrom } from './trail';

/** Blood palette shared by the spray burst, decal pools, and footprint marks. */
export const BLOOD = ['#5c0008', '#7a0a12', '#8f0f1a', '#4a0006'];
const BONE = ['#efe6d2', '#d8cdb0', '#bfb394'];
const PLAIN_SHARD = ['#d8d8d8', '#bfbfbf', '#9a9a9a'];
const FLESH = ['#e06a7c', '#8c1a2c', '#5e1630'];

/**
 * Debris + blood bursts for a shattered piece, centred at `center`, blasted away from `origin`.
 * `anatomy` (settings().realisticAnatomy) swaps plain bone-coloured shards for squishy organ chunks
 * and ups the spray; off keeps it to a quick splatter of shards and blood.
 */
export function shatterBursts(center: P2, origin: P2, power: number, anatomy: boolean): Burst2D[] {
  const dir = awayFrom(center, origin);
  const bursts: Burst2D[] = [
    {
      // blood spray: vanishes on landing, stains where it lands
      at: { ...center, z: 0.35 },
      count: anatomy ? 46 : 26,
      color: BLOOD,
      shape: 'drop',
      speed: power * (anatomy ? 1.25 : 0.9),
      up: power * 0.7,
      size: 0.045,
      life: 0.9,
      gravity: 9,
      dir,
      dirWeight: 0.55,
      stain: 0.09,
    },
    {
      // shell/bone chunks: persistent debris left on the board
      at: { ...center, z: 0.3 },
      count: anatomy ? 9 : 7,
      color: anatomy ? BONE : PLAIN_SHARD,
      shape: 'shard',
      speed: power * 0.75,
      up: power * 0.5,
      size: 0.075,
      life: 1.4,
      gravity: 10,
      dir,
      dirWeight: 0.5,
      persist: true,
      stain: 0.04,
    },
  ];
  if (anatomy)
    bursts.push({
      // organs: bigger, wetter, also persistent
      at: { ...center, z: 0.25 },
      count: 7,
      color: FLESH,
      shape: 'drop',
      speed: power * 0.55,
      up: power * 0.4,
      size: 0.09,
      life: 1.6,
      gravity: 11,
      dir,
      dirWeight: 0.45,
      persist: true,
      stain: 0.08,
    });
  return bursts;
}
