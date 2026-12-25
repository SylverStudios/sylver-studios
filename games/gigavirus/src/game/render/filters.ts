import Phaser from "phaser";
import { glInfo, softwareGl } from "../telemetry/display.ts";

const CA_FRAG = `
#pragma phaserTemplate(shaderName)
precision mediump float;
uniform sampler2D uMainSampler;
uniform float uAmount;
uniform vec2 uCenter;
varying vec2 outTexCoord;
void main() {
  vec2 dir = outTexCoord - uCenter;
  float d = length(dir);
  vec2 off = dir * uAmount * (0.4 + d * 1.6);
  vec4 c = texture2D(uMainSampler, outTexCoord);
  float r = texture2D(uMainSampler, outTexCoord + off).r;
  float b = texture2D(uMainSampler, outTexCoord - off).b;
  gl_FragColor = vec4(r, c.g, b, c.a);
}
`;

const HALF_FRAG = `
#pragma phaserTemplate(shaderName)
precision mediump float;
uniform sampler2D uMainSampler;
varying vec2 outTexCoord;
void main() {
  gl_FragColor = texture2D(uMainSampler, outTexCoord);
}
`;

/** The world camera's bloom: bright pixels past `threshold`, blurred and added back at `amount`. */
export const BLOOM = { threshold: 0.62, radius: 3, steps: 4, amount: 0.85 };

const chromatic = new WeakMap<Phaser.Filters.Controller, ChromaticController>();

export class ChromaticController extends Phaser.Filters.Controller {
  amount = 0;
  centerX = 0.5;
  centerY = 0.5;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, "GigaChromatic");
    chromatic.set(this, this);
  }
}

class ChromaticNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super("GigaChromatic", manager, undefined, CA_FRAG);
  }

  override setupUniforms(
    controller: Phaser.Filters.Controller,
    drawingContext: Phaser.Renderer.WebGL.DrawingContext,
  ): void {
    void drawingContext;
    const c = chromatic.get(controller);
    this.programManager.setUniform("uAmount", c?.amount ?? 0);
    this.programManager.setUniform("uCenter", [c?.centerX ?? 0.5, c?.centerY ?? 0.5]);
  }
}

/** Halves the size of the image passing through it, so the filters after it run on a quarter of the pixels. */
class HalfSize extends Phaser.Filters.Controller {
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, "GigaHalf");
  }
}

class HalfSizeNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super("GigaHalf", manager, undefined, HALF_FRAG);
  }

  override run(
    controller: Phaser.Filters.Controller,
    input: Phaser.Renderer.WebGL.DrawingContext,
    output?: Phaser.Renderer.WebGL.DrawingContext,
    padding?: Phaser.Geom.Rectangle,
  ): Phaser.Renderer.WebGL.DrawingContext {
    const half =
      output ??
      this.manager.renderer.drawingContextPool.get(
        Math.ceil(input.width / 2),
        Math.ceil(input.height / 2),
      );
    return super.run(controller, input, half, padding);
  }
}

/**
 * Adds the bloom to a camera. On a dense screen the threshold still reads every
 * pixel, then the blur runs at quarter size with a quarter of the radius, which keeps the
 * glow's on-screen spread.
 */
export function addBloom(
  camera: Phaser.Cameras.Scene2D.Camera,
  quarter: boolean,
): Phaser.Filters.ParallelFilters {
  const bloom = camera.filters.external.addParallelFilters();
  bloom.top.addThreshold(BLOOM.threshold, 1);
  const scale = quarter ? 0.25 : 1;
  if (scale < 1) {
    bloom.top.add(new HalfSize(camera));
    bloom.top.add(new HalfSize(camera));
  }
  const radius = BLOOM.radius * scale;
  bloom.top.addBlur(0, radius, radius, 1, 0xff_ff_ff, BLOOM.steps);
  bloom.blend.blendMode = Phaser.BlendModes.ADD;
  bloom.blend.amount = BLOOM.amount;
  return bloom;
}

/** Whether the game draws on a software renderer (the display row's `sw`). */
export function softwareRenderer(
  renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer | null,
): boolean {
  return renderer !== null && "gl" in renderer && softwareGl(glInfo(renderer.gl).gl);
}

export function registerFilters(
  renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer | null,
): boolean {
  if (!renderer || !("renderNodes" in renderer)) {
    return false;
  }
  const nodes = renderer.renderNodes;
  if (!nodes.hasNode("GigaChromatic")) {
    nodes.addNodeConstructor("GigaChromatic", ChromaticNode);
  }
  if (!nodes.hasNode("GigaHalf")) {
    nodes.addNodeConstructor("GigaHalf", HalfSizeNode);
  }
  keepAlphaOnAdd(renderer);
  return true;
}

function keepAlphaOnAdd(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
  const gl = renderer.gl;
  const add = renderer.blendModes[Phaser.BlendModes.ADD];
  if (add) {
    add.func = [gl.ONE, gl.ONE, gl.ZERO, gl.ONE];
  }
}
