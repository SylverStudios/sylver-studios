// The display row: which WebGL renderer drew the game, how big its canvas is and how
// fast the browser delivered frames before play began. Kept apart from index.ts so
// tests can import it without the game.
import type { EventFields } from "./schema.ts";

const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** The two WebGL calls the renderer name needs. */
export interface RendererInfo {
  readonly RENDERER: number;
  getExtension(name: "WEBGL_debug_renderer_info"): { UNMASKED_RENDERER_WEBGL: number } | null;
  getParameter(name: number): string | number | null;
}

function rawName(gl: RendererInfo): string {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return typeof name === "string" ? name : "";
  } catch {
    return "";
  }
}

/** The WebGL renderer's name: unmasked where the browser allows, printable ASCII only. */
export function rendererName(gl: RendererInfo | undefined): string {
  const name = gl ? rawName(gl) : "";
  return name.replaceAll(/[^\u0020-\u007e]/g, "").slice(0, 128);
}

export function displayRow(
  gl: string,
  canvas: { width: number; height: number } | null | undefined,
  intervals: ReadonlyArray<number>,
): EventFields["display"] {
  const sorted = [...intervals].sort((a, b) => a - b);
  const mid = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0;
  return {
    gl,
    sw: SOFTWARE_GL.test(gl),
    cw: canvas?.width ?? 0,
    ch: canvas?.height ?? 0,
    hz: mid > 0 ? 1000 / mid : 0,
  };
}
