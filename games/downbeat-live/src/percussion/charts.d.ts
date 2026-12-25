import type { ChartNote, Form, KitId, PartCharts, Role } from "../contract.ts";

export interface Chord {
  root: number;
  pad: Array<number>;
  tune: Array<number>;
}
export const PARTS: Record<KitId, PartCharts>;
/** The archer's and healer's own one-bar solos. */
export const PART_FILLS: Record<KitId, PartCharts>;
/** layers = the most backing layers a phrase allows; the team's flow decides how many play. */
export const FORMS: Record<Form, Array<{ name: Role; layers: number; chords: Array<Chord> }>>;
export const HOME: Chord;
/** Each teammate's last note, on the 1 after the final bar. */
export const LANDING: Record<"archer" | "healer", Array<ChartNote>>;
