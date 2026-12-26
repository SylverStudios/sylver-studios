export interface CardInput {
  top: number;
  bottom: number;
  gap: number;
  small: number;
  big: number;
  bigScale: number;
  bigLeast: number;
  bigStep: number;
  sub: number;
}

export interface CardLayout {
  smallY: number | null;
  bigY: number;
  subY: number;
  bigScale: number;
  height: number;
}

export function layoutStageCard(i: CardInput): CardLayout {
  const bigH = (scale: number): number => (i.big * scale) / i.bigScale;
  const stack = (withSmall: boolean, scale: number): number =>
    (withSmall ? i.small + i.gap : 0) + bigH(scale) + i.gap + i.sub;
  const room = i.bottom - i.top;
  let bigScale = i.bigScale;
  while (stack(true, bigScale) > room && bigScale > i.bigLeast) {
    bigScale = Math.max(i.bigLeast, bigScale - i.bigStep);
  }
  const withSmall = stack(true, bigScale) <= room;
  const height = stack(withSmall, bigScale);
  const down = Math.max(0, i.top - (i.bottom - height));
  const subY = i.bottom - i.sub / 2 + down;
  const bigY = subY - i.sub / 2 - i.gap - bigH(bigScale) / 2;
  const smallY = withSmall ? bigY - bigH(bigScale) / 2 - i.gap - i.small / 2 : null;
  return { smallY, bigY, subY, bigScale, height };
}

/** Whether the title, at its smallest, and the line under it fit above the floor. */
export function stageCardFits(i: CardInput): boolean {
  return (i.big * i.bigLeast) / i.bigScale + i.gap + i.sub <= i.bottom - i.top;
}

export function cardFloor(
  playerY: number,
  playerR: number,
  ceiling: number,
  margin: number,
): number {
  return playerY - Math.max(playerR, ceiling) - margin;
}
