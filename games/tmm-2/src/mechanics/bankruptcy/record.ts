import contractors from "./contractors.json";
import filings from "./filings.json";

/** One of his six, from the record. */
export interface Filing {
  /** The company that filed, as it was called in court. */
  name: string;
  year: number;
  /** What happened, in our words. */
  fact: string;
  /** What he said about it, word for word. `when` is what the screen says after his name. */
  quote?: { text: string; when: string; date: string; source: string };
  sources: ReadonlyArray<string>;
}

/** Someone he really did not pay in full. */
export interface Contractor {
  /** Who, or what they made for him. */
  name: string;
  /** What happened, in our words. */
  fact: string;
  sources: ReadonlyArray<string>;
}

export const FILINGS: ReadonlyArray<Filing> = filings;
export const CONTRACTORS: ReadonlyArray<Contractor> = contractors;
