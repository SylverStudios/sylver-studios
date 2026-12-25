import { describe, expect, it } from "vite-plus/test";
import { defaultSettings } from "../../sim/save.ts";
import {
  controlVariant,
  playVariant,
  retapTuning,
  steerMode,
  TOUCH_RETAP,
  TOUCH_RETAP_FIXED,
  STICK_CURVE,
  STICK_DEAD,
  STICK_FOLLOW,
  STICK_R,
  variantLines,
} from "./touchVariant.ts";

describe("touch control variant", () => {
  it("defaults to rim-follow, a linear 44 px stick, the DASH pad and a second finger", () => {
    expect([STICK_R, STICK_FOLLOW, STICK_CURVE]).toEqual([44, 1, 1]);
    const v = controlVariant("?proto=colony3");
    expect(v).toEqual({
      throw: STICK_R,
      dead: STICK_DEAD,
      curve: STICK_CURVE,
      follow: STICK_FOLLOW,
      touchHandling: -1,
      pad: true,
      finger: true,
      retap: false,
      hand: "auto",
    });
  });

  it("re-tap is off while the pad is on, on with &retap=1 or without the pad", () => {
    expect(controlVariant("?retap=1").retap).toBe(true);
    expect(controlVariant("?pad=0").retap).toBe(true);
    expect(controlVariant("?pad=0&retap=0").retap).toBe(false);
    expect(controlVariant("?pad=1&retap=off").retap).toBe(false);
  });

  it("reads each switch from the URL", () => {
    const v = controlVariant(
      "?throw=28&dead=3&curve=1.5&follow=1&touchhandling=0.3&pad=0&finger=off&retap=1&hand=left",
    );
    expect(v).toEqual({
      throw: 28,
      dead: 3,
      curve: 1.5,
      follow: 1,
      touchHandling: 0.3,
      pad: false,
      finger: false,
      retap: true,
      hand: "left",
    });
    expect(variantLines(v).join(" ")).toContain("TOUCH 0.3S");
  });

  it("&drag=1 turns on drag-to-point with a clamped gain; without it the stick record is unchanged", () => {
    expect(controlVariant("?proto=colony3").drag).toBeUndefined();
    expect(controlVariant("?drag=0").drag).toBeUndefined();
    const v = controlVariant("?drag=1");
    expect(v.drag).toBe(true);
    expect(v.gain).toBe(1);
    expect(controlVariant("?drag=1&gain=9").gain).toBe(4);
    expect(variantLines(controlVariant("?drag=1&gain=1.5"))[0]).toContain(
      "DRAG TO POINT  GAIN 1.5X",
    );
  });

  it("clamps out-of-range values; follow takes any multiple, 0 is a fixed origin", () => {
    expect(controlVariant("?follow=0.5").follow).toBe(0.5);
    expect(controlVariant("?follow=1.6&curve=0.75").curve).toBe(0.75);
    const v = controlVariant("?throw=500&dead=90&curve=0&follow=0&touchhandling=-2");
    expect(v.throw).toBe(90);
    expect(v.dead).toBe(45);
    expect(v.curve).toBe(0.3);
    expect(v.follow).toBe(0);
    expect(v.touchHandling).toBe(-1);
    expect(variantLines(v)[0]).toContain("FOLLOW OFF");
  });
});

describe("full-game controls", () => {
  it("uses the colony3 stick, the DASH pad and a second finger, with lift-and-tap off", () => {
    const v = playVariant(defaultSettings(), "");
    expect(v).toEqual({
      drag: false,
      fixed: false,
      gain: 1,
      throw: STICK_R,
      dead: STICK_DEAD,
      curve: STICK_CURVE,
      follow: STICK_FOLLOW,
      touchHandling: -1,
      pad: true,
      finger: true,
      retap: false,
      hand: "auto",
    });
  });

  it("reads Drag, lift-and-tap and the pad side from Settings; ?drag= overrides the setting", () => {
    const s = { ...defaultSettings(), touchSteer: "drag" as const, liftTap: true };
    s.lungeButton = "left";
    const v = playVariant(s, "");
    expect([v.drag, v.retap, v.hand, v.pad]).toEqual([true, true, "left", true]);
    expect(playVariant(defaultSettings(), "?drag=1").drag).toBe(true);
    expect(playVariant(s, "?drag=0").drag).toBe(false);
  });

  it("Fixed has an origin that never follows, re-taps anywhere on the base, and yields to ?drag=1", () => {
    const s = { ...defaultSettings(), touchSteer: "fixed" as const, liftTap: true };
    const v = playVariant(s, "");
    expect([v.fixed, v.drag, v.follow, v.retap, steerMode(v)]).toEqual([
      true,
      false,
      0,
      true,
      "fixed",
    ]);
    expect(retapTuning(v)).toEqual(TOUCH_RETAP_FIXED);
    expect(TOUCH_RETAP_FIXED.radius).toBe(Number.POSITIVE_INFINITY);
    expect([TOUCH_RETAP_FIXED.windowMs, TOUCH_RETAP_FIXED.minHoldMs]).toEqual([
      TOUCH_RETAP.windowMs,
      TOUCH_RETAP.minHoldMs,
    ]);
    expect(variantLines(v)[0]).toContain("FIXED BASE");
    const d = playVariant(s, "?drag=1");
    expect([d.fixed, d.drag, steerMode(d)]).toEqual([false, true, "drag"]);
    expect(steerMode(playVariant(defaultSettings(), ""))).toBe("stick");
    expect(retapTuning(playVariant(defaultSettings(), ""))).toEqual(TOUCH_RETAP);
  });
});
