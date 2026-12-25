import { expect, test } from "vite-plus/test";
import { readSettings } from "./settings.ts";

test("settings start loud, and calm for people who ask their system for it", () => {
  expect(readSettings(null)).toMatchObject({ voice: 1, soundOn: true, shake: true });
  expect(readSettings(null, null, true)).toMatchObject({ shake: false, reducedMotion: true });
});

test("the old sound and music switches carry over until settings are saved", () => {
  const old = '{"sound":false,"music":true}';
  expect(readSettings(null, old)).toMatchObject({ soundOn: false, musicOn: true });
  expect(readSettings('{"soundOn":true}', old).soundOn).toBe(true);
});

test("junk is replaced one field at a time", () => {
  const { music, effects, voice } = readSettings('{"music":0.2,"effects":40,"voice":"loud"}');
  expect([music, effects, voice]).toEqual([0.2, 1, 1]);
  expect(readSettings("{nope").music).toBe(readSettings(null).music);
  expect(readSettings("null").music).toBe(readSettings(null).music);
});
