import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PALETTE } from './config';

interface KeyState {
  id: string;
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  legendMat: THREE.MeshBasicMaterial;
  press: number;
  glow: number;
  miss: number;
  top: THREE.Vector3; // local top-centre
}

const U = 1.0; // key pitch
const ROWS: { keys: [string, string, number][]; z: number }[] = [
  { z: -1, keys: '1234567890'.split('').map((c) => [c, c, 1] as [string, string, number]) }, // hidden unless a run needs digits
  { z: 0, keys: 'QWERTYUIOP'.split('').map((c) => [c, c, 1] as [string, string, number]) },
  { z: 1, keys: 'ASDFGHJKL'.split('').map((c) => [c, c, 1] as [string, string, number]) },
  {
    z: 2,
    keys: [['SHIFT', '↑', 1.3], ...'ZXCVBNM'.split('').map((c) => [c, c, 1] as [string, string, number]), [',', ',', 1], ['.', '.', 1], ['BACK', '←', 1.3]],
  },
];

function legendTexture(text: string, size = 128, font = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${font}px "Archivo Black", "Arial Black", sans-serif`;
  g.fillText(text, size / 2, size / 2 + font * 0.04);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A chunky perspective QWERTY keyboard that sits in front of the word. */
export class Keyboard3D {
  root = new THREE.Group();
  private keys = new Map<string, KeyState>();
  private pickables: THREE.Object3D[] = [];
  private spaceCanvas: HTMLCanvasElement;
  private spaceTex: THREE.CanvasTexture;
  private baseKeyColor = new THREE.Color(PALETTE.key);
  private accent = new THREE.Color(PALETTE.accent);
  private white = new THREE.Color(0xf4f6fa);
  private hintId: string | null = null;
  private hintT = 0;
  private numBase!: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.root.position.set(0, 0, 3.55);
    this.root.rotation.x = 0.06;
    scene.add(this.root);

    // base slab
    const baseMat = new THREE.MeshStandardMaterial({ color: PALETTE.keyboardBase, roughness: 0.7, metalness: 0.15 });
    const base = new THREE.Mesh(new RoundedBoxGeometry(13.4, 0.5, 4.9, 4, 0.22), baseMat);
    base.position.set(0, 0.2, 1.75);
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);
    this.numBase = new THREE.Mesh(new RoundedBoxGeometry(13.4, 0.5, 1.4, 4, 0.22), baseMat);
    this.numBase.position.set(0, 0.2, -0.9);
    this.numBase.castShadow = true;
    this.numBase.receiveShadow = true;
    this.root.add(this.numBase);

    const keyGeoCache = new Map<number, THREE.BufferGeometry>();
    const keyGeo = (w: number) => {
      if (!keyGeoCache.has(w)) keyGeoCache.set(w, new RoundedBoxGeometry(w * U - 0.12, 0.42, U - 0.14, 3, 0.11));
      return keyGeoCache.get(w)!;
    };
    const legendGeo = new THREE.PlaneGeometry(0.5, 0.5);

    for (const row of ROWS) {
      const total = row.keys.reduce((s, k) => s + k[2], 0) * U;
      let x = -total / 2;
      for (const [id, label, w] of row.keys) {
        const cx = x + (w * U) / 2;
        x += w * U;
        this.addKey(id, label, cx, row.z * U, keyGeo(w), legendGeo);
      }
    }

    // space bar with live label
    this.spaceCanvas = document.createElement('canvas');
    this.spaceCanvas.width = 512;
    this.spaceCanvas.height = 64;
    this.spaceTex = new THREE.CanvasTexture(this.spaceCanvas);
    this.spaceTex.colorSpace = THREE.SRGBColorSpace;
    const spaceGeo = new RoundedBoxGeometry(6.2, 0.42, 0.95, 3, 0.11);
    const st = this.addKey('SPACE', '', 0, 3 * U + 0.05, spaceGeo, new THREE.PlaneGeometry(5.6, 0.7));
    st.legendMat.map = this.spaceTex;
    this.setSpaceLabel('');
    this.showDigits(false);
  }

  /** Show or hide the number row. */
  showDigits(on: boolean) {
    this.numBase.visible = on;
    for (const d of '1234567890') this.keys.get(d)!.group.visible = on;
  }

  private addKey(id: string, label: string, x: number, z: number, geo: THREE.BufferGeometry, legendGeo: THREE.PlaneGeometry): KeyState {
    const group = new THREE.Group();
    group.position.set(x, 0.62, z);
    const mat = new THREE.MeshStandardMaterial({ color: PALETTE.key, roughness: 0.55, metalness: 0.1, emissive: 0x000000 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.keyId = id;
    group.add(mesh);
    const legendMat = new THREE.MeshBasicMaterial({ map: label ? legendTexture(label, 128, label.length > 1 ? 48 : 60) : null, transparent: true, depthWrite: false, toneMapped: false });
    const legend = new THREE.Mesh(legendGeo, legendMat);
    legend.rotation.x = -Math.PI / 2;
    legend.position.y = 0.215;
    group.add(legend);
    this.root.add(group);
    const st: KeyState = { id, group, mat, legendMat, press: 0, glow: 0, miss: 0, top: new THREE.Vector3(x, 0.85, z) };
    this.keys.set(id, st);
    this.pickables.push(mesh);
    return st;
  }

  setSpaceLabel(ch: string) {
    const g = this.spaceCanvas.getContext('2d')!;
    g.clearRect(0, 0, 512, 64);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(150, 31, 70, 3);
    g.fillRect(292, 31, 70, 3);
    g.fillStyle = '#ffffff';
    g.font = '40px "Archivo Black", "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 256, 34);
    this.spaceTex.needsUpdate = true;
  }

  press(id: string, kind: 'hit' | 'miss' | 'plain' = 'plain') {
    const k = this.keys.get(id);
    if (!k) return;
    k.press = 1;
    if (kind === 'hit') k.glow = 1;
    if (kind === 'miss') k.miss = 1;
    const sp = this.keys.get('SPACE');
    if (sp && id !== 'SPACE') sp.press = Math.max(sp.press, 0.35);
  }

  /** Softly pulse the key the player should press next (null = off). */
  hint(id: string | null) {
    this.hintId = id;
  }

  /** World position of the top of a key. */
  keyWorld(id: string): THREE.Vector3 {
    const k = this.keys.get(id) ?? this.keys.get('SPACE')!;
    return this.root.localToWorld(k.top.clone());
  }

  pick(ray: THREE.Raycaster): string | null {
    const hit = ray.intersectObjects(this.pickables.filter((p) => p.parent!.visible), false)[0];
    return hit ? (hit.object.userData.keyId as string) : null;
  }

  update(dt: number) {
    this.hintT += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.hintT * 7);
    for (const k of this.keys.values()) {
      k.press = Math.max(0, k.press - dt * 7);
      k.glow = Math.max(0, k.glow - dt * 1.6);
      k.miss = Math.max(0, k.miss - dt * 3);
      const p = k.press;
      k.group.position.y = 0.62 - 0.16 * Math.sin(Math.min(1, p) * Math.PI * 0.5);
      const g = k.glow;
      k.mat.color.copy(this.baseKeyColor).lerp(this.accent, Math.min(1, g * 1.4));
      k.mat.emissive.copy(this.accent).multiplyScalar(g * 0.45);
      if (k.id === this.hintId && g < 0.05) {
        k.mat.color.lerp(this.accent, 0.18 + pulse * 0.14);
        k.mat.emissive.copy(this.accent).multiplyScalar(0.04 + pulse * 0.06);
      }
      if (k.miss > 0) k.mat.color.lerp(this.white, k.miss * 0.85);
    }
    // horizontal jitter on missed keys
    for (const row of ROWS) {
      const total = row.keys.reduce((s, k) => s + k[2], 0) * U;
      let x = -total / 2;
      for (const [id, , w] of row.keys) {
        const k = this.keys.get(id)!;
        const cx = x + (w * U) / 2;
        x += w * U;
        if (k.miss <= 0) k.group.position.x = cx;
        else k.group.position.x = cx + Math.sin(performance.now() * 0.09) * 0.05 * k.miss;
      }
    }
  }
}
