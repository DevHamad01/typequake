// HTML for the menu-style screens. Buttons carry data-act; the game handles the action strings.
import { BADGES } from './badges';
import { GAME_NAME, LEVELS } from './config';
import type { Progress } from './hud';
import { CHALLENGES, CUSTOM_MAX, PACKS, challengeWpm, customWords } from './modes';
import { dateKey, liveStreak, weakestKeys, type Settings, type Store } from './store';

export type PanelName = 'menu' | 'challenges' | 'endless' | 'custom' | 'profile' | 'settings' | 'help';

const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z"/></svg>';
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const starRow = (n: number) => `<span class="c-stars">${[0, 1, 2].map((s) => `<b class="${n > s ? 'on' : ''}">${STAR}</b>`).join('')}</span>`;

export const AVATARS = [
  '<path d="M4 20 12 4l8 16z"/>',
  '<path d="M13 2 5 13h5l-2 9 9-12h-5z"/>',
  '<path d="M4 4h16v16H4z"/><path class="cut" d="M8 8h8v3h-2.5v6h-3v-6H8z"/>',
  '<circle cx="12" cy="12" r="9"/><path class="cut" d="M7 9h3v3H7zM14 9h3v3h-3zM7 15h10v2H7z"/>',
  '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path class="cut" d="M12 7l4.5 2.5v5L12 17l-4.500-2.500v-5z"/>',
  '<path d="M2 13h4l3-8 4 15 3-10 2 3h4" fill="none" stroke="currentColor" stroke-width="3"/>',
  '<path d="M4 9l4-6 4 5 4-5 4 6v11H4z"/><path class="cut" d="M8 12h2v3H8zM14 12h2v3h-2z"/>',
  '<path d="M12 1.800l3.100 6.600 7.200.900-5.300 5 1.400 7.100L12 17.900l-6.400 3.500 1.400-7.100-5.300-5 7.200-.900z"/>',
];
const avatar = (i: number) => `<svg class="ava" viewBox="0 0 24 24">${AVATARS[i] ?? AVATARS[0]}</svg>`;

const head = (title: string, back = 'BACK') =>
  `<div class="sel-head"><button class="back" data-act="back">← ${back}</button><span class="brand-sm">${GAME_NAME}</span><span>${title}</span></div>`;
const foot = (enter: string) =>
  `<div class="sel-foot keys-only"><span><b>ARROWS</b> CHOOSE</span><span><b>ENTER</b> ${enter}</span><span><b>ESC</b> BACK</span></div>`;

export function duration(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return `${Math.floor(ms / 1000)}S`;
  return m < 60 ? `${m}M` : `${Math.floor(m / 60)}H ${m % 60}M`;
}

export const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

export function menuPanel(st: Store, p: Progress): string {
  const stars = Object.values(p.best).reduce((s, b) => s + b.stars, 0);
  const weak = weakestKeys(st.profile);
  const today = st.daily.best[dateKey()];
  const streak = liveStreak(st.daily);
  const endless = Math.max(0, ...Object.values(st.endless).map((e) => e.words));
  const passed = Object.keys(st.challenges).length;
  const card = (act: string, name: string, note: string, status: string) =>
    `<button class="card" data-act="${act}"><span class="c-name">${name}</span><span class="m-note">${note}</span><span class="c-best">${status}</span></button>`;
  return `${head('PLAY', 'TITLE')}
    <button class="who" data-act="profile">${avatar(st.profile.avatar)}<span>${esc(st.profile.name)}</span><em>BEST ${st.profile.bestWpm} WPM</em></button>
    <div class="cards menu">
      ${card('levels', 'LEVELS', '60 levels, 6 chapters, 6 bosses', `${Math.min(p.unlocked, LEVELS.length)} / 60 OPEN · ${stars} STARS`)}
      ${card('challenges', 'CHALLENGES', 'Break N words before the clock hits zero', `${passed} / ${CHALLENGES.length} PASSED`)}
      ${card('endless', 'ENDLESS', 'No clock, no word limit, no lives', endless ? `LONGEST ${endless} WORDS` : 'NOT PLAYED YET')}
      ${card('daily', 'DAILY', 'One new run every day, same for everyone', today ? `TODAY ${today.score} · STREAK ${streak}` : `NOT PLAYED TODAY · STREAK ${streak}`)}
      ${card('drill', 'WEAK KEYS', 'Words built from the keys you miss most', weak.length ? weak.join(' ') : 'NO DATA YET · RARE KEYS')}
      ${card('custom', 'YOUR TEXT', 'Paste any text and smash through it', st.custom.text ? 'TEXT SAVED' : 'EMPTY')}
      ${card('profile', 'PROFILE', 'Stats, speed graph, key map, badges', `${Object.keys(st.profile.badges).length} / ${BADGES.length} BADGES`)}
      ${card('settings', 'SETTINGS', 'Keyboard sound, effects, performance', `SOUND: ${packName(st.settings.pack)}`)}
      ${card('help', 'HOW TO PLAY', 'Rules, controls, scoring', '1 MINUTE READ')}
    </div>${foot('OPEN')}`;
}

export function challengesPanel(st: Store): string {
  const cards = CHALLENGES.map((c) => {
    const b = st.challenges[c.id];
    const tag = c.maxErrors === undefined ? '' : `<em>${c.maxErrors === 0 ? 'NO MISTAKES' : `MAX ${c.maxErrors} MISTAKE${c.maxErrors > 1 ? 'S' : ''}`}</em>`;
    return `<button class="card chal" data-act="challenge:${c.id}">
      <span class="c-top"><span class="c-name">${c.name}</span><span class="c-tags">${tag}</span></span>
      <span class="chal-goal">${c.words}<small>WORDS</small> ${c.seconds}<small>SEC</small></span>
      <span class="c-top">${starRow(b?.stars ?? 0)}<span class="c-best">${b ? `${b.left.toFixed(1)}S LEFT` : `~${challengeWpm(c)} WPM`}</span></span>
    </button>`;
  }).join('');
  return `${head('CHALLENGES')}<div class="cards five scroll">${cards}</div>${foot('START')}`;
}

export function endlessPanel(st: Store): string {
  const cards = PACKS.map((p) => {
    const b = st.endless[p.id];
    return `<button class="card" data-act="pack:${p.id}">
      <span class="c-name">${p.name}</span><span class="m-note">${p.note}</span>
      <span class="c-best">${b ? `BEST ${num(b.score)}<br>${b.words} WORDS · x${b.combo} COMBO` : 'NOT PLAYED YET'}</span></button>`;
  }).join('');
  return `${head('ENDLESS')}<p class="lead">PICK A WORD PACK. THE WORDS KEEP COMING UNTIL YOU PRESS ESC AND END THE RUN.</p>
    <div class="cards four">${cards}</div>${foot('START')}`;
}

export const customCount = (text: string) => {
  const n = customWords(text).length;
  if (!text.trim()) return 'NOTHING TO TYPE YET';
  if (!n) return 'ONLY LETTERS A–Z CAN BE TYPED HERE';
  return n >= CUSTOM_MAX ? `FIRST ${CUSTOM_MAX} WORDS WILL BE USED` : `${n} WORD${n === 1 ? '' : 'S'} READY`;
};

export function customPanel(st: Store): string {
  return `${head('YOUR TEXT')}<p class="lead">LETTERS A–Z ONLY. NUMBERS AND PUNCTUATION ARE SKIPPED.</p>
    <textarea class="txt" data-input="custom" maxlength="6000" spellcheck="false" aria-label="Your text" placeholder="Paste or write your text here">${esc(st.custom.text)}</textarea>
    <div class="txt-row"><span class="txt-count">${customCount(st.custom.text)}</span><button class="btn" data-act="custom-start">START</button></div>`;
}

// ---------- profile ----------

function graph(st: Store): string {
  const runs = st.profile.history.slice(-40);
  if (runs.length < 2) return '<div class="empty">PLAY TWO RUNS TO SEE YOUR SPEED GRAPH.</div>';
  const W = 600, H = 170, L = 38, B = 20, T = 12;
  const top = Math.max(20, Math.ceil(Math.max(...runs.map((r) => r.wpm)) / 20) * 20);
  const x = (i: number) => L + (i / (runs.length - 1)) * (W - L - 10);
  const y = (v: number) => T + (1 - v / top) * (H - B - T);
  const grid = [0, top / 2, top].map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const dots = runs.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r.wpm).toFixed(1)}" r="4"><title>${r.wpm} WPM, ${r.acc}% · ${esc(r.m)} · ${new Date(r.d).toLocaleDateString()}</title></circle>`).join('');
  return `<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="WPM over your last ${runs.length} runs">${grid}
    <polyline points="${runs.map((r, i) => `${x(i).toFixed(1)},${y(r.wpm).toFixed(1)}`).join(' ')}"/>${dots}
    <text x="${L}" y="${H - 3}">OLDEST</text><text x="${W - 10}" y="${H - 3}" text-anchor="end">LATEST</text></svg>`;
}

function keyMap(st: Store): string {
  return ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row) => `<div class="km-row">${[...row].map((k) => {
    const [h, m] = st.profile.keyStats[k] ?? [0, 0];
    const total = h + m;
    const rate = total ? m / total : 0;
    const lvl = !total ? 'none' : rate >= 0.12 ? 'bad' : rate >= 0.05 ? 'mid' : 'ok';
    return `<span class="km ${lvl}" title="${total ? `${k}: ${m} missed of ${total}` : `${k}: not typed yet`}">${k}<small>${total ? Math.round((1 - rate) * 100) : '–'}</small></span>`;
  }).join('')}</div>`).join('');
}

export function profilePanel(st: Store, p: Progress): string {
  const f = st.profile;
  const acc = f.keys + f.errors ? Math.round((f.keys / (f.keys + f.errors)) * 100) : 0;
  const stars = Object.values(p.best).reduce((s, b) => s + b.stars, 0);
  const cleared = Object.keys(p.best).length;
  const recent = f.history.slice(-10);
  const avg = recent.length ? Math.round(recent.reduce((s, r) => s + r.wpm, 0) / recent.length) : 0;
  const tile = (v: string | number, l: string) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  return `${head('PROFILE')}<div class="cols scroll">
    <section>
      <div class="id-row">${avatar(f.avatar)}<label>NAME<input data-input="name" maxlength="14" spellcheck="false" autocomplete="off" value="${esc(f.name)}"></label></div>
      <div class="avas">${AVATARS.map((_, i) => `<button class="opt${i === f.avatar ? ' on' : ''}" data-act="avatar:${i}" aria-label="Avatar ${i + 1}">${avatar(i)}</button>`).join('')}</div>
      <div class="tiles">
        ${tile(f.bestWpm, 'BEST WPM')}${tile(avg, 'AVG, LAST 10')}${tile(acc + '%', 'ACCURACY')}
        ${tile(num(f.words), 'WORDS BROKEN')}${tile(num(f.keys), 'KEYS HIT')}${tile(duration(f.timeMs), 'TIME TYPING')}
        ${tile(`x${f.bestCombo}`, 'BEST COMBO')}${tile(`${cleared}/60`, 'LEVELS')}${tile(stars, 'STARS')}
      </div>
    </section>
    <section>
      <h3>SPEED, WPM</h3>${graph(st)}
      <h3>ACCURACY BY KEY, %</h3><div class="keymap">${keyMap(st)}</div>
    </section>
    <section class="wide">
      <h3>BADGES ${Object.keys(f.badges).length} / ${BADGES.length}</h3>
      <div class="badges">${BADGES.map((b) => `<div class="badge${f.badges[b.id] ? ' got' : ''}"><b>${b.name}</b><span>${b.note}</span></div>`).join('')}</div>
    </section></div>`;
}

// ---------- settings ----------

export const SOUND_PACKS: [Settings['pack'], string][] = [
  ['quake', 'QUAKE'], ['clicky', 'CLICKY'], ['thocky', 'THOCKY'], ['laptop', 'LAPTOP'], ['typewriter', 'TYPEWRITER'], ['soft', 'SOFT'], ['arcade', 'ARCADE'],
];
const packName = (p: Settings['pack']) => SOUND_PACKS.find(([id]) => id === p)?.[1] ?? 'QUAKE';

export function settingsPanel(st: Store, confirmReset: boolean): string {
  const s = st.settings;
  const row = (key: keyof Settings, label: string, note: string, opts: [string | number | boolean, string][]) =>
    `<div class="set"><div><b>${label}</b><span>${note}</span></div><div class="opts">${opts
      .map(([v, l]) => `<button class="opt${s[key] === v ? ' on' : ''}" aria-pressed="${s[key] === v}" data-act="set:${key}:${v}">${l}</button>`).join('')}</div></div>`;
  const onOff: [boolean, string][] = [[true, 'ON'], [false, 'OFF']];
  return `${head('SETTINGS')}<div class="sets scroll">
    ${row('pack', 'KEYBOARD SOUND', 'Pick one to hear it, or just type.', SOUND_PACKS)}
    ${row('volume', 'VOLUME', 'All game sounds.', [[25, '25'], [50, '50'], [75, '75'], [100, '100']])}
    ${row('hint', 'NEXT-KEY HINT', 'Auto shows it in chapter 1 and drills.', [['auto', 'AUTO'], ['on', 'ON'], ['off', 'OFF']])}
    ${row('ghost', 'GHOST RACE', 'Race your own fastest run.', onOff)}
    ${row('shake', 'SCREEN SHAKE', 'Camera movement on hits.', onOff)}
    ${row('flash', 'SCREEN FLASH', 'Full-screen flash every 25 combo.', onOff)}
    ${row('effects', 'EFFECTS', 'Amount of rubble and sparks.', [['full', 'FULL'], ['light', 'LIGHT']])}
    ${row('quality', 'GRAPHICS', 'Low turns off shadows and glow for slow PCs.', [['high', 'HIGH'], ['low', 'LOW']])}
    <div class="set"><div><b>RESET EVERYTHING</b><span>Deletes levels, profile, badges and records in this browser.</span></div>
      <div class="opts"><button class="opt" data-act="${confirmReset ? 'reset-yes' : 'reset'}">${confirmReset ? 'YES, DELETE IT ALL' : 'RESET'}</button></div></div>
  </div>`;
}

export function helpPanel(first: boolean): string {
  const b = (t: string, d: string) => `<div class="how"><b>${t}</b><span>${d}</span></div>`;
  return `${head('HOW TO PLAY')}<div class="hows scroll">
    ${b('TYPE THE BIG WORD', 'Every correct key launches its key cap into the letter. Finish the word and it shatters.')}
    ${b('KEEP THE COMBO', 'Each correct key adds 1. Every 10 raises your score multiplier and the room gets darker. One mistake resets it.')}
    ${b('TIMED WORDS SINK', 'From level 10 on, words sink into the floor. Lose three words and the run is over.')}
    ${b('EARN STARS', 'Finish for 1 star. More speed and accuracy earn 2 and 3.')}
    ${b('CHALLENGES', 'Break a fixed number of words before the clock runs out. Some allow no mistakes.')}
    ${b('ENDLESS', 'No limits. Press ESC and end the run when you have had enough.')}
    ${b('GHOST RACE', 'The thin marker under the progress bar is your own fastest run. Stay ahead of it.')}
    ${b('PAUSE', 'Press ESC or the pause button. On a phone, tap the 3D keyboard to type.')}
  </div><div class="txt-row"><span></span><button class="btn" data-act="${first ? 'help-done' : 'back'}">${first ? 'LET’S PLAY' : 'GOT IT'}</button></div>`;
}
