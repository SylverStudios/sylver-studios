import type { Stage, StageOptions } from "../contract.ts";

/** The art still reads the last contract, so it takes what adapt.ts translates. */
interface Kit extends Omit<Stage, "event" | "reset" | "update"> {
  reset(view: unknown): void;
  event(event: unknown, view: unknown): void;
  update(view: unknown, dt: number): void;
}
export const createStage: (options: StageOptions) => Kit | Promise<Kit>;
