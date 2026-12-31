// Small synthesized sound kit (no audio files needed).
import type { SoundPack } from './store';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  pack: SoundPack = 'quake';
  private volume = 0.75;
  muted = localStorage.getItem('tq-muted') === '1';

  /** Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.level();
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  private level() { return this.muted ? 0 : 0.73 * this.volume; }

  /** 0..100 */
  setVolume(v: number) {
    this.volume = v / 100;
    if (this.master) this.master.gain.value = this.level();
  }

  toggle() {
    this.muted = !this.muted;
    localStorage.setItem('tq-muted', this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.level();
    return this.muted;
  }

  private noise(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', when = 0) {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slideTo?: number, when = 0) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** One key stroke in the chosen keyboard's voice. `big` = space, shift, backspace. */
  key(big = false) {
    const v = 0.94 + Math.random() * 0.12; // no two strokes sound identical
    const p = big ? v * 0.72 : v;
    switch (this.pack) {
      case 'clicky': // sharp leaf click down, lighter click up
        this.noise(0.014, 5200 * p, 1.4, 0.9, 'highpass');
        this.tone(2700 * p, 0.018, 0.22, 'square', 1500 * p);
        this.noise(0.045, 1500 * p, 1.2, 0.4, 'bandpass', 0.006);
        this.noise(0.012, 6200 * p, 1.4, 0.35, 'highpass', 0.075);
        break;
      case 'thocky': // deep, damped bottom-out
        this.noise(0.07, 480 * p, 1.6, 1.3);
        this.tone(170 * p, 0.09, 0.6, 'sine', 95 * p);
        this.noise(0.03, 900 * p, 1, 0.25, 'bandpass', 0.085);
        break;
      case 'laptop': // short, shallow tap
        this.noise(0.028, 2100 * p, 1.1, 1.2);
        this.tone(250 * p, 0.025, 0.3, 'sine', 180 * p);
        break;
      case 'typewriter': // type bar hitting the platen, with a metallic ring
        this.noise(0.03, 3800 * p, 0.8, 0.85, 'highpass');
        this.noise(0.09, 320 * p, 1, 0.9, 'lowpass');
        this.tone(980 * p, 0.045, 0.3, 'triangle', 620 * p);
        this.tone(3150 * p, 0.13, 0.05, 'sine');
        break;
      case 'soft': // muffled, for late nights
        this.noise(0.05, 620 * p, 0.7, 1.5, 'lowpass');
        this.tone(140 * p, 0.05, 0.16, 'sine', 90 * p);
        break;
      case 'arcade': // chip blip
        this.tone((big ? 330 : 520 + Math.floor(Math.random() * 4) * 65) * 1, 0.06, 0.32, 'square', big ? 220 : 880);
        break;
      default:
        this.noise(0.04, 3200 * p, 1.2, 0.5, 'highpass');
        this.tone(180 * p, 0.05, 0.32, 'square', 90 * p);
    }
  }

  hit(combo: number) {
    const pitch = 1 + Math.min(combo, 60) * 0.012;
    this.noise(0.12, 900 * pitch, 0.9, 0.7);
    this.tone(140 * pitch, 0.16, 0.6, 'triangle', 55);
    this.noise(0.05, 5000, 1, 0.25, 'highpass');
  }

  miss() {
    this.tone(110, 0.22, 0.45, 'sawtooth', 70);
    this.tone(116, 0.22, 0.3, 'square', 72);
  }

  slam(big = false) {
    this.tone(big ? 70 : 90, big ? 0.6 : 0.4, 0.95, 'sine', 32);
    this.noise(big ? 0.7 : 0.45, 420, 0.6, 0.9, 'lowpass');
    this.noise(0.25, 2400, 0.8, 0.45);
  }

  milestone(level: number) {
    const base = 330 * Math.pow(2, Math.min(level, 6) / 12);
    [0, 4, 7, 12].forEach((s, i) => this.tone(base * Math.pow(2, s / 12), 0.22, 0.28, 'square', undefined, i * 0.055));
  }

  clear() {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(392 * Math.pow(2, s / 12), 0.5, 0.25, 'triangle', undefined, i * 0.07));
    this.slam(true);
  }

  /** Challenge clock running out. */
  tick() {
    this.tone(1250, 0.05, 0.22, 'triangle');
  }

  badge() {
    [0, 7, 12, 19].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.35, 0.2, 'triangle', undefined, i * 0.08));
  }

  ui() {
    this.tone(660, 0.06, 0.2, 'square');
  }
}
