import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { ERAS } from "../economy/eras.ts";
import { ALL_LINES, CHATTER, poolOf, Voice, VOICE_CLIPS } from "./voice.ts";
import type { Situation } from "./voice.ts";
import { SPOKEN } from "../away/spoken.ts";
import cronies from "../mechanics/cronies/assets.ts";

/** About Ghislaine Maxwell and James Comey, and kept for stories of their own. Nobody else may be sent off with them. */
const KEPT = ["wish-her-well", "showboat"];

const FOLDER = new URL("../../public/audio/voice/", import.meta.url);
/** The sources of what he says in mechanics that are not in the game, which a player need not download. */
const WAITING = ["golden-age", "grift"].map(
  (id) => new URL(`../mechanics/${id}/voice-sources.json`, import.meta.url),
);

function listed(file: URL): Array<Record<string, string>> {
  const { clips }: { clips: Array<Record<string, string>> } = JSON.parse(
    readFileSync(file, "utf8"),
  );
  return clips;
}

test("every line has a recording, and every recording has a source", () => {
  const files = readdirSync(FOLDER).filter((file) => file.endsWith(".mp3"));
  const shipped = readdirSync(FOLDER)
    .filter((file) => /^sources.*\.json$/.test(file))
    .map((file) => new URL(file, FOLDER));
  const clips = [...shipped, ...WAITING].flatMap(listed);
  const wanted = new Set([...VOICE_CLIPS, ...KEPT].map((clip) => `${clip}.mp3`));
  expect(new Set(files)).toEqual(wanted);
  expect(new Set(clips.map(({ file }) => file))).toEqual(wanted);
  for (const { file, transcript, recordedDate, sourceUrl } of clips) {
    expect(transcript && recordedDate && sourceUrl, file).toMatch(/^https:/);
  }
  const captioned = new Set(shipped.flatMap(listed).map(({ file }) => file));
  const said = [
    ...Object.values(SPOKEN).map(({ clip }) => clip),
    ...Object.values(cronies.voice!).flatMap(({ clips: his = [] }) => his),
  ];
  expect(said.filter((clip) => !captioned.has(`${clip}.mp3`))).toEqual([]);
});

const quiet = (now = 0): Situation => ({ now, era: "golden-age", talking: null });

test("he finishes a sentence before starting another, unless he is firing someone", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("hire", { ...quiet(), talking: "remark" })).toBeNull();
  expect(voice.pick("fire", { ...quiet(), talking: "remark" })?.clip).toBe("youre-fired-rod");
});

test("a line only cuts off one that matters less", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("frenzy", { ...quiet(), talking: "bark" })).not.toBeNull();
  expect(voice.pick("click", { ...quiet(), talking: "bark" })).toBeNull();
  expect(voice.pick("mint", { ...quiet(), talking: "remark" })).not.toBeNull();
  expect(voice.pick("mint", { ...quiet(), talking: "moment" })).toBeNull();
  expect(voice.pick("fire", { ...quiet(), talking: "showpiece" })).toBeNull();
});

test("clicking does not set him off again until he has been quiet a while", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("click", quiet())).not.toBeNull();
  voice.finished(1000);
  expect(voice.pick("click", quiet(20_000))).toBeNull();
  expect(voice.pick("click", quiet(21_000))).not.toBeNull();
});

test("most clicks pass without comment", () => {
  expect(new Voice(() => 0.5).pick("click", quiet())).toBeNull();
});

test("no clip comes round again until its pool is spent", () => {
  for (const [moment, lines] of ALL_LINES) {
    for (const { id: era } of ERAS) {
      const pool = poolOf(lines, era);
      const chance = lines.chance ?? 1;
      const voice = new Voice(() => Math.random() * chance);
      let now = 0;
      const next = (): string => {
        now += 1_000_000;
        const said = voice.pick(moment, { now, era, talking: null });
        voice.finished(now);
        return said!.clip;
      };
      expect(new Set(pool).size, moment).toBe(pool.length);
      expect(new Set(pool.map(next)), `${moment} in ${era}`).toEqual(new Set(pool));
      expect(new Set(pool.map(next)), `${moment} in ${era}, again`).toEqual(new Set(pool));
    }
  }
});

test("what another moment has just used goes last", () => {
  const voice = new Voice(() => 0);
  const said = voice.pick("sound-check", quiet())!.clip;
  const pool = poolOf(ALL_LINES.get("click")!, "trust-fund-kid");
  expect(pool).toContain(said);
  const clicks = pool.map((_, i) => {
    const line = voice.pick("click", { now: (i + 1) * 1e6, era: "trust-fund-kid", talking: null });
    voice.finished((i + 1) * 1e6);
    return line?.clip;
  });
  expect(clicks.at(-1)).toBe(said);
});

test("whoever turns up gets a line, and never the one he has just said", () => {
  const voice = new Voice();
  let last: string | undefined;
  let now = 0;
  const say = (moment: string, not?: string): string => {
    now += 100_000;
    const { clip } = voice.pick(moment, { now, era: "trust-fund-kid", talking: null, not })!;
    expect(clip).not.toBe(last);
    last = clip;
    return clip;
  };
  for (let i = 0; i < 60; i++) {
    const met = say("cronies/turned-up");
    say("cronies/turned-up");
    expect(say(i % 2 ? "hire" : "cronies/hers", met)).not.toBe(met);
  }
});

test("he has more to say as the eras go by", () => {
  const sizes = ERAS.map(({ id }) => poolOf(ALL_LINES.get("click")!, id).length);
  expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  expect(sizes.at(-1)).toBeGreaterThan(sizes[0]! * 4);
});

test("after a run of lines he gives the chatter a rest, but not the big moments", () => {
  const voice = new Voice(() => 0);
  for (let i = 0; i < CHATTER.lines; i++) {
    expect(voice.pick("mint", quiet(i * 1000))).not.toBeNull();
    voice.finished(i * 1000);
  }
  expect(voice.pick("click", quiet(60_000))).toBeNull();
  expect(voice.pick("mint", quiet(60_000))).not.toBeNull();
  voice.finished(61_000);
  expect(voice.pick("click", quiet(200_000))).not.toBeNull();
});

const none = (): boolean => false;
const another = (clip: string): boolean => clip === "great-to-be-back";

test("a big moment waits for a line that has not arrived, unless another has", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("inherit", { ...quiet(), ready: none })?.clip).toBe("small-loan");
  expect(voice.pick("golden-age/last-words-0", { ...quiet(), ready: none })).not.toBeNull();
  expect(voice.pick("welcome-back", { ...quiet(), ready: another })?.clip).toBe("great-to-be-back");
});

const ready = (clip: string): boolean => clip === "best-words";

test("a clip that has not arrived is passed over, not waited for", () => {
  const voice = new Voice(() => 0);
  expect(voice.pick("frenzy", { ...quiet(), ready })?.clip).toBe("best-words");
  expect(voice.pick("frenzy", { ...quiet(1e6), ready })).toBeNull();
  expect(voice.pick("hire", { ...quiet(1e6), ready: none })).toBeNull();
});

test("clips held for a listen stay out of the game", () => {
  for (const held of [
    ...KEPT,
    "hes-fired",
    "never-lose",
    "wrong",
    "youre-fake-news-b",
    "rich-as-hell",
  ]) {
    expect(VOICE_CLIPS.has(held), held).toBe(false);
  }
});
