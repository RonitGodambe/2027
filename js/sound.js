// All audio is synthesised with the Web Audio API, so there are no files to load.
export function createSound() {
  let ctx, master, noise, enabled = false;

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const limiter = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(limiter).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function envelope(peak, attack, release, at, pan = 0) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p).connect(master);
    } else g.connect(master);
    return g;
  }

  function hiss(type, freq, at, length, out) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    src.connect(filter).connect(out);
    src.start(at, Math.random() * 0.5, length);
  }

  function tone(from, to, at, length, out, type = 'sine') {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + length);
    o.connect(out);
    o.start(at);
    o.stop(at + length + 0.05);
  }

  return {
    get enabled() { return enabled; },
    async toggle() {
      if (!ctx) init();
      enabled = !enabled;
      if (enabled) await ctx.resume();
      master.gain.setTargetAtTime(enabled ? 0.7 : 0, ctx.currentTime, 0.08);
      if (enabled) this.chime();
      return enabled;
    },
    launch(pan) {
      if (!enabled) return;
      const t = ctx.currentTime;
      tone(320, 1300, t, 0.8, envelope(0.035, 0.1, 0.7, t, pan));
    },
    boom(pan, size = 1, crackle = false) {
      if (!enabled) return;
      const t = ctx.currentTime + 0.08;
      tone(120, 34, t, 0.9, envelope(0.55 * size, 0.01, 0.9, t, pan));
      hiss('lowpass', 900, t, 1.4, envelope(0.4 * size, 0.008, 1.3, t, pan));
      const pops = crackle ? 40 : 12;
      for (let i = 0; i < pops; i++) {
        const at = t + 0.25 + Math.random() * 1.1;
        hiss('highpass', 3500, at, 0.03, envelope(0.07, 0.002, 0.03, at, pan + Math.random() - 0.5));
      }
    },
    chime() {
      if (!enabled) return;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        const at = ctx.currentTime + i * 0.11;
        tone(f, f, at, 2.2, envelope(0.07, 0.02, 2.1, at, (i - 2) / 4));
      });
    },
    suspend(hidden) {
      if (ctx && enabled) (hidden ? ctx.suspend() : ctx.resume());
    },
  };
}
