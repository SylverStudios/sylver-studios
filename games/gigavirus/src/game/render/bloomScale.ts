/** Device pixel ratio from which the bloom blurs at quarter resolution: the same glow for a sixteenth of the fill. */
export const QUARTER_BLOOM_DPR = 2;

/**
 * Canvas backing pixels from which the bloom blurs at quarter resolution at any pixel
 * ratio: a full-screen 1680x1050 or 1920x1080 desktop window is over it, a 1440x900
 * one or a half-screen window under it.
 */
export const QUARTER_BLOOM_PIXELS = 1_500_000;

/** Whether a canvas of this backing size and pixel ratio blurs its bloom at quarter resolution. */
export function quarterBloom(w: number, h: number, dpr: number): boolean {
  return dpr >= QUARTER_BLOOM_DPR || w * h >= QUARTER_BLOOM_PIXELS;
}

/**
 * Which bloom a Play scene builds: none on a software renderer, where every full-screen
 * pass costs whole frames; the quarter-size blur on a dense canvas or once the page has
 * stepped down; otherwise the full-size blur, with the quarter one ready to step down to.
 */
export function bloomPlan(
  w: number,
  h: number,
  dpr: number,
  page: { stepped: boolean; software: boolean },
): "off" | "quarter" | "full" {
  if (page.software) {
    return "off";
  }
  return quarterBloom(w, h, dpr) || page.stepped ? "quarter" : "full";
}

/** The background shader's drawing size on a software renderer: half the width and height. */
export const SOFTWARE_BACKGROUND_SCALE = 0.5;

/** The size the background shader draws at, as a share of the screen: full on hardware renderers. */
export function backgroundScale(software: boolean): number {
  return software ? SOFTWARE_BACKGROUND_SCALE : 1;
}

/**
 * Whether the Play scene draws its passive edge vignette: not on a software renderer,
 * where the full-screen pass costs as much as the world. Hit, flash, rail and adrenaline
 * cues are separate and draw on every renderer.
 */
export function passiveVignette(software: boolean): boolean {
  return !software;
}
