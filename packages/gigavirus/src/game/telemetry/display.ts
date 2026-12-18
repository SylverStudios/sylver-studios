// The display row: which renderer drew the game, on what GPU, how big its canvas is and
// how fast the browser delivered frames before play began; and the slow-device watch.
// Kept apart from index.ts so tests can import it without the game.
import type { EventFields } from "./schema.ts";

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|basic render|software/i;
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
    sw: SOFTWARE_GL.test(info.gl),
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
    };
  }

  private reset(): void {
    this.frames = 0;
    this.rawMs = 0;
    this.workMs = 0;
    this.unfocused = 0;
  }
}
