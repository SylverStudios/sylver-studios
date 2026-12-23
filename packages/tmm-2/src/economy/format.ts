const WORDS = [
  "million",
  "billion",
  "trillion",
  "quadrillion",
  "quintillion",
  "sextillion",
  "septillion",
  "octillion",
  "nonillion",
];

export interface SplitMoney {
  figure: string;
  word: string;
}

/** A big number as digits and a word. The word is empty below a million. */
export function split(value: number, digits = 3): SplitMoney {
  const cents = Math.floor(value * 100 + 1e-6) / 100;
  if (cents < 1_000_000) {
    const places = cents < 100_000 ? 2 : 0;
    return {
      figure: `$${(places ? cents : Math.floor(cents)).toLocaleString("en-US", {
        minimumFractionDigits: places,
        maximumFractionDigits: places,
      })}`,
      word: "",
    };
  }
  const group = Math.min(WORDS.length + 1, Math.floor(Math.log10(cents) / 3 + 1e-9));
  const scaled = cents / 1000 ** group;
  const places = Math.max(0, digits - 1 - Math.floor(Math.log10(scaled) + 1e-9));
  const kept = Math.floor(scaled * 10 ** places + 1e-6) / 10 ** places;
  return { figure: `$${kept.toFixed(places)}`, word: WORDS[group - 2]! };
}

export function money(value: number): string {
  const { figure, word } = split(value);
  return word ? `${figure} ${word}` : figure;
}

/** Drops the cents once they stop mattering, for prices and floating numbers. */
export function shortMoney(value: number): string {
  if (value < 1) {
    return money(value);
  }
  if (value < 1000) {
    return Number.isInteger(value) ? `$${value}` : money(value);
  }
  if (value < 1_000_000) {
    return `$${Math.floor(value + 1e-6).toLocaleString("en-US")}`;
  }
  return money(value);
}

/** For amounts that climb while you watch: always two decimals, until cents stop mattering. */
export function steadyMoney(value: number): string {
  return value < 1000 ? money(value) : shortMoney(value);
}

/** Income per second, with the tenths of a cent that the first loans earn. */
export function rate(perSecond: number): string {
  const small = perSecond < 0.1 ? Number(perSecond.toFixed(3)) : perSecond.toFixed(2);
  const amount = perSecond < 1 ? `$${small}` : shortMoney(perSecond).toUpperCase();
  return `${amount}/SEC`;
}

/** A multiplier, as in "X1.5". */
export function factor(times: number): string {
  return `X${Number(times.toFixed(2))}`;
}

/** Time left, as in "1:05". */
export function clock(seconds: number): string {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) {
    return `${Math.floor(seconds)} seconds`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 1 ? `${minutes} min` : `${hours} hr ${minutes % 60} min`;
}
