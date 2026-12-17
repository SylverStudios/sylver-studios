import type { SaveData } from "../../sim/save.ts";
import { parseSave, serializeSave } from "../../sim/save.ts";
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

  /** Writes the alias's stored save to `disk` and returns it, or returns null and leaves `disk` alone. */
  async restore(disk: SaveDisk, busy: () => boolean): Promise<SaveData | null> {
    if (!this.who || disk.read() !== null) {
      return null;
    }
    const reply = await this.io
      .get(`${this.url}?who=${encodeURIComponent(this.who)}`)
      .catch(() => null);
    const text = reply?.ok ? storedSave(reply.text) : null;
    if (!text) {
      return null;
    }
    const data = parseSave(text);
    if (emptySave(data) || busy() || disk.read() !== null) {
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
    if (!this.who || emptySave(data)) {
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
