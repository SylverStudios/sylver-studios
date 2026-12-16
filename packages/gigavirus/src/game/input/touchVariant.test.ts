import { describe, expect, it } from "vite-plus/test";
import { C3 } from "../../sim/proto/colony3.ts";
import { controlVariant, STICK_DEAD, STICK_FOLLOW, STICK_R, variantLines } from "./touchVariant.ts";

describe("touch control variant", () => {
  it("defaults to the pad, second finger and re-tap on a 35 px stick", () => {
    const v = controlVariant("?proto=colony3");
    expect(v).toEqual({
      throw: STICK_R,
      dead: STICK_DEAD,
      curve: C3.stickCurve,
      follow: STICK_FOLLOW,
      touchHandling: -1,
      pad: true,
      finger: true,
      retap: true,
      hand: "auto",
    });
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

  it("clamps out-of-range values and treats a short leash as a fixed origin", () => {
    const v = controlVariant("?throw=500&dead=90&curve=0&follow=0.5&touchhandling=-2");
    expect(v.throw).toBe(90);
    expect(v.dead).toBe(45);
    expect(v.curve).toBe(0.3);
    expect(v.follow).toBe(0);
    expect(v.touchHandling).toBe(-1);
    expect(variantLines(v)[0]).toContain("FOLLOW OFF");
  });
});
