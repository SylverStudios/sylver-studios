import { describe, expect, it } from "vite-plus/test";
import draftSrc from "./DraftScene.ts?raw";
import hudSrc from "./HudScene.ts?raw";
import pauseSrc from "./PauseScene.ts?raw";
import playSrc from "./PlayScene.ts?raw";
import summarySrc from "./SummaryScene.ts?raw";

const KEEP_ACROSS_RUNS = new Set(["lungeSide"]);

function createBody(src: string): string {
  const start = src.indexOf("  create(): void {");
  const end = src.indexOf("\n  }\n", start);
  return start < 0 || end < 0 ? "" : src.slice(start, end);
}

function unreset(src: string): Array<string> {
  const body = createBody(src);
  const fields = [...src.matchAll(/^ {2}private (?!readonly)(\w+)(?:: [^=\n]+)? = /gm)].map(
    (m) => m[1] ?? "",
  );
  return fields.filter((f) => !KEEP_ACROSS_RUNS.has(f) && !body.includes(`this.${f} =`));
}

const SCENES: ReadonlyArray<[string, string]> = [
  ["PlayScene", playSrc],
  ["HudScene", hudSrc],
  ["DraftScene", draftSrc],
  ["PauseScene", pauseSrc],
  ["SummaryScene", summarySrc],
];

describe("scenes reused from run to run", () => {
  for (const [name, src] of SCENES) {
    it(`${name} gives every initialised field a fresh value in create()`, () => {
      expect(createBody(src).length).toBeGreaterThan(0);
      expect(unreset(src)).toEqual([]);
    });
  }
});
