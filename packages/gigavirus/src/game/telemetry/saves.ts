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

export interface SaveSyncOptions {
  clock?: () => number;
  /** Where the device keeps what the server last confirmed (localStorage in the game). */
  ledger?: SaveLedger;
  /**
   * Loads the alias's current save after the server refused one of this
   * device's posts as stale; returns false while that cannot happen yet (a run
   * is on), and it is tried again on the next post.
   */
  replace?: (text: string) => boolean;
}

/**
 * Keeps a tester's save on the playtest server under their alias and install, so
 * a new playtest address can restore it and installs sharing an alias never undo
 * each other's progress. Nothing is sent or fetched without an alias, and an
 * empty save is never sent.
 *
 * The server numbers the alias's accepted saves (its revision). The device keeps
 * the revision it last had confirmed and the save as confirmed (SaveLedger), so
 * it knows whether its save is out of date and whether it changed it since. A
 * save is posted only against a confirmed revision; the server refuses it if
 * another install saved since and answers with the alias's current save, which
 * the device loads, so a refused copy survives only in the server's history. A
 * device whose save has never been confirmed (a legacy import, or a save made
 * while the server could not be checked) is provisional and posts nothing until
 * it is settled. Each post also carries a sequence number that only grows, so
 * the server keeps an install's newest save whatever order the posts arrive in.
 */
export class SaveSync {
  private readonly url: string;
  private readonly io: SaveTransport;
  private readonly iid: string;
  private readonly who: string;
  private readonly clock: () => number;
  private readonly ledger: SaveLedger;
  private readonly replace: (text: string) => boolean;
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly sent = new Set<string>();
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
    this.replace = opts.replace ?? (() => false);
  }

  private confirmed(): Confirmed | null {
    const held = this.ledger.read();
    return held && held.who === this.who ? held : null;
  }

  /**
   * Checks this device's save against the alias's and writes the save it should
   * play to `disk`, returning it; or returns null and leaves `disk` alone.
   * - A device with no save takes the alias's stored save.
   * - A confirmed device whose save is up to date keeps it.
   * - A confirmed device that is out of date takes the alias's current save; if
   *   it had changed its own save since, that copy is posted first, refused, and
   *   kept only in the server's history.
   * - An unconfirmed save (imported from a legacy key, or made while the server
   *   could not be checked) is settled: a stored save of the current version
   *   wins, and the device's copy is posted for the history only. Otherwise the
   *   better of it and the best stored legacy save (more runs) is posted as the
   *   alias's first migrated save; the server stores it only if nothing better is
   *   there and otherwise answers with the winner, which is taken instead.
   * Nothing is written when the check fails, when `busy` (a run started or the
   * start gate opened), or when the disk changed meanwhile.
   */
  async restore(disk: SaveDisk, busy: () => boolean): Promise<SaveData | null> {
    const local = this.who ? disk.read() : undefined;
    if (local === undefined) {
      return null;
    }
    const reply = await this.io
      .get(`${this.url}?who=${encodeURIComponent(this.who)}`)
      .catch(() => null);
    if (!reply || (!reply.ok && reply.status !== 404)) {
      return null;
    }
    const text = reply.ok ? bodyOf(reply.text).save : null;
    const rev = bodyOf(reply.text).rev;
    const stored = text ? loadable(text) : null;
    const usable = stored && !emptySave(stored) ? stored : null;
    const mine = this.confirmed();
    let settled: Settled | null;
    if (local === null) {
      settled = { data: usable, rev };
    } else if (!mine || parseSave(local).imported) {
      settled = await this.settle(loadable(local), usable, bodyOf(text).version, rev);
    } else if (mine.rev === rev) {
      return null;
    } else if (local === mine.text) {
      settled = { data: stored, rev };
    } else {
      const answer = await this.post(local, { base: mine.rev });
      if (!answer) {
        return null;
      }
      if (answer.stored) {
        this.ledger.write({ who: this.who, rev: answer.rev, text: local });
        return null;
      }
      settled = { data: answer.winner ? loadable(answer.winner) : null, rev: answer.rev };
    }
    if (!settled) {
      return null;
    }
    if (!settled.data) {
      if (local === null) {
        this.ledger.write({ who: this.who, rev: settled.rev, text: null });
      }
      return null;
    }
    if (busy() || disk.read() !== local) {
      return null;
    }
    const out = serializeSave(settled.data);
    if (!disk.write(out) || disk.read() !== out) {
      return null;
    }
    this.ledger.write({ who: this.who, rev: settled.rev, text: out });
    return settled.data;
  }

  private async settle(
    own: SaveData,
    usable: SaveData | null,
    version: number,
    rev: number,
  ): Promise<Settled | null> {
    if (usable && version >= SAVE_VERSION) {
      const answer = emptySave(own) ? null : await this.post(serializeSave(own), { promote: true });
      return answer?.winner && !answer.stored
        ? { data: loadable(answer.winner), rev: answer.rev }
        : { data: usable, rev };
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
    return answer.winner ? { data: loadable(answer.winner), rev: answer.rev } : null;
  }

  private async post(
    save: string,
    how: { promote?: boolean; base?: number },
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
    });
    this.sent.add(save);
    const reply = await this.io.post(this.url, body).catch(() => null);
    return reply?.ok ? answerOf(reply.text) : null;
  }

  /**
   * Posts the save if it changed since it was last confirmed. Posts go one at a
   * time, so a device never races its own saves. Returns whether it was stored.
   */
  push(data: SaveData): Promise<boolean> {
    const save = serializeSave(data);
    const next = this.queue.then(() => this.pushNow(data, save, true));
    this.queue = next.catch(() => false);
    return next;
  }

  private async pushNow(data: SaveData, save: string, retry: boolean): Promise<boolean> {
    if (this.pending) {
      this.adoptPending();
      return false;
    }
    const mine = this.confirmed();
    if (!this.who || !mine || emptySave(data) || data.imported) {
      return false;
    }
    if (save === mine.text || utf8Bytes(save) > LIMITS.saveBytes) {
      return false;
    }
    const answer = await this.post(save, { base: mine.rev });
    if (!answer) {
      return false;
    }
    if (answer.stored) {
      this.ledger.write({ who: this.who, rev: answer.rev, text: save });
      return true;
    }
    if (!answer.winner) {
      return false;
    }
    if (retry && this.sent.has(answer.winner)) {
      this.ledger.write({ who: this.who, rev: answer.rev, text: answer.winner });
      return this.pushNow(data, save, false);
    }
    this.pending = { text: serializeSave(loadable(answer.winner)), rev: answer.rev };
    this.adoptPending();
    return false;
  }

  private adoptPending(): void {
    const held = this.pending;
    if (held && this.replace(held.text)) {
      this.ledger.write({ who: this.who, rev: held.rev, text: held.text });
      this.pending = null;
    }
  }
}
