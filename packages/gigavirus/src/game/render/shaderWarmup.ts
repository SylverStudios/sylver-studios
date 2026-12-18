// Compiles the sprite batch's shader variants behind the loading screen. Phaser builds one
// program per texture count a batch needs, and one without the smooth-pixel-art sampling
// for render textures, each compiled the first frame it comes up, which froze the first
// draft for up to seconds on desktop.
import type Phaser from "phaser";

type QuadBatch = Phaser.Renderer.WebGL.RenderNodes.BatchHandlerQuad;

function isQuadBatch(node: Phaser.Renderer.WebGL.RenderNodes.RenderNode | null): node is QuadBatch {
  return node !== null && "finalizeTextureCount" in node && "renderOptions" in node;
}

function build(node: QuadBatch, smoothPixelArt: boolean, counts: number): void {
  node.updateRenderOptions({ ...node.renderOptions, smoothPixelArt });
  node.updateShaderConfig();
  for (let count = 1; count <= counts; count++) {
    node.finalizeTextureCount(count);
    node.programManager.getCurrentProgramSuite();
  }
}

/**
 * Builds the quad batch's smooth-pixel-art program for every texture count from 1 to the
 * batch's limit and its plain one-texture program, then puts the batch's options back,
 * ending on the limit, the count a batch starts with. Returns how many programs it asked
 * for: 0 when batches take one texture (phones and tablets) or nothing has drawn yet.
 */
export function warmBatchShaders(
  renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer | null,
): number {
  if (!renderer || !("renderNodes" in renderer)) {
    return 0;
  }
  const max = renderer.renderNodes.maxParallelTextureUnits;
  const node = renderer.renderNodes.getNode("BatchHandlerQuad");
  if (!isQuadBatch(node) || max <= 1 || node.renderOptions.multiTexturing !== true) {
    return 0;
  }
  const smooth = node.renderOptions.smoothPixelArt === true;
  build(node, !smooth, 1);
  build(node, smooth, max);
  return max + 1;
}
