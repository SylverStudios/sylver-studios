import { array, object, safeParse, string } from "valibot";

/** The sources of every recording that this game can play. */
const FILES = [
  "sources",
  "sources-cabinet",
  "sources-cards",
  "sources-events",
  "sources-golden-age",
  "sources-grift",
  "sources-heat",
  "sources-soundbites",
  "sources-spoken",
];
const sources = object({ clips: array(object({ file: string(), transcript: string() })) });

const words = new Map<string, string>();
let asked = false;

/** Fetches the words of his recordings, once. Without them he is only heard. */
export function fetchTranscripts(): void {
  if (asked) {
    return;
  }
  asked = true;
  for (const file of FILES) {
    void fetch(`audio/voice/${file}.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((found) => {
        const { success, output } = safeParse(sources, found);
        if (success) {
          for (const { file: clip, transcript } of output.clips) {
            words.set(clip.replace(/\.mp3$/, ""), transcript);
          }
        }
      })
      .catch(() => {
        asked = false;
      });
  }
}

/** His exact words in a recording. */
export const transcriptOf = (clip: string): string | undefined => words.get(clip);
