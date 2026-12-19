export type MixRole =
  | { readonly role: "reward" }
  | { readonly role: "warning"; readonly depthDb?: number }
  | { readonly role: "damage" };

const REWARD: MixRole = { role: "reward" };
const WARNING: MixRole = { role: "warning" };
const warning = (depthDb: number): MixRole => ({ role: "warning", depthDb });
const DAMAGE: MixRole = { role: "damage" };

export const MIX_ROLES = {
  "sfx.eat": REWARD,
  "sfx.eat.big": REWARD,
  "sfx.frenzy.10": REWARD,
  "sfx.frenzy.20": REWARD,
  "sfx.frenzy.30": REWARD,
  "sfx.mote": REWARD,
  "sfx.grow": REWARD,
  "sfx.levelup": REWARD,
  "sfx.tierup": REWARD,
  "sfx.flip": REWARD,
  "sfx.apex.shrink": REWARD,
  "sfx.apex.feed": REWARD,
  "sfx.colony.seed.catch": REWARD,
  "sfx.macrophage.catch": REWARD,
  "sfx.tail.fork": REWARD,
  "sfx.pup.claim": REWARD,
  "sfx.pup.eat": REWARD,
  "sfx.payload.ripple": REWARD,
  "sfx.rush.prime": REWARD,
  "sfx.bud.release": REWARD,
  "sfx.bud.return": REWARD,
  "sfx.lysogeny.plant": REWARD,
  "sfx.lysogeny.ripen": REWARD,
  "sfx.lysogeny.cash": REWARD,
  "sfx.weave.step": REWARD,
  "sfx.pup.spotter": REWARD,

  "sfx.enemy.alert": warning(18),
  "sfx.bacillus.coil": warning(15),
  "sfx.vibrio.puff": warning(16),
  "sfx.paramecium.bow": warning(12),
  "sfx.amoeba.claim": warning(18),
  "sfx.rotifer.charge": warning(15),
  "sfx.colony.pollen.charge": warning(16),
  "sfx.colony.sling": warning(14),
  "sfx.colony.pod": WARNING,
  "sfx.colony.surge.charge": WARNING,
  "sfx.colony.scar.charge": warning(10),
  "sfx.lymphocyte.gather": warning(9),
  "sfx.neutrophil.bunch": warning(12),
  "sfx.bcell.bristle": warning(14),
  "sfx.monocyte.brace": warning(10),
  "sfx.macrophage.jaw.charge": warning(22),
  "sfx.macrophage.reach.charge": WARNING,
  "sfx.macrophage.burst.charge": WARNING,
  "sfx.macrophage.volley.charge": WARNING,
  "sfx.macrophage.bud.charge": WARNING,
  "sfx.macrophage.call": WARNING,
  "sfx.arc.charge": warning(16),

  "sfx.hit": DAMAGE,
  "sfx.needle.hit": DAMAGE,
  "sfx.capsid.break": DAMAGE,
  "sfx.death": DAMAGE,
} satisfies Readonly<Record<string, MixRole>>;

const ROLES: ReadonlyMap<string, MixRole> = new Map(Object.entries(MIX_ROLES));

/** A reward that ducks by this many dB whenever it overlaps one of the cues it yields to, and only then. */
export const YIELD_DB = 8;
const YIELDS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ["sfx.weave.step", ["sfx.warden.lock"]],
]);

/** The cues `key` ducks under while they sound together. */
export function yieldsTo(key: string): ReadonlyArray<string> {
  return YIELDS.get(key) ?? [];
}

/** The rewards that duck while `key` sounds. */
export function yieldersTo(key: string): ReadonlyArray<string> {
  return [...YIELDS].flatMap(([k, over]) => (over.includes(key) ? [k] : []));
}

export function mixRole(key: string): MixRole | undefined {
  return ROLES.get(key);
}
