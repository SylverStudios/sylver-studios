export type EraId =
  | "trust-fund-kid"
  | "casinos"
  | "apprentice"
  | "first-term"
  | "exile"
  | "second-term"
  | "golden-age";

/** The one-off purchase that ends an era. */
export interface Signature {
  name: string;
  /** What it does, in our own voice. */
  note: string;
  price: number;
}

export interface Era {
  id: EraId;
  name: string;
  years: string;
  /** Null in the last era, which ends when America is gold. */
  signature: Signature | null;
}

/** The run, in order. Everything that opens during it names the era it opens in. */
export const ERAS: ReadonlyArray<Era> = [
  {
    id: "trust-fund-kid",
    name: "Trust-Fund Kid",
    years: "1968-1982",
    signature: { name: "Trump Tower", note: "58 floors. You number them to 68.", price: 250_000 },
  },
  {
    id: "casinos",
    name: "Casinos",
    years: "1983-2003",
    signature: {
      name: "The Apprentice",
      note: "NBC needs a billionaire. You apply.",
      price: 5.1e7,
    },
  },
  {
    id: "apprentice",
    name: "The Apprentice",
    years: "2004-2015",
    signature: { name: "The Escalator", note: "One floor down. No way back up.", price: 7.65e10 },
  },
  {
    id: "first-term",
    name: "First Term",
    years: "2017-2021",
    signature: { name: "2020 Election", note: "You lose it. You deny it.", price: 8.2e13 },
  },
  {
    id: "exile",
    name: "Mar-a-Lago Exile",
    years: "2021-2024",
    signature: { name: "2024 Election", note: "You win this one, so it was fair.", price: 1.74e17 },
  },
  {
    id: "second-term",
    name: "Second Term",
    years: "2025-2026",
    signature: { name: "The Golden Age", note: "It begins right now.", price: 4.625e19 },
  },
  { id: "golden-age", name: "The Golden Age", years: "Now", signature: null },
];

export const FIRST_ERA: EraId = "trust-fund-kid";

export const eraIndex = (id: EraId): number => ERAS.findIndex((era) => era.id === id);

export function era(id: EraId): Era {
  return ERAS[eraIndex(id)]!;
}

/** Whether something that opens in one era is open by another. */
export function reached(now: EraId, opens: EraId): boolean {
  return eraIndex(now) >= eraIndex(opens);
}
