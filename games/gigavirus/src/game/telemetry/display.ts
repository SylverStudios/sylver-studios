// The display row: which renderer drew the game, on what GPU, how big its canvas is and
// how fast the browser delivered frames before play began; and the slow-device watch.
// Kept apart from index.ts so tests can import it without the game.
import type { EventFields } from "./schema.ts";

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** Whether a GPU name, as WebGL reports it, is a software renderer. */
export function softwareGl(name: string): boolean {
  return SOFTWARE_GL.test(name);
}
/** Phaser's renderer type constants: CANVAS is 1 and WEBGL 2. */
function rendererKind(type: number | undefined): string {
  if (type === 2) {
    return "webgl";
  }
  return type === 1 ? "canvas" : "none";
}
/** A device is slow when its raw frame rate stays under this... */
export const SLOW_FPS = 30;
/** ...over a visible stretch this long. */
export const SLOW_WINDOW_MS = 5000;
/** A single visible frame longer than this is a hitch... */
export const HITCH_MS = 250;
/** ...reported at most this many times a session. */
export const HITCH_CAP = 6;

/** The WebGL calls the display row needs. */
export interface RendererInfo {
  readonly RENDERER: number;
  readonly VENDOR: number;
  readonly MAX_TEXTURE_SIZE: number;
  getExtension(
    name: "WEBGL_debug_renderer_info",
  ): { UNMASKED_RENDERER_WEBGL: number; UNMASKED_VENDOR_WEBGL: number } | null;
  getParameter(name: number): string | number | null;
}

export interface GlInfo {
  gl: string;
  vendor: string;
  maxTex: number;
}

function text(v: string | number | null): string {
  return typeof v === "string" ? v.replaceAll(/[^\u0020-\u007e]/g, "").slice(0, 128) : "";
}

/** The GPU as WebGL names it, unmasked where the browser allows, and its largest texture. */
export function glInfo(gl: RendererInfo | undefined): GlInfo {
  if (!gl) {
    return { gl: "", vendor: "", maxTex: 0 };
  }
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const size = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return {
      gl: text(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      vendor: text(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
      maxTex: typeof size === "number" ? size : 0,
    };
  } catch {
    return { gl: "", vendor: "", maxTex: 0 };
  }
}

export function displayRow(
  info: GlInfo,
  rendererType: number | undefined,
  canvas: { width: number; height: number } | null | undefined,
  intervals: ReadonlyArray<number>,
): EventFields["display"] {
  const sorted = [...intervals].sort((a, b) => a - b);
  const mid = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0;
  return {
    renderer: rendererKind(rendererType),
    ...info,
    sw: softwareGl(info.gl),
    cw: canvas?.width ?? 0,
    ch: canvas?.height ?? 0,
    hz: mid > 0 ? 1000 / mid : 0,
  };
}

/** Watches visible frames for a stretch whose raw frame rate stays under SLOW_FPS; reports it once. */
export class SlowWatch {
  private frames = 0;
  private rawMs = 0;
  private workMs = 0;
  private unfocused = 0;
  private longest = 0;
  private done = false;

  frame(
    rawMs: number,
    workMs: number,
    visible: boolean,
    focused: boolean,
  ): EventFields["slowDevice"] | null {
    if (this.done) {
      return null;
    }
    if (!visible || rawMs <= 0) {
      this.reset();
      return null;
    }
    this.frames++;
    this.rawMs += rawMs;
    this.workMs += workMs;
    this.unfocused += focused ? 0 : 1;
    this.longest = Math.max(this.longest, rawMs);
    const fps = (1000 * this.frames) / this.rawMs;
    if (fps >= SLOW_FPS && this.frames > 1) {
      this.reset();
      return null;
    }
    if (this.rawMs < SLOW_WINDOW_MS) {
      return null;
    }
    this.done = true;
    return {
      rawFps: fps,
      work: this.workMs / this.frames,
      unfocused: this.unfocused / this.frames,
      s: this.rawMs / 1000,
      hitch: this.longest,
    };
  }

  reset(): void {
    this.frames = 0;
    this.rawMs = 0;
    this.workMs = 0;
    this.unfocused = 0;
    this.longest = 0;
  }
}

/** Visible frames timed for the display row's frame rate. */
export const DISPLAY_FRAMES = 60;

/** What one frame gave the display row and the slow-device watch. */
export interface DiagnosticResult {
  /** The display row's first DISPLAY_FRAMES timed frames just completed. */
  timed: boolean;
  /** The slow-device row, on the frame that tripped it. */
  slow: EventFields["slowDevice"] | null;
  /** This frame was a hitch to report: its raw interval, the game's work in it, focus, and the session's count so far. */
  hitch: { ms: number; work: number; focused: boolean; n: number } | null;
}

/** One frame as the display row and the slow-device watch see it. */
export interface DiagnosticFrame {
  rawMs: number;
  workMs: number;
  visible: boolean;
  focused: boolean;
  /** The Title or a run is up: loading is over. */
  inGame: boolean;
}

/**
 * Frame timing for the display row's frame rate and the slow-device row. Neither counts
 * a frame before the first focused one from the Title or a run onward, so loading and a
 * phone's untouched, throttled first seconds cannot pass for the device's real pace.
 */
export class FrameDiagnostics {
  private armed = false;
  private readonly intervals: Array<number> = [];
  private readonly slow = new SlowWatch();
  private hitches = 0;
  private wasVisible = false;

  frame(f: DiagnosticFrame): DiagnosticResult {
    const shown = this.armed && this.wasVisible && f.visible;
    this.armed ||= f.focused && f.inGame;
    this.wasVisible = f.visible;
    if (!this.armed) {
      return { timed: false, slow: null, hitch: null };
    }
    let hitch: DiagnosticResult["hitch"] = null;
    if (shown && f.rawMs > HITCH_MS && this.hitches < HITCH_CAP) {
      this.hitches++;
      hitch = { ms: f.rawMs, work: f.workMs, focused: f.focused, n: this.hitches };
    }
    let timed = false;
    if (f.visible && f.rawMs > 0 && this.intervals.length < DISPLAY_FRAMES) {
      this.intervals.push(f.rawMs);
      timed = this.intervals.length === DISPLAY_FRAMES;
    }
    return { timed, slow: this.slow.frame(f.rawMs, f.workMs, f.visible, f.focused), hitch };
  }

  /** The frames timed so far, for the display row's `hz`; none before the gate opens. */
  get timedIntervals(): ReadonlyArray<number> {
    return this.intervals;
  }
}
