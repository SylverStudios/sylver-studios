import { describe, expect, it } from "vite-plus/test";
import type { NamedNode, WarmBatch } from "./shaderWarmup.ts";
import { warmFilter, warmNodes } from "./shaderWarmup.ts";

class FakeBatch implements NamedNode, WarmBatch {
  readonly name = "BatchHandlerQuad";
  renderOptions = { multiTexturing: true, smoothPixelArt: true };
  count = 16;
  readonly built: Array<string> = [];
  failAt = -1;
  failRestore = false;
  restoring = false;
  readonly programManager = {
    getCurrentProgramSuite: (): object | null => {
      if (this.built.length === this.failAt) {
        throw new Error("shader failed to compile");
      }
      this.built.push(`${this.renderOptions.smoothPixelArt ? "smooth" : "plain"}${this.count}`);
      return {};
    },
  };

  updateRenderOptions(options: { smoothPixelArt?: boolean }): void {
    if (this.failRestore && this.restoring) {
      throw new Error("restore failed");
    }
    this.renderOptions = { ...this.renderOptions, smoothPixelArt: options.smoothPixelArt === true };
  }

  updateShaderConfig(): void {}

  finalizeTextureCount(count: number): void {
    this.count = count;
  }
}

function nodes(batch: FakeBatch, max = 16) {
  return {
    maxParallelTextureUnits: max,
    getNode: (name: string) => (name === batch.name ? batch : null),
  };
}

describe("shader warm-up", () => {
  it("builds the plain one-texture program and every smooth count, then leaves the batch as it was", () => {
    const batch = new FakeBatch();
    expect(warmNodes(nodes(batch))).toBe(17);
    expect(batch.built[0]).toBe("plain1");
    expect(batch.built.slice(1)).toEqual(Array.from({ length: 16 }, (_, i) => `smooth${i + 1}`));
    expect(batch.renderOptions.smoothPixelArt).toBe(true);
    expect(batch.count).toBe(16);
  });

  it("builds nothing where batches take one texture or nothing has drawn yet", () => {
    const one = new FakeBatch();
    expect(warmNodes(nodes(one, 1))).toBe(0);
    const idle = new FakeBatch();
    idle.renderOptions.multiTexturing = false;
    expect(warmNodes(nodes(idle))).toBe(0);
    expect([...one.built, ...idle.built]).toHaveLength(0);
  });

  it("stops at the first program that fails and restores the batch", () => {
    const batch = new FakeBatch();
    batch.failAt = 1;
    expect(warmNodes(nodes(batch))).toBe(1);
    expect(batch.built).toEqual(["plain1"]);
    expect(batch.renderOptions.smoothPixelArt).toBe(true);
    expect(batch.count).toBe(16);
  });

  it("never throws, even when restoring the batch fails too", () => {
    const batch = new FakeBatch();
    batch.failAt = 1;
    batch.failRestore = true;
    const update = batch.updateRenderOptions.bind(batch);
    let calls = 0;
    batch.updateRenderOptions = (options) => {
      calls++;
      batch.restoring = calls > 2;
      update(options);
    };
    expect(() => warmNodes(nodes(batch))).not.toThrow();
    expect(calls).toBe(3);
    expect(() =>
      warmNodes({
        maxParallelTextureUnits: 16,
        getNode: () => {
          throw new Error("no render nodes");
        },
      }),
    ).not.toThrow();
  });

  it("builds a filter's program ahead of its first use, and never throws", () => {
    const built: Array<string> = [];
    const half = {
      name: "GigaHalf",
      programManager: {
        getCurrentProgramSuite: (): object | null => {
          built.push("GigaHalf");
          return {};
        },
      },
    };
    const byName = {
      maxParallelTextureUnits: 16,
      getNode: (name: string) => (name === half.name ? half : null),
    };
    expect(warmFilter(byName, "GigaHalf")).toBe(true);
    expect(built).toEqual(["GigaHalf"]);
    expect(warmFilter(byName, "Missing")).toBe(false);
    const failing = {
      maxParallelTextureUnits: 16,
      getNode: () => ({
        name: "GigaHalf",
        programManager: {
          getCurrentProgramSuite: (): object | null => {
            throw new Error("compile failed");
          },
        },
      }),
    };
    expect(warmFilter(failing, "GigaHalf")).toBe(false);
  });
});
