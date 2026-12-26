import { describe, expect, it } from "vite-plus/test";
import { softwareGl } from "../telemetry/display.ts";
import { backgroundScale, bloomPlan, passiveVignette, quarterBloom } from "./bloomScale.ts";

describe("bloom blur size", () => {
  it("keeps the quarter blur phones and Retina screens already get", () => {
    expect(quarterBloom(1179, 2043, 3)).toBe(true);
    expect(quarterBloom(720, 1280, 2)).toBe(true);
    expect(quarterBloom(3488, 2166, 2)).toBe(true);
  });

  it("blurs a large pixel-ratio-1 canvas at quarter size and leaves smaller windows at full size", () => {
    expect(quarterBloom(1920, 945, 1)).toBe(true);
    expect(quarterBloom(1920, 1080, 1)).toBe(true);
    expect(quarterBloom(1680, 1050, 1)).toBe(true);
    expect(quarterBloom(1107, 906, 1)).toBe(false);
    expect(quarterBloom(1440, 900, 1)).toBe(false);
    expect(quarterBloom(1366, 768, 1)).toBe(false);
  });

  it("builds no bloom on a software renderer, from the first frame, whatever the canvas", () => {
    const software = { stepped: false, software: true };
    expect(bloomPlan(1107, 906, 1, software)).toBe("off");
    expect(bloomPlan(1920, 1080, 1, software)).toBe("off");
    expect(bloomPlan(1179, 2043, 3, software)).toBe("off");
    expect(bloomPlan(1107, 906, 1, { stepped: true, software: true })).toBe("off");
    expect(
      softwareGl(
        "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      ),
    ).toBe(true);
    expect(
      softwareGl("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)"),
    ).toBe(true);
  });

  it("keeps the hardware plan as it was: full with a step ready, or quarter when dense or stepped", () => {
    const hardware = { stepped: false, software: false };
    expect(bloomPlan(1107, 906, 1, hardware)).toBe("full");
    expect(bloomPlan(1440, 900, 1, hardware)).toBe("full");
    expect(bloomPlan(1920, 945, 1, hardware)).toBe("quarter");
    expect(bloomPlan(1179, 2043, 3, hardware)).toBe("quarter");
    expect(bloomPlan(1107, 906, 1, { stepped: true, software: false })).toBe("quarter");
    expect(softwareGl("ANGLE (Apple, ANGLE Metal Renderer: Apple M1), or similar")).toBe(false);
    expect(softwareGl("Apple GPU")).toBe(false);
    expect(
      softwareGl(
        "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      ),
    ).toBe(false);
  });

  it("draws the background shader at half size only on a software renderer", () => {
    expect(backgroundScale(true)).toBe(0.5);
    expect(backgroundScale(false)).toBe(1);
  });

  it("drops the passive vignette only on a software renderer", () => {
    expect(passiveVignette(true)).toBe(false);
    expect(passiveVignette(false)).toBe(true);
  });
});
