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
   * Writes the alias's stored save to `disk` and returns it, or returns null and
   * leaves `disk` alone. A device with no save takes the stored one. A device
   * whose save was just imported from a legacy key checks first: a stored save
   * of the current version replaces the import, and otherwise the import is
   * confirmed (written back unflagged and returned, so it loads and is posted).
   * Until a check succeeds the import stays flagged and is never posted.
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
    let data: SaveData | null = null;
    if (stored && !emptySave(stored) && (!imported || savedVersion(text) >= SAVE_VERSION)) {
      data = { ...stored, imported: false };
    } else if (imported) {
      data = { ...imported, imported: false };
    }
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

  async push(data: SaveData): Promise<boolean> {
    if (!this.who || emptySave(data) || data.imported) {
      return false;
    }
    const save = serializeSave(data);
    if (save === this.last || utf8Bytes(save) > LIMITS.saveBytes) {
      return false;
    }
    this.last = save;
    this.seq = Math.max(this.seq + 1, this.clock());
    const body = JSON.stringify({
      v: SCHEMA_VERSION,
      iid: this.iid,
      who: this.who,
      seq: this.seq,
      save,
    });
    const reply = await this.io.post(this.url, body).catch(() => null);
    if (!reply?.ok) {
      if (this.last === save) {
        this.last = "";
      }
      return false;
    }
    return true;
  }
}
