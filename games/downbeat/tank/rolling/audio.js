export function rollingAudio() {
  let ctx;
  let mixer;
  let drumBus;
  let score;
  let tempo;
  let origin = 0;
  let fallback = 0;
  let active = false;
  let muted = false;
  let hatBuffer;

  async function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) {
        return;
      }
      if (!ctx) {
        ctx = new Audio();
        mixer = ctx.createGain();
        mixer.gain.value = muted ? 0 : 0.72;
        mixer.connect(ctx.destination);
        const length = Math.floor(ctx.sampleRate * 0.4);
        hatBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = hatBuffer.getChannelData(0);
        let seed = 1877;
        for (let i = 0; i < length; i++) {
          seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
          data[i] = (seed / 4_294_967_296) * 2 - 1;
        }
      }
      if (ctx.state !== "running") {
        await ctx.resume();
      }
    } catch {
      return;
    }
  }

  function stop() {
    if (active) {
      score.stop();
      drumBus.disconnect();
    }
    active = false;
  }

  function start(meter, clock, pickup = false) {
    stop();
    const tick = Math.max(0, Math.ceil((clock * 2) / meter.beat - 1e-7));
    const lead = 85 + (pickup ? meter.beat : 0);
    fallback = performance.now() + lead - clock;
    if (ctx?.state !== "running") {
      return;
    }
    if (tempo !== meter.bpm) {
      score?.destroy();
      score = window.NightScore.create({ context: ctx, bpm: meter.bpm, destination: mixer });
      tempo = meter.bpm;
    }
    active = true;
    origin = ctx.currentTime + (lead - clock) / 1000;
    drumBus = ctx.createGain();
    drumBus.connect(mixer);
    score.start(origin + (tick * meter.beat) / 2000, tick);
    if (pickup) {
      cue("count", clock - meter.beat, { step: 1, percussive: true });
      cue("count", clock - meter.beat / 2, { step: 3, percussive: true });
    }
  }

  function time(now) {
    if (!active || ctx.state !== "running") {
      return now - fallback;
    }
    const out = ctx.getOutputTimestamp?.();
    const pointer = out?.performanceTime
      ? Math.min(ctx.currentTime, out.contextTime + (now - out.performanceTime) / 1000)
      : ctx.currentTime;
    return (pointer - origin) * 1000;
  }

  function when(at) {
    return Math.max(ctx.currentTime, origin + at / 1000);
  }

  function cue(name, at, options) {
    if (active) {
      score.cue(name, when(at), options);
    }
  }

  function tone(at, freq, seconds, level, type = "sine", destination = drumBus) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * 1.5, at);
    osc.frequency.exponentialRampToValueAtTime(freq, at + seconds / 2);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(level, at + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(amp).connect(destination);
    osc.start(at);
    osc.stop(at + seconds);
    return osc;
  }

  function metal(at, duration, level, filterHz) {
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = hatBuffer;
    filter.type = "highpass";
    filter.frequency.value = filterHz;
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(filter).connect(gain).connect(drumBus);
    src.start(at);
    src.stop(at + duration);
  }

  function hand(kit, key, clock, amount = 1) {
    if (!active) {
      return;
    }
    const at = when(clock);
    const q = key === "q";
    const rim = kit === "shield" && !q;
    const freq = rim ? 765 : kit === "shield" ? 73 : q ? 55 : 91;
    const pan = ctx.createStereoPanner();
    pan.pan.value = q ? -0.45 : 0.45;
    pan.connect(drumBus);
    const body = tone(at, freq, rim ? 0.105 : 0.24, (rim ? 0.14 : 0.28) * amount, "sine", pan);
    tone(at, freq * (rim ? 2.61 : 2.13), 0.055, 0.07 * amount, "triangle", pan);
    body.onended = () => pan.disconnect();
  }

  function accent(clock) {
    if (active) {
      const at = when(clock);
      metal(at, 0.34, 0.19, 3700);
      tone(at, 368, 0.14, 0.07, "triangle");
    }
  }

  function backing(mode, eighth, clock) {
    if (!active) {
      return;
    }
    const at = when(clock);
    if (mode === "brace") {
      if (eighth === 0 || eighth === 4) {
        tone(at, 58, 0.23, 0.12);
        metal(at, 0.075, 0.045, 3200);
      }
    } else if (mode === "fill") {
      metal(at, eighth % 2 ? 0.17 : 0.052, eighth % 2 ? 0.08 : 0.046, 5600);
      if (eighth === 0 || eighth === 5 || eighth === 7) {
        tone(at, eighth === 0 ? 64 : 103, 0.18, 0.115);
      }
    } else {
      metal(at, eighth % 2 ? 0.085 : 0.034, eighth % 2 ? 0.095 : 0.055, 6300);
      if (eighth === 2 || eighth === 6) {
        tone(at, 170, 0.074, 0.055, "triangle");
      }
    }
  }

  return {
    unlock,
    start,
    stop,
    time,
    hand,
    cue,
    accent,
    backing,
    mute(value) {
      muted = value;
      mixer?.gain.setTargetAtTime(value ? 0 : 0.72, ctx.currentTime, 0.01);
    },
  };
}
