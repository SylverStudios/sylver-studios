/** The art pages build.ts lifts out of the main game's stage kit. */
declare module "virtual:atlas" {
  interface Page {
    w: number;
    h: number;
    /** left, top, width, height, anchor x, anchor y, then points the training room does not use. */
    f: Array<Array<number>>;
    /** Animations, as lists of frames. */
    a: Record<string, Array<number>>;
    /** Palette indexes, deflated, in base64. */
    z: string;
  }
  export const PALETTE: Array<number>;
  export const PAGES: Record<"shield" | "allies" | "fx" | "foundry.tall" | "foundry.wide", Page>;
}
