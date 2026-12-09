/** Procedural WebAudio sound effects + a music-box Jingle Bells loop (1857, public domain). No sample files. */

export type SfxName =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'honk'
  | 'engine'
  | 'splat'
  | 'crunch'
  | 'squish'
  | 'boing'
  | 'whoosh'
  | 'poof'
  | 'pop'
  | 'jingle'
  | 'scream'
  | 'bonk'
  | 'explosion'
  | 'sparkle'
  | 'fanfare'
  | 'lose'
  | 'tick'
  | 'hype';

export class Sfx {
  private ctx: AudioContext | undefined;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private musicTimer: number | undefined;
  private sfxVol = 0.7;
  private musicVol = 0.35;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.sfxGain.connect(ctx.destination);
    this.musicGain.connect(ctx.destination);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.setVolumes(this.sfxVol, this.musicVol);
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVol = sfx;
    this.musicVol = music;
    if (!this.ctx) return;
    this.sfxGain.gain.value = sfx;
    this.musicGain.gain.value = music * 0.5;
    if (music > 0) this.startMusic();
    else this.stopMusic();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, out?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filter: BiquadFilterType, freq: number, at = 0, freqTo?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private bell(freq: number, at: number, vol: number, out?: AudioNode): void {
    this.tone(freq, 0.9, 'sine', vol, at, undefined, out);
    this.tone(freq * 2.76, 0.4, 'sine', vol * 0.35, at, undefined, out);
    this.tone(freq * 5.4, 0.15, 'sine', vol * 0.15, at, undefined, out);
  }

  play(name: SfxName, intensity = 1): void {
    if (!this.ctx) return;
    const v = Math.min(1.5, intensity);
    switch (name) {
      case 'move':
        this.noise(0.07, 0.5 * v, 'bandpass', 1800);
        this.tone(180, 0.08, 'sine', 0.35 * v);
        break;
      case 'capture':
        this.noise(0.12, 0.7 * v, 'lowpass', 2400, 0, 300);
        this.tone(120, 0.14, 'triangle', 0.5 * v, 0, 60);
        break;
      case 'check':
        [0, 0.12].forEach((at) => this.bell(1318, at, 0.25 * v));
        break;
      case 'castle':
        this.noise(0.08, 0.5, 'bandpass', 1500);
        this.noise(0.08, 0.5, 'bandpass', 1300, 0.12);
        break;
      case 'honk':
        this.tone(330, 0.32, 'sawtooth', 0.22 * v);
        this.tone(415, 0.32, 'square', 0.12 * v);
        break;
      case 'engine':
        this.tone(55, 0.7, 'sawtooth', 0.18 * v, 0, 90);
        this.noise(0.7, 0.15 * v, 'lowpass', 300);
        break;
      case 'splat':
        this.noise(0.35, 0.9 * v, 'lowpass', 1200, 0, 150);
        this.tone(90, 0.25, 'sine', 0.6 * v, 0, 40);
        break;
      case 'crunch':
        for (let i = 0; i < 5; i++) this.noise(0.05, 0.6 * v, 'highpass', 1500 + Math.random() * 2500, i * 0.03);
        break;
      case 'squish':
        this.tone(500, 0.25, 'sine', 0.4 * v, 0, 90);
        this.noise(0.2, 0.3 * v, 'bandpass', 600, 0, 200);
        break;
      case 'boing':
        this.tone(160, 0.45, 'sine', 0.45 * v, 0, 620);
        break;
      case 'whoosh':
        this.noise(0.35, 0.4 * v, 'bandpass', 400, 0, 3500);
        break;
      case 'poof':
        this.noise(0.3, 0.5 * v, 'lowpass', 4000, 0, 200);
        break;
      case 'pop':
        this.tone(900, 0.08, 'sine', 0.5 * v, 0, 1800);
        break;
      case 'jingle':
        for (let i = 0; i < 6; i++) this.bell(2200 + Math.random() * 900, i * 0.06, 0.08 * v);
        break;
      case 'scream': {
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(700, t);
        o.frequency.linearRampToValueAtTime(950, t + 0.9);
        lfo.frequency.value = 14;
        lg.gain.value = 60;
        lfo.connect(lg).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.08 * v, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1200;
        o.connect(f).connect(g).connect(this.sfxGain);
        o.start(t);
        lfo.start(t);
        o.stop(t + 1.2);
        lfo.stop(t + 1.2);
        break;
      }
      case 'bonk':
        this.tone(700, 0.12, 'square', 0.25 * v, 0, 350);
        this.tone(1400, 0.06, 'sine', 0.2 * v);
        break;
      case 'explosion':
        this.noise(0.9, 1 * v, 'lowpass', 1500, 0, 60);
        this.tone(60, 0.6, 'sine', 0.8 * v, 0, 25);
        break;
      case 'sparkle':
        for (let i = 0; i < 5; i++) this.tone(1800 + i * 300, 0.18, 'sine', 0.1 * v, i * 0.05);
        break;
      case 'fanfare':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.25, i * 0.13));
        this.bell(1046, 0.55, 0.3);
        break;
      case 'lose':
        [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.22, i * 0.2));
        break;
      case 'tick':
        this.tone(1500, 0.04, 'square', 0.12);
        break;
      case 'hype':
        this.tone(300, 0.25, 'sawtooth', 0.15 * v, 0, 1200);
        this.noise(0.2, 0.3 * v, 'highpass', 3000);
        break;
    }
  }

  private startMusic(): void {
    if (!this.ctx || this.musicTimer !== undefined) return;
    // Jingle Bells chorus: [semitone offset from E5, beats]
    const E = 659.25;
    const n = (s: number) => E * 2 ** (s / 12);
    const melody: [number, number][] = [
      [0, 1], [0, 1], [0, 2], [0, 1], [0, 1], [0, 2], [0, 1], [3, 1], [-4, 1.5], [-2, 0.5], [0, 4],
      [1, 1], [1, 1], [1, 1.5], [1, 0.5], [1, 1], [0, 1], [0, 1], [0, 0.5], [0, 0.5],
      [0, 1], [-2, 1], [-2, 1], [0, 1], [-2, 2], [3, 2],
      [0, 1], [0, 1], [0, 2], [0, 1], [0, 1], [0, 2], [0, 1], [3, 1], [-4, 1.5], [-2, 0.5], [0, 4],
      [1, 1], [1, 1], [1, 1.5], [1, 0.5], [1, 1], [0, 1], [0, 1], [0, 0.5], [0, 0.5],
      [3, 1], [3, 1], [1, 1], [-2, 1], [-4, 4], [-100, 4],
    ];
    const beat = 0.32;
    const loopLen = melody.reduce((a, [, b]) => a + b, 0) * beat;
    const schedule = () => {
      let at = 0.05;
      for (const [s, b] of melody) {
        if (s > -50) this.bell(n(s), at, 0.12, this.musicGain);
        at += b * beat;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, loopLen * 1000);
  }

  private stopMusic(): void {
    if (this.musicTimer !== undefined) window.clearInterval(this.musicTimer);
    this.musicTimer = undefined;
  }
}
