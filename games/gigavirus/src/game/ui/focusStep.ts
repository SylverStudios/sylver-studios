export function stepFocus(shown: ReadonlyArray<boolean>, from: number, d: number): number {
  const n = shown.length;
  for (let k = 1; k <= n; k++) {
    const i = (((from + d * k) % n) + n) % n;
    if (shown[i]) {
      return i;
    }
  }
  return from;
}
