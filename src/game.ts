import * as THREE from 'three';
import { COMBO_TIERS, DARK_AT, FLASH_EVERY, GAME_NAME, HIT_CALLOUTS, LEVELS, type LevelDef } from './config';
import type { Stage } from './scene';
import type { Keyboard3D } from './keyboard3d';
import type { Word3D } from './word3d';
import type { FX } from './fx';
import type { HUD, Progress } from './hud';
import type { Sfx } from './audio';

type State = 'title' | 'select' | 'play' | 'clearing' | 'results' | 'failed' | 'pause';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const STORE = 'typequake-progress-v2';

function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(STORE) || '');
    if (p && typeof p.unlocked === 'number') return p;
  } catch { /* fresh */ }
  return { unlocked: 1, best: {} };
}

function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export class Game {
  state: State = 'title';
  private progress = loadProgress();
  private selected = 0;

  private level!: LevelDef;
  private words: string[] = [];
  private wi = 0;
  private ci = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private correct = 0;
  private errors = 0;
  private misses: Record<string, number> = {};
  private startedAt = 0;
  private wordStart = 0;
  private pendingComplete = false;
  private queued: string[] = [];
  private lives = 3;
  private wordTime = 0;
  private broken = 0;

  constructor(
    private stage: Stage,
    private kb: Keyboard3D,
    private word: Word3D,
    private fx: FX,
    private hud: HUD,
    private sfx: Sfx,
    private canvas: HTMLCanvasElement,
    private touch: boolean,
  ) {
    hud.onSound = () => sfx.toggle();
    hud.setMuted(sfx.muted);
    this.toTitle();
  }

  // ---------------- flow ----------------

  toTitle() {
    this.state = 'title';
    this.kb.hint(null);
    this.fx.clearAll();
    this.hud.clearFx();
    this.hud.showGame(false);
    this.stage.setDarkness(0);
    this.word.show(GAME_NAME);
    this.hud.showTitle(this.touch);
  }

  toSelect() {
    this.state = 'select';
    this.word.clear();
    this.kb.hint(null);
    this.hud.showGame(false);
    this.stage.setDarkness(0);
    this.selected = Math.min(this.selected, this.progress.unlocked - 1);
    this.renderSelect();
  }

  private renderSelect() {
    this.hud.showSelect(this.progress, this.selected, (i, tab) => {
      if (i + 1 > this.progress.unlocked) { this.sfx.miss(); return; }
      if (tab) { if (LEVELS[i].chapter !== LEVELS[this.selected].chapter) { this.selected = i; this.sfx.ui(); this.renderSelect(); } return; }
      if (i === this.selected) this.startLevel(i);
      else { this.selected = i; this.sfx.ui(); this.renderSelect(); }
    });
  }

  startLevel(i: number) {
    this.selected = i;
    this.level = LEVELS[i];
    const L = this.level;
    if (L.ordered) this.words = L.pool.slice(0, L.words);
    else {
      this.words = [];
      while (this.words.length < L.words) this.words.push(...shuffle(L.pool));
      this.words = this.words.slice(0, L.words);
    }
    this.wi = 0;
    this.ci = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.correct = 0;
    this.errors = 0;
    this.misses = {};
    this.startedAt = 0;
    this.pendingComplete = false;
    this.queued = [];
    this.lives = L.lives;
    this.wordTime = 0;
    this.broken = 0;

    this.fx.clearAll();
    this.hud.clearFx();
    this.hud.hideScreen();
    this.hud.showGame(true);
    this.hud.setLevel(L);
    this.hud.setScore(0, true);
    this.hud.setCombo(0);
    this.hud.setProgress(0, this.words.length);
    this.stage.setDarkness(0);
    this.kb.setSpaceLabel('');
    this.state = 'play';
    this.showWord();
    this.sfx.ui();
    this.hud.callout('READY', { side: -1, size: 3, y: 34 });
    setTimeout(() => { if (this.state === 'play' && !this.startedAt) this.hud.callout('GO!', { side: 1, size: 3.6, y: 34 }); }, 650);
  }

  private showWord() {
    const w = this.words[this.wi];
    this.ci = 0;
    this.word.show(w);
    this.hud.setQueue(this.words[this.wi + 1] ?? '', this.words[this.wi + 2] ?? '');
    this.wordStart = performance.now();
    this.wordTime = 0;
    this.kb.hint(this.level.hint ? w[0] : null);
  }

  // ---------------- input ----------------

  /** id is a keyboard id: A-Z, ',', '.', 'SPACE', 'BACK', 'SHIFT', 'ENTER', 'ESC' */
  input(id: string) {
    this.sfx.unlock();
    switch (this.state) {
      case 'title':
        this.sfx.ui();
        this.toSelect();
        return;
      case 'select':
        return this.selectInput(id);
      case 'play':
        return this.playInput(id);
      case 'pause':
        if (id === 'ESC') { this.state = 'play'; this.hud.hideScreen(); if (this.startedAt) this.startedAt += performance.now() - this.pausedAt; this.wordStart += performance.now() - this.pausedAt; }
        else if (id === 'BACK') this.toSelect();
        return;
      case 'failed':
        if (id === 'ENTER' || id === 'SPACE') this.startLevel(this.selected);
        else if (id === 'BACK' || id === 'ESC') this.toSelect();
        return;
      case 'results':
        if (id === 'ENTER') this.nextLevel();
        else if (id === 'SPACE') this.startLevel(this.selected);
        else if (id === 'BACK' || id === 'ESC') this.toSelect();
        return;
    }
  }

  private pausedAt = 0;

  /** Called when the window loses focus. */
  autoPause() {
    if (this.state === 'play') this.input('ESC');
  }

  private selectInput(id: string) {
    const cols = 5;
    let s = this.selected;
    if (id === 'PGDN' || id === 'E') s = (Math.floor(s / 10) + 1) * 10;
    else if (id === 'PGUP' || id === 'Q') s = (Math.floor(s / 10) - 1) * 10;
    else if (id === 'RIGHT' || id === 'D') s++;
    else if (id === 'LEFT' || id === 'A') s--;
    else if (id === 'DOWN' || id === 'S') s += cols;
    else if (id === 'UP' || id === 'W') s -= cols;
    else if (id === 'ENTER' || id === 'SPACE') { this.startLevel(this.selected); return; }
    else if (id === 'ESC') { this.toTitle(); return; }
    else return;
    s = Math.max(0, Math.min(this.progress.unlocked - 1, Math.min(LEVELS.length - 1, s)));
    if (s !== this.selected) { this.selected = s; this.sfx.ui(); this.renderSelect(); }
  }

  private nextLevel() {
    const n = this.selected + 1;
    if (n < LEVELS.length && n + 1 <= this.progress.unlocked) this.startLevel(n);
    else this.startLevel(this.selected);
  }

  private playInput(id: string) {
    if (id === 'ESC') {
      this.state = 'pause';
      this.pausedAt = performance.now();
      this.hud.showPause();
      return;
    }
    if (id.length !== 1) return;
    if (this.pendingComplete) { this.queued.push(id); return; }
    const target = this.words[this.wi];
    const expected = target[this.ci];
    if (!this.startedAt) this.startedAt = performance.now();
    this.kb.setSpaceLabel(id);
    this.sfx.key();

    if (id === expected) this.onCorrect(id);
    else this.onMiss(id, expected);
  }

  // ---------------- gameplay ----------------

  private onCorrect(ch: string) {
    const i = this.ci;
    this.ci++;
    this.correct++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.floor(this.combo / 10);
    this.score += 10 * mult;
    this.hud.setScore(this.score);
    this.hud.setCombo(this.combo);
    this.stage.setDarkness(this.combo / DARK_AT);
    this.kb.press(ch, 'hit');
    this.kb.hint(this.level.hint ? (this.words[this.wi][this.ci] ?? null) : null);

    const done = this.ci >= this.words[this.wi].length;
    if (done) this.pendingComplete = true;

    const from = this.kb.keyWorld(ch);
    const to = this.word.letterWorld(i);
    const combo = this.combo;
    const wiAt = this.wi;
    this.fx.bolt(ch, from, to, () => {
      if (this.wi !== wiAt || this.state !== 'play') return;
      this.word.hit(i);
      this.fx.sparks(to, 6 + Math.min(8, combo / 5), 12 + Math.min(8, combo / 6));
      const s = this.word.scale;
      this.fx.shards(to, 3 + Math.min(5, combo / 8), 5 + Math.min(5, combo / 10), [0, 2, 3], s);
      this.fx.ring(new THREE.Vector3(to.x, 0.05, to.z), 1.7 * s, undefined, 0.4);
      this.stage.shake(0.12 + Math.min(0.2, combo / 200));
      this.stage.punch(0, 0, -0.18);
      this.sfx.hit(combo);
      this.fx.ring(from, 0.7, undefined, 0.25);
      if (done) this.completeWord();
    });

    this.milestones();
  }

  private milestones() {
    const c = this.combo;
    if (c > 0 && c % 10 === 0) {
      this.hud.bigNumber(c);
      this.sfx.milestone(c / 10);
      this.stage.shake(0.35);
      this.fx.confettiBurst(new THREE.Vector3(0, 2.5, 0), 34, 9);
    }
    const tier = COMBO_TIERS.find((t) => t.at === c);
    if (tier) this.hud.callout(tier.text, { size: 3.8, y: 30 });
    if (c > 0 && c % FLASH_EVERY === 0 && !REDUCED) this.hud.flash(this.canvas);
  }

  private onMiss(ch: string, expected: string) {
    this.errors++;
    this.misses[expected] = (this.misses[expected] ?? 0) + 1;
    this.kb.press(ch, 'miss');
    this.word.miss(this.ci);
    this.sfx.miss();
    this.stage.shake(0.3);
    this.stage.punch(0.25, 0, 0);
    if (this.combo >= 10) this.hud.callout('COMBO LOST', { size: 2.2, y: 30 });
    this.combo = 0;
    this.hud.setCombo(0);
    this.stage.setDarkness(0);
  }

  private completeWord() {
    const w = this.words[this.wi];
    const secs = (performance.now() - this.wordStart) / 1000;
    const perChar = secs / w.length;
    const speed = Math.max(0, Math.round((0.5 - perChar) * w.length * 90));
    const bonus = Math.round(w.length * 12 * (1 + this.combo / 20)) + speed;
    this.score += bonus;
    this.hud.setScore(this.score);

    // shatter
    const center = new THREE.Vector3(0, 1.2 * this.word.scale, 0);
    const power = 9 + Math.min(10, this.combo / 5);
    for (const l of this.word.takeForShatter()) this.fx.shatterLetter(l.mesh, l.world, l.hit, center, power);
    this.fx.smoke(new THREE.Vector3(-2.6, 0.5, 0.6), 1 + (Math.random() < 0.5 ? 1 : 0), 1.6);
    this.fx.smoke(new THREE.Vector3(2.6, 0.5, 0.6), 1 + (Math.random() < 0.5 ? 1 : 0), 1.6);
    this.fx.ring(new THREE.Vector3(0, 0.05, 0.4), 6.5, undefined, 0.6);
    if (this.combo >= 10) this.fx.ring(new THREE.Vector3(0, 0.06, 0.4), 4, 0xffffff, 0.45);
    if (this.combo >= 20) this.fx.confettiBurst(new THREE.Vector3(0, 1.8, 0), 22, 8);
    if (Math.random() < 0.6 || this.combo >= 15) this.fx.flyingCap(w[w.length - 1], this.word.letterWorld(w.length - 1));
    this.stage.shake(0.55);
    this.stage.punch(0, -0.3, -0.5);
    this.sfx.slam(this.combo >= 20);

    const top = this.stage.toScreen(new THREE.Vector3(2.4, 2.9, 0));
    this.hud.popup('+' + bonus, top.x, top.y, bonus > 200);
    this.hud.callout(HIT_CALLOUTS[(Math.random() * HIT_CALLOUTS.length) | 0]);

    this.broken++;
    this.advance();
  }

  /** Move to the next word (or finish the level). */
  private advance() {
    this.wi++;
    this.hud.setProgress(this.wi, this.words.length);
    this.pendingComplete = false;
    if (this.wi >= this.words.length) this.levelClear();
    else {
      this.showWord();
      const q = this.queued;
      this.queued = [];
      for (const k of q) if (this.state === 'play' && !this.pendingComplete) this.playInput(k); else if (this.pendingComplete) this.queued.push(k);
    }
  }

  private levelClear() {
    this.state = 'clearing';
    this.kb.hint(null);
    const endedAt = performance.now();
    this.word.clear();
    this.hud.setQueue('', '');
    setTimeout(() => {
      this.hud.banner('CLEAR');
      this.sfx.clear();
      this.stage.shake(0.7);
      this.fx.confettiBurst(new THREE.Vector3(0, 2, 0), 120, 12);
      this.fx.smoke(new THREE.Vector3(0, 0.6, 0.8), 5, 2.6);
    }, 250);
    setTimeout(() => this.showResults(endedAt), 1900);
  }

  private showResults(endedAt: number) {
    this.state = 'results';
    this.stage.setDarkness(0);
    this.hud.showGame(false);
    this.hud.clearFx();
    this.fx.clearAll();
    this.kb.setSpaceLabel('');

    const minutes = Math.max(1 / 60, (endedAt - this.startedAt) / 60000);
    const wpm = Math.round(this.correct / 5 / minutes);
    const acc = Math.round((this.correct / Math.max(1, this.correct + this.errors)) * 100);
    let stars = 1;
    if (acc >= 90 && wpm >= this.level.star2) stars = 2;
    if (acc >= 96 && wpm >= this.level.star3) stars = 3;

    const weak = Object.entries(this.misses).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
    let tip: string;
    if (weak.length) tip = `WEAK KEYS: ${weak.join(' ')}. DRILL THEM.`;
    else if (acc < 90) tip = 'TOO MANY SLIPS. ACCURACY FIRST.';
    else if (stars < 3) tip = `CLEAN HANDS. ${stars < 2 ? this.level.star2 : this.level.star3} WPM FOR THE NEXT STAR.`;
    else tip = 'FLAWLESS RHYTHM. TRY THE NEXT ONE.';

    const id = this.level.id;
    const prev = this.progress.best[id];
    const isBest = !prev || this.score > prev.score;
    this.progress.best[id] = {
      stars: Math.max(stars, prev?.stars ?? 0),
      wpm: Math.max(wpm, prev?.wpm ?? 0),
      acc: Math.max(acc, prev?.acc ?? 0),
      score: Math.max(this.score, prev?.score ?? 0),
    };
    this.progress.unlocked = Math.min(LEVELS.length, Math.max(this.progress.unlocked, this.selected + 2));
    localStorage.setItem(STORE, JSON.stringify(this.progress));

    this.hud.showResults(
      { level: this.level, wpm, acc, stars, score: this.score, tip, weak, best: isBest, hasNext: this.selected + 1 < LEVELS.length, maxCombo: this.maxCombo, bestScore: this.progress.best[id].score },
      () => this.nextLevel(),
      () => this.toSelect(),
      () => this.startLevel(this.selected),
    );
  }

  // ---------------- timed words ----------------

  private wordSank() {
    const w = this.words[this.wi];
    this.lives--;
    this.errors++;
    this.misses[w[this.ci]] = (this.misses[w[this.ci]] ?? 0) + 1;
    this.hud.setLives(this.lives);
    this.kb.hint(null);
    const center = new THREE.Vector3(0, -0.5, 0);
    for (const l of this.word.takeForShatter()) this.fx.shatterLetter(l.mesh, l.world, l.hit, center, 6);
    this.fx.smoke(new THREE.Vector3(0, 0.3, 0.6), 4, 2);
    this.fx.ring(new THREE.Vector3(0, 0.05, 0.4), 7, 0xffffff, 0.6);
    this.stage.shake(0.7);
    this.stage.punch(0, -0.5, 0);
    this.sfx.slam(true);
    this.sfx.miss();
    this.hud.callout(this.lives > 0 ? 'TOO SLOW' : 'BURIED', { size: 3.6, y: 32 });
    this.combo = 0;
    this.hud.setCombo(0);
    this.stage.setDarkness(0);
    this.queued = [];
    if (this.lives <= 0) this.levelFailed();
    else this.advance();
  }

  private levelFailed() {
    this.state = 'clearing';
    this.kb.hint(null);
    this.hud.setTimer(null);
    this.hud.setQueue('', '');
    const acc = Math.round((this.correct / Math.max(1, this.correct + this.errors)) * 100);
    setTimeout(() => {
      this.state = 'failed';
      this.hud.showGame(false);
      this.hud.clearFx();
      this.fx.clearAll();
      this.word.clear();
      this.kb.setSpaceLabel('');
      this.hud.showFailed(
        { level: this.level, reached: this.broken, total: this.words.length, score: this.score, acc },
        () => this.startLevel(this.selected),
        () => this.toSelect(),
      );
    }, 1400);
  }

  update(dt: number) {
    if (this.state === 'play' && this.level.pressure > 0 && this.startedAt && !this.pendingComplete) {
      const w = this.words[this.wi];
      const limit = w.length * this.level.pressure + 1.2;
      this.wordTime += dt;
      const f = this.wordTime / limit;
      this.word.sink = f;
      this.hud.setTimer(1 - f);
      if (f >= 1) this.wordSank();
    }
    this.hud.setInk(this.stage.darkness);
    this.fx.smokeTint = 1 - this.stage.darkness * 0.55;
    this.stage.motionScale = REDUCED ? 0.3 : 1;
  }
}
