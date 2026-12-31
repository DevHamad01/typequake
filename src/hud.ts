import { CHAPTERS, LEVELS, TAGLINE, type LevelDef } from './config';

export interface Progress {
  unlocked: number;
  best: Record<number, { stars: number; wpm: number; acc: number; score: number }>;
}

/** Everything the end-of-run screen shows. `lines` may hold trusted HTML. */
export interface ResultView {
  code: string;
  name: string;
  title: string;
  big: { value: string; unit?: string; label: string }[]; // two columns
  stars: number | null;
  tip: string;
  lines: string[];
  keys: { key: string; label: string; act: string }[];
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
  private pauseBtn: HTMLButtonElement;
  private clockEl!: HTMLElement;
  private ghostEl!: HTMLElement;
  private liveMain!: HTMLElement;
  private liveGhost!: HTMLElement;
  private toasts: HTMLElement;
  private onAct: ((act: string) => void) | null = null;
  private shownScore = 0;
  private targetScore = 0;
  private lastSide = 1;

  onSound: () => boolean = () => false;
  onPause: () => void = () => undefined;
  onBack: () => void = () => undefined;
  onInput: (name: string, value: string) => void = () => undefined;

  constructor(root: HTMLElement) {
    this.el = root;
    root.innerHTML = '';
    this.game = h(`
      <div class="hud-game">
        <div class="tl">
          <div class="lvl-row"><span class="lvl-num">01</span><span class="lvl-meta"><span class="lvl-name">IMPACT</span><span class="tier"></span></span></div>
          <div class="lvl-prog"><span class="prog-lbl">LEVEL</span><span class="segs-wrap"><span class="segs"></span><i class="ghost"></i></span></div>
          <div class="live"><span class="live-main"></span><span class="live-ghost"></span></div>
        </div>
        <div class="tc"><div class="q2"></div><div class="q1"></div><div class="clock"></div><div class="timer"><i></i></div></div>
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
    this.clockEl = this.game.querySelector('.clock')!;
    this.ghostEl = this.game.querySelector('.ghost')!;
    this.liveMain = this.game.querySelector('.live-main')!;
    this.liveGhost = this.game.querySelector('.live-ghost')!;
    this.pauseBtn = h(`<button class="pause-btn" aria-label="Pause"><svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button>`) as HTMLButtonElement;
    root.appendChild(this.pauseBtn);
    this.pauseBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.onPause(); });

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
    this.toasts = h(`<div class="toasts" role="status"></div>`);
    root.appendChild(this.toasts);

    this.screen.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b || !this.onAct) return;
      this.mark(b);
      this.onAct(b.dataset.act!);
    });
    this.screen.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.input) this.onInput(t.dataset.input, t.value);
    });
  }

  // ---------- panels ----------

  /** Show a menu-style screen. The highlighted button survives a re-render of the same panel. */
  showPanel(cls: string, html: string, onAct: (act: string) => void) {
    const same = this.screen.classList.contains(cls);
    const keep = same ? this.screen.querySelector<HTMLElement>('.sel')?.dataset.act : undefined;
    const scroll = same ? this.screen.querySelector('.scroll')?.scrollTop ?? 0 : 0;
    this.screen.className = `screen select-screen panel ${cls}`;
    this.screen.innerHTML = html;
    this.onAct = onAct;
    const all = this.acts();
    const first = all.find((b) => b.dataset.act === keep) ?? all.find((b) => b.classList.contains('card')) ?? all.find((b) => b.dataset.act !== 'back');
    if (first) this.mark(first);
    const sc = this.screen.querySelector('.scroll');
    if (sc) sc.scrollTop = scroll;
  }

  private acts() { return [...this.screen.querySelectorAll<HTMLElement>('[data-act]')]; }

  private mark(b: HTMLElement) {
    this.screen.querySelectorAll('.sel').forEach((e) => e.classList.remove('sel'));
    b.classList.add('sel');
  }

  /** Arrow keys move to the nearest button in that direction. */
  nav(dir: string): boolean {
    const all = this.acts();
    const cur = this.screen.querySelector<HTMLElement>('[data-act].sel') ?? all[0];
    if (!cur) return false;
    let next: HTMLElement | undefined;
    if (dir === 'TAB') next = all[(all.indexOf(cur) + 1) % all.length];
    else {
      const a = cur.getBoundingClientRect();
      const horiz = dir === 'LEFT' || dir === 'RIGHT';
      const sign = dir === 'RIGHT' || dir === 'DOWN' ? 1 : -1;
      let best = Infinity;
      for (const b of all) {
        if (b === cur) continue;
        const q = b.getBoundingClientRect();
        const dx = q.x + q.width / 2 - (a.x + a.width / 2);
        const dy = q.y + q.height / 2 - (a.y + a.height / 2);
        const main = (horiz ? dx : dy) * sign;
        const gap = horiz ? Math.max(0, q.top - a.bottom, a.top - q.bottom) : Math.max(0, q.left - a.right, a.left - q.right);
        if (main < 4 || (horiz && gap > 0)) continue;
        const cost = main + gap * 3 + Math.abs(horiz ? dy : dx) * 0.3;
        if (cost < best) { best = cost; next = b; }
      }
    }
    if (!next) return false;
    this.mark(next);
    next.scrollIntoView({ block: 'nearest' });
    return true;
  }

  activate() {
    const b = this.screen.querySelector<HTMLElement>('[data-act].sel');
    if (b && this.onAct) this.onAct(b.dataset.act!);
  }

  setText(sel: string, text: string) {
    const e = this.screen.querySelector(sel);
    if (e) e.textContent = text;
  }

  toast(title: string, note: string) {
    const e = h(`<div class="toast"><b>${title}</b><span>${note}</span></div>`);
    this.toasts.appendChild(e);
    setTimeout(() => e.remove(), 4200);
  }

  setMuted(m: boolean) {
    this.sound.innerHTML = m ? SPEAKER_OFF : SPEAKER_ON;
  }

  setInk(dark: number) {
    this.el.style.setProperty('--ink-mix', String(Math.round(Math.min(1, Math.max(0, (dark - 0.35) / 0.3)) * 100)) + '%');
  }

  showGame(v: boolean) {
    this.game.style.display = v ? '' : 'none';
    this.pauseBtn.style.display = v ? '' : 'none';
  }

  setLevel(def: LevelDef) {
    this.lvlNum.textContent = def.code;
    this.lvlName.textContent = def.name;
    this.tierBars.innerHTML = '<i></i>'.repeat(def.lives);
    this.tierBars.style.visibility = def.pressure > 0 ? '' : 'hidden';
    this.setLives(def.lives);
    this.progress.innerHTML = '<i></i>'.repeat(12);
    this.setTimer(def.pressure > 0 || def.seconds ? 1 : null);
    this.setClock(null);
    this.setGhost(null);
    this.setLive('');
    this.game.querySelector('.prog-lbl')!.textContent = def.mode === 'level' ? 'LEVEL' : 'WORDS';
    this.game.querySelector<HTMLElement>('.lvl-prog')!.style.display = def.endless ? 'none' : '';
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

  /** Big countdown for challenges, or null to hide. */
  setClock(text: string | null, danger = false) {
    this.clockEl.style.display = text === null ? 'none' : '';
    if (text !== null && this.clockEl.textContent !== text) this.clockEl.textContent = text;
    this.clockEl.classList.toggle('danger', danger);
  }

  /** Ghost marker position (0..1) on the progress bar, or null to hide. */
  setGhost(f: number | null) {
    this.ghostEl.style.display = f === null ? 'none' : '';
    if (f !== null) this.ghostEl.style.left = `${Math.min(1, f) * 100}%`;
    else this.liveGhost.textContent = '';
  }

  /** Seconds ahead (positive) or behind (negative) of the ghost. */
  setGhostDelta(sec: number) {
    this.liveGhost.textContent = `${sec >= 0 ? 'AHEAD' : 'BEHIND'} ${Math.abs(sec).toFixed(1)}S`;
    this.liveGhost.classList.toggle('behind', sec < 0);
  }

  setLive(text: string) {
    if (this.liveMain.textContent !== text) this.liveMain.textContent = text;
  }

  setProgress(done: number, total: number) {
    const on = Math.round((done / Math.max(1, total)) * 12);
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
    this.onAct = null;
    this.screen.className = 'screen';
    this.screen.innerHTML = '';
  }

  showTitle(touch: boolean) {
    this.onAct = null;
    this.screen.className = 'screen title-screen';
    this.screen.innerHTML = `
      <div class="title-top"><span class="tag">${TAGLINE}</span><span class="title-cta"><span class="blink">${touch ? 'TAP TO START' : 'PRESS ANY KEY TO START'}</span></span></div>`;
  }

  showSelect(progress: Progress, selected: number, onPick: (i: number, tab: boolean) => void) {
    this.onAct = null;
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
      <div class="sel-head"><button class="back" data-back>← MENU</button><span class="sel-stars">${STAR}<span>${totalStars} / ${LEVELS.length * 3}</span></span><span>LEVELS</span></div>
      <div class="tabs">${tabs}</div>
      <div class="cards">${cards}</div>
      <div class="sel-foot"><span><b>ARROWS</b> CHOOSE</span><span><b>PG UP / PG DN</b> CHAPTER</span><span><b>ENTER</b> PLAY</span><span><b>ESC</b> MENU</span></div>`;
    this.screen.querySelector('[data-back]')!.addEventListener('click', () => this.onBack());
    this.screen.querySelectorAll<HTMLButtonElement>('.card, .tab').forEach((c) =>
      c.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        onPick(Number(c.dataset.i), c.classList.contains('tab'));
      }),
    );
  }

  showResults(v: ResultView, onAct: (act: string) => void, failed = false) {
    this.screen.className = 'screen results-screen' + (failed ? ' failed' : '');
    const stars = v.stars === null ? '' : `<div class="res-stars">${[0, 1, 2].map((s) => `<b class="${v.stars! > s ? 'on' : ''}" style="animation-delay:${0.35 + s * 0.18}s">${STAR}</b>`).join('')}</div>`;
    const cols = v.big.map((b, i) => `
        <div class="res-col">
          <div class="res-title">${i === 0 ? v.title : '&nbsp;'}</div>
          <div class="res-big">${b.value}${b.unit ? `<small>${b.unit}</small>` : ''}</div>
          <div class="res-lbl">${b.label}</div>
        </div>`).join('');
    this.screen.innerHTML = `
      <div class="res-head"><span><b>${v.code}</b> ${v.name}</span></div>
      <div class="res-body">${cols}
        <div class="res-col right">
          ${stars}
          <div class="res-tip">${v.tip}</div>
          ${v.lines.map((l) => `<div class="res-score">${l}</div>`).join('')}
          <div class="res-keys">${v.keys.map((k) => `<button data-act="${k.act}"><b>${k.key}</b><span>${k.label}</span></button>`).join('')}</div>
        </div>
      </div>`;
    this.onAct = onAct;
  }

  showPause(endless: boolean, onAct: (act: string) => void) {
    this.screen.className = 'screen pause-screen';
    this.screen.innerHTML = `<div class="pause-box"><div class="res-title">PAUSED</div><div class="res-keys">
      <button data-act="resume"><b>ESC</b><span>RESUME</span></button>
      ${endless ? '<button data-act="end"><b>ENTER</b><span>END RUN AND SEE RESULTS</span></button>' : '<button data-act="restart"><b>ENTER</b><span>RESTART</span></button>'}
      <button data-act="quit"><b>BACKSPACE</b><span>QUIT TO MENU</span></button></div></div>`;
    this.onAct = onAct;
  }
}
