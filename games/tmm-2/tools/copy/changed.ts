/** The same words with one letter changed, or one digit where there is none, so that they need as much room as before. The game leaves words out where they are too long. */
export function changed(text: string): string {
  const now = text.replace(/(^|\})([^{}]*?)[A-Za-z]/, (_, start: string, rest: string) => {
    return `${start}${rest}Z`;
  });
  if (now !== text) {
    return now;
  }
  const other = text.replace(/\d/, (digit) => String((Number(digit) + 5) % 10));
  return other === text ? `Z${text}` : other;
}
