// Synthesized WebAudio sound effects only — no audio files, no network, no dependencies.
// The AudioContext is created lazily on the first user gesture (unlock() is called from a
// keydown / pointerdown handler in main.js) and never before one, so nothing autoplays and
// headless screenshot runs — which never create this module at all — stay silent with zero
// console errors. Every call is guarded: no AudioContext support, a suspended context, or
// any throw just makes that sound a no-op. M toggles mute.

export function createArcadeSound() {
  let context = null;
  let master = null;
  let muted = false;
  let crackleTimer = 0;

  function ensure() {
    try {
      if (!context) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        context = new AudioContextClass();
        master = context.createGain();
        master.gain.value = muted ? 0 : 0.35;
        master.connect(context.destination);
      }
      if (context.state === 'suspended') void context.resume();
      return context;
    } catch {
      return null;
    }
  }

  /** A short oscillator blip, optionally sliding down/up in pitch. */
  function tone(frequency, duration, type, volume, slideTo) {
    const ctx = context;
    if (!ctx || !master) return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
      if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + duration);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start();
      oscillator.stop(ctx.currentTime + duration + 0.02);
    } catch {
      // A failed blip is silence, never an error on screen.
    }
  }

  /** A burst of filtered noise — a chop, a thud, a fire pop. */
  function noiseBurst(duration, filterFrequency, volume, type) {
    const ctx = context;
    if (!ctx || !master) return;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = type || 'lowpass';
      filter.frequency.value = filterFrequency;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start();
    } catch {
      // Silence, never an error.
    }
  }

  return {
    /** Create / resume the context. Call only from a user gesture. */
    unlock() {
      ensure();
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.35;
      return muted;
    },
    click() {
      if (muted || !ensure()) return;
      tone(880, 0.06, 'square', 0.12);
    },
    chop() {
      if (muted || !ensure()) return;
      noiseBurst(0.09, 900, 0.5);
      tone(110, 0.12, 'triangle', 0.3, 60);
    },
    pickup() {
      if (muted || !ensure()) return;
      tone(660, 0.09, 'sine', 0.25);
      setTimeout(() => tone(880, 0.12, 'sine', 0.22), 70);
    },
    eat() {
      if (muted || !ensure()) return;
      tone(520, 0.08, 'sine', 0.2, 700);
      setTimeout(() => tone(700, 0.1, 'sine', 0.18), 80);
    },
    build() {
      if (muted || !ensure()) return;
      noiseBurst(0.12, 500, 0.5);
      tone(180, 0.18, 'triangle', 0.3, 90);
      setTimeout(() => tone(660, 0.08, 'square', 0.1), 120);
    },
    growl() {
      if (muted || !ensure()) return;
      const ctx = context;
      try {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(58, ctx.currentTime);
        oscillator.frequency.linearRampToValueAtTime(46, ctx.currentTime + 0.6);
        filter.type = 'lowpass';
        filter.frequency.value = 320;
        gain.gain.setValueAtTime(0.22, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
        // A slow wobble on the gain so the growl snarls instead of humming.
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 11;
        lfoGain.gain.value = 0.08;
        lfo.connect(lfoGain);
        lfoGain.connect(gain.gain);
        oscillator.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        oscillator.start();
        lfo.start();
        oscillator.stop(ctx.currentTime + 0.72);
        lfo.stop(ctx.currentTime + 0.72);
      } catch {
        // Silence, never an error.
      }
    },
    bite() {
      if (muted || !ensure()) return;
      noiseBurst(0.14, 700, 0.55);
      tone(140, 0.16, 'triangle', 0.35, 55);
    },
    kill() {
      if (muted || !ensure()) return;
      tone(392, 0.12, 'triangle', 0.22, 196);
      setTimeout(() => tone(523, 0.16, 'triangle', 0.2), 110);
    },
    /** A life is lost: three descending notes, arcade game-over sting in miniature. */
    life() {
      if (muted || !ensure()) return;
      tone(392, 0.16, 'triangle', 0.25);
      setTimeout(() => tone(311, 0.16, 'triangle', 0.25), 140);
      setTimeout(() => tone(233, 0.28, 'triangle', 0.25), 280);
    },
    day() {
      if (muted || !ensure()) return;
      tone(523, 0.14, 'sine', 0.2);
      setTimeout(() => tone(659, 0.14, 'sine', 0.2), 120);
      setTimeout(() => tone(784, 0.22, 'sine', 0.2), 240);
    },
    /** Random fire pops while the survivor stands near a lit campfire; silent otherwise. */
    crackleTick(dt, nearFire) {
      if (!context || muted || !nearFire) return;
      crackleTimer -= dt;
      if (crackleTimer <= 0) {
        crackleTimer = 0.1 + Math.random() * 0.4;
        noiseBurst(0.03 + Math.random() * 0.04, 1800 + Math.random() * 2200, 0.1 + Math.random() * 0.12, 'bandpass');
      }
    },
  };
}
