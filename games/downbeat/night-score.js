/* oxlint-disable curly, eqeqeq, unicorn/consistent-function-scoping, unicorn/numeric-separators-style -- Standalone Web Audio score kit. */
(function (global) {
  "use strict";

  function create(options) {
    options = options || {};
    const ctx = options.context;
    if (!ctx || !ctx.createGain) throw new TypeError("NightScore requires an AudioContext");
    let bpm = validBpm(options.bpm == null ? 116 : options.bpm);
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    master.gain.value = 0.8;
    master.connect(limiter);
    limiter.connect(options.destination || ctx.destination);
    let bus = makeBus();
    let timer = null;
    let nextTime = 0;
    let tick = 0;
    let running = false;
    let destroyed = false;
    const offline = typeof ctx.startRendering === "function" && typeof ctx.length === "number";

    function validBpm(value) {
      if (!Number.isFinite(value) || value < 40 || value > 240)
        throw new RangeError("bpm must be between 40 and 240");
      return value;
    }
    function makeBus() {
      const node = ctx.createGain();
      node.connect(master);
      return node;
    }
    function time(value) {
      if (value == null) return ctx.currentTime;
      if (!Number.isFinite(value)) throw new TypeError("time must be finite");
      return Math.max(ctx.currentTime, value);
    }
    function tone(at, midi, duration, velocity, type, target, bend) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      osc.type = type;
      osc.frequency.setValueAtTime(freq * (bend || 1), at);
      if (bend) osc.frequency.exponentialRampToValueAtTime(freq, at + 0.035);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(9000, freq * 5 + 700), at);
      filter.Q.value = 0.6;
      amp.gain.setValueAtTime(0.0001, at);
      amp.gain.exponentialRampToValueAtTime(velocity, at + 0.012);
      amp.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, velocity * 0.52),
        at + Math.min(0.09, duration * 0.45),
      );
      amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(filter);
      filter.connect(amp);
      amp.connect(target);
      osc.start(at);
      osc.stop(at + duration + 0.01);
    }
    function drum(at, kind, velocity, target) {
      if (kind === "kick") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(135, at);
        osc.frequency.exponentialRampToValueAtTime(43, at + 0.13);
        gain.gain.setValueAtTime(velocity, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.19);
        osc.connect(gain);
        gain.connect(target);
        osc.start(at);
        osc.stop(at + 0.2);
      } else {
        const length = Math.max(1, Math.floor(ctx.sampleRate * 0.11));
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let seed = (Math.floor(at * 10000) + 197) | 0;
        for (let i = 0; i < length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          data[i] =
            ((seed >>> 8) / 8388608 - 1) * Math.exp(-i / (length * (kind === "hat" ? 0.12 : 0.32)));
        }
        const source = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        source.buffer = buffer;
        filter.type = "highpass";
        filter.frequency.value = kind === "hat" ? 6500 : 1800;
        gain.gain.value = velocity;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(target);
        source.start(at);
      }
    }
    function step(at, index, target) {
      const eighth = index % 8;
      const bar = Math.floor(index / 8);
      const chord = [
        [45, 48, 52],
        [41, 45, 48],
        [43, 47, 50],
        [40, 43, 47],
      ][bar % 4];
      const beat = 60 / bpm;
      if (eighth === 0 || eighth === 3 || (eighth === 6 && bar % 2))
        drum(at, "kick", eighth === 0 ? 0.24 : 0.15, target);
      if (eighth === 2 || eighth === 6) drum(at, "snare", 0.12, target);
      if (eighth !== 7 || bar % 2) drum(at, "hat", eighth % 2 ? 0.026 : 0.038, target);
      if (eighth === 0 || eighth === 3 || eighth === 5 || (eighth === 7 && bar % 2)) {
        const note = chord[eighth === 5 ? 2 : 0] - 12 + (eighth === 7 ? 12 : 0);
        tone(at, note, beat * (eighth === 0 ? 0.7 : 0.38), 0.13, "triangle", target);
      }
      if (bar % 2 === 0 && (eighth === 1 || eighth === 4 || eighth === 7)) {
        const note = chord[eighth === 1 ? 1 : eighth === 4 ? 2 : 0] + 12;
        tone(at, note, beat * 0.62, 0.036, "triangle", target);
        tone(at + 0.013, note + 12, beat * 0.32, 0.011, "sine", target);
      } else if (bar % 2 === 1 && (eighth === 0 || eighth === 5)) {
        chord.forEach((note, i) =>
          tone(at + i * 0.008, note + 12, beat * 0.9, 0.016, "sine", target),
        );
      }
    }
    function schedule() {
      if (!running) return;
      const horizon = offline ? ctx.length / ctx.sampleRate : ctx.currentTime + 0.18;
      while (nextTime < horizon) {
        step(nextTime, tick++, bus);
        nextTime += 30 / bpm;
      }
    }
    function start(at, startTick = 0) {
      if (destroyed) throw new Error("NightScore has been destroyed");
      if (running) return;
      running = true;
      nextTime = time(at);
      tick = startTick;
      schedule();
      if (!offline) timer = setInterval(schedule, 25);
    }
    function cue(name, at, opts) {
      if (destroyed) throw new Error("NightScore has been destroyed");
      at = time(at);
      opts = opts || {};
      const beat = 60 / bpm;
      const out = bus;
      if (name === "tank") {
        tone(at, 52, 0.17, 0.09, "triangle", out, 1.6);
        tone(at, 59, 0.22, 0.065, "sine", out);
        drum(at, "snare", 0.045, out);
      } else if (name === "healer") {
        [69, 76, 81].forEach((n, i) => tone(at + i * 0.055, n, 0.3, 0.043, "sine", out));
      } else if (name === "archer") {
        tone(at, 76, 0.12, 0.055, "triangle", out, 0.7);
        tone(at + 0.075, 83, 0.16, 0.045, "sine", out);
      } else if (name === "count") {
        const count = opts.step == null ? 0 : opts.step;
        if (!Number.isInteger(count) || count < 0 || count > 3)
          throw new RangeError("count step must be 0–3");
        tone(at, [57, 60, 64, 69][count], 0.16, 0.052 + count * 0.012, "triangle", out);
        if (opts.percussive === true) drum(at, count === 3 ? "snare" : "hat", 0.063, out);
        if (count === 3) tone(at, 57, 0.24, 0.055, "sine", out);
      } else if (name === "impact") {
        drum(at, "kick", 0.3, out);
        drum(at, "snare", 0.16, out);
        tone(at, 43, 0.38, 0.12, "triangle", out, 1.8);
      } else if (name === "miss") {
        tone(at, 55, 0.15, 0.035, "sine", out, 1.15);
      } else if (name === "win" || name === "loss") {
        const notes = name === "win" ? [60, 64, 67, 72] : [60, 59, 55, 52];
        notes.forEach((n, i) => tone(at + i * beat * 0.35, n, 0.36, 0.055, "triangle", out));
      } else {
        throw new RangeError("Unknown NightScore cue: " + name);
      }
    }
    function stop(at) {
      at = time(at);
      running = false;
      if (timer !== null) clearInterval(timer);
      timer = null;
      const old = bus;
      old.gain.cancelScheduledValues(at);
      old.gain.setValueAtTime(1, at);
      old.gain.linearRampToValueAtTime(0, at + 0.012);
      bus = makeBus();
      if (!offline) setTimeout(() => old.disconnect(), (at - ctx.currentTime) * 1000 + 20);
    }
    function setMuted(muted) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.01);
    }
    function setBpm(value) {
      bpm = validBpm(value);
    }
    function destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      master.disconnect();
      limiter.disconnect();
    }
    return { start, cue, stop, setMuted, setBpm, destroy };
  }
  global.NightScore = Object.freeze({ create });
})(globalThis);
