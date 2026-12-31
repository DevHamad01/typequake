import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { PALETTE } from './config';

const CAM_POS = new THREE.Vector3(0, 7.2, 15.4);
const CAM_TARGET = new THREE.Vector3(0, 1.0, 3.3);

/** Renderer, camera, lights, room and post-processing. */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;

  private floorMat: THREE.MeshStandardMaterial;
  private key: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private rim: THREE.PointLight;
  private bg = new THREE.Color(PALETTE.roomLight);
  private trauma = 0;
  private shakeT = 0;
  private kick = new THREE.Vector3();
  /** 0 = light room, 1 = full dark */
  darkness = 0;
  /** multiplier for shake/punch (reduced-motion users get less) */
  motionScale = 1;
  private darkTarget = 0;
  private low = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 200);
    this.camera.position.copy(CAM_POS);
    this.camera.lookAt(CAM_TARGET);

    this.scene.background = this.bg;
    this.scene.fog = new THREE.Fog(this.bg.getHex(), 22, 60);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9aa0aa, 1.25);
    this.scene.add(this.hemi);

    this.key = new THREE.DirectionalLight(0xffffff, 2.3);
    this.key.position.set(-6, 14, 9);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 10; sc.bottom = -8; sc.near = 1; sc.far = 50;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.radius = 6;
    this.scene.add(this.key);

    const fill = new THREE.DirectionalLight(0xdde6ff, 0.6);
    fill.position.set(8, 6, 12);
    this.scene.add(fill);

    this.rim = new THREE.PointLight(PALETTE.accent, 0, 30, 1.6);
    this.rim.position.set(0, 3, -3);
    this.scene.add(this.rim);

    // Seamless floor
    this.floorMat = new THREE.MeshStandardMaterial({ color: PALETTE.floorLight, roughness: 0.92, metalness: 0 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Post
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 288), 0, 0.45, 0.8);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep horizontal framing on narrow screens
    const baseV = 32;
    const aspect = w / h;
    if (aspect < 16 / 9) {
      const hFov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseV) / 2) * (16 / 9));
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hFov / 2) / aspect));
    } else this.camera.fov = baseV;
    // upright phones: slide the scene down, clear of the HUD and closer to the thumbs
    if (aspect < 1) this.camera.setViewOffset(w, h, 0, -h * 0.13, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Low quality: no shadows, no bloom, 1x pixels. For weak GPUs. */
  setQuality(low: boolean) {
    if (low === this.low) return;
    this.low = low;
    this.key.castShadow = !low;
    const pr = low ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
  }

  setDarkness(t: number, instant = false) {
    this.darkTarget = THREE.MathUtils.clamp(t, 0, 1);
    if (instant) this.darkness = this.darkTarget;
  }

  /** Add screen shake (0..1). */
  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount * this.motionScale);
  }

  /** Short directional camera punch. */
  punch(x: number, y: number, z = 0) {
    this.kick.set(x, y, z).multiplyScalar(this.motionScale);
  }

  update(dt: number) {
    // darkness: falls fast (reset on miss), rises smoothly
    const rate = this.darkTarget < this.darkness ? 6 : 2.2;
    this.darkness += (this.darkTarget - this.darkness) * Math.min(1, dt * rate);
    const d = this.darkness;
    const e = d * d * (3 - 2 * d);

    const bg = new THREE.Color(PALETTE.roomLight).lerp(new THREE.Color(PALETTE.roomDark), e);
    this.bg.copy(bg);
    (this.scene.fog as THREE.Fog).color.copy(bg);
    this.floorMat.color.set(PALETTE.floorLight).lerp(new THREE.Color(PALETTE.floorDark), e);
    this.hemi.intensity = 1.25 - e * 0.95;
    this.key.intensity = 2.3 - e * 1.1;
    this.rim.intensity = e * 55;
    this.bloom.strength = e * 0.55;
    this.bloom.enabled = e > 0.02;
    this.renderer.toneMappingExposure = 1.05 + e * 0.15;

    // camera shake
    this.shakeT += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const s = this.trauma * this.trauma;
    const t = this.shakeT * 38;
    this.kick.multiplyScalar(Math.pow(0.0008, dt));
    this.camera.position.set(
      CAM_POS.x + s * 0.55 * Math.sin(t * 1.13) + this.kick.x,
      CAM_POS.y + s * 0.45 * Math.sin(t * 1.71 + 2) + this.kick.y,
      CAM_POS.z + s * 0.3 * Math.sin(t * 0.87 + 4) + this.kick.z,
    );
    this.camera.lookAt(CAM_TARGET);
    this.camera.rotateZ(s * 0.035 * Math.sin(t * 1.3 + 1));
  }

  render() {
    if (this.low) this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  /** Project a world point to stage-relative CSS percent coords. */
  toScreen(p: THREE.Vector3): { x: number; y: number } {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * 100, y: (-v.y * 0.5 + 0.5) * 100 };
  }
}
