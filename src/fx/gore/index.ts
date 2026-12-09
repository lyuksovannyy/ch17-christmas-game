import { Color, DoubleSide, Mesh, Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import { ease, lerp } from '../../scene/anim';
import { PIECE_HEIGHT, type PieceView } from '../../scene/pieces';
import type { FxContext, FxSet } from '../FxSet';
import { slide } from '../plain';
import { AnatomyKit, FLESH_INNER, STYLIZED_INNER } from './anatomy';
import { BloodTrail } from './bloodTrail';
import { blastVelocity, Debris } from './debris';
import { BLOOD_COLORS, DecalLayer } from './decals';
import { disposeFractureCache, fracture } from './fracture';
import { fadeAlpha } from '../../view/fade';

const BLOOD = new Color(0x8a0010);
const DRIP_EVERY = 0.4;

/** Clone of the victim's material, DoubleSide, with back faces (the chunk insides) painted `inner`. */
function chunkMaterial(src: MeshStandardMaterial, inner: number): MeshStandardMaterial {
  const m = src.clone();
  m.side = DoubleSide;
  m.transparent = false;
  m.opacity = 1;
  m.color.lerp(BLOOD, 0.15);
  const uniform = { value: new Color(inner) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.goreInner = uniform;
    sh.fragmentShader =
      'uniform vec3 goreInner;\n' +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tif (!gl_FrontFacing) diffuseColor.rgb = goreInner;');
  };
  m.customProgramCacheKey = () => 'gore-inner';
  return m;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Per-game gore state: debris, decals, bloody pieces. Created lazily, torn down by `reset`. */
class GoreWorld {
  readonly trail = new BloodTrail();
  private readonly decals: DecalLayer;
  private readonly debris: Debris;
  private readonly kit = new AnatomyKit();
  /** bloody pieces and their clean colour */
  private readonly tinted = new Map<number, { view: PieceView; clean: Color; bloody: Color; born: number }>();
  private readonly stopDrip: () => void;

  constructor(private readonly ctx: FxContext) {
    this.decals = new DecalLayer(ctx.stage.scene, ctx.anim);
    this.debris = new Debris(ctx.stage.scene, ctx.anim, (at, speed) => {
      if (speed > 2.5 && Math.random() < 0.6) this.decals.stamp('splat', { x: at.x, z: at.z, sx: rand(0.04, 0.09) });
    });
    let acc = 0;
    this.stopDrip = ctx.anim.every((dt) => {
      acc += dt;
      this.cleanup();
      if (acc < DRIP_EVERY) return;
      acc = 0;
      this.drip();
    });
  }

  /** Gore cleanup: everything older than `goreFadeSec` fades away (0 = keep). */
  private cleanup(): void {
    const hold = this.ctx.settings().goreFadeSec;
    if (hold <= 0) return;
    const now = this.ctx.anim.time;
    this.decals.fade(now, hold);
    this.debris.fade(now, hold);
    for (const t of [...this.tinted.values()]) {
      const a = fadeAlpha(now - t.born, hold);
      if (a >= 1) continue;
      // faded: the piece is clean again and leaves no trail on its next move
      if (a <= 0) this.clean(t.view);
      else t.view.material.color.copy(t.clean).lerp(t.bloody, a);
    }
  }

  private drip(): void {
    for (const [id, { view }] of this.tinted) {
      if (!view.root.parent) {
        this.tinted.delete(id);
        this.trail.consumeMove(id);
        continue;
      }
      const at = view.root.position.clone();
      at.x += rand(-0.12, 0.12);
      at.z += rand(-0.12, 0.12);
      at.y = PIECE_HEIGHT[view.role] * rand(0.2, 0.6);
      this.ctx.particles.burst({ at, count: 1, color: BLOOD_COLORS, speed: 0.1, up: 0, size: 0.03, life: 1.2, sticky: true, spread: 0 });
    }
  }

  /** Mark a killer bloody: tint it and keep it dripping until its next quiet move. */
  bloody(view: PieceView): void {
    this.trail.markKill(view.id);
    const t = this.tinted.get(view.id);
    if (t) {
      // another kill: fully bloody again, cleanup clock restarts
      t.born = this.ctx.anim.time;
      view.material.color.copy(t.bloody);
      return;
    }
    const clean = view.material.color.clone();
    view.material.color.lerp(BLOOD, 0.45).multiplyScalar(0.85);
    this.tinted.set(view.id, { view, clean, bloody: view.material.color.clone(), born: this.ctx.anim.time });
  }

  clean(view: PieceView): void {
    const t = this.tinted.get(view.id);
    if (t) view.material.color.copy(t.clean);
    this.tinted.delete(view.id);
    this.trail.consumeMove(view.id);
  }

  /** Bloody footprints / smears along a move, timed roughly with the slide. */
  footprints(from: Vector3, to: Vector3, ms: number): Promise<void> {
    const dir = to.clone().sub(from).setY(0);
    const len = dir.length();
    if (len < 1e-3) return Promise.resolve();
    dir.divideScalar(len);
    const angle = Math.atan2(dir.x, dir.z);
    const steps = Math.max(2, Math.round(len * 3));
    const marks: Promise<void>[] = [];
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const side = (i % 2 ? 1 : -1) * 0.07;
      marks.push(
        this.ctx.anim.wait(t * ms).then(() =>
          this.decals.stamp('pool', {
            x: lerp(from.x, to.x, t) + dir.z * side,
            z: lerp(from.z, to.z, t) - dir.x * side,
            sx: rand(0.05, 0.07),
            sz: rand(0.1, 0.16) * (1 - t * 0.4),
            angle: angle + rand(-0.2, 0.2),
          }),
        ),
      );
    }
    return Promise.all(marks).then(() => undefined);
  }

  /**
   * Shatter a piece into persistent chunks, blasted away from `origin`, with blood (and innards when
   * realistic anatomy is on). Takes ownership of the piece and discards it.
   */
  shatter(p: PieceView, origin: Vector3, power: number): void {
    const { ctx } = this;
    const anatomy = ctx.settings().realisticAnatomy;
    this.clean(p);
    ctx.pieces.release(p);
    p.root.updateMatrixWorld(true);

    const corpse = this.debris.spawn();
    const mat = chunkMaterial(p.material, anatomy ? FLESH_INNER : STYLIZED_INNER);
    corpse.mats.add(mat);
    const wp = new Vector3();
    const wq = new Quaternion();
    const ws = new Vector3();
    p.mesh.matrixWorld.decompose(wp, wq, ws);
    for (const chunk of fracture(p.mesh.geometry)) {
      const m = new Mesh(chunk.geometry, mat);
      m.position.copy(chunk.center).applyMatrix4(p.mesh.matrixWorld);
      m.quaternion.copy(wq);
      m.scale.copy(ws);
      m.castShadow = true;
      m.receiveShadow = true;
      corpse.add(m, { vel: blastVelocity(m.position, origin, power), radius: chunk.radius * ws.x * 0.45 });
    }
    // christmas accessories fly off too; detach first so `discard` does not dispose them
    for (const deco of p.body.children.filter((c) => c !== p.mesh)) {
      deco.traverse((o) => {
        if (o instanceof Mesh) corpse.geos.add(o.geometry);
      });
      corpse.add(deco, { vel: blastVelocity(deco.getWorldPosition(new Vector3()), origin, power * 1.3), radius: 0.08 });
    }
    const center = p.root.position.clone().setY(PIECE_HEIGHT[p.role] * 0.45);
    ctx.pieces.discard(p);
    if (anatomy) this.kit.spill(corpse, center, origin, power);
    this.bleed(center, origin, anatomy);

    ctx.sfx.play('crunch');
    ctx.sfx.play('splat', anatomy ? 1.3 : 1);
    ctx.stage.shake(anatomy ? 0.28 : 0.14);
    if (anatomy) {
      ctx.stage.bump(3);
      void ctx.anim.wait(140).then(() => ctx.sfx.play('squish'));
      void ctx.anim.wait(320).then(() => ctx.sfx.play('splat', 0.8));
    }
  }

  private bleed(center: Vector3, origin: Vector3, anatomy: boolean): void {
    const { ctx } = this;
    ctx.particles.burst({
      at: center,
      count: anatomy ? 110 : 50,
      color: BLOOD_COLORS,
      speed: anatomy ? 4.5 : 3.2,
      up: 2.5,
      size: 0.045,
      life: 1.6,
      sticky: true,
    });
    this.decals.stamp('pool', { x: center.x, z: center.z, sx: rand(0.3, 0.42) * (anatomy ? 1.4 : 1), growMs: 900 });
    const away = center.clone().sub(origin).setY(0);
    if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
    away.normalize();
    const n = anatomy ? 16 : 8;
    for (let i = 0; i < n; i++) {
      // biased toward the blast direction, some all around
      const ang = Math.atan2(away.z, away.x) + (Math.random() < 0.7 ? rand(-0.7, 0.7) : rand(-Math.PI, Math.PI));
      const d = rand(0.25, anatomy ? 1.8 : 1.3);
      const x = center.x + Math.cos(ang) * d;
      const z = center.z + Math.sin(ang) * d;
      void ctx.anim
        .wait(d * 140)
        .then(() => this.decals.stamp(Math.random() < 0.6 ? 'splat' : 'pool', { x, z, sx: rand(0.05, 0.17) * (1.2 - d * 0.3) }));
    }
  }

  dispose(): void {
    this.stopDrip();
    for (const { view, clean } of this.tinted.values()) view.material.color.copy(clean);
    this.tinted.clear();
    this.trail.clear();
    this.debris.dispose();
    this.decals.dispose();
    this.kit.dispose();
    disposeFractureCache();
  }
}

let world: GoreWorld | undefined;
const worldFor = (ctx: FxContext) => (world ??= new GoreWorld(ctx));

const MOVE_MS = 420;
const KILL_MS = 460;

/** Landing squash on the killer. */
const slam = (p: PieceView, ctx: FxContext) =>
  ctx.anim.tween(
    240,
    (t) => {
      const k = Math.sin(t * Math.PI);
      p.body.scale.set(1 + 0.18 * k, 1 - 0.3 * k, 1 + 0.18 * k);
    },
    ease.outQuad,
  );

export const goreFx: FxSet = {
  id: 'gore',
  async play(m, ctx) {
    const w = worldFor(ctx);
    const wasBloody = w.trail.consumeMove(m.mover.id);
    const ms = m.victim ? KILL_MS : MOVE_MS;
    const moving = [slide(m.mover, m.from, m.to, ctx, ms, m.victim ? 0.9 : 0.35)];
    if (m.rook) moving.push(slide(m.rook.piece, m.rook.piece.root.position.clone(), m.rook.to, ctx, MOVE_MS, 0.6));
    if (wasBloody) moving.push(w.footprints(m.from, m.to, ms));
    ctx.sfx.play(m.rook ? 'castle' : 'move');
    await Promise.all(moving);
    if (!m.victim) {
      if (wasBloody) w.clean(m.mover);
      return;
    }
    // blast away from the attacker: origin sits behind the victim on the attack line
    const vpos = m.victim.root.position;
    const dir = vpos.clone().sub(m.from).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const origin = vpos.clone().addScaledVector(dir, -0.6).setY(0.25);
    w.shatter(m.victim, origin, 3.5);
    w.bloody(m.mover);
    await slam(m.mover, ctx);
  },
  async destroy(p, cause, ctx) {
    const w = worldFor(ctx);
    const at = p.root.position;
    const origin = at.distanceToSquared(cause.clone().setY(at.y)) < 0.01 ? at.clone().setY(-0.3) : cause.clone().setY(0.15);
    w.shatter(p, origin, 5);
    ctx.sfx.play('explosion', 0.6);
    await ctx.anim.wait(120);
  },
  reset() {
    world?.dispose();
    world = undefined;
  },
};
