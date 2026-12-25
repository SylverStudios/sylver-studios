import { describe, expect, it } from "vite-plus/test";
import { MIX_ROLES, mixRole } from "./mixRoles.ts";

const manifests = import.meta.glob<Array<{ key: string; type: string }>>(
  "../../../public/assets/audio/manifest.json",
  { eager: true, import: "default" },
);
const shipped = new Set(Object.values(manifests).flatMap((m) => m.map((e) => e.key)));

const UNSHIPPED = new Set([
  "sfx.colony.pod",
  "sfx.colony.surge.charge",
  "sfx.macrophage.jaw.charge",
  "sfx.macrophage.volley.charge",
  "sfx.macrophage.bud.charge",
  "sfx.macrophage.catch",
]);

describe("mix roles", () => {
  it("protects every warning and wind-up the game plays, and the tagged ones still to be wired", () => {
    for (const key of [
      "sfx.enemy.alert",
      "sfx.bacillus.coil",
      "sfx.vibrio.puff",
      "sfx.paramecium.bow",
      "sfx.amoeba.claim",
      "sfx.rotifer.charge",
      "sfx.colony.pollen.charge",
      "sfx.colony.sling",
      "sfx.colony.pod",
      "sfx.colony.surge.charge",
      "sfx.colony.scar.charge",
      "sfx.arc.charge",
      "sfx.lymphocyte.gather",
      "sfx.neutrophil.bunch",
      "sfx.bcell.bristle",
      "sfx.monocyte.brace",
      "sfx.macrophage.jaw.charge",
      "sfx.macrophage.volley.charge",
      "sfx.macrophage.bud.charge",
    ]) {
      expect(mixRole(key)?.role, key).toBe("warning");
    }
    expect(mixRole("sfx.macrophage.jaw.charge")).toEqual({ role: "warning", depthDb: 22 });
  });

  it("puts every sound that plays on a meal on the reward bus", () => {
    for (const key of [
      "sfx.eat",
      "sfx.eat.big",
      "sfx.frenzy.10",
      "sfx.frenzy.20",
      "sfx.frenzy.30",
      "sfx.mote",
      "sfx.grow",
      "sfx.levelup",
      "sfx.tierup",
      "sfx.flip",
      "sfx.apex.shrink",
      "sfx.colony.seed.catch",
      "sfx.macrophage.catch",
      "sfx.weave.step",
      "sfx.pup.spotter",
    ]) {
      expect(mixRole(key)?.role, key).toBe("reward");
    }
  });

  it("keeps damage cues and attack releases off the reward bus and out of the warning class", () => {
    for (const key of ["sfx.hit", "sfx.needle.hit", "sfx.capsid.break", "sfx.death"]) {
      expect(mixRole(key)?.role, key).toBe("damage");
    }
    for (const key of [
      "sfx.bacillus.sweep",
      "sfx.needle.fire",
      "sfx.colony.scar",
      "sfx.colony.lash",
      "sfx.arc.zap",
    ]) {
      expect(mixRole(key), key).toBeUndefined();
    }
    expect(mixRole("constructor")).toBeUndefined();
  });

  it("names only cues in the audio manifest or ones still to ship, and tags every charge cue", () => {
    expect(shipped.size).toBeGreaterThan(50);
    for (const key of Object.keys(MIX_ROLES)) {
      expect(shipped.has(key) || UNSHIPPED.has(key), key).toBe(true);
    }
    for (const key of shipped) {
      if (key.endsWith(".charge")) {
        expect(mixRole(key)?.role, key).toBe("warning");
      }
    }
  });
});
