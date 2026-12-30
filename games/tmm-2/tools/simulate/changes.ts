/** What a file of changed numbers may hold for a figure: another one, "x2" for twice as much, or a map of what is within. */
export type Change = number | string | boolean | ReadonlyArray<Change> | Changed;
interface Changed {
  readonly [name: string]: Change;
}
/** By file under src, and by the name of what it declares. */
export type Changes = Readonly<Record<string, Readonly<Record<string, Change>>>>;

/** Whatever the game may declare with numbers in it. */
type Value = number | string | boolean | null | undefined | ReadonlyArray<Value> | Values;
interface Values {
  readonly [name: string]: Value;
}

/** How every complaint begins, so that whoever wrote the file can be told so without a stack. */
export const UNFIT = "The changed numbers do not fit: ";
const unfit = (why: string): Error => new Error(UNFIT + why);

const TIMES = /^x(\d*\.?\d+)$/;
const isList = <T>(value: T | ReadonlyArray<T>): value is ReadonlyArray<T> => Array.isArray(value);
const isMap = (value: Value): value is Values =>
  typeof value === "object" && value !== null && !isList(value);

/** Every number within, times so much. */
function times(value: Value, by: number): Value {
  if (typeof value === "number") {
    return value * by;
  }
  if (isList(value)) {
    return value.map((each) => times(each, by));
  }
  return isMap(value)
    ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, times(each, by)]))
    : value;
}

/** What people call an item of a list: by its id, or a card by its thing. */
const nameOf = (item: Value): Value => (isMap(item) ? (item["id"] ?? item["thing"]) : undefined);

function within(value: Value, key: string, change: Change, path: string): Value {
  if (isList(value)) {
    const at = value.findIndex((item, i) => nameOf(item) === key || String(i) === key);
    if (at < 0) {
      throw unfit(`${path} has nothing called "${key}".`);
    }
    return value.with(at, changed(value[at], change, `${path} ${key}`));
  }
  if (!isMap(value) || !(key in value)) {
    throw unfit(`${path} has no "${key}".`);
  }
  return { ...value, [key]: changed(value[key], change, `${path} ${key}`) };
}

/** Changes whatever has what the change speaks of. One that fits nothing is a mistake. */
function everyOne(value: Value, change: Change, path: string): Value {
  let fits = 0;
  const one = (item: Value): Value => {
    try {
      const now = changed(item, change, path);
      fits += 1;
      return now;
    } catch {
      return item;
    }
  };
  const now = isList(value)
    ? value.map(one)
    : isMap(value)
      ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, one(each)]))
      : value;
  if (fits === 0) {
    throw unfit(`nothing in ${path} fits the change under "*".`);
  }
  return now;
}

/** The same value with some of it changed. "*" is every item of a list, and comes before those with a name. */
export function changed(value: Value, change: Change, path: string): Value {
  const [, by] = (typeof change === "string" && TIMES.exec(change)) || [];
  if (by !== undefined) {
    return times(value, Number(by));
  }
  if (typeof change === "object" && !isList(change)) {
    const { "*": all, ...named } = change;
    return Object.entries(named).reduce<Value>(
      (now, [key, each]) => within(now, key, each, path),
      all === undefined ? value : everyOne(value, all, path),
    );
  }
  if (typeof change !== typeof value || isList(change) !== isList(value)) {
    throw unfit(
      `${path} is ${JSON.stringify(value)}, which ${JSON.stringify(change)} cannot replace.`,
    );
  }
  return change;
}
