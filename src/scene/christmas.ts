import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Scene,
} from 'three';
import type { Animator } from './anim';

/** Permanent Christmas dressing: night sky, snow, table, trees, gifts, fairy lights, fireplace glow. */

const BULB_COLORS = [0xff3040, 0x30ff60, 0xffd040, 0x40a0ff, 0xff60ff];

function skyDome(): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
      void main(){
        float y = vP.y*0.5+0.5;
        vec3 c = mix(vec3(0.05,0.06,0.16), vec3(0.01,0.01,0.05), smoothstep(0.3,1.0,y));
        vec3 g = floor(vP*220.0);
        float s = step(0.9965, h(g)) * smoothstep(0.45,0.7,y);
        c += vec3(s);
        // aurora-ish green band
        c += vec3(0.02,0.12,0.08) * smoothstep(0.55,0.75,y) * (1.0-smoothstep(0.75,0.95,y)) * (0.5+0.5*sin(vP.x*9.0));
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  mat.fog = false;
  return new Mesh(new SphereGeometry(180, 32, 16), mat);
}

function plaidTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a0d16';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(10,60,25,0.55)';
  g.fillRect(0, 40, 128, 36);
  g.fillRect(40, 0, 36, 128);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(0, 56, 128, 4);
  g.fillRect(56, 0, 4, 128);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(10, 10);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function tree(scale: number): Group {
  const g = new Group();
  const green = new MeshStandardMaterial({ color: 0x0d4d25, roughness: 0.85 });
  const trunk = new Mesh(new CylinderGeometry(0.25, 0.3, 1, 10), new MeshStandardMaterial({ color: 0x4a2c16 }));
  trunk.position.y = 0.5;
  g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const r = 2 - i * 0.42;
    const cone = new Mesh(new ConeGeometry(r, 1.9, 18), green);
    cone.position.y = 1.4 + i * 1.05;
    cone.castShadow = true;
    g.add(cone);
  }
  const star = new Mesh(
    new OctahedronGeometry(0.38, 0),
    new MeshBasicMaterial({ color: new Color(0xffd84a).multiplyScalar(3), toneMapped: false }),
  );
  star.position.y = 5.75;
  star.name = 'star';
  g.add(star);
  // ornaments
  const orn = new InstancedMesh(new SphereGeometry(0.16, 12, 10), new MeshStandardMaterial({ metalness: 0.8, roughness: 0.2 }), 26);
  const o = new Object3D();
  for (let i = 0; i < orn.count; i++) {
    const hgt = 1 + Math.random() * 3.8;
    const r = Math.max(0.2, 2.1 - (hgt - 0.7) * 0.42);
    const a = Math.random() * Math.PI * 2;
    o.position.set(Math.cos(a) * r * 0.82, hgt, Math.sin(a) * r * 0.82);
    o.updateMatrix();
    orn.setMatrixAt(i, o.matrix);
    orn.setColorAt(i, new Color([0xc8102e, 0xffd700, 0x2a6cff, 0xe0e0e0][i % 4]));
  }
  g.add(orn);
  g.scale.setScalar(scale);
  return g;
}

function gift(w: number, h: number, d: number, color: number, ribbon: number): Group {
  const g = new Group();
  const box = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color, roughness: 0.5 }));
  box.position.y = h / 2;
  box.castShadow = true;
  const rm = new MeshStandardMaterial({ color: ribbon, roughness: 0.3, metalness: 0.4 });
  const r1 = new Mesh(new BoxGeometry(w + 0.02, h + 0.02, 0.12), rm);
  const r2 = new Mesh(new BoxGeometry(0.12, h + 0.02, d + 0.02), rm);
  r1.position.y = r2.position.y = h / 2;
  const bow = new Mesh(new IcosahedronGeometry(0.16, 0), rm);
  bow.position.y = h + 0.08;
  bow.scale.set(1.6, 0.7, 1);
  g.add(box, r1, r2, bow);
  return g;
}

export class ChristmasScene {
  readonly group = new Group();
  private snow: Points;
  private bulbs: InstancedMesh;
  private fire: PointLight;
  private stars: Object3D[] = [];
  readonly key: DirectionalLight;

  constructor(scene: Scene, anim: Animator) {
    scene.add(this.group);
    this.group.add(skyDome());

    const hemi = new HemisphereLight(0x8aa4ff, 0x1a0d08, 0.55);
    this.key = new DirectionalLight(0xfff0dd, 1.6);
    this.key.position.set(6, 14, -5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -9;
    sc.right = sc.top = 9;
    sc.near = 1;
    sc.far = 40;
    this.key.shadow.bias = -0.0004;
    this.fire = new PointLight(0xff7a2a, 40, 30, 1.6);
    this.fire.position.set(-9, 3, 4);
    const moon = new PointLight(0x7090ff, 15, 40, 1.5);
    moon.position.set(8, 8, 10);
    this.group.add(hemi, this.key, this.fire, moon);

    // table under the board (board bottom ≈ y -0.3)
    const table = new Mesh(
      new CylinderGeometry(13, 13, 0.6, 64),
      new MeshStandardMaterial({ map: plaidTexture(), roughness: 0.95 }),
    );
    table.position.y = -0.62;
    table.receiveShadow = true;
    this.group.add(table);
    const floor = new Mesh(new CylinderGeometry(60, 60, 0.2, 64), new MeshStandardMaterial({ color: 0xe8eef8, roughness: 1 }));
    floor.position.y = -6;
    floor.receiveShadow = true;
    this.group.add(floor);

    const trees: [number, number, number][] = [
      [-8.5, -0.32, 6.5],
      [8.5, -0.32, 6.8],
      [-9.5, -0.32, -6],
    ];
    for (const [x, y, z] of trees) {
      const t = tree(0.95 + Math.random() * 0.2);
      t.position.set(x, y, z);
      this.group.add(t);
      const star = t.getObjectByName('star');
      if (star) this.stars.push(star);
    }
    const gifts: [number, number, number, number, number, number, number][] = [
      [-6.4, 7.2, 1, 0.8, 1, 0xc8102e, 0xffd700],
      [-7.3, 5.6, 0.7, 0.6, 0.9, 0x1d6b2c, 0xffffff],
      [7, 7.8, 1.1, 0.7, 0.8, 0x2a4cff, 0xff3040],
      [6.3, 6.2, 0.6, 1, 0.6, 0xffd700, 0xc8102e],
      [-7.2, -6.6, 0.9, 0.9, 0.9, 0xffffff, 0x1d6b2c],
    ];
    for (const [x, z, w, h, d, c, r] of gifts) {
      const gft = gift(w, h, d, c, r);
      gft.position.set(x, -0.32, z);
      gft.rotation.y = Math.random() * Math.PI;
      this.group.add(gft);
    }

    // fairy lights around the board edge
    const n = 56;
    this.bulbs = new InstancedMesh(new SphereGeometry(0.07, 10, 8), new MeshBasicMaterial({ toneMapped: false }), n);
    const o = new Object3D();
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const side = Math.floor(t * 4);
      const u = (t * 4 - side) * 9.4 - 4.7;
      const e = 4.95;
      const [x, z] = side === 0 ? [u, -e] : side === 1 ? [e, u] : side === 2 ? [-u, e] : [-e, -u];
      o.position.set(x, -0.05 + Math.sin(i * 1.7) * 0.03, z);
      o.updateMatrix();
      this.bulbs.setMatrixAt(i, o.matrix);
    }
    this.group.add(this.bulbs);
    // snowfall
    const count = 2200;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60;
      pos[i * 3 + 1] = Math.random() * 30 - 2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.snow = new Points(
      geo,
      new PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending }),
    );
    this.snow.frustumCulled = false;
    this.group.add(this.snow);

    anim.every((dt, time) => this.update(dt, time));
  }

  private update(dt: number, time: number): void {
    const p = this.snow.geometry.getAttribute('position') as BufferAttribute;
    const a = p.array as Float32Array;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] -= dt * (0.6 + (i % 7) * 0.08);
      a[i] += Math.sin(time * 0.7 + i) * dt * 0.15;
      if (a[i + 1] < -2) a[i + 1] = 28;
    }
    p.needsUpdate = true;
    const c = new Color();
    for (let i = 0; i < this.bulbs.count; i++) {
      const on = 0.5 + 0.5 * Math.sin(time * 2.2 + i * 0.9);
      c.setHex(BULB_COLORS[i % BULB_COLORS.length]).multiplyScalar(0.4 + on * 2.6);
      this.bulbs.setColorAt(i, c);
    }
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    this.fire.intensity = 34 + Math.sin(time * 13) * 4 + Math.sin(time * 7.3) * 5 + Math.random() * 3;
    for (const s of this.stars) s.rotation.y = time;
  }
}
