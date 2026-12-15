import Phaser from "phaser";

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
