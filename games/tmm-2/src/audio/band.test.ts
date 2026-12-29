import { expect, test } from "vite-plus/test";
import { Band } from "./band.ts";
import { LAYERS, LOOP_LEAD, MUSIC, TEMPO, tracksOf } from "./music.ts";

interface Play {
  volume: number;
  rate?: number;
  delay?: number;
  seek?: number;
}

class FakeSound {
  volume = 0;
  duration = 5;
  seek = 0;
  gone = false;
  marker = { start: 0, duration: 0 };
  config: Play = { volume: 1 };

  addMarker(marker: { start: number; duration: number }): void {
    this.marker = marker;
  }

  play(first: string | Play, second?: Play): void {
    this.config = typeof first === "string" ? second! : first;
    this.volume = this.config.volume;
  }

  setVolume(volume: number): void {
    this.volume = volume;
  }

  destroy(): void {
    this.gone = true;
  }
}

function studio() {
  const files = new Set<string>();
  const made: Array<{ file: string; sound: FakeSound }> = [];
  const scene = {
    cache: {
      audio: {
        exists: (file: string) => files.has(file),
        remove: (file: string) => files.delete(file),
      },
    },
    load: { audio: (file: string) => files.add(file), start: () => {} },
    sound: {
      add: (file: string) => {
        const sound = new FakeSound();
        made.push({ file, sound });
        onAdd?.(sound);
        return sound;
      },
    },
  };
  const band = new Band(scene);
  let onAdd: ((sound: FakeSound) => void) | undefined;
  const run = (
    seconds: number,
    clicks = 0,
    loops = 1,
    added?: (sound: FakeSound) => void,
  ): void => {
    onAdd = added;
    for (let i = 0; i < seconds * 20; i++) {
      for (const { sound } of made) {
        sound.seek += 0.05;
      }
      band.update(50, { clicks, loops, sting: 1, speed: 1.5 });
    }
  };
  const heard = (): Array<string> =>
    made.flatMap(({ file, sound }) => (!sound.gone && sound.volume > 0.01 ? [file] : []));
  const last = (file: string) => made.findLast((entry) => entry.file === file)?.sound;
  return { band, files, run, heard, last };
}

test("the calm loop never stops, and clicking adds the parts to it in step", () => {
  const { band, run, heard, last } = studio();
  const [calm, ...parts] = tracksOf("casinos");
  band.follow("casinos");
  run(1);
  expect(heard()).toEqual([]);
  band.start();
  run(0.05);
  expect(heard()).toEqual([calm]);
  expect(last(calm!)!.marker.start).toBe(LOOP_LEAD);
  for (const part of parts) {
    expect(last(part)!.config.seek).toBeCloseTo(0);
  }
  run(14, 1);
  expect(heard()).toEqual([calm, ...parts]);
  run(14);
  expect(heard()).toEqual([calm]);
});

test("a part that loads late joins where the calm loop is", () => {
  const { band, files, run, last } = studio();
  const { calm, parts } = MUSIC.casinos;
  const { file, bars } = parts!.drums;
  band.follow("casinos");
  files.delete(file);
  band.start();
  run(0.05);
  last(calm)!.seek = 20;
  files.add(file);
  run(0.05);
  const { config, marker } = last(file)!;
  expect(marker.duration).toBeCloseTo((bars * 240) / TEMPO.casinos.bpm);
  expect(config.seek).toBeCloseTo(20.05 % marker.duration);
});

test("a new era gets its fanfare, in its own key, before its music", () => {
  const { band, files, run, heard, last } = studio();
  band.follow("trust-fund-kid");
  band.start();
  run(1);
  band.follow("casinos");
  expect(band.stinging).toBe(true);
  run(2);
  expect(heard()).toEqual(["sting-era"]);
  expect(last("sting-era")!.config.rate).toBeCloseTo(2 ** (1 / 12));
  run(4);
  expect(band.stinging).toBe(false);
  expect(heard()).toEqual([MUSIC.casinos.calm]);
  expect(files.has(MUSIC["trust-fund-kid"].calm), "old music leaves memory").toBe(false);
});

test("opening a save plays no fanfare", () => {
  const { band, run, heard } = studio();
  band.follow("exile");
  band.start();
  run(1);
  expect(heard()).toEqual([MUSIC.exile.calm]);
});

test("a part whose start the clock ticked through is started again", () => {
  const { band, run, heard, last } = studio();
  const { calm, parts } = MUSIC.casinos;
  band.follow("casinos");
  band.start();
  let ticks = 0;
  run(0.05, 0, 1, (sound) => {
    let seek = 0;
    Object.defineProperty(sound, "seek", {
      get: () => (ticks++ < 1 ? seek : (seek += 0.003)),
      set: () => {},
      configurable: true,
    });
  });
  expect(last(parts!.drums.file)!.gone).toBe(true);
  Object.defineProperty(last(calm)!, "seek", { value: 1, writable: true });
  run(0.05);
  expect(last(parts!.drums.file)!.gone).toBe(false);
  expect(heard()).toEqual([calm]);
});

test("a layer joins on the bar line at the era's tempo, and leaves", () => {
  const { band, run, heard, last } = studio();
  band.follow("golden-age");
  band.start();
  run(1);
  last(MUSIC["golden-age"].calm)!.seek = 0.95;
  band.setLayer("frenzy", 1);
  run(4);
  const { config } = last(LAYERS.frenzy.file)!;
  expect(config.rate).toBeCloseTo(TEMPO["golden-age"].bpm / LAYERS.frenzy.bpm);
  const strikes = 1 + config.delay! + LAYERS.frenzy.late / config.rate!;
  expect(strikes).toBeCloseTo(240 / TEMPO["golden-age"].bpm + TEMPO["golden-age"].late);
  expect(heard()).toContain(LAYERS.frenzy.file);
  band.setLayer("frenzy", 0);
  run(6);
  expect(heard()).toEqual([MUSIC["golden-age"].calm]);
});

test("the volume setting silences the loop, its parts and layers", () => {
  const { band, run, heard } = studio();
  band.follow("first-term");
  band.start();
  band.setLayer("frenzy", 1);
  run(14, 1);
  expect(heard()).toHaveLength(5);
  run(8, 1, 0);
  expect(heard()).toEqual([]);
});
