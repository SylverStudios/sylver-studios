import { BEAT_MS } from "./core.mjs";

export function createSound() {
  let ctx;
  let score;
  let muted = false;
  let origin = 0;
  let fallbackOrigin = 0;
  let running = false;

  function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio || !window.NightScore) {
        return Promise.resolve();
      }
      if (!ctx) {
        ctx = new Audio();
        score = window.NightScore.create({
          context: ctx,
          bpm: 60_000 / BEAT_MS,
          destination: ctx.destination,
        });
        score.setMuted(muted);
      }
      if (ctx.state !== "running") {
        return ctx.resume().catch(() => {});
      }
    } catch {
      return Promise.resolve();
    }
    return Promise.resolve();
  }

  function stop() {
    if (!running) {
      return;
    }
    running = false;
    score.stop();
  }

  function start(elapsedMs = 0) {
    stop();
    const lead = 0.075;
    fallbackOrigin = performance.now() + lead * 1000 - elapsedMs;
    if (!score || ctx.state !== "running") {
      return;
    }
    running = true;
    origin = ctx.currentTime + lead - elapsedMs / 1000;
    const nextBar = Math.ceil(elapsedMs / (BEAT_MS * 4) - 1e-7) * (BEAT_MS * 4);
    score.start(origin + nextBar / 1000);
  }

  function elapsed(now) {
    if (!running || ctx.state !== "running") {
      return now - fallbackOrigin;
    }
    const output = ctx.getOutputTimestamp?.();
    const pointer = output?.performanceTime
      ? Math.min(ctx.currentTime, output.contextTime + (now - output.performanceTime) / 1000)
      : ctx.currentTime;
    return (pointer - origin) * 1000;
  }

  function cue(name, atMs, options = {}) {
    if (!running) {
      return;
    }
    const at = Math.max(origin + atMs / 1000, ctx.currentTime);
    score.cue(name, at, options);
  }

  return {
    unlock,
    elapsed,
    start,
    cue,
    stop,
    setMuted(value) {
      muted = value;
      score?.setMuted(muted);
    },
  };
}
