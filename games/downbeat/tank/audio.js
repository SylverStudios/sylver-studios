import { BEAT_MS } from "../core.mjs";

export function tankAudio() {
  let context;
  let ensemble;
  let kitBus;
  let drumBus;
  let muted = false;
  let origin = 0;
  let fallback = 0;
  let live = false;

  async function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) {
        return;
      }
      if (!context) {
        context = new Audio();
        ensemble = window.NightScore.create({ context, bpm: 60_000 / BEAT_MS });
        kitBus = context.createGain();
        kitBus.connect(context.destination);
        mute(muted);
      }
      if (context.state !== "running") {
        await context.resume();
      }
    } catch {
      return;
    }
  }

  function mute(next) {
    muted = next;
    ensemble?.setMuted(next);
    kitBus?.gain.setTargetAtTime(next ? 0 : 0.62, context.currentTime, 0.01);
  }

  function stop() {
    if (live) {
      ensemble.stop();
      drumBus.disconnect();
    }
    live = false;
  }

  function start(t, pickup = false) {
    stop();
    const eighth = BEAT_MS / 2;
    const tick = Math.max(0, Math.ceil(t / eighth - 1e-7));
    const lead = 85 + (pickup ? BEAT_MS : 0);
    fallback = performance.now() + lead - t;
    if (context?.state !== "running") {
      return;
    }
    live = true;
    origin = context.currentTime + (lead - t) / 1000;
    drumBus = context.createGain();
    drumBus.connect(kitBus);
    ensemble.start(origin + (tick * eighth) / 1000, tick);
    if (pickup) {
      cue("count", t - BEAT_MS, { step: 1, percussive: true });
      cue("count", t - BEAT_MS / 2, { step: 3, percussive: true });
    }
  }

  function time(now) {
    if (!live || context.state !== "running") {
      return now - fallback;
    }
    const out = context.getOutputTimestamp?.();
    const pointer = out?.performanceTime
      ? Math.min(context.currentTime, out.contextTime + (now - out.performanceTime) / 1000)
      : context.currentTime;
    return (pointer - origin) * 1000;
  }

  function cue(name, at, options) {
    if (live) {
      ensemble.cue(name, Math.max(context.currentTime, origin + at / 1000), options);
    }
  }

  function percussion(kit, key, timeMs, amount = 1) {
    if (!live) {
      return;
    }
    const at = Math.max(context.currentTime, origin + timeMs / 1000);
    const left = key === "q";
    const rim = kit === "shield" && !left;
    const pitch = rim ? 890 : kit === "shield" ? 76 : left ? 57 : 93;
    const length = rim ? 0.12 : left ? 0.25 : 0.18;
    const pan = context.createStereoPanner ? context.createStereoPanner() : context.createGain();
    if (pan.pan) {
      pan.pan.value = left ? -0.42 : 0.42;
    }
    pan.connect(drumBus);
    const parts = rim
      ? [
          [1, 0.16, length],
          [2.64, 0.095, 0.05],
          [4.1, 0.055, 0.028],
        ]
      : [
          [1, 0.29, length],
          [2.08, 0.12, length * 0.45],
          [5.37, 0.07, 0.044],
        ];
    parts.forEach(([ratio, level, duration], i) => {
      const osc = context.createOscillator();
      const amp = context.createGain();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(pitch * ratio * (rim ? 1.04 : 1.85), at);
      osc.frequency.exponentialRampToValueAtTime(pitch * ratio, at + duration * 0.45);
      amp.gain.setValueAtTime(0.0001, at);
      amp.gain.exponentialRampToValueAtTime(level * amount, at + 0.003);
      amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(amp).connect(pan);
      osc.start(at);
      osc.stop(at + duration);
      if (i === 0) {
        osc.onended = () => pan.disconnect();
      }
    });
  }

  return { unlock, mute, stop, start, time, cue, percussion };
}
