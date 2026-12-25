import { describe, expect, it } from "vite-plus/test";
import { depthLocked, lockedMutations } from "../sim/meta/feats.ts";
import { RunContext, beginRun, selectedConfig } from "../sim/meta/run.ts";
import { STRAINS } from "../sim/meta/strains.ts";
import { defaultSave } from "../sim/save.ts";
import { Sim } from "../sim/sim.ts";
import { unlockAllParam, unlockField } from "./playtestUnlock.ts";
import { EVENT_SPECS, validValue } from "./telemetry/schema.ts";

describe("?unlock=all, the playtest switch", () => {
  it("is on only for unlock=all", () => {
    expect(unlockAllParam("?who=RJ&unlock=all")).toBe(true);
    expect(unlockAllParam("?unlock=all")).toBe(true);
    expect(unlockAllParam("?who=RJ")).toBe(false);
    expect(unlockAllParam("")).toBe(false);
    expect(unlockAllParam("?unlock=1")).toBe(false);
    expect(unlockAllParam("?unlock=ALL")).toBe(false);
  });

  it("marks telemetry only when on, and the schema accepts the mark", () => {
    expect(unlockField(false)).toEqual({});
    expect(unlockField(true)).toEqual({ unlock: "all" });
    expect(EVENT_SPECS.session.unlock).toBe("tok");
    expect(EVENT_SPECS.runStart.unlock).toBe("tok");
    expect(validValue("tok", "all")).toBe(true);
  });

  it("without it, a run blocks exactly what it blocked before", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats, selectedConfig(save.meta));
    const expected = lockedMutations(save.meta.feats);
    for (const id of depthLocked(save.stats.stagesCleared, save.meta.seenSpecies)) {
      expected.add(id);
    }
    expect([...ctx.blocked].sort()).toEqual([...expected].sort());
    expect(ctx.blocked.has("budding")).toBe(true);
  });

  it("with it, every feat-locked card is offerable; depth locks and strain exclusions stay", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats, {
      ...selectedConfig(save.meta),
      unlockAll: true,
    });
    for (const id of lockedMutations([])) {
      if (!depthLocked(0, []).includes(id)) {
        expect(ctx.blocked.has(id), id).toBe(false);
      }
    }
    for (const id of depthLocked(save.stats.stagesCleared, save.meta.seenSpecies)) {
      expect(ctx.blocked.has(id), id).toBe(true);
    }
    const strict = STRAINS.find((s) => s.excluded.length > 0)!;
    const strained = new RunContext(save.meta, save.stats, {
      strain: strict.id,
      resistance: 0,
      unlockAll: true,
    });
    for (const id of strict.excluded) {
      expect(strained.blocked.has(id), id).toBe(true);
    }
    const sim = new Sim({ seed: 7, mods: ctx.mods, blocked: ctx.blocked });
    const offered = new Set<string>();
    for (let i = 0; i < 400 && !offered.has("budding"); i++) {
      for (const m of sim.rollDraft()) {
        offered.add(m.id);
      }
    }
    expect(offered.has("budding")).toBe(true);
  });

  it("writes no feat, seen unlock or NEW mark to the save", () => {
    const save = defaultSave();
    const before = JSON.stringify(save.meta);
    const ctx = beginRun(save, { ...selectedConfig(save.meta), unlockAll: true });
    expect(ctx.checkUnlocks(save)).toEqual([]);
    expect(JSON.stringify(save.meta)).toBe(before);
    expect(save.meta.feats).toEqual([]);
    expect(save.meta.seenUnlocks).toEqual(defaultSave().meta.seenUnlocks);
  });
});
