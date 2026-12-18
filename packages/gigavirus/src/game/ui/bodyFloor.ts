// The draft body floor is stated in glyph height: body capitals are never drawn shorter
// than 10 CSS px, at whole font-pixel scales. Jersey 20 capitals are 20 font px tall
// (drawn at 34 px), so DPR 2 draws them at scale 1.
const MIN_CAP_CSS_PX = 10;
export const CAP_PX = 20;

export function minCapPx(dpr: number): number {
  return Math.ceil(MIN_CAP_CSS_PX * dpr);
}

export function bodyFloor(dpr: number): number {
  return Math.ceil(minCapPx(dpr) / CAP_PX);
}
