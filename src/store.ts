// Everything the game remembers between visits. All of it lives in localStorage.

export type SoundPack = 'quake' | 'clicky' | 'thocky' | 'laptop' | 'typewriter' | 'soft' | 'arcade';

export interface Settings {
  volume: number; // 0..100
  pack: SoundPack;
  shake: boolean;
  flash: boolean;
  effects: 'full' | 'light';
  hint: 'auto' | 'on' | 'off';
  ghost: boolean;
  quality: 'high' | 'low';
}

export interface RunLog { d: number; wpm: number; acc: number; m: string }

export interface Profile {
  name: string;
  avatar: number;
  created: number;
  words: number;
  keys: number;
  errors: number;
  timeMs: number;
  runs: number;
  bestWpm: number;
  bestCombo: number;
  history: RunLog[];
  keyStats: Record<string, [hits: number, misses: number]>;
  badges: Record<string, number>; // id -> unlocked at
  seenHelp: boolean;
}

export interface ChallengeBest { stars: number; left: number; wpm: number }
export interface EndlessBest { score: number; words: number; wpm: number; combo: number }
export interface DailyState { last: string; streak: number; best: Record<string, { score: number; wpm: number; acc: number }> }

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

function read<T extends object>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    if (v && typeof v === 'object') return { ...fallback, ...v };
  } catch { /* corrupted or blocked storage: start fresh */ }
  return fallback;
}

export function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

const K = {
  settings: 'tq-settings', profile: 'tq-profile', challenges: 'tq-challenges',
  endless: 'tq-endless', daily: 'tq-daily', ghosts: 'tq-ghosts', custom: 'tq-custom', endlessPack: 'tq-endless-pack',
};

const HISTORY_MAX = 200;

export class Store {
  settings = read<Settings>(K.settings, {
    volume: 75, pack: 'quake', shake: true, flash: !REDUCED, effects: 'full', hint: 'auto', ghost: true, quality: 'high',
  });
  profile = read<Profile>(K.profile, {
    name: 'PLAYER', avatar: 0, created: Date.now(), words: 0, keys: 0, errors: 0, timeMs: 0, runs: 0,
    bestWpm: 0, bestCombo: 0, history: [], keyStats: {}, badges: {}, seenHelp: false,
  });
  challenges = read<Record<string, ChallengeBest>>(K.challenges, {});
  endless = read<Record<string, EndlessBest>>(K.endless, {});
  daily = read<DailyState>(K.daily, { last: '', streak: 0, best: {} });
  /** run key -> ms at which each word of the fastest run was finished */
  ghosts = read<Record<string, number[]>>(K.ghosts, {});
  custom = read<{ text: string }>(K.custom, { text: '' });
  endlessPack = read<{ id: string }>(K.endlessPack, { id: 'classic' });

  save() {
    if (this.profile.history.length > HISTORY_MAX) this.profile.history = this.profile.history.slice(-HISTORY_MAX);
    write(K.settings, this.settings);
    write(K.profile, this.profile);
    write(K.challenges, this.challenges);
    write(K.endless, this.endless);
    write(K.daily, this.daily);
    write(K.ghosts, this.ghosts);
    write(K.custom, this.custom);
    write(K.endlessPack, this.endlessPack);
  }
}

export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function yesterdayKey(): string {
  const d = new Date();
  return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
}

/** The streak still counts if the last daily was today or yesterday. */
export function liveStreak(d: DailyState): number {
  return d.last === dateKey() || d.last === yesterdayKey() ? d.streak : 0;
}

/** Keys this player misses most (needs some data per key). */
export function weakestKeys(p: Profile, n = 5): string[] {
  return Object.entries(p.keyStats)
    .filter(([k, [h, m]]) => /^[A-Z]$/.test(k) && h + m >= 8 && m >= 2 && m / (h + m) >= 0.03)
    .sort((a, b) => b[1][1] / (b[1][0] + b[1][1]) - a[1][1] / (a[1][0] + a[1][1]))
    .slice(0, n)
    .map(([k]) => k);
}
