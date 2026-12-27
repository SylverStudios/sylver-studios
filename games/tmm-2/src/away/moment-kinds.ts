/** Every kind of moment there is. The browser test brings up each of them and presses its MORE, so it imports nothing. */
export const MOMENT_KINDS = [
  "thing",
  "hired",
  "fired",
  "left",
  "goodbye",
  "clipping",
  "tribute",
  "fight",
  "blocked",
  "ruled",
  "achievement",
  "honors",
  "first-cent",
  "woken",
  "unsaved",
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
