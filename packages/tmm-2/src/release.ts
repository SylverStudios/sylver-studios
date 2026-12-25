import { stage, version } from "../package.json";

/** The release as the player sees it: "ALPHA 0.1.0", or "ALPHA 0.1.0 CLASSIC" on the older game's page. A save has a version of its own, which is another matter. */
export const RELEASE = [stage, version, document.body.dataset.edition ?? ""]
  .join(" ")
  .trim()
  .toUpperCase();
