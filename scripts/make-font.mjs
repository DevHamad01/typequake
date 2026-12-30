// Converts the Archivo Black WOFF into a three.js typeface JSON (A-Z, 0-9, a few symbols).
import fs from 'node:fs';
import opentype from 'opentype.js';

const src = 'node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff';
const buf = fs.readFileSync(src);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const round = (v) => Math.round(v);
const scale = 100000 / ((font.unitsPerEm || 2048) * 72);
const wanted = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!+-x%,.?';
const glyphs = {};
for (const ch of wanted) {
  const glyph = font.charToGlyph(ch);
  const token = { ha: round(glyph.advanceWidth * scale), x_min: round((glyph.xMin ?? 0) * scale), x_max: round((glyph.xMax ?? 0) * scale), o: '' };
  for (const c of glyph.path.commands) {
    const t = c.type.toLowerCase() === 'c' ? 'b' : c.type.toLowerCase();
    token.o += t + ' ';
    if (c.x !== undefined) token.o += round(c.x * scale) + ' ' + round(c.y * scale) + ' ';
    if (c.x1 !== undefined) token.o += round(c.x1 * scale) + ' ' + round(c.y1 * scale) + ' ';
    if (c.x2 !== undefined) token.o += round(c.x2 * scale) + ' ' + round(c.y2 * scale) + ' ';
  }
  glyphs[ch] = token;
}
const out = {
  glyphs,
  familyName: 'Archivo Black',
  ascender: round(font.ascender * scale),
  descender: round(font.descender * scale),
  underlinePosition: font.tables.post.underlinePosition,
  underlineThickness: font.tables.post.underlineThickness,
  boundingBox: { xMin: font.tables.head.xMin, xMax: font.tables.head.xMax, yMin: font.tables.head.yMin, yMax: font.tables.head.yMax },
  resolution: 1000,
};
fs.writeFileSync('src/assets/archivo-black.typeface.json', JSON.stringify(out));
console.log('glyphs:', Object.keys(glyphs).length, 'A path len', glyphs.A.o.length);
