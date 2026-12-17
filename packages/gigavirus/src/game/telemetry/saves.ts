import type { SaveData } from "../../sim/save.ts";
import { SAVE_VERSION, parseSave, serializeSave } from "../../sim/save.ts";
import type { Reply } from "./client.ts";
import { LIMITS, SCHEMA_VERSION, utf8Bytes } from "./schema.ts";

export interface SaveTransport {
  get(url: string): Promise<Reply>;
  post(url: string, body: string): Promise<Reply>;
}

/**
 * The device's stored save as it is on disk right now: `read` gives null when the
 * key is absent, undefined when storage cannot be read, and `write` reports
 * whether the write went through.
 */
export interface SaveDisk {
  read(): string | null | undefined;
  write(text: string): boolean;
}

/** A save with no run started yet: never worth sending. */
export function emptySave(data: SaveData): boolean {
  return data.stats.runs === 0;
}

/**
 * What this device last had confirmed by the server for an alias: the alias's
 * revision then, and the save text as it was confirmed (null: a device that had
 * no save, confirmed against an alias with none worth taking). The device's save
 * is unchanged ("clean") while it still equals `text`.
 */
export interface Confirmed {
  who: string;
  rev: number;
  text: string | null;
}

export interface SaveLedger {
  read(): Confirmed | null;
  write(confirmed: Confirmed): void;
}

export function memoryLedger(start: Confirmed | null = null): SaveLedger {
  let held = start;
  return {
    read: () => held,
    write: (confirmed) => {
      held = confirmed;
    },
  };
}

export function parseConfirmed(text: string | null): Confirmed | null {
  try {
    const body: unknown = JSON.parse(text ?? "");
    if (
      typeof body === "object" &&
      body !== null &&
      "who" in body &&
      typeof body.who === "string" &&
      "rev" in body &&
      typeof body.rev === "number" &&
      Number.isSafeInteger(body.rev) &&
      "text" in body &&
      (typeof body.text === "string" || body.text === null)
    ) {
      return { who: body.who, rev: body.rev, text: body.text };
    }
  } catch {
    return null;
  }
  return null;
}

interface Answer {
  stored: boolean;
  rev: number;
  winner: string | null;
}

interface Body {
  save: string | null;
  rev: number;
  stored: boolean;
  winner: string | null;
  version: number;
}

function bodyOf(text: string | null): Body {
  const out: Body = { save: null, rev: 0, stored: false, winner: null, version: 0 };
  let body: unknown;
  try {
    body = JSON.parse(text ?? "");
  } catch {
    return out;
  }
  if (typeof body !== "object" || body === null) {
    return out;
  }
  if ("save" in body && typeof body.save === "string") {
    out.save = body.save;
  }
  if ("rev" in body && typeof body.rev === "number" && Number.isSafeInteger(body.rev)) {
    out.rev = Math.max(0, body.rev);
  }
  out.stored = "stored" in body && body.stored === true;
  if ("winner" in body && typeof body.winner === "string") {
    out.winner = body.winner;
  }
  if ("version" in body && typeof body.version === "number") {
    out.version = body.version;
  }
  return out;
}

function answerOf(text: string): Answer {
  const body = bodyOf(text);
  return { stored: body.stored, rev: body.rev, winner: body.winner };
}

function loadable(text: string): SaveData {
  return { ...parseSave(text), imported: false };
}

interface Settled {
  data: SaveData | null;
  rev: number;
}

/**
 * Copies of this device's save that it replaced or could not write before the
 * server had them: each is posted as an archive (kept only in the server's
 * history) and removed once the server answers, so nothing a player earned is
 * lost when the network is down.
 */
export interface SaveStash {
  read(): Array<string>;
  add(text: string): void;
  remove(text: string): void;
}

export const UNSENT_KEY = "gigavirus.save.unsent";

interface KeyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readList(storage: KeyStorage | null): Array<string> {
  try {
    const list: unknown = JSON.parse(storage?.getItem(UNSENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function writeList(storage: KeyStorage | null, list: Array<string>): void {
  try {
    storage?.setItem(UNSENT_KEY, JSON.stringify(list));
  } catch {
    return;
  }
}

/** The stash under UNSENT_KEY, shared by every page of the device. */
export function storageStash(storage: KeyStorage | null): SaveStash {
  return {
    read: () => readList(storage),
    add: (text) => {
      const list = readList(storage);
      if (!list.includes(text)) {
        writeList(storage, [...list, text]);
      }
    },
    remove: (text) => {
      writeList(
        storage,
        readList(storage).filter((t) => t !== text),
      );
    },
  };
}

/** Keeps a played save in the stash; an empty or unreadable one is not worth keeping. */
export function keepUnsent(stash: SaveStash, data: SaveData): void {
  if (!emptySave(data)) {
    stash.add(serializeSave({ ...data, imported: false }));
  }
}

export interface SaveSyncOptions {
  clock?: () => number;
  /** Where the device keeps what the server last confirmed (localStorage in the game). */
  ledger?: SaveLedger;
  stash?: SaveStash;
  /**
   * Loads the alias's current save after the server refused one of this page's
   * posts as stale; returns false while that cannot happen yet (a run is on),
   * and it is tried again on the next post.
   */
  replace?: (text: string) => boolean;
  /** Whether the save on disk is still what this page last read or wrote. */
  diskMatches?: () => boolean;
  /** Called instead of posting when another page changed the save on disk. */
  conflict?: () => void;
  /** The page's save as it is now, kept before the page gives it up for the alias's. */
  current?: () => SaveData | null;
  /** The device's save on disk, read the same way (the page's own disk). */
  disk?: SaveDisk;
}

/**
 * Keeps a tester's save on the playtest server under their alias and install, so
 * a new playtest address can restore it and installs or tabs sharing an alias
 * never undo each other's progress. Nothing is sent or fetched without an alias,
 * and an empty save is never sent.
 *
 * The server numbers the alias's accepted saves (its revision). Each page holds
 * the revision it confirmed itself and the save as confirmed; the device also
 * keeps them (SaveLedger) for its next page load. A save is posted only against
 * the page's own confirmed revision and only while the disk still holds what the
 * page last read or wrote; the server refuses it if anything else saved since
 * and answers with the alias's current save, which the page loads. Whatever the
 * page gives up that way is kept in the server's history first (posted, or
 * stashed until it can be). A page with no confirmed revision (a legacy import,
 * or a save made while the server could not be checked) posts nothing until it
 * is settled. Checks and posts from one page run one at a time.
 */
export class SaveSync {
  private readonly url: string;
  private readonly io: SaveTransport;
  private readonly iid: string;
  private readonly who: string;
  private readonly clock: () => number;
  private readonly ledger: SaveLedger;
  private readonly stash: SaveStash;
  private readonly replace: (text: string) => boolean;
  private readonly diskMatches: () => boolean;
  private readonly conflict: () => void;
  private readonly current: () => SaveData | null;
  private readonly diskNow: SaveDisk | undefined;
  /** Bumped whenever the page takes the alias's save; a post queued before that is only archived. */
  private epoch = 0;
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly sent = new Set<string>();
  private readonly archived = new Set<string>();
  private own: Confirmed | null = null;
  private pending: { text: string; rev: number } | null = null;

  constructor(
    url: string,
    io: SaveTransport,
    id: { iid: string; who: string },
    opts: SaveSyncOptions = {},
  ) {
    this.url = url;
    this.io = io;
    this.iid = id.iid;
    this.who = id.who;
    this.clock = opts.clock ?? Date.now;
    this.ledger = opts.ledger ?? memoryLedger();
    this.stash = opts.stash ?? storageStash(null);
    this.replace = opts.replace ?? (() => false);
    this.diskMatches = opts.diskMatches ?? (() => true);
    this.conflict = opts.conflict ?? (() => undefined);
    this.current = opts.current ?? (() => null);
    this.diskNow = opts.disk;
  }

  private stored(): Confirmed | null {
    const held = this.ledger.read();
    return held && held.who === this.who ? held : null;
  }

  private confirm(rev: number, text: string | null): void {
    this.own = { who: this.who, rev, text };
    this.ledger.write(this.own);
  }

  private run<T>(task: () => Promise<T>, fallback: T): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => fallback);
    return next;
  }

  /**
   * Checks this page's save against the alias's and writes the save it should
   * play to `disk`, returning it; or returns null and leaves `disk` alone.
   * - A device with no save takes the alias's stored save.
   * - A confirmed page whose save is up to date keeps it (a save the server
   *   holds because this page posted it counts as up to date).
   * - A confirmed page that is out of date takes the alias's current save; if
   *   it had changed its own save since, that copy is posted first, refused, and
   *   kept in the server's history.
   * - An unconfirmed save (imported from a legacy key, or made while the server
   *   could not be checked) is settled: a stored save of the current version
   *   wins, and the device's copy is kept in the history. Otherwise the better of
   *   it and the best stored legacy save (more runs) is posted as the alias's
   *   first migrated save; the server stores it only if nothing better is there
   *   and otherwise answers with the winner, which is taken instead.
   * Nothing is written when the check fails, when `busy` (a run started or the
   * start gate opened), or when the disk changed meanwhile. Unsent copies are
   * posted to the history afterwards.
   */
  restore(disk: SaveDisk, busy: () => boolean): Promise<SaveData | null> {
    const out = this.run(() => this.check(disk, busy), null);
    void this.run(() => this.flush(), undefined);
    return out;
  }

  private async check(disk: SaveDisk, busy: () => boolean): Promise<SaveData | null> {
    const local = this.who ? disk.read() : undefined;
    if (local === undefined) {
      return null;
    }
    const reply = await this.io
      .get(`${this.url}?who=${encodeURIComponent(this.who)}`)
      .catch(() => null);
    if (!reply || (!reply.ok && reply.status !== 404)) {
      this.own ??= this.stored();
      return null;
    }
    const text = reply.ok ? bodyOf(reply.text).save : null;
    const rev = bodyOf(reply.text).rev;
    const stored = text ? loadable(text) : null;
    const usable = stored && !emptySave(stored) ? stored : null;
    let mine = this.own ?? this.stored();
    if (mine && mine.rev !== rev && text !== null && this.sent.has(text)) {
      this.confirm(rev, text);
      mine = this.own;
    }
    let settled: Settled | null;
    if (local === null) {
      settled = { data: usable, rev };
    } else if (!mine || parseSave(local).imported) {
      settled = await this.settle(loadable(local), usable, bodyOf(text).version, rev);
    } else if (mine.rev === rev) {
      this.own = mine;
      return null;
    } else if (local === mine.text) {
      settled = { data: stored, rev };
    } else {
      const answer = await this.post(local, { base: mine.rev });
      if (!answer) {
        return null;
      }
      if (answer.stored) {
        this.confirm(answer.rev, local);
        return null;
      }
      settled = { data: answer.winner ? loadable(answer.winner) : null, rev: answer.rev };
    }
    if (!settled) {
      return null;
    }
    if (!settled.data) {
      if (local === null) {
        this.confirm(settled.rev, null);
      }
      return null;
    }
    if (busy() || disk.read() !== local) {
      return null;
    }
    const out = serializeSave(settled.data);
    if (!this.adopt(out, settled.rev, (text) => disk.write(text) && disk.read() === text, disk)) {
      return null;
    }
    return settled.data;
  }

  /**
   * The one way a server copy replaces this page's save. The page's save as it
   * is at this instant, in memory and on disk, is stashed for the server's
   * history first (unless the server already has it); only then is `text`
   * written, confirmed at `rev`, and every post queued before this made
   * archive-only.
   */
  private adopt(
    text: string,
    rev: number,
    write: (text: string) => boolean,
    disk?: SaveDisk,
  ): boolean {
    const now = this.current();
    const held = [now ? serializeSave(now) : null, disk?.read() ?? null];
    const confirmed = (this.own ?? this.stored())?.text;
    for (const copy of held) {
      if (copy === null || copy === text || copy === confirmed) {
        continue;
      }
      const data = loadable(copy);
      if (serializeSave(data) !== text) {
        this.archive(data, serializeSave(data));
      }
    }
    if (!write(text)) {
      return false;
    }
    this.confirm(rev, text);
    this.epoch++;
    return true;
  }

  private async settle(
    own: SaveData,
    usable: SaveData | null,
    version: number,
    rev: number,
  ): Promise<Settled | null> {
    if (usable && version >= SAVE_VERSION) {
      return { data: usable, rev };
    }
    const pick = usable && usable.stats.runs > own.stats.runs ? usable : own;
    if (emptySave(pick)) {
      return null;
    }
    const answer = await this.post(serializeSave(pick), { promote: true });
    if (!answer) {
      return null;
    }
    if (answer.stored) {
      return { data: pick, rev: answer.rev };
    }
    if (!answer.winner) {
      return null;
    }
    return { data: loadable(answer.winner), rev: answer.rev };
  }

  private async post(
    save: string,
    how: { promote?: boolean; base?: number; archive?: boolean },
  ): Promise<Answer | null> {
    this.seq = Math.max(this.seq + 1, this.clock());
    const body = JSON.stringify({
      v: SCHEMA_VERSION,
      iid: this.iid,
      who: this.who,
      seq: this.seq,
      save,
      promote: how.promote === true,
      base: how.base,
      archive: how.archive === true ? true : undefined,
    });
    if (!how.archive) {
      this.sent.add(save);
    }
    const reply = await this.io.post(this.url, body).catch(() => null);
    return reply?.ok ? answerOf(reply.text) : null;
  }

  /** Posts every stashed copy to the server's history; each leaves the stash once the server has it. */
  private async flush(): Promise<void> {
    if (!this.who || !this.own) {
      return;
    }
    for (const text of this.stash.read()) {
      if (utf8Bytes(text) > LIMITS.saveBytes) {
        this.stash.remove(text);
        continue;
      }
      const answer = await this.post(text, { archive: true });
      if (!answer) {
        return;
      }
      this.archived.add(text);
      this.stash.remove(text);
    }
  }

  /**
   * Posts the save if it changed since this page last had it confirmed. Returns
   * whether it was stored.
   */
  push(data: SaveData): Promise<boolean> {
    const save = serializeSave(data);
    const epoch = this.epoch;
    return this.run(async () => {
      const out =
        epoch === this.epoch ? await this.pushNow(data, save, true) : this.archive(data, save);
      await this.flush();
      return out;
    }, false);
  }

  /** Keeps a save this page is giving up, unless the server already has it. */
  private archive(data: SaveData, save: string): false {
    if (!this.sent.has(save) && !this.archived.has(save) && !emptySave(data)) {
      this.stash.add(save);
    }
    return false;
  }

  private async pushNow(data: SaveData, save: string, retry: boolean): Promise<boolean> {
    if (this.pending) {
      this.archive(data, save);
      this.adoptPending();
      return false;
    }
    const mine = this.own;
    if (!this.who || !mine || emptySave(data) || data.imported) {
      return false;
    }
    if (save === mine.text || utf8Bytes(save) > LIMITS.saveBytes) {
      return false;
    }
    if (!this.diskMatches()) {
      keepUnsent(this.stash, data);
      this.conflict();
      return false;
    }
    const answer = await this.post(save, { base: mine.rev });
    if (!answer) {
      return false;
    }
    if (answer.stored) {
      this.confirm(answer.rev, save);
      return true;
    }
    if (!answer.winner) {
      return false;
    }
    if (retry && this.sent.has(answer.winner)) {
      this.confirm(answer.rev, answer.winner);
      return this.pushNow(data, save, false);
    }
    this.pending = { text: serializeSave(loadable(answer.winner)), rev: answer.rev };
    this.adoptPending();
    return false;
  }

  /**
   * Takes the alias's save the server answered with, once the page can (not in a
   * run). The page's save as it is right then is kept first, so work done while
   * the refusal was on its way is never lost.
   */
  private adoptPending(): void {
    const held = this.pending;
    if (held && this.adopt(held.text, held.rev, this.replace, this.diskNow)) {
      this.pending = null;
    }
  }
}
