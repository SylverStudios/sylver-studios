/** The fight's three inputs and its combos, as the shared lane and list take them. */
import { angular, heavy, round } from "../../downbeat-training/src/groove/head.ts";
import type { Sign } from "../../downbeat-training/src/groove/head.ts";
import type { Entry } from "../../downbeat-training/src/groove/list.ts";
import { icon } from "./art.ts";
import { hex } from "./brush.ts";
import type { ComboId, Key, KitId, Seat } from "./contract.ts";
import { comboOf, notesOf, OPENINGS } from "./data/combos.ts";
import { HAND_COLOR, HEALER_COLOR, LIGHT, PICTURES } from "./theme.ts";

const NAMES: Record<ComboId, string> = {
  offence: "Offence",
  defence: "Defence",
  solo: "Solo",
  mend: "Mend",
  ward: "Ward",
  dome: "Dome",
};

export function signOf(kit: KitId, seat: Seat, key: Key): Sign {
  const colour = hex((seat === "healer" ? HEALER_COLOR : HAND_COLOR)[key]);
  const look =
    key === "guard" ? angular(colour) : key === "light" ? round(colour) : heavy(colour, hex(LIGHT));
  return { look, icon: icon(PICTURES[kit][seat][key]) };
}

/** A note's `sound` says whose input it is, for the intro to play. */
export const entryOf = (kit: KitId, seat: Seat, id: ComboId): Entry => ({
  id,
  name: NAMES[id],
  beats: comboOf(kit, id).bars * 4,
  notes: notesOf(comboOf(kit, id)).map(({ step, key, hold = 0 }) => ({
    ...signOf(kit, seat, key),
    at: step,
    until: step + hold,
    sound: `${seat} ${key}`,
  })),
});

export const entriesOf = (kit: KitId, seat: Seat) =>
  OPENINGS[seat].map((id) => entryOf(kit, seat, id));
