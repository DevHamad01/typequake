import type { Progress } from './hud';
import { liveStreak, type Store } from './store';

export interface BadgeCtx { store: Store; progress: Progress; endlessWords: number; run: { wpm: number; acc: number; chars: number; finished: boolean } }
export interface Badge { id: string; name: string; note: string; test: (c: BadgeCtx) => boolean }

const stars = (p: Progress) => Object.values(p.best).reduce((s, b) => s + b.stars, 0);
const done = (p: Progress, chapter: number) => Boolean(p.best[(chapter + 1) * 10]);

export const BADGES: Badge[] = [
  { id: 'first', name: 'FIRST CRACK', note: 'Finish any run', test: (c) => c.run.finished },
  { id: 'wpm40', name: 'WARMED UP', note: 'Reach 40 WPM', test: (c) => c.store.profile.bestWpm >= 40 },
  { id: 'wpm60', name: 'FAST HANDS', note: 'Reach 60 WPM', test: (c) => c.store.profile.bestWpm >= 60 },
  { id: 'wpm80', name: 'AFTERBURNER', note: 'Reach 80 WPM', test: (c) => c.store.profile.bestWpm >= 80 },
  { id: 'wpm100', name: 'THREE DIGITS', note: 'Reach 100 WPM', test: (c) => c.store.profile.bestWpm >= 100 },
  { id: 'clean', name: 'NOT A SCRATCH', note: '100% accuracy over 80+ keys', test: (c) => c.run.finished && c.run.acc === 100 && c.run.chars >= 80 },
  { id: 'combo50', name: 'CHAIN REACTION', note: 'Combo of 50', test: (c) => c.store.profile.bestCombo >= 50 },
  { id: 'combo100', name: 'UNBROKEN', note: 'Combo of 100', test: (c) => c.store.profile.bestCombo >= 100 },
  { id: 'words500', name: 'DEMOLITION CREW', note: 'Break 500 words', test: (c) => c.store.profile.words >= 500 },
  { id: 'words5000', name: 'CITY FLATTENER', note: 'Break 5000 words', test: (c) => c.store.profile.words >= 5000 },
  { id: 'boss1', name: 'BOSS DOWN', note: 'Beat the chapter 1 boss', test: (c) => done(c.progress, 0) },
  { id: 'core', name: 'THROUGH THE CORE', note: 'Beat level 60', test: (c) => done(c.progress, 5) },
  { id: 'stars60', name: 'STARGAZER', note: 'Collect 60 level stars', test: (c) => stars(c.progress) >= 60 },
  { id: 'stars180', name: 'FULL SKY', note: 'Collect all 180 level stars', test: (c) => stars(c.progress) >= 180 },
  { id: 'chal10', name: 'CONTENDER', note: 'Pass 10 challenges', test: (c) => Object.keys(c.store.challenges).length >= 10 },
  { id: 'chal20', name: 'UNDISPUTED', note: 'Pass all 20 challenges', test: (c) => Object.keys(c.store.challenges).length >= 20 },
  { id: 'endless100', name: 'NO BRAKES', note: '100 words in one endless run', test: (c) => c.endlessWords >= 100 },
  { id: 'streak3', name: 'DAILY HABIT', note: '3-day daily streak', test: (c) => liveStreak(c.store.daily) >= 3 },
];

/** Unlock anything newly earned and return it. */
export function checkBadges(ctx: BadgeCtx): Badge[] {
  const got = BADGES.filter((b) => !ctx.store.profile.badges[b.id] && b.test(ctx));
  for (const b of got) ctx.store.profile.badges[b.id] = Date.now();
  return got;
}
