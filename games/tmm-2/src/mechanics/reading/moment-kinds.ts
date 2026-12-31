/** Every kind of moment there is. The browser test brings up each of them and presses its MORE, so it imports nothing. */
export const MOMENT_KINDS = [
  "hired",
  "fired",
  "left",
  "goodbye",
  "blocked",
  "achievement",
  "first-cent",
  "woken",
  "unsaved",
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

/** What is printed on the strip of receipts and is no moment. */
export const RECEIPT_KINDS = ["thing", "golden", "clipping", "tribute", "fight", "ruled"] as const;
export type ReceiptKind = (typeof RECEIPT_KINDS)[number];
