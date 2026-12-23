import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { Voice, VOICE_CLIPS } from "./voice.ts";

const FOLDER = new URL("../../public/audio/voice/", import.meta.url);

test("every line has a recording, and every recording has a source", () => {
  const files = readdirSync(FOLDER).filter((file) => file.endsWith(".mp3"));
  const clips = readdirSync(FOLDER)
    .filter((file) => /^sources.*\.json$/.test(file))
    .flatMap((file) => {
      const list: { clips: Array<Record<string, string>> } = JSON.parse(
        readFileSync(new URL(file, FOLDER), "utf8"),
      );
      return list.clips;
    });
  const wanted = new Set([...VOICE_CLIPS].map((clip) => `${clip}.mp3`));
  expect(new Set(files)).toEqual(wanted);
  expect(new Set(clips.map(({ file }) => file))).toEqual(wanted);
  for (const { file, transcript, recordedDate, sourceUrl } of clips) {
    expect(transcript && recordedDate && sourceUrl, file).toMatch(/^https:/);
  }
});

test("he finishes a sentence before starting another, unless he is firing someone", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("hire", 0, true)).toBeNull();
  expect(voice.pick("fire", 0, true)).toBe("youre-fired-rod");
});

test("clicking does not set him off again until he has been quiet a while", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("click", 0, false)).toBe("im-really-rich");
  voice.finished(1000);
  expect(voice.pick("click", 20_000, false)).toBeNull();
  expect(voice.pick("click", 21_000, false)).toBe("excuse-me-debate");
});

test("most clicks pass without comment", () => {
  expect(new Voice(() => 0.5).pick("click", 0, false)).toBeNull();
});
