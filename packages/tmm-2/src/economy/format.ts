const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No"];

export function money(value: number): string {
  const cents = Math.floor(value * 100 + 1e-6) / 100;
  if (cents < 1_000_000) {
    const digits = cents < 100_000 ? 2 : 0;
    return `$${(digits ? cents : Math.floor(cents)).toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  }
  const group = Math.min(SUFFIXES.length - 1, Math.floor(Math.log10(cents) / 3));
  return `$${(Math.floor((cents / 1000 ** group) * 100) / 100).toFixed(2)}${SUFFIXES[group]}`;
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
  const amount = perSecond < 1 ? `$${small}` : shortMoney(perSecond);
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
