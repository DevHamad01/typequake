// Game identity, palette and level data. Everything visual that is "ours" lives here.

export const GAME_NAME = 'TYPEQUAKE';
export const TAGLINE = 'SMASH WORDS. SHAKE THE ROOM.';

export const PALETTE = {
  // room colours: light at combo 0, dark at full combo
  roomLight: 0xe7eaef,
  roomDark: 0x080b13,
  floorLight: 0xd9dde4,
  floorDark: 0x0d111b,
  letter: 0x2a2e37,
  letterHit: 0x2149e6,
  key: 0x1b1e25,
  keyEdge: 0x111318,
  keyboardBase: 0x2a2d34,
  accent: 0x2d5bff,
  accentSoft: 0x9db2ff,
  white: 0xffffff,
  // css versions
  css: {
    accent: '#2d5bff',
    accentSoft: '#9db2ff',
    inkDark: '#0f1218',
    inkLight: '#f3f5f8',
    roomLight: '#e7eaef',
  },
};

export { LEVELS, CHAPTERS, type LevelDef } from './levels';

// Comic callouts when a word is completed.
export const HIT_CALLOUTS = ['WHAM', 'KRAK', 'THUD', 'SMASH', 'POW', 'BONK'];

// Combo tiers: callout at that combo count.
export const COMBO_TIERS: { at: number; text: string }[] = [
  { at: 15, text: 'RUMBLING' },
  { at: 30, text: 'QUAKING' },
  { at: 45, text: 'SEISMIC' },
  { at: 60, text: 'OFF THE SCALE' },
  { at: 80, text: 'MELTDOWN' },
];

// Full-screen two-tone flash at these combo counts (and every 25 after).
export const FLASH_EVERY = 25;

// Combo at which the room reaches full darkness.
export const DARK_AT = 40;
