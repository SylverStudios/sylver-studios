import type { Background } from "../background.ts";
import type { Entry, Kinds } from "../entries.ts";

/** The same, put together by what it is about, with all that the desk says about it. */
interface Desk {
  entries: ReadonlyArray<Entry>;
  kinds: Kinds;
  notes: ReadonlyArray<Background>;
  eras: ReadonlyArray<{ id: string; name: string }>;
  version: string;
}

/** plugin.ts puts it here as the desk is built. */
export const DESK: Desk = { entries: [], kinds: {}, notes: [], eras: [], version: "" };
