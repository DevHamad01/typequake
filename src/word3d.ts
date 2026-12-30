import * as THREE from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { PALETTE } from './config';

export interface Letter {
  char: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  homeX: number;
  width: number;
  height: number;
  hit: boolean;
  // animation
  delay: number;
  y: number;
  vy: number;
  landed: boolean;
  squash: number;
  kick: number;
  wobble: number;
  tilt: number;
}

const SIZE = 2.05;
const DEPTH = 1.0;
const MAX_W = 10.2;
const GAP = 0.12;
const TILT = 0.34; // radians (~20deg)

/** Giant extruded 3D word standing on the floor. */
export class Word3D {
  root = new THREE.Group();
  letters: Letter[] = [];
  /** 0..1: how far the word has sunk into the floor (timed levels) */
  sink = 0;
  private geoCache = new Map<string, { geo: THREE.BufferGeometry; w: number; h: number }>();
  private accent = new THREE.Color(PALETTE.letterHit);
  private base = new THREE.Color(PALETTE.letter);

  constructor(scene: THREE.Scene, private font: Font) {
    scene.add(this.root);
    // lean the word back so its face points at the camera (camera looks down ~27deg)
    this.root.rotation.x = -TILT;
  }

  private glyph(ch: string) {
    let g = this.geoCache.get(ch);
    if (!g) {
      const geo = new TextGeometry(ch, {
        font: this.font,
        size: SIZE,
        depth: DEPTH,
        curveSegments: 6,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.045,
        bevelSegments: 3,
      });
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -DEPTH / 2);
      geo.computeVertexNormals();
      g = { geo, w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y };
      this.geoCache.set(ch, g);
    }
    return g;
  }

  /** Lay out a new word and drop it in from above. */
  show(word: string) {
    this.clear();
    this.sink = 0;
    this.root.position.set(0, 0, 0);
    const parts = word.split('').map((c) => ({ c, g: this.glyph(c) }));
    const total = parts.reduce((s, p) => s + p.g.w, 0) + GAP * (parts.length - 1);
    const scale = Math.min(1, MAX_W / total);
    this.root.scale.setScalar(scale);
    let x = -total / 2;
    parts.forEach((p, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: PALETTE.letter, roughness: 0.5, metalness: 0.06 });
      const mesh = new THREE.Mesh(p.g.geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const homeX = x + p.g.w / 2;
      x += p.g.w + GAP;
      mesh.position.set(homeX, 9, 0);
      this.root.add(mesh);
      this.letters.push({
        char: p.c, mesh, mat, homeX, width: p.g.w, height: p.g.h, hit: false,
        delay: i * 0.035, y: 9 + i * 0.4, vy: 0, landed: false, squash: 0, kick: 0, wobble: 0, tilt: 0,
      });
    });
  }

  clear() {
    for (const l of this.letters) {
      this.root.remove(l.mesh);
      l.mat.dispose();
    }
    this.letters = [];
  }

  /** Mark a letter as hit: it turns accent and gets knocked back. */
  hit(i: number) {
    const l = this.letters[i];
    if (!l) return;
    l.hit = true;
    l.kick = 1;
    l.tilt = (Math.random() - 0.5) * 0.5;
  }

  miss(i: number) {
    const l = this.letters[i];
    if (l) l.wobble = 1;
  }

  /** Centre of a letter in world space. */
  letterWorld(i: number): THREE.Vector3 {
    const l = this.letters[i];
    if (!l) return new THREE.Vector3(0, 1.2, 0);
    return this.root.localToWorld(new THREE.Vector3(l.homeX, l.height * 0.5, DEPTH * 0.5));
  }

  get scale() {
    return this.root.scale.x;
  }

  /** Hide all letters and hand them to the caller for shattering. */
  takeForShatter(): { mesh: THREE.Mesh; color: THREE.Color; world: THREE.Matrix4; hit: boolean }[] {
    this.root.updateMatrixWorld(true);
    const out = this.letters.map((l) => ({ mesh: l.mesh, color: l.mat.color.clone(), world: l.mesh.matrixWorld.clone(), hit: l.hit }));
    for (const l of this.letters) l.mesh.visible = false;
    return out;
  }

  get allLanded() {
    return this.letters.every((l) => l.landed);
  }

  update(dt: number) {
    const sk = Math.pow(Math.min(1, this.sink), 1.6);
    const tremble = this.sink > 0.7 ? (this.sink - 0.7) * 0.25 : 0;
    this.root.position.set(
      (Math.random() - 0.5) * tremble,
      -sk * SIZE * 1.02 * this.root.scale.x,
      0,
    );
    for (const l of this.letters) {
      if (l.delay > 0) {
        l.delay -= dt;
        continue;
      }
      // gravity drop with bounce
      if (!l.landed || l.y > 0 || l.vy !== 0) {
        l.vy -= 70 * dt;
        l.y += l.vy * dt;
        if (l.y <= 0) {
          l.y = 0;
          if (Math.abs(l.vy) > 6) {
            l.squash = Math.min(1, Math.abs(l.vy) / 40);
            l.vy = -l.vy * 0.22;
          } else {
            l.vy = 0;
            l.landed = true;
          }
        }
      }
      l.squash = Math.max(0, l.squash - dt * 5);
      l.kick = Math.max(0, l.kick - dt * 3.2);
      l.wobble = Math.max(0, l.wobble - dt * 2.6);

      const k = l.kick;
      const kickCurve = Math.sin(k * Math.PI) * k;
      const wob = Math.sin(performance.now() * 0.05) * l.wobble * 0.12;
      l.mesh.position.set(l.homeX + wob, l.y + kickCurve * 0.35, -kickCurve * 0.9);
      l.mesh.rotation.set(-kickCurve * 0.35, 0, l.tilt * kickCurve + wob * 0.6);
      const sq = l.squash;
      l.mesh.scale.set(1 + sq * 0.25 + k * 0.08, 1 - sq * 0.3 + k * 0.08, 1);

      const target = l.hit ? this.accent : this.base;
      l.mat.color.lerp(target, Math.min(1, dt * 18));
      l.mat.emissive.copy(this.accent).multiplyScalar(l.hit ? 0.06 + k * 0.5 : 0);
    }
  }
}
