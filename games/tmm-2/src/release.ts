import { stage, version } from "../package.json";

/** The release as the player sees it: "ALPHA 0.1.0". A save has a version of its own, which is another matter. */
export const RELEASE = `${stage} ${version}`.toUpperCase();
