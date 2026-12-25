import { expect, test } from "vite-plus/test";
import { Band } from "./band.ts";
import { LAYERS, LOOP_LEAD, MUSIC, TEMPO } from "./music.ts";

interface Play {
  volume: number;
  rate?: number;
  delay?: number;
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
        return sound;
      },
    },
  };
  const band = new Band(scene);
  const run = (seconds: number, idle = false, loops = 1): void => {
    for (let i = 0; i < seconds * 20; i++) {
      band.update(50, { idle, loops, sting: 1, speed: 1.5 });
    }
  };
  const heard = (): Array<string> =>
    made.flatMap(({ file, sound }) => (!sound.gone && sound.volume > 0.01 ? [file] : []));
  const last = (file: string) => made.findLast((entry) => entry.file === file)?.sound;
  return { band, files, run, heard, last };
}

test("an era's two loops start together and swap when you idle", () => {
  const { band, run, heard, last } = studio();
  band.follow("casinos");
  run(1);
  expect(heard()).toEqual([]);
  band.start();
  run(0.05);
  expect(heard()).toEqual([MUSIC.casinos.work]);
  const { work, idle } = MUSIC.casinos;
  expect(last(work)!.marker).toEqual(last(idle)!.marker);
  expect(last(work)!.marker.start).toBe(LOOP_LEAD);
  run(6, true);
  expect(heard()).toEqual([idle]);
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
  expect(heard()).toEqual([MUSIC.casinos.work]);
  expect(files.has(MUSIC["trust-fund-kid"].work), "old music leaves memory").toBe(false);
});

test("opening a save plays no fanfare", () => {
  const { band, run, heard } = studio();
  band.follow("exile");
  band.start();
  run(1);
  expect(heard()).toEqual([MUSIC.exile.work]);
});

test("a layer joins on the bar line at the era's tempo, and leaves", () => {
  const { band, run, heard, last } = studio();
  band.follow("golden-age");
  band.start();
  run(1);
  last(MUSIC["golden-age"].work)!.seek = 1;
  band.setLayer("frenzy", 1);
  run(4);
  const { config } = last(LAYERS.frenzy.file)!;
  expect(config.rate).toBeCloseTo(TEMPO["golden-age"].bpm / LAYERS.frenzy.bpm);
  expect(config.delay).toBeCloseTo(240 / TEMPO["golden-age"].bpm - 1);
  expect(heard()).toContain(LAYERS.frenzy.file);
  band.setLayer("frenzy", 0);
  run(6);
  expect(heard()).toEqual([MUSIC["golden-age"].work]);
});

test("the volume setting silences loops and layers", () => {
  const { band, run, heard } = studio();
  band.follow("first-term");
  band.start();
  band.setLayer("heat", 1);
  run(3);
  expect(heard()).toHaveLength(2);
  run(8, false, 0);
  expect(heard()).toEqual([]);
});
