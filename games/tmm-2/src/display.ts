/**
 * The one place that sets how big an art pixel is. The game renders at one
 * canvas pixel per art pixel and the canvas is blown up to fill the window, so
 * raising a minimum shows more, smaller pixels and lowering it shows fewer.
 */
export const DISPLAY = {
  landscape: { width: 640, height: 310 },
  portrait: { width: 280, height: 480 },
};

export interface View {
  width: number;
  height: number;
  /** How many pixels of the screen one of the game's own is. */
  scale: number;
  /** How many of the page's it is. */
  zoom: number;
}

export function fitView(cssWidth: number, cssHeight: number, dpr: number): View {
  const wide = cssWidth >= cssHeight;
  const min = wide ? DISPLAY.landscape : DISPLAY.portrait;
  const raw = Math.min((cssWidth * dpr) / min.width, (cssHeight * dpr) / min.height);
  const scale = raw >= 3 ? Math.floor(raw) : Math.max(0.5, Math.floor(raw * 2) / 2);
  return {
    width: Math.ceil((cssWidth * dpr) / scale),
    height: Math.ceil((cssHeight * dpr) / scale),
    scale,
    zoom: scale / dpr,
  };
}
