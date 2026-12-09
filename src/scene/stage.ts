import {
  ACESFilmicToneMapping,
  Clock,
  Color,
  FogExp2,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Color as Side } from 'chessops/types';
import { animator, ease } from './anim';
import type { Quality } from '../settings/store';

const VIEW_DIST = new Vector3(0, 9.2, -9.6);

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.1, 400);
  readonly controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private clock = new Clock();
  private shakeAmp = 0;
  private shakeOffset = new Vector3();
  private side: Side = 'white';
  /** extra yaw for ADHD camera sway */
  sway = 0;
  private quality: Quality = 'high';

  constructor(private readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    this.scene.background = new Color(0x070b1c);
    this.scene.fog = new FogExp2(0x0a1028, 0.018);
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.camera.position.copy(VIEW_DIST);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = 1.38;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.6, 0.45, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(2, window.devicePixelRatio) : 1);
    this.renderer.shadowMap.enabled = q === 'high';
    this.bloom.enabled = q === 'high';
    this.resize();
  }

  private resize(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.camera.aspect = w / h;
    // keep the whole board in frame on portrait screens
    this.camera.fov = w / h < 1 ? 58 : 42;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
  }

  /** Swing the camera to a side of the board. */
  async view(side: Side, animate = true): Promise<void> {
    this.side = side;
    const target = VIEW_DIST.clone();
    if (side === 'black') target.z *= -1;
    if (!animate) {
      this.camera.position.copy(target);
      return;
    }
    const start = this.camera.position.clone();
    const a0 = Math.atan2(start.x, start.z);
    let a1 = Math.atan2(target.x, target.z);
    if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
    if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
    const r0 = Math.hypot(start.x, start.z);
    const r1 = Math.hypot(target.x, target.z);
    await animator.tween(
      900,
      (t) => {
        const a = a0 + (a1 - a0) * t;
        const r = r0 + (r1 - r0) * t;
        this.camera.position.set(Math.sin(a) * r, start.y + (target.y - start.y) * t, Math.cos(a) * r);
      },
      ease.inOutCubic,
    );
  }

  get viewSide(): Side {
    return this.side;
  }

  shake(amount: number): void {
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  /** Quick FOV punch. */
  bump(strength = 4): void {
    const base = this.camera.fov;
    void animator
      .tween(
        260,
        (t) => {
          this.camera.fov = base - strength * Math.sin(t * Math.PI);
          this.camera.updateProjectionMatrix();
        },
        ease.linear,
      )
      .then(() => {
        this.camera.fov = base;
        this.camera.updateProjectionMatrix();
      });
  }

  start(onFrame: (dt: number) => void): void {
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(0.05, this.clock.getDelta());
      animator.update(dt);
      onFrame(dt);
      this.camera.position.sub(this.shakeOffset);
      this.controls.update();
      if (this.sway) {
        const yaw = Math.sin(animator.time * 0.6) * this.sway * dt;
        const p = this.camera.position;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        p.set(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
      }
      if (this.shakeAmp > 0.001) {
        const a = this.shakeAmp;
        this.shakeOffset.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
        this.shakeAmp *= Math.pow(0.004, dt);
      } else this.shakeOffset.set(0, 0, 0);
      this.camera.position.add(this.shakeOffset);
      if (this.quality === 'high') this.composer.render(dt);
      else this.renderer.render(this.scene, this.camera);
    });
  }
}
