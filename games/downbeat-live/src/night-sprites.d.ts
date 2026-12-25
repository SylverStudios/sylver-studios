/** The original pixel kit. Only its lettering is used here. */
declare module "*night-sprites.js" {
  const kit: {
    textWidth: (text: string) => number;
    drawText: (
      ctx: CanvasRenderingContext2D,
      text: string,
      x: number,
      y: number,
      options?: { color?: string },
    ) => void;
  };
  export default kit;
}
