// Everything that is not one of the 60 levels: challenges, endless, daily, weak-key drill, custom text.
import { BANK, type LevelDef } from './levels';
import { dateKey } from './store';

export interface Challenge {
  id: string;
  name: string;
  words: number;
  seconds: number;
  min: number; // word length range
  max: number;
  maxErrors?: number;
}

const C = (n: number, name: string, words: number, seconds: number, min: number, max: number, maxErrors?: number): Challenge =>
  ({ id: 'C' + String(n).padStart(2, '0'), name, words, seconds, min, max, maxErrors });

export const CHALLENGES: Challenge[] = [
  C(1, 'FIRST SPARK', 10, 30, 3, 4), C(2, 'QUICK STEP', 20, 45, 3, 4), C(3, 'CLEAN SWEEP', 15, 60, 3, 5, 2), C(4, 'ONE MINUTE', 30, 60, 3, 5), C(5, 'STEADY HANDS', 45, 90, 4, 5),
  C(6, 'ROCKFALL', 20, 30, 3, 5), C(7, 'FORTY FLAT', 40, 60, 4, 5), C(8, 'GLASS FLOOR', 25, 60, 4, 6, 1), C(9, 'LONG HAUL', 75, 120, 4, 6), C(10, 'DOUBLE TIME', 30, 40, 4, 6),
  C(11, 'THE HUNDRED', 100, 150, 4, 6), C(12, 'BIG STONES', 25, 45, 6, 8), C(13, 'NO SLIPS', 30, 75, 5, 7, 0), C(14, 'BLITZ', 15, 15, 3, 5), C(15, 'FAULT RUN', 60, 75, 4, 6),
  C(16, 'HEAVY LIFT', 30, 45, 7, 9), C(17, 'OVERDRIVE', 70, 75, 4, 6), C(18, 'PERFECT STORM', 40, 60, 5, 8, 0), C(19, 'MARATHON', 200, 240, 4, 7), C(20, 'THE BIG ONE', 100, 90, 5, 8),
];

const range = (min: number, max: number) => BANK.filter((w) => w.length >= min && w.length <= max);
const avgLen = (p: string[]) => p.reduce((s, w) => s + w.length, 0) / Math.max(1, p.length);

/** Rough speed needed to beat a challenge. */
export function challengeWpm(c: Challenge): number {
  return Math.round((c.words * avgLen(range(c.min, c.max))) / 5 / (c.seconds / 60));
}

/** 1 star for finishing, 2 with 12% of the time left, 3 with 25% left. */
export function challengeStars(c: { seconds: number }, left: number): number {
  const f = left / c.seconds;
  return f >= 0.25 ? 3 : f >= 0.12 ? 2 : 1;
}

const base = {
  id: 0, chapter: 0, chapterName: '', kind: 'normal' as const, ordered: false, hint: false, pressure: 0, lives: 3, star2: 0, star3: 0,
};

export function challengeRun(c: Challenge): LevelDef {
  return { ...base, mode: 'challenge', key: c.id, code: c.id, name: c.name, words: c.words, pool: range(c.min, c.max), seconds: c.seconds, maxErrors: c.maxErrors };
}

// ---------- word packs ----------

const list = (s: string) => [...new Set(s.split(/\s+/).filter(Boolean))];

const URDU = list(`
PANI ROTI CHAI KITAB DOST GHAR SHEHR SARAK BAZAR DUKAN GARI KHANA DARWAZA KHIRKI KURSI MEZ QALAM KAGHAZ SUBAH SHAAM
RAAT DIN SURAJ CHAND SITARA BARISH HAWA MITTI PAHAR DARYA SAMANDAR JANGAL PHOOL DARAKHT PATTA PHAL AAM SEB KELA ANGOOR
MASJID SCHOOL USTAD BACHA LARKA LARKI BHAI BEHAN AMMI ABBU DADA NANI KHALA CHACHA SHADI KHUSHI GHAM PYAR DIL DIMAGH
HAATH PAON AANKH KAAN NAAK SAFAR MANZIL RASTA WAQT ZINDAGI UMEED HIMMAT MEHNAT KAMYABI IZZAT MOHABBAT DUNYA ASMAN ZAMEEN
LAHORE KARACHI ISLAMABAD PINDI MULTAN PESHAWAR QUETTA BIRYANI KARAHI NIHARI SAMOSA PAKORA HALWA MITHAI LASSI SHARBAT
SHUKRIYA MEHERBANI KHUDA SALAM JALDI AHISTA ACHA BURA BARA CHOTA NAYA PURANA GARAM THANDA MEETHA NAMKEEN SAFED KALA NEELA
`);

const CODE = list(`
FUNCTION RETURN CONST CLASS IMPORT EXPORT ASYNC AWAIT PROMISE STRING NUMBER BOOLEAN ARRAY OBJECT NULL UNDEFINED LOOP WHILE
BREAK CONTINUE SWITCH CASE DEFAULT THROW CATCH FINALLY ERROR DEBUG COMPILE SERVER CLIENT REQUEST RESPONSE HEADER COOKIE
SESSION TOKEN CACHE QUERY INDEX SCHEMA TABLE COLUMN COMMIT BRANCH MERGE REBASE PUSH PULL CLONE DEPLOY BUILD TEST DOCKER
KERNEL THREAD PROCESS MEMORY STACK HEAP QUEUE POINTER BUFFER STREAM SOCKET PACKET ROUTER BINARY MODULE PACKAGE LIBRARY
FRAMEWORK COMPONENT VARIABLE PARAMETER ARGUMENT INTERFACE GENERIC ITERATOR RECURSION ALGORITHM DATABASE ENCRYPTION TYPE ENUM
`);

const NUMBERS = (() => {
  const out: string[] = [];
  for (let i = 0; i < 10; i++) out.push(`${i}${(i * 7 + 3) % 10}${(i * 3 + 1) % 10}`, `${(i * 9 + 4) % 10}${i}`);
  for (let y = 1947; y <= 2027; y += 4) out.push(String(y));
  for (let i = 1; i <= 24; i++) out.push(String((i * 7919) % 10000).padStart(4, '0'), String((i * 104729) % 100000).padStart(5, '0'));
  out.push('3.14', '2.718', '1.618', '9.81', '0.5', '99.9', '1,000', '25,000');
  return [...new Set(out)];
})();

export interface Pack { id: string; name: string; note: string; words: string[]; digits?: boolean }

export const PACKS: Pack[] = [
  { id: 'classic', name: 'CLASSIC', note: 'ENGLISH WORDS THAT SLOWLY GET LONGER', words: range(3, 10) },
  { id: 'urdu', name: 'ROMAN URDU', note: 'ROZ MARRA KE ALFAAZ', words: URDU },
  { id: 'code', name: 'CODE', note: 'PROGRAMMING TERMS', words: CODE },
  { id: 'numbers', name: 'NUMBERS', note: 'NUMBER ROW PRACTICE', words: NUMBERS, digits: true },
];

export function endlessRun(p: Pack): LevelDef {
  return { ...base, mode: 'endless', key: p.id, code: '∞', name: p.name, words: 0, pool: p.words, endless: true, digits: p.digits };
}

/** Next endless word. Classic grows longer every 15 words. Never repeats a recent word. */
export function endlessWord(def: LevelDef, soFar: string[]): string {
  let pool = def.pool;
  if (def.key === 'classic') {
    const max = Math.min(10, 4 + Math.floor(soFar.length / 15));
    pool = pool.filter((w) => w.length <= max && w.length >= Math.min(5, max - 3));
  }
  const recent = soFar.slice(-12);
  for (let i = 0; i < 20; i++) {
    const w = pool[(Math.random() * pool.length) | 0];
    if (!recent.includes(w)) return w;
  }
  return pool[0];
}

// ---------- daily ----------

function rng(seedText: string) {
  let a = 2166136261;
  for (const ch of seedText) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The same 30 words for everyone on a given date. */
export function dailyRun(day = dateKey()): LevelDef {
  const r = rng('typequake-' + day);
  const src = range(4, 8);
  const words: string[] = [];
  while (words.length < 30) {
    const w = src[(r() * src.length) | 0];
    if (!words.includes(w)) words.push(w);
  }
  words.sort((a, b) => a.length - b.length); // stable: warm up first, long words last
  return { ...base, mode: 'daily', key: day, code: 'DAY', name: day, words: 30, pool: words, ordered: true, pressure: 1.3 };
}

// ---------- weak keys ----------

export function drillRun(keys: string[]): LevelDef {
  const scored = range(3, 8)
    .map((w) => ({ w, s: [...w].filter((c) => keys.includes(c)).length / Math.sqrt(w.length) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  // take the best words for every key so a rare one is never crowded out
  const pool = new Set<string>();
  for (const k of keys) scored.filter((x) => x.w.includes(k)).slice(0, 10).forEach((x) => pool.add(x.w));
  return { ...base, mode: 'drill', key: keys.join(''), code: 'KEY', name: 'DRILL ' + keys.join(' '), words: 25, pool: [...pool], hint: true };
}

// ---------- custom text ----------

export const CUSTOM_MAX = 300;

/** Letters only, upper case, long words cut into pieces that fit the stage. */
export function customWords(text: string): string[] {
  const out: string[] = [];
  const clean = text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toUpperCase();
  for (const w of clean.match(/[A-Z]+/g) ?? []) {
    for (let i = 0; i < w.length; i += 14) out.push(w.slice(i, i + 14));
    if (out.length >= CUSTOM_MAX) break;
  }
  return out.slice(0, CUSTOM_MAX);
}

export function customRun(words: string[]): LevelDef {
  return { ...base, mode: 'custom', key: 'custom', code: 'TXT', name: 'YOUR TEXT', words: words.length, pool: words, ordered: true };
}
