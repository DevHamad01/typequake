import * as THREE from 'three';
import { COMBO_TIERS, DARK_AT, FLASH_EVERY, GAME_NAME, HIT_CALLOUTS, LEVELS, type LevelDef } from './config';
import type { Stage } from './scene';
import type { Keyboard3D } from './keyboard3d';
import type { Word3D } from './word3d';
import type { FX } from './fx';
import type { HUD, Progress, ResultView } from './hud';
import { checkBadges } from './badges';
import {
  CHALLENGES, PACKS, challengeRun, challengeStars, customRun, customWords, dailyRun, drillRun, endlessRun, endlessWord,
} from './modes';
import * as panels from './panels';
import { dateKey, liveStreak, weakestKeys, write, yesterdayKey, type Settings, type Store } from './store';
import type { Sfx } from './audio';

type State = 'title' | 'panel' | 'select' | 'play' | 'clearing' | 'results' | 'failed' | 'pause';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const RARE_KEYS = ['Q', 'Z', 'X', 'J', 'V']; // drilled when there is no data yet
const pad = (n: number) => String(n).padStart(5, '0');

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
  private hits: Record<string, number> = {};
  private committed = true; // stats of the current run already saved
  private splits: number[] = []; // ms at which each word was finished
  private lastTick = 0;
  private panel: panels.PanelName = 'menu';
  private confirmReset = false;
  private firstHelp = false;
  /** how to replay the current run, and where Backspace goes afterwards */
  private again: () => void = () => undefined;
  private back: () => void = () => undefined;
  private resultAct: (act: string) => void = () => undefined;

  constructor(
    private stage: Stage,
    private kb: Keyboard3D,
    private word: Word3D,
    private fx: FX,
    private hud: HUD,
    private sfx: Sfx,
    private canvas: HTMLCanvasElement,
    private touch: boolean,
    private store: Store,
  ) {
    hud.onSound = () => sfx.toggle();
    hud.setMuted(sfx.muted);
    hud.onPause = () => { if (this.state === 'play') this.input('ESC'); };
    hud.onBack = () => { this.sfx.unlock(); this.sfx.ui(); this.openPanel('menu'); };
    hud.onInput = (name, value) => this.textInput(name, value);
    // players from before profiles existed keep their record
    for (const b of Object.values(this.progress.best)) store.profile.bestWpm = Math.max(store.profile.bestWpm, b.wpm);
    this.applySettings();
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

  private applySettings() {
    const s = this.store.settings;
    this.sfx.pack = s.pack;
    this.sfx.setVolume(s.volume);
    this.fx.intensity = s.effects === 'light' ? 0.45 : 1;
    this.stage.motionScale = s.shake ? (REDUCED ? 0.3 : 1) : 0;
    this.stage.setQuality(s.quality === 'low');
  }

  // ---------------- panels ----------------

  openPanel(name: panels.PanelName) {
    if (this.state === 'panel' && this.panel === 'custom') this.store.save();
    this.state = 'panel';
    this.panel = name;
    this.confirmReset = false;
    this.word.clear();
    this.kb.hint(null);
    this.kb.showDigits(false);
    this.kb.setSpaceLabel('');
    this.fx.clearAll();
    this.hud.clearFx();
    this.hud.showGame(false);
    this.stage.setDarkness(0);
    this.renderPanel();
  }

  private renderPanel() {
    const st = this.store;
    const html = {
      menu: () => panels.menuPanel(st, this.progress),
      challenges: () => panels.challengesPanel(st),
      endless: () => panels.endlessPanel(st),
      custom: () => panels.customPanel(st),
      profile: () => panels.profilePanel(st, this.progress),
      settings: () => panels.settingsPanel(st, this.confirmReset),
      help: () => panels.helpPanel(this.firstHelp),
    }[this.panel]();
    this.hud.showPanel('p-' + this.panel, html, (a) => this.panelAct(a));
  }

  private panelAct(act: string) {
    this.sfx.unlock();
    const [cmd, a, b] = act.split(':');
    if (cmd !== 'set') this.sfx.ui();
    switch (cmd) {
      case 'back':
        if (this.panel === 'menu') this.toTitle();
        else this.leaveHelp();
        return;
      case 'help-done': return this.leaveHelp();
      case 'levels': return this.toSelect();
      case 'challenge': return this.startChallenge(a);
      case 'pack': return this.startEndless(a);
      case 'daily': return this.startDaily();
      case 'drill': return this.startDrill();
      case 'custom-start': return this.startCustom();
      case 'avatar': this.store.profile.avatar = Number(a); this.store.save(); return this.renderPanel();
      case 'set': return this.setSetting(a as keyof Settings, b);
      case 'reset': this.confirmReset = true; return this.renderPanel();
      case 'reset-yes':
        for (const k of Object.keys(localStorage)) if (k.startsWith('tq-') || k === STORE) localStorage.removeItem(k);
        location.reload();
        return;
      default: this.openPanel(cmd as panels.PanelName);
    }
  }

  private leaveHelp() {
    if (this.panel === 'help') {
      this.firstHelp = false;
      this.store.profile.seenHelp = true;
      this.store.save();
    }
    this.openPanel('menu');
  }

  private setSetting(key: keyof Settings, raw: string) {
    const v = raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? Number(raw) : raw;
    Object.assign(this.store.settings, { [key]: v });
    this.confirmReset = false;
    this.applySettings();
    this.store.save();
    this.sfx.key(); // lets you hear the new sound or volume
    this.renderPanel();
  }

  private textInput(name: string, value: string) {
    if (name === 'name') {
      this.store.profile.name = value.trim().toUpperCase() || 'PLAYER';
      this.store.save();
    } else if (name === 'custom') {
      this.store.custom.text = value;
      this.hud.setText('.txt-count', panels.customCount(value));
    }
  }

  // ---------------- starting runs ----------------

  private startChallenge(id: string) {
    const c = CHALLENGES.find((x) => x.id === id)!;
    this.startRun(challengeRun(c), () => this.startChallenge(id), () => this.openPanel('challenges'));
  }

  private startEndless(id: string) {
    const p = PACKS.find((x) => x.id === id) ?? PACKS[0];
    this.startRun(endlessRun(p), () => this.startEndless(id), () => this.openPanel('endless'));
  }

  private startDaily() {
    this.startRun(dailyRun(), () => this.startDaily(), () => this.openPanel('menu'));
  }

  private startDrill(keys?: string[]) {
    const weak = keys ?? weakestKeys(this.store.profile);
    const k = weak.length ? weak : RARE_KEYS;
    this.startRun(drillRun(k), () => this.startDrill(k), () => this.openPanel('menu'));
  }

  private startCustom() {
    const words = customWords(this.store.custom.text);
    if (!words.length) { this.sfx.miss(); return; }
    this.store.save();
    this.startRun(customRun(words), () => this.startCustom(), () => this.openPanel('custom'));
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
    this.startRun(LEVELS[i], () => this.startLevel(i), () => this.toSelect());
  }

  private startRun(L: LevelDef, again: () => void, back: () => void) {
    this.commitRun(false);
    this.level = L;
    this.again = again;
    this.back = back;
    if (L.endless) {
      this.words = [];
      while (this.words.length < 3) this.words.push(endlessWord(L, this.words));
    } else if (L.ordered) this.words = L.pool.slice(0, L.words);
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
    this.hits = {};
    this.splits = [];
    this.lastTick = 0;
    this.committed = false;
    this.kb.showDigits(!!L.digits);

    this.fx.clearAll();
    this.hud.clearFx();
    this.hud.hideScreen();
    this.hud.showGame(true);
    this.hud.setLevel(L);
    this.hud.setScore(0, true);
    this.hud.setCombo(0);
    this.hud.setProgress(0, this.words.length);
    if (L.seconds) this.hud.setClock(panels.clock(L.seconds));
    if (this.ghost()) this.hud.setGhost(0);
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
    this.hintKey(w[0]);
  }

  private hintKey(ch: string | undefined) {
    const h = this.store.settings.hint;
    this.kb.hint(ch && (h === 'on' || (h === 'auto' && this.level.hint)) ? ch : null);
  }

  /** Fastest earlier run of this exact level/challenge, if there is one. */
  private ghost(): number[] | null {
    const g = this.store.ghosts[this.level.key];
    return this.store.settings.ghost && this.ghostable() && g?.length === this.words.length ? g : null;
  }

  private ghostable() { return this.level.mode === 'level' || this.level.mode === 'challenge'; }

  /** Typing time so far in ms, without pauses. */
  private elapsed() {
    if (!this.startedAt) return 0;
    return (this.state === 'pause' ? this.pausedAt : performance.now()) - this.startedAt;
  }

  // ---------------- input ----------------

  /** id is a keyboard id: A-Z, 0-9, ',', '.', 'SPACE', 'BACK', 'SHIFT', 'ENTER', 'ESC', 'TAB', arrows */
  input(id: string) {
    this.sfx.unlock();
    if (this.state !== 'play') this.keySound(id);
    switch (this.state) {
      case 'title':
        this.sfx.ui();
        if (!this.store.profile.seenHelp && !Object.keys(this.progress.best).length) {
          this.firstHelp = true;
          this.openPanel('help');
        } else this.openPanel('menu');
        return;
      case 'panel':
        if (id === 'ESC' || id === 'BACK') this.panelAct('back');
        else if (id === 'ENTER' || id === 'SPACE') this.hud.activate();
        else if (['LEFT', 'RIGHT', 'UP', 'DOWN', 'TAB'].includes(id) && this.hud.nav(id)) this.sfx.ui();
        return;
      case 'select':
        return this.selectInput(id);
      case 'play':
        return this.playInput(id);
      case 'pause':
        if (id === 'ESC') this.pauseAct('resume');
        else if (id === 'ENTER') this.pauseAct(this.level.endless ? 'end' : 'restart');
        else if (id === 'BACK') this.pauseAct('quit');
        return;
      case 'failed':
      case 'results':
        if (id === 'ENTER') this.resultAct('enter');
        else if (id === 'SPACE') this.resultAct('again');
        else if (id === 'TAB') this.resultAct('drill');
        else if (id === 'BACK' || id === 'ESC') this.resultAct('back');
        return;
    }
  }

  /** Outside gameplay every key still sounds like the chosen keyboard. */
  private keySound(id: string) {
    if (id.length === 1) { this.sfx.key(); this.kb.setSpaceLabel(id); }
    else if (['SPACE', 'BACK', 'SHIFT', 'ENTER'].includes(id)) this.sfx.key(true);
  }

  /** Mouse or finger on the 3D keyboard. */
  tapKey(id: string) {
    this.sfx.unlock();
    if (this.state === 'play') {
      if (id.length > 1) { this.kb.press(id); this.sfx.key(true); }
      else this.input(id);
    } else if (this.state === 'title') { this.kb.press(id, 'hit'); this.input(id); }
    else { this.kb.press(id, 'hit'); this.keySound(id); } // just for fun: never leaves the screen
  }

  private pauseAct(act: string) {
    const gap = performance.now() - this.pausedAt;
    if (act === 'resume') {
      this.state = 'play';
      this.hud.hideScreen();
      if (this.startedAt) this.startedAt += gap;
      this.wordStart += gap;
    } else if (act === 'restart') this.again();
    else if (act === 'end' && this.broken > 0) this.showResults(this.pausedAt);
    else { this.commitRun(false); this.back(); }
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
    else if (id === 'ESC' || id === 'BACK') { this.openPanel('menu'); return; }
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
      this.hud.showPause(!!this.level.endless, (a) => { this.sfx.ui(); this.pauseAct(a); });
      return;
    }
    if (id.length !== 1) { if (id === 'SPACE' || id === 'SHIFT' || id === 'BACK') this.sfx.key(true); return; }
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
    this.hits[ch] = (this.hits[ch] ?? 0) + 1;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.floor(this.combo / 10);
    this.score += 10 * mult;
    this.hud.setScore(this.score);
    this.hud.setCombo(this.combo);
    this.stage.setDarkness(this.combo / DARK_AT);
    this.kb.press(ch, 'hit');
    this.hintKey(this.words[this.wi][this.ci]);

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
    if (c > 0 && c % FLASH_EVERY === 0 && this.store.settings.flash) this.hud.flash(this.canvas);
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
    const max = this.level.maxErrors;
    if (max !== undefined && this.errors > max) {
      this.shatterWord(6);
      this.stage.shake(0.7);
      this.sfx.slam(true);
      this.hud.callout('SLIPPED', { size: 3.6, y: 32 });
      this.runFailed('SLIPPED', max === 0 ? 'THIS ONE ALLOWS NO MISTAKES. SLOW DOWN AND LAND EVERY KEY.' : `ONLY ${max} MISTAKE${max > 1 ? 'S' : ''} ALLOWED. SLOW DOWN AND LAND EVERY KEY.`);
    }
  }

  private shatterWord(power: number) {
    const center = new THREE.Vector3(0, -0.5, 0);
    for (const l of this.word.takeForShatter()) this.fx.shatterLetter(l.mesh, l.world, l.hit, center, power);
    this.fx.smoke(new THREE.Vector3(0, 0.3, 0.6), 4, 2);
    this.fx.ring(new THREE.Vector3(0, 0.05, 0.4), 7, 0xffffff, 0.6);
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
    this.splits.push(this.elapsed());
    if (this.level.endless) this.words.push(endlessWord(this.level, this.words));
    const g = this.ghost();
    if (g) this.hud.setGhostDelta((g[this.wi - 1] - this.splits[this.wi - 1]) / 1000);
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
    this.hud.setTimer(null);
    setTimeout(() => {
      this.hud.banner('CLEAR');
      this.sfx.clear();
      this.stage.shake(0.7);
      this.fx.confettiBurst(new THREE.Vector3(0, 2, 0), 120, 12);
      this.fx.smoke(new THREE.Vector3(0, 0.6, 0.8), 5, 2.6);
    }, 250);
    setTimeout(() => this.showResults(endedAt), 1900);
  }

  // ---------------- end of a run ----------------

  /** Add the current run to the profile. Quit runs count for totals but not for records. */
  private commitRun(finished: boolean, endedAt = performance.now()) {
    if (this.committed) return;
    this.committed = true;
    if (!this.startedAt) return;
    const p = this.store.profile;
    const ms = Math.max(0, (this.state === 'pause' ? this.pausedAt : endedAt) - this.startedAt);
    const { wpm, acc } = this.rates(ms);
    p.words += this.broken;
    p.keys += this.correct;
    p.errors += this.errors;
    p.timeMs += ms;
    p.runs++;
    p.bestCombo = Math.max(p.bestCombo, this.maxCombo);
    for (const [k, n] of Object.entries(this.hits)) (p.keyStats[k] ??= [0, 0])[0] += n;
    for (const [k, n] of Object.entries(this.misses)) (p.keyStats[k] ??= [0, 0])[1] += n;
    if (finished && this.correct >= 25) {
      // very short runs would give silly speeds
      p.bestWpm = Math.max(p.bestWpm, wpm);
      p.history.push({ d: Date.now(), wpm, acc, m: this.level.mode === 'level' ? `LEVEL ${this.level.code}` : this.level.mode.toUpperCase() });
    }
    const got = checkBadges({
      store: this.store, progress: this.progress, endlessWords: this.level.endless ? this.broken : 0,
      run: { wpm, acc, chars: this.correct, finished },
    });
    this.store.save();
    if (got.length) this.sfx.badge();
    for (const b of got) this.hud.toast(b.name, b.note);
  }

  private rates(ms: number) {
    const minutes = Math.max(1 / 60, ms / 60000);
    return {
      wpm: Math.round(this.correct / 5 / minutes),
      acc: Math.floor((this.correct / Math.max(1, this.correct + this.errors)) * 100),
    };
  }

  private toResultScreen() {
    this.stage.setDarkness(0);
    this.kb.hint(null);
    this.hud.showGame(false);
    this.hud.clearFx();
    this.fx.clearAll();
    this.word.clear();
    this.kb.setSpaceLabel('');
  }

  private weakNow() {
    return Object.entries(this.misses).filter(([k, n]) => n >= 2 && /^[A-Z]$/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
  }

  /** Wire the result screen buttons: enter = main action, again, back, drill. */
  private finishScreen(view: ResultView, weak: string[], onEnter: () => void, failed = false) {
    this.resultAct = (act) => {
      if (act === 'drill') { if (weak.length) this.startDrill(weak); }
      else if (act === 'enter') onEnter();
      else if (act === 'again') this.again();
      else this.back();
    };
    this.hud.showResults(view, (a) => this.resultAct(a), failed);
  }

  private showResults(endedAt: number) {
    const L = this.level;
    const ms = endedAt - this.startedAt;
    const { wpm, acc } = this.rates(ms);
    const weak = this.weakNow();
    let stars: number | null = null;
    let title = 'CLEARED';
    let enter = 'PLAY AGAIN';
    let onEnter = this.again;
    let isBest = false;
    let best = this.score;
    let note = '';
    const lines: string[] = [];

    if (L.mode === 'level') {
      stars = 1;
      if (acc >= 90 && wpm >= L.star2) stars = 2;
      if (acc >= 96 && wpm >= L.star3) stars = 3;
      const prev = this.progress.best[L.id];
      isBest = !prev || this.score > prev.score;
      best = Math.max(this.score, prev?.score ?? 0);
      this.progress.best[L.id] = {
        stars: Math.max(stars, prev?.stars ?? 0), wpm: Math.max(wpm, prev?.wpm ?? 0), acc: Math.max(acc, prev?.acc ?? 0), score: best,
      };
      this.progress.unlocked = Math.min(LEVELS.length, Math.max(this.progress.unlocked, this.selected + 2));
      write(STORE, this.progress);
      lines.push(`TARGETS ★★ ${L.star2} WPM · ★★★ ${L.star3} WPM`);
      if (this.selected + 1 < LEVELS.length) { enter = 'NEXT LEVEL'; onEnter = () => this.nextLevel(); }
      note = stars < 3 ? `CLEAN HANDS. ${stars < 2 ? L.star2 : L.star3} WPM FOR THE NEXT STAR.` : 'FLAWLESS RHYTHM. TRY THE NEXT ONE.';
    } else if (L.mode === 'challenge') {
      const left = Math.max(0, L.seconds! - ms / 1000);
      stars = challengeStars({ seconds: L.seconds! }, left);
      title = 'PASSED';
      const prev = this.store.challenges[L.key];
      isBest = !prev || left > prev.left;
      this.store.challenges[L.key] = { stars: Math.max(stars, prev?.stars ?? 0), left: Math.max(left, prev?.left ?? 0), wpm: Math.max(wpm, prev?.wpm ?? 0) };
      lines.push(`${left.toFixed(1)}S LEFT OF ${L.seconds}S`, `★★ ${(L.seconds! * 0.12).toFixed(1)}S LEFT · ★★★ ${(L.seconds! * 0.25).toFixed(1)}S LEFT`);
      const n = CHALLENGES.findIndex((c) => c.id === L.key) + 1;
      if (n < CHALLENGES.length) { enter = 'NEXT CHALLENGE'; onEnter = () => this.startChallenge(CHALLENGES[n].id); }
      note = stars < 3 ? 'PASSED. FINISH WITH MORE TIME LEFT FOR ANOTHER STAR.' : 'WITH TIME TO SPARE. TAKE THE NEXT ONE.';
    } else if (L.mode === 'endless') {
      title = 'RUN OVER';
      const prev = this.store.endless[L.key];
      isBest = !prev || this.score > prev.score;
      best = Math.max(this.score, prev?.score ?? 0);
      this.store.endless[L.key] = {
        score: best, words: Math.max(this.broken, prev?.words ?? 0),
        wpm: this.correct >= 25 ? Math.max(wpm, prev?.wpm ?? 0) : prev?.wpm ?? 0, combo: Math.max(this.maxCombo, prev?.combo ?? 0),
      };
      lines.push(`${this.broken} WORDS IN ${panels.duration(ms)}`);
      note = 'STILL STANDING. GO AGAIN WHENEVER YOU LIKE.';
    } else if (L.mode === 'daily') {
      title = 'DAILY DONE';
      const d = this.store.daily;
      const prev = d.best[L.key];
      isBest = !prev || this.score > prev.score;
      best = Math.max(this.score, prev?.score ?? 0);
      if (L.key === dateKey() && d.last !== L.key) {
        d.streak = d.last === yesterdayKey() ? d.streak + 1 : 1;
        d.last = L.key;
      }
      d.best[L.key] = { score: best, wpm: Math.max(wpm, prev?.wpm ?? 0), acc: Math.max(acc, prev?.acc ?? 0) };
      lines.push(`STREAK ${liveStreak(d)} DAY${liveStreak(d) === 1 ? '' : 'S'}`);
      note = 'A NEW RUN IS READY TOMORROW.';
    } else if (L.mode === 'drill') {
      title = 'DRILLED';
      note = 'GOOD WORK. YOUR KEY MAP IS IN THE PROFILE.';
    } else {
      title = 'TEXT BROKEN';
      note = 'EVERY WORD DOWN.';
    }

    // fastest complete run becomes the ghost to race
    let ghostNote = '';
    if (this.ghostable() && this.broken === this.words.length) {
      const old = this.store.ghosts[L.key];
      const mine = this.splits[this.splits.length - 1];
      const same = old?.length === this.splits.length;
      if (!same || mine < old[old.length - 1]) {
        if (same) ghostNote = `BEAT YOUR GHOST BY ${((old[old.length - 1] - mine) / 1000).toFixed(1)}S`;
        this.store.ghosts[L.key] = this.splits.map(Math.round);
      } else ghostNote = `GHOST WAS ${((mine - old[old.length - 1]) / 1000).toFixed(1)}S FASTER`;
    }
    if (ghostNote) lines.push(ghostNote);
    lines.unshift(
      `SCORE ${pad(this.score)}${isBest ? ' <em>NEW BEST</em>' : L.mode === 'challenge' || L.mode === 'drill' || L.mode === 'custom' ? '' : ` · BEST ${pad(best)}`}`,
      `MAX COMBO x${this.maxCombo}`,
    );
    if (weak.length) note = `WEAK KEYS: ${weak.join(' ')}. DRILL THEM.`;
    else if (acc < 90) note = 'TOO MANY SLIPS. ACCURACY FIRST.';

    this.commitRun(true, endedAt);
    this.state = 'results';
    this.toResultScreen();
    const keys = [{ key: 'ENTER', label: enter, act: 'enter' }];
    if (enter !== 'PLAY AGAIN') keys.push({ key: 'SPACE', label: 'RETRY', act: 'again' });
    if (weak.length) keys.push({ key: 'TAB', label: `DRILL ${weak.join(' ')}`, act: 'drill' });
    keys.push({ key: 'BACKSPACE', label: 'BACK', act: 'back' });
    this.finishScreen({
      code: L.code, name: L.name, title, stars, tip: note, lines, keys,
      big: [{ value: String(wpm), label: 'WORDS PER MINUTE' }, { value: String(acc), unit: '%', label: 'ACCURACY' }],
    }, weak, onEnter);
  }

  // ---------------- timed words ----------------

  private wordSank() {
    const w = this.words[this.wi];
    this.lives--;
    this.errors++;
    this.misses[w[this.ci]] = (this.misses[w[this.ci]] ?? 0) + 1;
    this.hud.setLives(this.lives);
    this.kb.hint(null);
    this.shatterWord(6);
    this.stage.shake(0.7);
    this.stage.punch(0, -0.5, 0);
    this.sfx.slam(true);
    this.sfx.miss();
    this.hud.callout(this.lives > 0 ? 'TOO SLOW' : 'BURIED', { size: 3.6, y: 32 });
    this.combo = 0;
    this.hud.setCombo(0);
    this.stage.setDarkness(0);
    this.queued = [];
    if (this.lives <= 0) this.runFailed('BURIED', 'THE WORDS SANK BEFORE YOU BROKE THEM. TYPE THE START OF EACH WORD FASTER.');
    else this.advance();
  }

  private timeUp() {
    this.shatterWord(6);
    this.stage.shake(0.7);
    this.sfx.slam(true);
    this.hud.callout('TIME UP', { size: 3.6, y: 32 });
    const left = this.words.length - this.broken;
    this.runFailed('TIME UP', `${left} WORD${left === 1 ? '' : 'S'} SHORT. KEEP YOUR EYES ON THE NEXT WORD, NOT THE CLOCK.`);
  }

  private runFailed(title: string, tip: string) {
    this.state = 'clearing';
    this.commitRun(false);
    this.kb.hint(null);
    this.hud.setTimer(null);
    this.hud.setQueue('', '');
    const { acc } = this.rates(1);
    setTimeout(() => {
      this.state = 'failed';
      this.toResultScreen();
      const weak = this.weakNow();
      const keys = [{ key: 'ENTER', label: 'TRY AGAIN', act: 'enter' }];
      if (weak.length) keys.push({ key: 'TAB', label: `DRILL ${weak.join(' ')}`, act: 'drill' });
      keys.push({ key: 'BACKSPACE', label: 'BACK', act: 'back' });
      this.finishScreen({
        code: this.level.code, name: this.level.name, title, stars: null, tip, keys,
        lines: [`SCORE ${pad(this.score)}`, `MAX COMBO x${this.maxCombo}`],
        big: [{ value: String(this.broken), unit: `/${this.words.length}`, label: 'WORDS BROKEN' }, { value: String(acc), unit: '%', label: 'ACCURACY' }],
      }, weak, () => this.again(), true);
    }, 1400);
  }

  /** Clock, live speed and ghost marker. */
  private updateRun() {
    const L = this.level;
    const ms = this.elapsed();
    const info: string[] = [];
    if (this.correct >= 5) info.push(`${this.rates(ms).wpm} WPM`);
    if (L.endless) info.push(`${this.broken} WORDS`);
    if (L.maxErrors !== undefined) info.push(`MISTAKES ${this.errors}/${L.maxErrors}`);
    this.hud.setLive(info.join(' · '));

    const g = this.ghost();
    if (g && this.startedAt) {
      const n = g.findIndex((t) => t > ms);
      if (n < 0) this.hud.setGhost(1);
      else {
        const from = n ? g[n - 1] : 0;
        this.hud.setGhost((n + (ms - from) / Math.max(1, g[n] - from)) / g.length);
      }
    }

    if (L.seconds) {
      const left = Math.max(0, L.seconds - ms / 1000);
      const danger = left <= 10;
      this.hud.setClock(panels.clock(left), danger);
      this.hud.setTimer(left / L.seconds);
      const sec = Math.ceil(left);
      if (danger && this.startedAt && sec !== this.lastTick && left > 0) { this.lastTick = sec; this.sfx.tick(); }
      // a last word already on its way still counts
      if (left <= 0 && !(this.pendingComplete && this.wi === this.words.length - 1)) this.timeUp();
    }
  }

  update(dt: number) {
    if (this.state === 'play') this.updateRun();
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
  }
}
