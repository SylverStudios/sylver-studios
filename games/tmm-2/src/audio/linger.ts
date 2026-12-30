/** Long enough to read it twice: some to look down, and some for every letter. */
export const lingerOf = (words: string): number => 3000 + words.length * 40;

export interface Said {
  words: string;
  /** What is left of the time it stays once he has said it, from 1 to 0. Null while he is still talking. */
  left: number | null;
}

/** His last line, from when it can be heard until there has been time to read it again. */
export class Linger {
  private clip: string | null = null;
  private words = "";
  private leftMs = 0;

  get said(): Said | null {
    const { words, clip, leftMs } = this;
    return words === "" ? null : { words, left: clip === null ? leftMs / lingerOf(words) : null };
  }

  /** `clip` is what he is saying now, and `words` what that is. While it is `held` its time stands still. */
  update(deltaMs: number, clip: string | null, words: string | undefined, held: boolean): void {
    if (clip !== null) {
      this.clip = clip;
      this.words = words ?? "";
      this.leftMs = lingerOf(this.words);
      return;
    }
    this.clip = null;
    this.leftMs -= held ? 0 : deltaMs;
    if (this.leftMs <= 0) {
      this.words = "";
    }
  }

  clear(): void {
    this.words = "";
    this.leftMs = 0;
  }
}
