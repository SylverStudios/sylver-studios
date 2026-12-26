export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number) {
    this.a = 0x9e_37_79_b9;
    this.b = 0x24_3f_6a_88;
    this.c = 0xb7_e1_51_62;
    this.d = seed >>> 0;
    for (let i = 0; i < 16; i++) {
      this.nextU32();
    }
  }

  /** The generator's state, to draw ahead and then put back. */
  save(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.d];
  }

  restore(state: [number, number, number, number]): void {
    [this.a, this.b, this.c, this.d] = state;
  }

  nextU32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t;
  }

  next(): number {
    return this.nextU32() / 4_294_967_296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }

  angle(): number {
    return this.next() * Math.PI * 2;
  }

  gaussian(): number {
    const u = Math.max(1e-9, this.next());
    const v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  pick<T>(items: ReadonlyArray<T>): T {
    return items[Math.floor(this.next() * items.length)];
  }

  weighted<T>(items: ReadonlyArray<T>, weight: (item: T) => number): T | undefined {
    let total = 0;
    for (const item of items) {
      total += Math.max(0, weight(item));
    }
    if (total <= 0) {
      return undefined;
    }
    let roll = this.next() * total;
    for (const item of items) {
      roll -= Math.max(0, weight(item));
      if (roll < 0) {
        return item;
      }
    }
    return items.at(-1);
  }

  fork(label: string): Rng {
    return new Rng((this.nextU32() ^ hashString(label)) >>> 0);
  }
}

export function hashString(text: string): number {
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01_00_01_93) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85_eb_ca_6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

const SEED_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function formatSeed(seed: number): string {
  let n = seed >>> 0;
  let out = "";
  for (let i = 0; i < 7; i++) {
    out = SEED_ALPHABET[n % SEED_ALPHABET.length] + out;
    n = Math.floor(n / SEED_ALPHABET.length);
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

export function parseSeed(text: string): number | undefined {
  const clean = text.toUpperCase().replaceAll(/[^0-9A-Z]/g, "");
  if (clean.length === 0) {
    return undefined;
  }
  let n = 0;
  for (const ch of clean) {
    const idx = SEED_ALPHABET.indexOf(ch);
    if (idx < 0) {
      return hashString(text);
    }
    n = (n * SEED_ALPHABET.length + idx) >>> 0;
  }
  return n >>> 0;
}

export function randomSeed(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] >>> 0;
}
