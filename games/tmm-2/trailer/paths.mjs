import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const which = (name) => execFileSync("which", [name], { encoding: "utf8" }).trim();

export const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
/** The full tracks the game used to play while he was clicked. Only the trailer has them now. */
export const MUSIC = fileURLToPath(new URL("music", import.meta.url));
export const DIST = process.env.TRAILER_DIST ?? fileURLToPath(new URL("../dist", import.meta.url));
/** Everything filmed and cut. None of it belongs in the repository. */
export const WORK = process.env.TRAILER_WORK ?? join(homedir(), "tmm2-trailer");
export const TAKES = join(WORK, "takes");
export const FFMPEG = process.env.FFMPEG_BIN ?? which("ffmpeg");
export const FFPROBE = process.env.FFPROBE_BIN ?? join(FFMPEG, "../ffprobe");
export const CHROMIUM = which(process.env.CHROMIUM_BIN || "chromium");
