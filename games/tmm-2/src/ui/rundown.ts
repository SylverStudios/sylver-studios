/** Which line the ticker runs next. Nothing comes round again until every line has run. */
export class Rundown {
  private lines: ReadonlyArray<string> = [];
  private readonly shown = new Set<string>();
  private last: string | undefined;

  /** What to run from now on. Lines that have already run still count as run. */
  change(lines: ReadonlyArray<string>): void {
    this.lines = lines;
  }

  /** Undefined when there is nothing to run. */
  next(): string | undefined {
    let fresh = this.lines.filter((line) => !this.shown.has(line));
    if (fresh.length === 0) {
      this.shown.clear();
      fresh = this.lines.filter((line) => line !== this.last || this.lines.length === 1);
    }
    const line = fresh[Math.floor(Math.random() * fresh.length)];
    if (line !== undefined) {
      this.shown.add(line);
      this.last = line;
    }
    return line;
  }
}
