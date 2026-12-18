// The draft body floor is stated in glyph height: body capitals are never drawn shorter
// than #31's 18 CSS px line floor drew them in Ark Pixel (7 px capitals on a 12 px line,
// at whole font-pixel scales). Jersey 20 capitals are 20 font px tall (drawn at 34 px).
const ARK_FLOOR_LINE_CSS_PX = 18;
const ARK_LINE_PX = 12;
const ARK_CAP_PX = 7;
export const CAP_PX = 20;

export function minCapPx(dpr: number): number {
  return ARK_CAP_PX * Math.ceil((ARK_FLOOR_LINE_CSS_PX * dpr) / ARK_LINE_PX);
}

export function bodyFloor(dpr: number): number {
  return Math.ceil(minCapPx(dpr) / CAP_PX);
}
