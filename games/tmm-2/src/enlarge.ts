import Phaser from "phaser";
import type { View } from "./display.ts";

/** Behind everything that the game draws. */
const BACKDROP = 0x3a_14_20;

const SQUARE = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;

/**
 * At two and a half, two pixels of the game are five of the screen, so the one in the middle belongs to
 * neither. In a picture it always goes to the same side. Beside a letter it goes to the stroke, or else the
 * strokes of one word would be two wide here and three wide there. This says, for every pixel of the game,
 * whose the one on its right is (red) and the one under it (green). `start` marks the letters.
 */
const CLAIMS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D game;
out vec4 color;

vec4 at(ivec2 p) {
  return texelFetch(game, clamp(p, ivec2(0), textureSize(game, 0) - 1), 0);
}
bool ink(vec4 dot) {
  return dot.a < 0.99;
}
bool alike(vec4 a, vec4 b) {
  vec3 apart = abs(a.rgb - b.rgb);
  return ink(a) == ink(b) && apart.r + apart.g + apart.b < 0.16;
}
bool thin(ivec2 p, ivec2 way) {
  return !alike(at(p), at(p - way)) && !alike(at(p), at(p + way));
}
/** Part of a stroke that is one dot wide this way, also where another stroke meets it. */
bool stroke(ivec2 p, ivec2 way) {
  vec4 dot = at(p);
  ivec2 on = way.yx;
  return ink(dot) && (thin(p, way) ||
    (alike(dot, at(p - on)) && thin(p - on, way)) ||
    (alike(dot, at(p + on)) && thin(p + on, way)));
}
/** Whose the pixel between a dot and the next one is: -1 is that dot's, 1 the next one's, and 0 nobody's. */
int claim(ivec2 p, ivec2 way) {
  vec4 a = at(p);
  vec4 b = at(p + way);
  if (alike(a, b) || !(ink(a) || ink(b))) {
    return 0;
  }
  bool first = stroke(p, way);
  bool second = stroke(p + way, way);
  if (first != second) {
    return second ? 1 : -1;
  }
  if (!first) {
    return 0;
  }
  // A letter and its rim are both as thin as can be. There is less of the letter.
  int more = 0;
  for (int i = -1; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) {
      vec4 near = at(p + way * i + way.yx * j);
      more += int(alike(a, near)) - int(alike(b, near));
    }
  }
  return more >= 0 ? 1 : -1;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  color = vec4(ivec4(claim(p, ivec2(1, 0)), claim(p, ivec2(0, 1)), 0, 1) + 1) / 2.0;
}`;

const SHARE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D game;
uniform highp sampler2D claims;
uniform int pair;
uniform int tall;
out vec4 color;

ivec2 claim(ivec2 p) {
  return ivec2(texelFetch(claims, min(p, textureSize(claims, 0) - 1), 0).rg * 2.0 + 0.5) - 1;
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.x, tall - 1 - int(gl_FragCoord.y));
  ivec2 within = pixel % pair;
  ivec2 dot = pixel / pair * 2 + ivec2(greaterThan(within, ivec2(pair / 2)));
  bvec2 shared = equal(within, ivec2(pair / 2));
  if (shared.y) {
    int whose = claim(dot).g;
    if (whose == 0 && shared.x) {
      whose = claim(dot + ivec2(1, 0)).g;
    }
    dot.y += whose < 0 ? 0 : 1;
  }
  if (shared.x && claim(dot).r >= 0) {
    dot.x += 1;
  }
  color = vec4(texelFetch(game, min(dot, textureSize(game, 0) - 1), 0).rgb, 1.0);
}`;

function program(gl: WebGL2RenderingContext, paint: string): WebGLProgram | null {
  const made = gl.createProgram();
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, SQUARE],
    [gl.FRAGMENT_SHADER, paint],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null;
}

/**
 * Whether the browser draws without a graphics card. This would then take longer than all the rest of a frame.
 * Chrome lets `failIfMajorPerformanceCaveat` through there, so it has to be asked what it draws with.
 */
function inSoftware(gl: WebGL2RenderingContext): boolean {
  const named = gl.getExtension("WEBGL_debug_renderer_info");
  const name = named ? String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) : "";
  return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);
}

/** Draws a canvas on another, so many times as large. Null if the browser cannot. */
function painter(
  gl: WebGL2RenderingContext,
  game: HTMLCanvasElement,
): ((view: View) => void) | null {
  const claims = program(gl, CLAIMS);
  const share = program(gl, SHARE);
  if (!claims || !share) {
    return null;
  }
  const [, whose] = [0, 1].map((unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    return texture;
  });
  if (!whose) {
    return null;
  }
  const aside = gl.createFramebuffer();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.useProgram(share);
  gl.uniform1i(gl.getUniformLocation(share, "claims"), 1);
  const pair = gl.getUniformLocation(share, "pair");
  const tall = gl.getUniformLocation(share, "tall");
  const size = { width: 0, height: 0 };
  return ({ scale }) => {
    const { width, height } = game;
    if (size.width !== width || size.height !== height) {
      Object.assign(size, { width, height });
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, aside);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, whose, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, game);

    gl.bindFramebuffer(gl.FRAMEBUFFER, aside);
    gl.viewport(0, 0, width, height);
    gl.useProgram(claims);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(share);
    gl.uniform1i(pair, scale * 2);
    gl.uniform1i(tall, gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/**
 * Blows the game up where a pixel of it is one and a half or two and a half of the screen, on a canvas laid
 * over the game's own. At a whole number the browser does that evenly by itself, and this stays out of it.
 */
export class Enlarger {
  private readonly game: Phaser.Game;
  private readonly canvas = document.createElement("canvas");
  private paint: ((view: View) => void) | null = null;
  private view: View;
  private print = 0;

  constructor(game: Phaser.Game, view: View) {
    this.game = game;
    this.view = view;
    Object.assign(this.canvas.style, { position: "fixed", inset: "0", pointerEvents: "none" });
    this.canvas.addEventListener("webglcontextlost", () => {
      this.paint = null;
      this.fit(this.view);
    });
    game.events.once(Phaser.Core.Events.READY, () => this.start());
    game.events.on(Phaser.Core.Events.POST_RENDER, () => this.draw());
  }

  /** The letters take away from how solid the picture is, and whatever is drawn over them gives it back. */
  private start(): void {
    const { renderer } = this.game;
    if (!("gl" in renderer)) {
      return;
    }
    const { ONE, ZERO, ONE_MINUS_SRC_ALPHA, FUNC_ADD } = renderer.gl;
    Object.assign(renderer.config, {
      backgroundColor: Phaser.Display.Color.ValueToColor(BACKDROP),
    });
    this.print = renderer.addBlendMode([ONE, ONE_MINUS_SRC_ALPHA], FUNC_ADD);
    renderer.blendModes[this.print]!.func = [ONE, ONE_MINUS_SRC_ALPHA, ZERO, ONE_MINUS_SRC_ALPHA];
    renderer.blendModes[Phaser.BlendModes.ADD]!.func = [ONE, ONE, ZERO, ONE];
    const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
    this.paint = gl && !inSoftware(gl) ? painter(gl, this.game.canvas) : null;
    this.fit(this.view);
  }

  fit(view: View): void {
    this.view = view;
    const { canvas } = this;
    const uneven = this.paint !== null && view.scale > 1 && view.scale % 1 !== 0;
    Object.assign(Phaser.GameObjects.BitmapText.prototype, { _blendMode: uneven ? this.print : 0 });
    if (!uneven) {
      canvas.remove();
      return;
    }
    const dpr = view.scale / view.zoom;
    canvas.width = Math.ceil(window.innerWidth * dpr);
    canvas.height = Math.ceil(window.innerHeight * dpr);
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    this.game.canvas.after(canvas);
  }

  private draw(): void {
    // Until then the page that counts Father's money lies over it.
    if (this.canvas.isConnected && document.body.dataset["ready"]) {
      this.paint?.(this.view);
    }
  }
}
