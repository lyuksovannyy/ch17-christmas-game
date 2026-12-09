import { ConeGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, type Vector3 } from 'three';
import { blastVelocity, type Corpse } from './debris';

/** Stylized "innards" for realistic-anatomy mode: squishy organ blobs, gut loops, bone shards. */

const wet = (color: number, roughness = 0.3) => new MeshStandardMaterial({ color, roughness, metalness: 0.05 });

/** Inner-face colour of shattered chunks. */
export const FLESH_INNER = 0xd04a5e;
export const STYLIZED_INNER = 0x6a0a14;

export class AnatomyKit {
  private readonly geo = {
    blob: new SphereGeometry(1, 10, 8),
    loop: new TorusGeometry(0.7, 0.32, 6, 14),
    shard: new ConeGeometry(0.35, 1, 5),
  };
  private readonly mat = {
    flesh: wet(0xe06a7c),
    organ: wet(0x8c1a2c),
    liver: wet(0x5e1630),
    bone: wet(0xefe6d2, 0.6),
  };

  /** Spill innards around `center` into `corpse`, blasted away from `origin`. */
  spill(corpse: Corpse, center: Vector3, origin: Vector3, power: number): void {
    const organs = [this.mat.flesh, this.mat.organ, this.mat.liver, this.mat.organ];
    organs.forEach((mat, i) => {
      const r = 0.06 + Math.random() * 0.05;
      const m = this.place(new Mesh(i === 0 ? this.geo.loop : this.geo.blob, mat), center);
      m.scale.set(r * (1 + Math.random() * 0.6), r, r * (1 + Math.random() * 0.3));
      corpse.add(m, { vel: blastVelocity(m.position, origin, power * 0.8), radius: r * 0.7, soft: true });
    });
    for (let i = 0; i < 4; i++) {
      const m = this.place(new Mesh(this.geo.shard, this.mat.bone), center);
      const len = 0.1 + Math.random() * 0.1;
      m.scale.set(0.08, len, 0.08);
      corpse.add(m, { vel: blastVelocity(m.position, origin, power * 1.1), radius: 0.025 });
    }
  }

  private place(m: Mesh, center: Vector3): Mesh {
    m.position.set(
      center.x + (Math.random() - 0.5) * 0.25,
      center.y + (Math.random() - 0.5) * 0.3,
      center.z + (Math.random() - 0.5) * 0.25,
    );
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    m.castShadow = true;
    return m;
  }

  dispose(): void {
    for (const g of Object.values(this.geo)) g.dispose();
    for (const m of Object.values(this.mat)) m.dispose();
  }
}
