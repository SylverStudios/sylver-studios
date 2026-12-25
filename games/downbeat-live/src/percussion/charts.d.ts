import type { ChartNote, Form, KitCharts, KitId, PartCharts, Role } from "../contract.ts";

export interface Chord {
  root: number;
  pad: Array<number>;
  tune: Array<number>;
}
export const CHARTS: Record<KitId, KitCharts>;
export const PARTS: Record<KitId, PartCharts>;
/** The archer's and healer's own one-bar fills, for a phrase when the light is theirs. */
export const PART_FILLS: Record<KitId, PartCharts>;
/** layers = the most backing layers a phrase allows; the team's flow decides how many play. */
export const FORMS: Record<Form, Array<{ name: Role; layers: number; chords: Array<Chord> }>>;
export const HOME: Chord;
/** Everybody's last note, on the 1 after the final bar. */
export const LANDING: Record<KitId, { tank: Array<ChartNote> }> &
  Record<"archer" | "healer", Array<ChartNote>>;
