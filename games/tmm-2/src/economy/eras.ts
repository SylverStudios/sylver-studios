export type EraId =
  | "trust-fund-kid"
  | "casinos"
  | "apprentice"
  | "first-term"
  | "exile"
  | "second-term";

export interface Era {
  id: EraId;
  name: string;
  years: string;
}

/** His life, in order. Everything that opens during it names the era it opens in. */
export const ERAS: ReadonlyArray<Era> = [
  {
    id: "trust-fund-kid",
    name: "Trust-Fund Kid",
    years: "1968-1982",
  },
  {
    id: "casinos",
    name: "Casinos",
    years: "1983-2003",
  },
  {
    id: "apprentice",
    name: "The Apprentice",
    years: "2004-2015",
  },
  {
    id: "first-term",
    name: "First Term",
    years: "2017-2021",
  },
  {
    id: "exile",
    name: "Mar-a-Lago Exile",
    years: "2021-2024",
  },
  {
    id: "second-term",
    name: "Second Term",
    years: "2025-Now",
  },
];

export const FIRST_ERA: EraId = "trust-fund-kid";

/** An era by its name in a save, if there is such a thing. */
export const eraNamed = (id: string | undefined): EraId | undefined =>
  ERAS.find((each) => each.id === id)?.id;

const INDEX = new Map(ERAS.map(({ id }, i) => [id, i]));
export const eraIndex = (id: EraId): number => INDEX.get(id) ?? -1;

export const era = (id: EraId): Era => ERAS[eraIndex(id)]!;

/** Whether something that opens in one era is open by another. */
export function reached(now: EraId, opens: EraId): boolean {
  return eraIndex(now) >= eraIndex(opens);
}
