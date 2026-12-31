import '@fontsource/archivo-black/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import fontJson from './assets/archivo-black.typeface.json';
import { Stage } from './scene';
import { Keyboard3D } from './keyboard3d';
import { Word3D } from './word3d';
import { FX } from './fx';
import { HUD } from './hud';
import { Sfx } from './audio';
import { Game } from './game';
import { Store } from './store';

async function boot() {
  await Promise.all([
    document.fonts.load('40px "Archivo Black"'),
    document.fonts.load('700 20px "JetBrains Mono"'),
  ]).catch(() => undefined);

  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const stageEl = document.getElementById('stage')!;
  const touch = matchMedia('(pointer: coarse)').matches;

  const stage = new Stage(canvas);
  const font = new FontLoader().parse(fontJson as never);
  const kb = new Keyboard3D(stage.scene);
  const word = new Word3D(stage.scene, font);
  const fx = new FX(stage.scene);
  const hud = new HUD(document.getElementById('hud')!);
  const sfx = new Sfx();
  const game = new Game(stage, kb, word, fx, hud, sfx, canvas, touch, new Store());

  const resize = () => {
    const r = stageEl.getBoundingClientRect();
    stage.resize(Math.round(r.width), Math.round(r.height));
  };
  new ResizeObserver(resize).observe(stageEl);
  resize();

  // ---- physical keyboard ----
  const MAP: Record<string, string> = {
    Enter: 'ENTER', Backspace: 'BACK', Escape: 'ESC', Tab: 'TAB', ' ': 'SPACE', Shift: 'SHIFT',
    PageUp: 'PGUP', PageDown: 'PGDN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', ',': ',', '.': '.',
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // typing in the name or text box: leave the keys alone
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      if (e.key === 'Escape' || e.key === 'Tab' || (e.key === 'Enter' && e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        e.target.blur();
      }
      return;
    }
    let id: string | undefined;
    if (/^[a-zA-Z0-9]$/.test(e.key)) id = e.key.toUpperCase();
    else id = MAP[e.key];
    if (!id) return;
    e.preventDefault();
    if (e.repeat && (id.length === 1 || id === 'ENTER' || id === 'SPACE' || id === 'ESC' || id === 'BACK')) return;
    if (game.state !== 'play') {
      // keyboard keys still animate outside gameplay
      if (id.length === 1 || id === 'SPACE' || id === 'BACK' || id === 'SHIFT') kb.press(id);
    } else if (id === 'SHIFT' || id === 'BACK' || id === 'SPACE') kb.press(id);
    game.input(id);
  });

  // ---- touch / mouse on the 3D keyboard ----
  const ray = new THREE.Raycaster();
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, stage.camera);
    const id = kb.pick(ray);
    if (id) game.tapKey(id);
    else if (game.state === 'title') game.input('SPACE');
  });

  window.addEventListener('blur', () => game.autoPause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.autoPause(); });

  // ---- loop ----
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    stage.update(dt);
    kb.update(dt);
    word.update(dt);
    fx.update(dt);
    hud.update(dt);
    game.update(dt);
    stage.render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // debug/testing hook
  (window as unknown as { __game: Game }).__game = game;
}

boot();
