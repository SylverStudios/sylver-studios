import { beforeEach, expect, test } from "vite-plus/test";
import { Floor } from "./floor.ts";
import type { Card } from "./floor.ts";

let floor: Floor;
let up: Array<string>;

const card = (name: string): Card => ({
  show: () => up.push(name),
  hide: () => {
    up = up.filter((each) => each !== name);
  },
  bounds: () => ({ x: 0, y: 0, width: 1, height: 1 }),
});

beforeEach(() => {
  floor = new Floor();
  up = [];
});

test("one card at a time, until it is done with", () => {
  floor.ask(card("asked"));
  floor.ask(card("answered"));
  expect(up).toEqual(["answered"]);
  floor.done();
  floor.update(1000);
  expect(up).toEqual([]);
  expect(floor.taken).toBe(false);
});

test("the room is cleared for the curtain, and an open card comes back after it", () => {
  floor.ask(card("asked"));
  floor.clear();
  floor.closed = true;
  floor.update(5000);
  expect(up).toEqual([]);
  floor.closed = false;
  floor.update(300);
  expect(up).toEqual(["asked"]);
});

test("one asked for behind the curtain waits, and one settled there does not come back", () => {
  floor.closed = true;
  floor.ask(card("asked"));
  expect(up).toEqual([]);
  floor.done();
  floor.closed = false;
  floor.update(300);
  expect(up).toEqual([]);
});
