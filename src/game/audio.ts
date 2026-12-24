export type SoundType =
  | 'click'
  | 'slash'
  | 'laser'
  | 'hook'
  | 'heal'
  | 'ult'
  | 'boom'
  | 'kill'
  | 'victory'
  | 'defeat'
  | 'coin'
  | 'levelup'
  | 'equip'
  | 'reset'
  | 'impact'
  | 'clang'
  | 'shoot';

const CHAPTER_SCALES: number[][] = [
  // Chapter 1: Sunlit Ember (warm D major pentatonic)
  [293.66, 329.63, 369.99, 440.0, 493.88, 587.33],
  // Chapter 2: Maritime Lighthouse (open G Lydian / breezy sea)
  [246.94, 293.66, 329.63, 392.0, 440.0, 493.88],
  // Chapter 3: Cloud Gardens Twilight (mystic A minor 9)
  [220.0, 261.63, 329.63, 392.0, 440.0, 493.88],
  // Chapter 4: Abyssal Throne (dark E Phrygian obsidian motif)
  [164.81, 174.61, 220.0, 246.94, 261.63, 329.63],
  // Chapter 5: Altar of Aeons (celestial D Dorian / Order-Chaos duality)
  [293.66, 329.63, 349.23, 440.0, 493.88, 523.25],
  // Chapter 6: Dark Lands (low F# minor/Phrygian — ominous final march)
  [185.0, 196.0, 220.0, 246.94, 277.18, 329.63],
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private activeOsc = new Set<OscillatorNode>();
  private ambientTimer: number | null = null;
  private ambientStep = 0;
  private ambientChapter = 0;
  private levelPitchStep = 0;
  private lastLevelAt = 0;

  public enabled = true;
  public musicEnabled = false;
  // 5.3: тихий хаб — в меню не щёлкают клики, экипировка и апгрейды (бой не затрагивается)
  public quietHub = false;

  private master: GainNode | null = null;
  private volume = 1;

  /** Громкость эффектов 0..1 (общий усилитель, дети живого AudioContext). */
  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
      } catch {
        this.master.gain.value = this.volume;
      }
    }
  }

  /** Общий выход: создаётся лениво и переживает смену громкости на лету. */
  private out(): AudioNode {
    const ctx = this.ctx as AudioContext;
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(ctx.destination);
    }
    return this.master;
  }

  public unlock() {
    if (!this.enabled && !this.musicEnabled) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMusic(enabled: boolean, chapter = 0) {
    this.musicEnabled = enabled;
    this.ambientChapter = Math.max(0, Math.min(CHAPTER_SCALES.length - 1, chapter));
    if (!enabled) {
      this.stopAmbient();
      return;
    }
    this.unlock();
    this.startAmbient();
  }

  public setChapter(chapter: number) {
    this.ambientChapter = Math.max(0, Math.min(CHAPTER_SCALES.length - 1, chapter));
  }

  private startAmbient() {
    if (this.ambientTimer !== null) return;
    const tick = () => {
      if (!this.musicEnabled || document.hidden) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      try {
        const scale = CHAPTER_SCALES[this.ambientChapter] || CHAPTER_SCALES[0];
        const pattern = [0, 2, 4, 3, 5, 2, 1, 3];
        const freq = scale[pattern[this.ambientStep % pattern.length]];
        this.ambientStep += 1;
        const t = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.022, t + 0.45);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 2.3);
        osc.connect(gain);
        gain.connect(this.out());
        osc.start(t);
        osc.stop(t + 2.4);
      } catch {
        // ignore audio errors
      }
    };
    tick();
    this.ambientTimer = window.setInterval(tick, 1850);
  }

  private stopAmbient() {
    if (this.ambientTimer !== null) {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  public stopAll() {
    for (const o of this.activeOsc) {
      try {
        o.stop();
      } catch {
        // already stopped
      }
    }
    this.activeOsc.clear();
  }

  public vib(pattern: number | number[]) {
    if (this.enabled && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // unsupported
      }
    }
  }

  private track(o: OscillatorNode) {
    this.activeOsc.add(o);
    o.onended = () => this.activeOsc.delete(o);
  }

  /** Белый шум (буфер 0.4 с), создаётся один раз и переиспользуется. */
  private noiseBuf: AudioBuffer | null = null;
  private noise(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuf) {
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * 0.4));
      const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    return this.noiseBuf;
  }

  /** Всплеск шума через фильтр: «тело» удара, щелчок атаки, лязг. */
  private burst(
    t: number,
    o: { dur: number; gain: number; type: BiquadFilterType; freq: number; q?: number; to?: number },
  ) {
    if (!this.ctx) return;
    const buf = this.noise();
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.type;
    f.frequency.setValueAtTime(o.freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t + o.dur);
    if (o.q) f.Q.setValueAtTime(o.q, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(o.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.out());
    src.start(t, Math.random() * 0.2);
    src.stop(t + o.dur + 0.03);
  }

  /** Тон с экспоненциальным затуханием: низ «удара» или призвук металла. */
  private tone(
    t: number,
    o: { type: OscillatorType; f0: number; f1?: number; dur: number; gain: number },
  ) {
    if (!this.ctx) return;
    const os = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    os.type = o.type;
    os.frequency.setValueAtTime(o.f0, t);
    if (o.f1) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    gn.gain.setValueAtTime(o.gain, t);
    gn.gain.exponentialRampToValueAtTime(0.0008, t + o.dur);
    os.connect(gn);
    gn.connect(this.out());
    os.start(t);
    this.track(os);
    os.stop(t + o.dur + 0.03);
  }

  public play(type: SoundType) {
    if (!this.enabled) return;
    if (this.quietHub && (type === 'click' || type === 'equip' || type === 'reset' || type === 'levelup'))
      return;
    try {
      this.unlock();
      if (!this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;

      if (type === 'kill' || type === 'victory' || type === 'defeat') {
        const notes = type === 'defeat' ? [392, 349, 311, 261] : [523, 659, 784, 1046];
        notes.forEach((freq, i) => {
          if (!this.ctx) return;
          const os = this.ctx.createOscillator();
          const gn = this.ctx.createGain();
          os.type = 'triangle';
          os.connect(gn);
          gn.connect(this.out());
          os.frequency.setValueAtTime(freq, t + i * 0.085);
          gn.gain.setValueAtTime(0.07, t + i * 0.085);
          gn.gain.exponentialRampToValueAtTime(0.001, t + i * 0.085 + 0.26);
          os.start(t + i * 0.085);
          this.track(os);
          os.stop(t + i * 0.085 + 0.28);
        });
        return;
      }

      if (type === 'coin') {
        [987.77, 1318.51].forEach((freq, i) => {
          if (!this.ctx) return;
          const os = this.ctx.createOscillator();
          const gn = this.ctx.createGain();
          os.type = 'sine';
          os.connect(gn);
          gn.connect(this.out());
          os.frequency.setValueAtTime(freq, t + i * 0.06);
          gn.gain.setValueAtTime(0.06, t + i * 0.06);
          gn.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.22);
          os.start(t + i * 0.06);
          this.track(os);
          os.stop(t + i * 0.06 + 0.24);
        });
        return;
      }

      if (type === 'levelup') {
        const now = performance.now();
        if (now - this.lastLevelAt < 650) {
          this.levelPitchStep = Math.min(8, this.levelPitchStep + 1);
        } else {
          this.levelPitchStep = 0;
        }
        this.lastLevelAt = now;
        const base = 440 * Math.pow(1.06, this.levelPitchStep);
        [base, base * 1.25].forEach((freq, i) => {
          if (!this.ctx) return;
          const os = this.ctx.createOscillator();
          const gn = this.ctx.createGain();
          os.type = 'triangle';
          os.connect(gn);
          gn.connect(this.out());
          os.frequency.setValueAtTime(freq, t + i * 0.045);
          gn.gain.setValueAtTime(0.06, t + i * 0.045);
          gn.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.14);
          os.start(t + i * 0.045);
          this.track(os);
          os.stop(t + i * 0.045 + 0.16);
        });
        return;
      }

      if (type === 'equip') {
        const os = this.ctx.createOscillator();
        const gn = this.ctx.createGain();
        os.type = 'triangle';
        os.connect(gn);
        gn.connect(this.out());
        os.frequency.setValueAtTime(340, t);
        os.frequency.exponentialRampToValueAtTime(720, t + 0.075);
        gn.gain.setValueAtTime(0.055, t);
        gn.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        os.start(t);
        this.track(os);
        os.stop(t + 0.1);
        return;
      }

      if (type === 'reset') {
        [640, 520, 420].forEach((freq, i) => {
          if (!this.ctx) return;
          const os = this.ctx.createOscillator();
          const gn = this.ctx.createGain();
          os.type = 'sine';
          os.connect(gn);
          gn.connect(this.out());
          os.frequency.setValueAtTime(freq, t + i * 0.06);
          gn.gain.setValueAtTime(0.05, t + i * 0.06);
          gn.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.18);
          os.start(t + i * 0.06);
          this.track(os);
          os.stop(t + i * 0.06 + 0.2);
        });
        return;
      }

      if (type === 'impact' || type === 'clang') {
        // Слоёный удар (2026-12): «тело» (шум + падающий синус), щелчок начала
        // и, для крита, металлические призвуки. Раньше попадание звучало одним
        // `slash` — свист клинка без удара; теперь слышно, что клинок ВОШЁЛ.
        const det = 0.92 + Math.random() * 0.16;
        this.burst(t, {
          dur: 0.11,
          gain: type === 'clang' ? 0.09 : 0.15,
          type: 'lowpass',
          freq: 520 * det,
          to: 180,
        });
        this.tone(t, { type: 'sine', f0: 170 * det, f1: 52, dur: 0.13, gain: type === 'clang' ? 0.09 : 0.14 });
        this.burst(t, { dur: 0.018, gain: 0.07, type: 'highpass', freq: 1600 });
        if (type === 'clang') {
          this.tone(t, { type: 'triangle', f0: 1180 * det, dur: 0.26, gain: 0.05 });
          this.tone(t, { type: 'triangle', f0: 1790 * det, dur: 0.18, gain: 0.04 });
          this.tone(t, { type: 'sine', f0: 2630 * det, dur: 0.11, gain: 0.035 });
        }
        return;
      }

      if (type === 'shoot') {
        this.tone(t, { type: 'triangle', f0: 880, f1: 260, dur: 0.09, gain: 0.05 });
        this.burst(t, { dur: 0.07, gain: 0.06, type: 'bandpass', freq: 1700, q: 1.4 });
        return;
      }

      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.connect(g);
      g.connect(this.out());

      if (type === 'click') {
        o.type = 'triangle';
        o.frequency.setValueAtTime(660, t);
        o.frequency.exponentialRampToValueAtTime(320, t + 0.04);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        o.start(t);
        this.track(o);
        o.stop(t + 0.05);
      } else if (type === 'slash') {
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(310, t);
        o.frequency.exponentialRampToValueAtTime(75, t + 0.08);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        o.start(t);
        this.track(o);
        o.stop(t + 0.09);
      } else if (type === 'laser') {
        o.type = 'triangle';
        o.frequency.setValueAtTime(880, t);
        o.frequency.exponentialRampToValueAtTime(175, t + 0.14);
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.start(t);
        this.track(o);
        o.stop(t + 0.16);
      } else if (type === 'hook') {
        o.type = 'square';
        o.frequency.setValueAtTime(520, t);
        o.frequency.exponentialRampToValueAtTime(140, t + 0.15);
        g.gain.setValueAtTime(0.065, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        o.start(t);
        this.track(o);
        o.stop(t + 0.17);
      } else if (type === 'heal') {
        o.type = 'sine';
        o.frequency.setValueAtTime(520, t);
        o.frequency.exponentialRampToValueAtTime(980, t + 0.22);
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        o.start(t);
        this.track(o);
        o.stop(t + 0.25);
      } else if (type === 'ult') {
        this.vib([20, 15, 35]);
        o.type = 'sine';
        o.frequency.setValueAtTime(160, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.42);
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        o.start(t);
        this.track(o);
        o.stop(t + 0.47);
      } else if (type === 'boom') {
        this.vib(25);
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(135, t);
        o.frequency.exponentialRampToValueAtTime(32, t + 0.24);
        g.gain.setValueAtTime(0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        o.start(t);
        this.track(o);
        o.stop(t + 0.27);
      }
    } catch {
      // ignore audio context errors
    }
  }
}

export const SFX = new SoundEngine();
