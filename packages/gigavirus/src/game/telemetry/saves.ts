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

function storedSave(text: string): string | null {
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === "object" &&
      body !== null &&
      "save" in body &&
      typeof body.save === "string"
      ? body.save
      : null;
  } catch {
    return null;
  }
}

interface PromoteAnswer {
  stored: boolean;
  winner: string | null;
}

function promoteAnswer(text: string): PromoteAnswer {
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== "object" || body === null) {
      return { stored: false, winner: null };
    }
    const stored = "stored" in body && body.stored === true;
    const winner = "winner" in body && typeof body.winner === "string" ? body.winner : null;
    return { stored, winner };
  } catch {
    return { stored: false, winner: null };
  }
}

function savedVersion(text: string | null): number {
  try {
    const body: unknown = JSON.parse(text ?? "");
    return typeof body === "object" &&
      body !== null &&
      "version" in body &&
      typeof body.version === "number"
      ? body.version
      : 0;
  } catch {
    return 0;
  }
}

/**
 * Keeps a tester's save on the playtest server under their alias and install, so
 * a new playtest address can restore it. Nothing is sent or fetched without an
 * alias, and an empty save is never sent. A stored save is restored only onto a
 * device with no save on disk at all, checked again just before it is written,
 * and only once the write has been read back. Each post carries a sequence number
 * that only grows, so the server keeps an install's newest save whatever order
 * the posts arrive in. The latest save posted under an alias is the one restored.
 */
export class SaveSync {
  private readonly url: string;
  private readonly io: SaveTransport;
  private readonly iid: string;
  private readonly who: string;
  private readonly clock: () => number;
  private last = "";
  private seq = 0;

  constructor(
    url: string,
    io: SaveTransport,
    id: { iid: string; who: string },
    clock: () => number = Date.now,
  ) {
    this.url = url;
    this.io = io;
    this.iid = id.iid;
    this.who = id.who;
    this.clock = clock;
  }

  /**
   * Writes the save this device should play to `disk` and returns it, or returns
   * null and leaves `disk` alone.
   * - A device with no save takes the alias's stored save.
   * - A device whose save was just imported from a legacy key settles it: a
   *   stored save of the current version replaces the import. Otherwise the
   *   better of the import and the best stored legacy save (more runs) is posted
   *   as the alias's first migrated save; the server stores it only if nothing
   *   better is there and otherwise answers with the winner, which is taken
   *   instead. Until that succeeds the import stays flagged and is never posted.
   */
  async restore(disk: SaveDisk, busy: () => boolean): Promise<SaveData | null> {
    const local = this.who ? disk.read() : undefined;
    const imported = typeof local === "string" ? parseSave(local) : null;
    if (local !== null && !imported?.imported) {
      return null;
    }
    const reply = await this.io
      .get(`${this.url}?who=${encodeURIComponent(this.who)}`)
      .catch(() => null);
    if (!reply || (!reply.ok && reply.status !== 404)) {
      return null;
    }
    const text = reply.ok ? storedSave(reply.text) : null;
    const stored = text ? parseSave(text) : null;
    const usable = stored && !emptySave(stored) ? { ...stored, imported: false } : null;
    const data = await this.settle(imported, usable, savedVersion(text));
    if (!data || busy() || disk.read() !== local) {
      return null;
    }
    const out = serializeSave(data);
    if (!disk.write(out) || disk.read() !== out) {
      return null;
    }
    this.last = out;
    return data;
  }

  private async settle(
    imported: SaveData | null,
    usable: SaveData | null,
    version: number,
  ): Promise<SaveData | null> {
    if (!imported || (usable && version >= SAVE_VERSION)) {
      return usable;
    }
    const own = { ...imported, imported: false };
    return this.promote(usable && usable.stats.runs > own.stats.runs ? usable : own);
  }

  /** Posts `data` as the alias's first migrated save; returns what the device should load, or null when the post failed. */
  private async promote(data: SaveData): Promise<SaveData | null> {
    const reply = await this.post(serializeSave(data), true);
    if (!reply?.ok) {
      return null;
    }
    const answer = promoteAnswer(reply.text);
    if (answer.stored) {
      return data;
    }
    return answer.winner ? { ...parseSave(answer.winner), imported: false } : null;
  }

  private post(save: string, promote: boolean): Promise<Reply | null> {
    this.seq = Math.max(this.seq + 1, this.clock());
    const body = JSON.stringify({
      v: SCHEMA_VERSION,
      iid: this.iid,
      who: this.who,
      seq: this.seq,
      save,
      promote,
    });
    return this.io.post(this.url, body).catch(() => null);
  }

  async push(data: SaveData): Promise<boolean> {
    if (!this.who || emptySave(data) || data.imported) {
      return false;
    }
    const save = serializeSave(data);
    if (save === this.last || utf8Bytes(save) > LIMITS.saveBytes) {
      return false;
    }
    this.last = save;
    const reply = await this.post(save, false);
    if (!reply?.ok) {
      if (this.last === save) {
        this.last = "";
      }
      return false;
    }
    return true;
  }
}
