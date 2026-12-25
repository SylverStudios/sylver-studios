// Compiles the sprite batch's shader variants behind the loading screen. Phaser builds one
// program per texture count a batch needs, and one without the smooth-pixel-art sampling
// for render textures, each compiled the first frame it comes up, which froze the first
// draft for up to seconds on desktop. The warm-up must never stop the game from booting.
import type Phaser from "phaser";

/** The parts of Phaser's quad batch node the warm-up drives. */
export interface WarmBatch {
  renderOptions: { multiTexturing?: boolean; smoothPixelArt?: boolean };
  updateRenderOptions(options: { smoothPixelArt?: boolean }): void;
  updateShaderConfig(): void;
  finalizeTextureCount(count: number): void;
  programManager: { getCurrentProgramSuite(): object | null };
}

/** A render node, by its name. */
export interface NamedNode {
  readonly name: string;
}

export interface WarmNodes {
  maxParallelTextureUnits: number;
  getNode(name: string): NamedNode | null;
}

function isWarmBatch(node: NamedNode | null): node is NamedNode & WarmBatch {
  return (
    node !== null &&
    "finalizeTextureCount" in node &&
    "renderOptions" in node &&
    "updateRenderOptions" in node &&
    "programManager" in node
  );
}

/** Puts the batch back to its own option and the limit; false when that fails too. */
function restore(node: WarmBatch, smooth: boolean, max: number): boolean {
  try {
    configure(node, smooth, max);
    return true;
  } catch {
    return false;
  }
}

/** Sets the batch's smooth-pixel-art option and texture count. */
function configure(node: WarmBatch, smoothPixelArt: boolean, count: number): void {
  node.updateRenderOptions({ ...node.renderOptions, smoothPixelArt });
  node.updateShaderConfig();
  node.finalizeTextureCount(count);
}

/**
 * Builds the quad batch's smooth-pixel-art program for every texture count from 1 to the
 * batch's limit and its plain one-texture program. It stops at the first program that
 * fails, and always puts the batch back to its own option and the limit, the count a
 * batch starts with. It never throws. Returns how many programs it built: 0 when batches
 * take one texture (phones and tablets) or nothing has drawn yet.
 */
export function warmNodes(nodes: WarmNodes): number {
  let built = 0;
  try {
    const max = nodes.maxParallelTextureUnits;
    const node = nodes.getNode("BatchHandlerQuad");
    if (!isWarmBatch(node) || max <= 1 || node.renderOptions.multiTexturing !== true) {
      return 0;
    }
    const smooth = node.renderOptions.smoothPixelArt === true;
    const plan: Array<[boolean, number]> = [[!smooth, 1]];
    for (let count = 1; count <= max; count++) {
      plan.push([smooth, count]);
    }
    try {
      for (const [s, count] of plan) {
        configure(node, s, count);
        node.programManager.getCurrentProgramSuite();
        built++;
      }
    } catch {
      // The first failure ends the warm-up; that program compiles when the game needs it.
    } finally {
      restore(node, smooth, max);
    }
  } catch {
    // Reading the batch failed: boot goes on without the warm-up.
  }
  return built;
}

function hasPrograms(
  node: NamedNode | null,
): node is NamedNode & { programManager: WarmBatch["programManager"] } {
  return node !== null && "programManager" in node;
}

/**
 * Builds a filter's program now, so the frame that first uses it does not compile it.
 * Never throws: a filter that fails here compiles when it is used, as before.
 */
export function warmFilter(nodes: WarmNodes, name: string): boolean {
  try {
    const node = nodes.getNode(name);
    if (!hasPrograms(node)) {
      return false;
    }
    node.programManager.getCurrentProgramSuite();
    return true;
  } catch {
    return false;
  }
}

/** The warm-up for the game's renderer; nothing on the canvas renderer. */
export function warmBatchShaders(
  renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer | null,
): number {
  if (!renderer || !("renderNodes" in renderer)) {
    return 0;
  }
  return warmNodes(renderer.renderNodes);
}
