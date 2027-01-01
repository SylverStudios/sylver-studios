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
  "decillion",
  "undecillion",
  "duodecillion",
  "tredecillion",
  "quattuordecillion",
  "quindecillion",
  "sexdecillion",
  "septendecillion",
  "octodecillion",
  "novemdecillion",
  "vigintillion",
];

export interface SplitMoney {
  figure: string;
  word: string;
}

/** Less than nothing is the same amount behind a minus. Less than a cent of it is nothing. */
const owed = (value: number, print: (amount: number) => string): string =>
  value <= -0.01 ? `-${print(-value)}` : print(0);

/** A big number as digits and a word. The word is empty below a million. */
export function split(value: number, digits = 3): SplitMoney {
  if (value < 0) {
    const { word } = split(-value, digits);
    return { figure: owed(value, (amount) => split(amount, digits).figure), word };
  }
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
  if (value < 0) {
    return owed(value, shortMoney);
  }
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

/** The first letters of each word, for where the word itself does not fit. */
const LETTERS = "M B T QA QI SX SP OC NO DC UD DD TD QAD QID SXD SPD OCD NOD VG".split(" ");

/**
 * The same amount for tight spaces: "$76B", "$1.25QI". Every small label and floating number is
 * written this way, with fewer digits where there is less room. One digit is rounded up, so that a
 * price never looks lower than it is. Whatever has room, and every tooltip, uses the word.
 */
export function tightMoney(value: number, digits: 1 | 2 | 3 = 3): string {
  const { figure, word } = split(value, digits);
  if (!word) {
    return shortMoney(value);
  }
  const group = WORDS.indexOf(word);
  const shown =
    digits === 1 ? `$${Math.ceil(value / 1000 ** (group + 2) - 1e-9)}` : trimmed(figure);
  return `${shown}${LETTERS[group]}`;
}

/** To two figures or so, where there is hardly any room: "$23K". */
export const roughMoney = (amount: number): string =>
  amount >= 999.5 && amount < 1_000_000
    ? `$${Number((amount / 1000).toPrecision(amount < 100_000 ? 2 : 3))}K`
    : amount >= 10 && amount < 999.5
      ? `$${Math.round(amount)}`
      : tightMoney(amount, 2);

const trimmed = (figure: string): string =>
  figure.includes(".") ? figure.replace(/\.?0+$/, "") : figure;

/** For amounts that climb while you watch: always two decimals, until cents stop mattering. */
export function steadyMoney(value: number): string {
  return value < 1000 ? money(value) : tightMoney(value);
}

/** Income per second, with the tenths of a cent that the first loans earn. */
export function rate(perSecond: number): string {
  const small = perSecond < 0.1 ? Number(perSecond.toFixed(3)) : perSecond.toFixed(2);
  const amount = perSecond < 1 ? `$${small}` : shortMoney(perSecond).toUpperCase();
  return `${amount}/SEC`;
}

/** The same for tight spaces. */
export function tightRate(perSecond: number): string {
  return perSecond < 1_000_000 ? rate(perSecond) : `${tightMoney(perSecond)}/SEC`;
}

/** A multiplier, as in "X1.5". */
export function factor(times: number): string {
  return `X${Number(times.toFixed(2))}`;
}

const two = (part: number): string => String(part).padStart(2, "0");

/** Time left, as in "1:05", or "1:46:12". */
export function clock(seconds: number): string {
  const whole = Math.ceil(seconds);
  const [hours, minutes] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(whole % 60)}`
    : `${minutes}:${two(whole % 60)}`;
}

export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) {
    return `${Math.floor(seconds)} seconds`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 1 ? `${minutes} min` : `${hours} hr ${minutes % 60} min`;
}

/** "2018-08-22" as "Aug 22, 2018". A year or a month alone stays one. */
export function dated(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) {
    return date;
  }
  const name = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[Number(month) - 1];
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`;
}
