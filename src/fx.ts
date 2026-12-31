import * as THREE from 'three';
import { PALETTE } from './config';

const GRAVITY = -26;

interface Chunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  alive: boolean;
}

interface Puff {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
}

interface Ring {
  mesh: THREE.Mesh;
  life: number;
  max: number;
  size: number;
}

interface Bolt {
  head: THREE.Mesh;
  trail: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  onHit: () => void;
  done: boolean;
}

interface Confetti {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  max: number;
}

function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const blobs = [
    [128, 140, 62], [82, 150, 46], [176, 152, 48], [104, 102, 44], [156, 98, 46], [128, 176, 44],
  ];
  // outline pass
  g.fillStyle = '#20232b';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + 7, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f5f6f8';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  // shade
  g.fillStyle = '#d9dce3';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x + r * 0.25, y + r * 0.3, r * 0.55, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f5f6f8';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x - r * 0.12, y - r * 0.15, r * 0.6, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function capTexture(ch: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = PALETTE.css.accent;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff';
  g.font = '84px "Archivo Black", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** All particle-ish effects: shards, smoke, floor rings, flying key caps, confetti. */
export class FX {
  /** 1 = full white smoke; lowered in the dark room so it does not over-bloom */
  smokeTint = 1;
  /** particle amount multiplier (settings: effects light) */
  intensity = 1;
  private chunks: Chunk[] = [];
  private puffs: Puff[] = [];
  private rings: Ring[] = [];
  private bolts: Bolt[] = [];
  private confetti: Confetti[] = [];
  private caps: { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; life: number }[] = [];

  private chunkGeo = new THREE.BoxGeometry(1, 1, 1);
  private chunkMats: THREE.MeshStandardMaterial[];
  private puffTex = puffTexture();
  private ringGeo = new THREE.RingGeometry(0.86, 1, 64);
  private confGeo = new THREE.PlaneGeometry(0.16, 0.26);
  private confMats: THREE.MeshBasicMaterial[];
  private capGeo = new THREE.BoxGeometry(0.62, 0.62, 0.62);
  private capTex = new Map<string, THREE.CanvasTexture>();
  private capMat = new Map<string, THREE.MeshStandardMaterial>();
  private trailGeo = new THREE.BoxGeometry(0.16, 0.16, 1);
  private trailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, toneMapped: false });
  private sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
  private sparkMats = [new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), new THREE.MeshBasicMaterial({ color: PALETTE.accent, toneMapped: false })];
  private sparkList: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; max: number; len: number }[] = [];

  constructor(private scene: THREE.Scene) {
    this.chunkMats = [
      new THREE.MeshStandardMaterial({ color: PALETTE.letter, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: PALETTE.accent, roughness: 0.4, emissive: PALETTE.accent, emissiveIntensity: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.25 }),
    ];
    this.confMats = [PALETTE.accent, PALETTE.accentSoft, 0xffffff, 0x1d2027].map(
      (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, toneMapped: false }),
    );
  }

  private getCapMat(ch: string) {
    let m = this.capMat.get(ch);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ map: this.getCapTex(ch), emissive: PALETTE.accent, emissiveIntensity: 0.45, roughness: 0.4 });
      this.capMat.set(ch, m);
    }
    return m;
  }

  /** Short bright streaks radiating from an impact point. */
  sparks(at: THREE.Vector3, count: number, power = 14) {
    count *= this.intensity;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMats[Math.random() < 0.6 ? 0 : 1]);
      const dir = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 - 0.2, Math.random() * 1.2 - 0.1).normalize();
      const vel = dir.multiplyScalar(power * (0.6 + Math.random() * 0.8));
      mesh.position.copy(at);
      const max = 0.16 + Math.random() * 0.16;
      const len = 0.5 + Math.random() * 0.9;
      this.scene.add(mesh);
      this.sparkList.push({ mesh, vel, life: max, max, len });
    }
  }

  private getCapTex(ch: string) {
    let t = this.capTex.get(ch);
    if (!t) { t = capTexture(ch); this.capTex.set(ch, t); }
    return t;
  }

  /** Spawn shards around a point. matIdx: 0 dark,1 grey,2 accent,3 white */
  shards(at: THREE.Vector3, count: number, power: number, mix: number[] = [0, 1, 2], spread = 1) {
    count *= this.intensity;
    for (let i = 0; i < count; i++) {
      const size = (0.07 + Math.random() * 0.17) * spread;
      const mat = this.chunkMats[mix[(Math.random() * mix.length) | 0]];
      const mesh = new THREE.Mesh(this.chunkGeo, mat);
      mesh.castShadow = true;
      mesh.scale.set(size * (0.6 + Math.random()), size * (0.6 + Math.random()), size * (0.6 + Math.random()));
      mesh.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.3) * spread, (Math.random() - 0.5) * 0.6));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const dir = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.1 + 0.3, Math.random() * 1.2 - 0.2).normalize();
      const vel = dir.multiplyScalar(power * (0.5 + Math.random()));
      const max = 0.8 + Math.random() * 0.7;
      this.scene.add(mesh);
      this.chunks.push({ mesh, vel, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18), life: max, max, size, alive: true });
    }
  }

  /** Break a whole letter mesh into chunks sampled from its geometry. */
  shatterLetter(mesh: THREE.Mesh, world: THREE.Matrix4, hit: boolean, center: THREE.Vector3, power: number) {
    const pos = mesh.geometry.getAttribute('position');
    const n = Math.ceil((9 + ((Math.random() * 5) | 0)) * this.intensity);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      tmp.fromBufferAttribute(pos, (Math.random() * pos.count) | 0).applyMatrix4(world);
      const size = 0.16 + Math.random() * 0.34;
      const r = Math.random();
      const mat = this.chunkMats[hit ? (r < 0.55 ? 2 : r < 0.85 ? 0 : 3) : r < 0.75 ? 0 : r < 0.9 ? 1 : 2];
      const m = new THREE.Mesh(this.chunkGeo, mat);
      m.castShadow = true;
      m.scale.set(size * (0.7 + Math.random() * 0.8), size * (0.7 + Math.random() * 0.8), size * (0.5 + Math.random() * 0.8));
      m.position.copy(tmp);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const out = tmp.clone().sub(center);
      out.y = Math.abs(out.y) + 0.8;
      out.z = Math.random() * 1.5 + 0.3;
      const vel = out.normalize().multiplyScalar(power * (0.6 + Math.random() * 0.9));
      const max = 1.1 + Math.random() * 0.8;
      this.scene.add(m);
      this.chunks.push({ mesh: m, vel, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14), life: max, max, size, alive: true });
    }
  }

  smoke(at: THREE.Vector3, count: number, size = 1.4) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.puffTex, transparent: true, depthWrite: false, toneMapped: false });
      mat.color.setScalar(this.smokeTint);
      const s = new THREE.Sprite(mat);
      s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 0.8, Math.random() * 0.8));
      const sz = size * (0.6 + Math.random() * 0.7);
      s.scale.setScalar(0.01);
      mat.rotation = Math.random() * 6;
      this.scene.add(s);
      const dir = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 0.8 + 0.2, Math.random() * 0.6);
      const max = 0.55 + Math.random() * 0.35;
      this.puffs.push({ sprite: s, vel: dir.multiplyScalar(2.6), life: max, max, size: sz });
    }
  }

  ring(at: THREE.Vector3, size: number, color = PALETTE.accent, dur = 0.55) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, Math.max(0.03, at.y), at.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: dur, max: dur, size });
  }

  /** A key cap leaps from the keyboard and slams into a letter. */
  bolt(ch: string, from: THREE.Vector3, to: THREE.Vector3, onHit: () => void) {
    const head = new THREE.Mesh(this.capGeo, this.getCapMat(ch));
    head.position.copy(from);
    const trail = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.scene.add(head, trail);
    this.bolts.push({ head, trail, from: from.clone(), to: to.clone(), t: 0, dur: 0.11, onHit, done: false });
  }

  /** Big flying cap that tumbles away (used on word complete). */
  flyingCap(ch: string, at: THREE.Vector3) {
    const mesh = new THREE.Mesh(this.capGeo, this.getCapMat(ch));
    mesh.position.copy(at);
    mesh.scale.setScalar(0.85);
    this.scene.add(mesh);
    this.caps.push({ mesh, vel: new THREE.Vector3((Math.random() - 0.5) * 8, 5 + Math.random() * 3, -2 - Math.random() * 3), spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), life: 1.6 });
  }

  confettiBurst(at: THREE.Vector3, count: number, power = 9) {
    count *= this.intensity;
    for (let i = 0; i < count; i++) {
      const mat = this.confMats[(Math.random() * this.confMats.length) | 0];
      const mesh = new THREE.Mesh(this.confGeo, mat);
      mesh.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 1.5));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2 + 0.2, Math.random() * 1.2).normalize().multiplyScalar(power * (0.4 + Math.random()));
      const max = 1.4 + Math.random() * 1.2;
      this.scene.add(mesh);
      this.confetti.push({ mesh, vel, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16), life: max, max });
    }
  }

  update(dt: number) {
    // shards
    for (const c of this.chunks) {
      c.life -= dt;
      c.vel.y += GRAVITY * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      const half = c.mesh.scale.y * 0.5;
      if (c.mesh.position.y < half) {
        c.mesh.position.y = half;
        if (c.vel.y < -2) c.vel.y *= -0.32;
        else c.vel.y = 0;
        c.vel.x *= 0.7; c.vel.z *= 0.7;
        c.spin.multiplyScalar(0.6);
      }
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      c.mesh.rotation.z += c.spin.z * dt;
      if (c.life < 0.45) c.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 7));
      if (c.life <= 0) { this.scene.remove(c.mesh); c.alive = false; }
    }
    this.chunks = this.chunks.filter((c) => c.alive);
    if (this.chunks.length > 700) {
      for (const c of this.chunks.splice(0, this.chunks.length - 700)) this.scene.remove(c.mesh);
    }

    // smoke
    this.puffs = this.puffs.filter((p) => {
      p.life -= dt;
      const t = 1 - p.life / p.max;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.pow(0.05, dt));
      const grow = t < 0.25 ? t / 0.25 : 1 + (t - 0.25) * 0.3;
      const shrink = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      p.sprite.scale.setScalar(Math.max(0.001, p.size * grow * shrink));
      if (p.life <= 0) { this.scene.remove(p.sprite); p.sprite.material.dispose(); return false; }
      return true;
    });

    // rings
    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      const t = 1 - r.life / r.max;
      const e = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.2 + e * r.size);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      if (r.life <= 0) { this.scene.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); return false; }
      return true;
    });

    // bolts
    for (const b of this.bolts) {
      b.t += dt / b.dur;
      const t = Math.min(1, b.t);
      const p = b.from.clone().lerp(b.to, t);
      p.y += Math.sin(t * Math.PI) * 1.2;
      b.head.position.copy(p);
      b.head.rotation.x += dt * 30;
      b.head.rotation.z += dt * 18;
      const dir = p.clone().sub(b.from);
      const len = Math.max(0.01, Math.min(dir.length(), 3.2));
      b.trail.scale.set(1, 1, len);
      b.trail.position.copy(p).addScaledVector(dir.normalize(), -len / 2);
      b.trail.lookAt(p.clone().add(dir));
      if (t >= 1 && !b.done) {
        b.done = true;
        b.onHit();
        this.scene.remove(b.head, b.trail);
      }
    }
    this.bolts = this.bolts.filter((b) => !b.done);

    // sparks
    this.sparkList = this.sparkList.filter((s) => {
      s.life -= dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(Math.pow(0.02, dt));
      const t = Math.max(0, s.life / s.max);
      s.mesh.scale.set(t, t, s.len * t + 0.05);
      s.mesh.lookAt(s.mesh.position.clone().add(s.vel));
      if (s.life <= 0) { this.scene.remove(s.mesh); return false; }
      return true;
    });

    // flying caps
    this.caps = this.caps.filter((c) => {
      c.life -= dt;
      c.vel.y += GRAVITY * 0.6 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      if (c.life < 0.3) c.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 8));
      if (c.life <= 0) { this.scene.remove(c.mesh); return false; }
      return true;
    });

    // confetti
    this.confetti = this.confetti.filter((c) => {
      c.life -= dt;
      c.vel.y += GRAVITY * 0.35 * dt;
      c.vel.multiplyScalar(Math.pow(0.35, dt));
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.position.x += Math.sin(c.life * 7 + c.max) * dt * 0.8;
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      if (c.mesh.position.y < 0.02) { c.mesh.position.y = 0.02; c.vel.set(0, 0, 0); c.spin.set(0, 0, 0); }
      if (c.life < 0.4) c.mesh.scale.setScalar(Math.max(0, c.life / 0.4));
      if (c.life <= 0) { this.scene.remove(c.mesh); return false; }
      return true;
    });
  }

  clearAll() {
    for (const c of this.chunks) this.scene.remove(c.mesh);
    for (const p of this.puffs) this.scene.remove(p.sprite);
    for (const r of this.rings) this.scene.remove(r.mesh);
    for (const c of this.confetti) this.scene.remove(c.mesh);
    for (const c of this.caps) this.scene.remove(c.mesh);
    for (const s of this.sparkList) this.scene.remove(s.mesh);
    for (const b of this.bolts) this.scene.remove(b.head, b.trail);
    this.sparkList = []; this.bolts = [];
    this.chunks = []; this.puffs = []; this.rings = []; this.confetti = []; this.caps = [];
  }
}
