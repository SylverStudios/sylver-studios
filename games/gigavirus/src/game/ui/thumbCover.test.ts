import { describe, expect, it } from "vite-plus/test";
import { THUMB_LINGER, trackThumb } from "./thumbCover.ts";

describe("stick thumb cover", () => {
  it("follows a held thumb and keeps covering its spot only briefly after it lifts", () => {
    let t = trackThumb(null, { x: 195, y: 422 }, 10);
    expect(t).toMatchObject({ x: 195, y: 422 });
    t = trackThumb(t, { x: 200, y: 430 }, 10.5);
    expect(t).toMatchObject({ x: 200, y: 430 });
    t = trackThumb(t, null, 11);
    expect(t).toMatchObject({ x: 200, y: 430 });
    t = trackThumb(t, null, 11 + THUMB_LINGER - 0.01);
    expect(t).toMatchObject({ x: 200, y: 430 });
    t = trackThumb(t, null, 11 + THUMB_LINGER);
    expect(t).toBeNull();
    expect(trackThumb(t, null, 200)).toBeNull();
  });

  it("a thumb that touches down again before the linger ends covers its new spot", () => {
    let t = trackThumb(null, { x: 195, y: 422 }, 0);
    t = trackThumb(t, null, 1);
    t = trackThumb(t, { x: 90, y: 680 }, 1.2);
    expect(t).toMatchObject({ x: 90, y: 680 });
    t = trackThumb(t, null, 5);
    t = trackThumb(t, null, 5 + THUMB_LINGER * 0.5);
    expect(t).toMatchObject({ x: 90, y: 680 });
  });
});
