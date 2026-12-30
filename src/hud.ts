import { CHAPTERS, GAME_NAME, LEVELS, TAGLINE, type LevelDef } from './config';

export interface Progress {
  unlocked: number;
  best: Record<number, { stars: number; wpm: number; acc: number; score: number }>;
}

export interface ResultData {
  level: LevelDef;
  wpm: number;
  acc: number;
  stars: number;
  score: number;
  tip: string;
  weak: string[];
  best: boolean;
  hasNext: boolean;
  maxCombo: number;
  bestScore: number;
}

export interface FailData {
  level: LevelDef;
  reached: number;
  total: number;
  score: number;
  acc: number;
}

const KIND_TAG: Record<string, string> = { boss: 'BOSS', sentence: 'SENTENCE', normal: '' };

const pad = (n: number, l = 5) => String(Math.max(0, Math.floor(n))).padStart(l, '0');
const h = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};

const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z"/></svg>';
const SPEAKER_ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const FS_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
const FS_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
const SPEAKER_OFF = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export class HUD {
  el: HTMLElement;
  private game: HTMLElement;
  private lvlNum: HTMLElement;
  private lvlName: HTMLElement;
  private tierBars: HTMLElement;
  private progress: HTMLElement;
  private q1: HTMLElement;
  private q2: HTMLElement;
  private combo: HTMLElement;
  private score: HTMLElement;
  private sound: HTMLButtonElement;
  private fxLayer: HTMLElement;
  private flashEl: HTMLElement;
  private screen: HTMLElement;
  private timer!: HTMLElement;
  private timerBar!: HTMLElement;
  private fsBtn: HTMLButtonElement;
  private shownScore = 0;
  private targetScore = 0;
  private lastSide = 1;

  onSound: () => boolean = () => false;

  constructor(root: HTMLElement) {
    this.el = root;
    root.innerHTML = '';
    this.game = h(`
      <div class="hud-game">
        <div class="tl">
          <div class="lvl-row"><span class="lvl-num">01</span><span class="lvl-meta"><span class="lvl-name">IMPACT</span><span class="tier"></span></span></div>
          <div class="lvl-prog"><span>LEVEL</span><span class="segs"></span></div>
        </div>
        <div class="tc"><div class="q2"></div><div class="q1"></div><div class="timer"><i></i></div></div>
        <div class="tr"><div class="score-row"><span class="combo">x0</span><span class="score">00000</span></div></div>
      </div>`);
    root.appendChild(this.game);
    this.lvlNum = this.game.querySelector('.lvl-num')!;
    this.lvlName = this.game.querySelector('.lvl-name')!;
    this.tierBars = this.game.querySelector('.tier')!;
    this.progress = this.game.querySelector('.segs')!;
    this.q1 = this.game.querySelector('.q1')!;
    this.q2 = this.game.querySelector('.q2')!;
    this.combo = this.game.querySelector('.combo')!;
    this.score = this.game.querySelector('.score')!;
    this.timer = this.game.querySelector('.timer')!;
    this.timerBar = this.timer.querySelector('i')!;

    this.sound = h(`<button class="sound" aria-label="Toggle sound"></button>`) as HTMLButtonElement;
    root.appendChild(this.sound);
    this.sound.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.setMuted(this.onSound());
    });

    this.fsBtn = h(`<button class="fs" aria-label="Toggle fullscreen">${FS_ON}</button>`) as HTMLButtonElement;
    root.appendChild(this.fsBtn);
    this.fsBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.().catch(() => undefined);
    });
    document.addEventListener('fullscreenchange', () => {
      this.fsBtn.innerHTML = document.fullscreenElement ? FS_OFF : FS_ON;
    });

    this.fxLayer = h(`<div class="fx-layer"></div>`);
    root.appendChild(this.fxLayer);
    this.flashEl = h(`<div class="flash"></div>`);
    root.appendChild(this.flashEl);
    this.screen = h(`<div class="screen"></div>`);
    root.appendChild(this.screen);
  }

  setMuted(m: boolean) {
    this.sound.innerHTML = m ? SPEAKER_OFF : SPEAKER_ON;
  }

  setInk(dark: number) {
    this.el.style.setProperty('--ink-mix', String(Math.round(Math.min(1, Math.max(0, (dark - 0.35) / 0.3)) * 100)) + '%');
  }

  showGame(v: boolean) {
    this.game.style.display = v ? '' : 'none';
  }

  setLevel(def: LevelDef) {
    this.lvlNum.textContent = String(def.id).padStart(2, '0');
    this.lvlName.textContent = def.name;
    this.tierBars.innerHTML = '<i></i>'.repeat(def.lives);
    this.tierBars.style.visibility = def.pressure > 0 ? '' : 'hidden';
    this.setLives(def.lives);
    this.progress.innerHTML = '<i></i>'.repeat(12);
    this.setTimer(def.pressure > 0 ? 1 : null);
  }

  setLives(n: number) {
    [...this.tierBars.children].forEach((b, i) => {
      const was = b.classList.contains('on');
      b.classList.toggle('on', i < n);
      if (was && i >= n) {
        b.classList.remove('lost');
        void (b as HTMLElement).offsetWidth;
        b.classList.add('lost');
      }
    });
  }

  /** Remaining time fraction for the current word, or null to hide. */
  setTimer(frac: number | null) {
    if (frac === null) { this.timer.style.display = 'none'; return; }
    this.timer.style.display = '';
    this.timerBar.style.transform = `scaleX(${Math.max(0, Math.min(1, frac))})`;
    this.timer.classList.toggle('danger', frac < 0.3);
  }

  setProgress(done: number, total: number) {
    const on = Math.round((done / total) * 12);
    [...this.progress.children].forEach((s, i) => s.classList.toggle('on', i < on));
  }

  setQueue(next: string, after: string) {
    this.q1.textContent = next;
    this.q2.textContent = after;
    for (const e of [this.q1, this.q2]) {
      e.classList.remove('slide');
      void e.offsetWidth;
      e.classList.add('slide');
    }
  }

  setScore(n: number, instant = false) {
    this.targetScore = n;
    if (instant) this.shownScore = n;
  }

  setCombo(n: number) {
    this.combo.textContent = 'x' + n;
    this.combo.classList.remove('bump');
    void this.combo.offsetWidth;
    if (n > 0) this.combo.classList.add('bump');
  }

  update(dt: number) {
    if (this.shownScore !== this.targetScore) {
      const diff = this.targetScore - this.shownScore;
      this.shownScore += Math.sign(diff) * Math.max(1, Math.abs(diff) * Math.min(1, dt * 12));
      if (Math.abs(this.targetScore - this.shownScore) < 1) this.shownScore = this.targetScore;
    }
    this.score.textContent = pad(this.shownScore);
  }

  /** Floating "+123" near a screen position (percent coords). */
  popup(text: string, x: number, y: number, big = false) {
    const e = h(`<div class="popup${big ? ' big' : ''}">${text}</div>`);
    e.style.left = x + '%';
    e.style.top = y + '%';
    this.fxLayer.appendChild(e);
    setTimeout(() => e.remove(), 1100);
  }

  /** Tilted comic callout beside the word. */
  callout(text: string, opts: { side?: number; size?: number; y?: number } = {}) {
    const side = opts.side ?? (this.lastSide = -this.lastSide);
    const e = h(`<div class="callout">${text}</div>`);
    const x = side > 0 ? 78 + Math.random() * 8 : 9 + Math.random() * 8;
    e.style.left = x + '%';
    e.style.top = (opts.y ?? 36 + Math.random() * 14) + '%';
    e.style.setProperty('--rot', (side > 0 ? -1 : 1) * (6 + Math.random() * 8) + 'deg');
    e.style.fontSize = `calc(${opts.size ?? 3.4} * var(--u))`;
    this.fxLayer.appendChild(e);
    setTimeout(() => e.remove(), 1000);
  }

  /** Giant combo number sticker behind the action. */
  bigNumber(n: number) {
    const e = h(`<div class="bignum"><span>${n}</span></div>`);
    this.fxLayer.prepend(e);
    setTimeout(() => e.remove(), 900);
  }

  banner(text: string) {
    const e = h(`<div class="banner">${text}</div>`);
    this.fxLayer.appendChild(e);
    setTimeout(() => e.remove(), 1500);
  }

  /** Full-screen two-tone flash. */
  flash(canvas: HTMLCanvasElement) {
    const seq = [1, 0, 1, 1, 0];
    let i = 0;
    const step = () => {
      const on = seq[i] === 1;
      canvas.classList.toggle('posterize', on);
      this.flashEl.classList.toggle('on', on);
      i++;
      if (i < seq.length) setTimeout(step, 55);
      else { canvas.classList.remove('posterize'); this.flashEl.classList.remove('on'); }
    };
    step();
  }

  clearFx() {
    this.fxLayer.innerHTML = '';
  }

  // ---------- screens ----------

  hideScreen() {
    this.screen.className = 'screen';
    this.screen.innerHTML = '';
  }

  showTitle(touch: boolean) {
    this.screen.className = 'screen title-screen';
    this.screen.innerHTML = `
      <div class="title-top"><span class="brand">${GAME_NAME}</span><span class="tag">${TAGLINE}</span></div>
      <div class="title-cta"><span class="blink">${touch ? 'TAP TO START' : 'PRESS ANY KEY TO START'}</span></div>`;
  }

  showSelect(progress: Progress, selected: number, onPick: (i: number, tab: boolean) => void) {
    this.screen.className = 'screen select-screen';
    const chapter = LEVELS[selected].chapter;
    const totalStars = Object.values(progress.best).reduce((s, b) => s + b.stars, 0);
    const tabs = CHAPTERS.map((name, c) => {
      const first = c * 10;
      const locked = first + 1 > progress.unlocked;
      const got = LEVELS.filter((l) => l.chapter === c).reduce((s, l) => s + (progress.best[l.id]?.stars ?? 0), 0);
      return `<button class="tab${c === chapter ? ' on' : ''}${locked ? ' locked' : ''}" data-i="${first}">
        <span class="t-num">${String(c + 1).padStart(2, '0')}</span><span class="t-name">${name}</span><span class="t-stars">${locked ? 'LOCKED' : `${got}/30`}</span></button>`;
    }).join('');
    const cards = LEVELS.filter((l) => l.chapter === chapter).map((l) => {
      const i = l.id - 1;
      const locked = i + 1 > progress.unlocked;
      const b = progress.best[l.id];
      const stars = [0, 1, 2].map((s) => `<b class="${b && b.stars > s ? 'on' : ''}">${STAR}</b>`).join('');
      const tags = [KIND_TAG[l.kind], l.pressure > 0 ? 'TIMED' : ''].filter(Boolean).map((t) => `<em>${t}</em>`).join('');
      return `<button class="card${locked ? ' locked' : ''}${i === selected ? ' sel' : ''}${l.kind === 'boss' ? ' boss' : ''}" data-i="${i}">
        <span class="c-top"><span class="c-num">${String(l.id).padStart(2, '0')}</span><span class="c-tags">${tags}</span></span>
        <span class="c-name">${l.name}</span>
        <span class="c-stars">${stars}</span>
        <span class="c-best">${locked ? 'LOCKED' : b ? `${b.wpm} WPM · ${b.acc}% · ${pad(b.score)}` : `TARGET ${l.star3} WPM`}</span>
      </button>`;
    }).join('');
    this.screen.innerHTML = `
      <div class="sel-head"><span class="brand-sm">${GAME_NAME}</span><span class="sel-stars">${STAR}<span>${totalStars} / ${LEVELS.length * 3}</span></span><span>LEVELS</span></div>
      <div class="tabs">${tabs}</div>
      <div class="cards">${cards}</div>
      <div class="sel-foot"><span><b>ARROWS</b> CHOOSE</span><span><b>PG UP / PG DN</b> CHAPTER</span><span><b>ENTER</b> PLAY</span><span><b>ESC</b> TITLE</span></div>`;
    this.screen.querySelectorAll<HTMLButtonElement>('.card, .tab').forEach((c) =>
      c.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        onPick(Number(c.dataset.i), c.classList.contains('tab'));
      }),
    );
  }

  showFailed(f: FailData, onRetry: () => void, onLevels: () => void) {
    this.screen.className = 'screen results-screen failed';
    this.screen.innerHTML = `
      <div class="res-head"><span><b>${String(f.level.id).padStart(2, '0')}</b> ${f.level.name}</span></div>
      <div class="res-body">
        <div class="res-col">
          <div class="res-title">BURIED</div>
          <div class="res-big">${f.reached}<small>/${f.total}</small></div>
          <div class="res-lbl">WORDS BROKEN</div>
        </div>
        <div class="res-col">
          <div class="res-title">&nbsp;</div>
          <div class="res-big">${f.acc}<small>%</small></div>
          <div class="res-lbl">ACCURACY</div>
        </div>
        <div class="res-col right">
          <div class="res-tip">THE WORDS SANK BEFORE YOU BROKE THEM. TYPE THE START OF EACH WORD FASTER.</div>
          <div class="res-score">SCORE ${pad(f.score)}</div>
          <div class="res-keys">
            <button data-a="retry"><b>ENTER</b><span>TRY AGAIN</span></button>
            <button data-a="levels"><b>BACKSPACE</b><span>LEVELS</span></button>
          </div>
        </div>
      </div>`;
    this.screen.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (b.dataset.a === 'levels') onLevels();
        else onRetry();
      }),
    );
  }

  showResults(r: ResultData, onNext: () => void, onLevels: () => void, onRetry: () => void) {
    this.screen.className = 'screen results-screen';
    const stars = [0, 1, 2].map((s) => `<b class="${r.stars > s ? 'on' : ''}" style="animation-delay:${0.35 + s * 0.18}s">${STAR}</b>`).join('');
    this.screen.innerHTML = `
      <div class="res-head"><span><b>${String(r.level.id).padStart(2, '0')}</b> ${r.level.name}</span></div>
      <div class="res-body">
        <div class="res-col">
          <div class="res-title">CLEARED</div>
          <div class="res-big">${r.wpm}</div>
          <div class="res-lbl">WORDS PER MINUTE</div>
        </div>
        <div class="res-col">
          <div class="res-title">&nbsp;</div>
          <div class="res-big">${r.acc}<small>%</small></div>
          <div class="res-lbl">ACCURACY</div>
        </div>
        <div class="res-col right">
          <div class="res-stars">${stars}</div>
          <div class="res-tip">${r.tip}</div>
          <div class="res-score">SCORE ${pad(r.score)}${r.best ? ' <em>NEW BEST</em>' : ` · BEST ${pad(r.bestScore)}`}</div>
          <div class="res-score">MAX COMBO x${r.maxCombo}</div>
          <div class="res-score">TARGETS ★★ ${r.level.star2} WPM · ★★★ ${r.level.star3} WPM</div>
          <div class="res-keys">
            ${r.hasNext ? '<button data-a="next"><b>ENTER</b><span>NEXT LEVEL</span></button>' : '<button data-a="retry"><b>ENTER</b><span>PLAY AGAIN</span></button>'}
            <button data-a="retry2"><b>SPACE</b><span>RETRY</span></button>
            <button data-a="levels"><b>BACKSPACE</b><span>LEVELS</span></button>
          </div>
        </div>
      </div>`;
    this.screen.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const a = b.dataset.a;
        if (a === 'next') onNext();
        else if (a === 'levels') onLevels();
        else onRetry();
      }),
    );
  }

  showPause() {
    this.screen.className = 'screen pause-screen';
    this.screen.innerHTML = `<div class="pause-box"><div class="res-title">PAUSED</div>
      <div class="sel-foot"><span><b>ESC</b> RESUME</span><span><b>BACKSPACE</b> LEVELS</span></div></div>`;
  }
}
