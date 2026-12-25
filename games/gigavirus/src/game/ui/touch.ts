export const MIN_TOUCH_CSS = 44;

export function unitsFor(cssPx: number, dpr: number, ui: number): number {
  return Math.ceil((cssPx * dpr) / ui);
}
