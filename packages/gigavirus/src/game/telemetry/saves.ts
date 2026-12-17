import type { SaveData } from "../../sim/save.ts";
import { parseSave, serializeSave } from "../../sim/save.ts";
import type { Reply } from "./client.ts";
import { LIMITS, SCHEMA_VERSION, utf8Bytes } from "./schema.ts";

export interface SaveTransport {
  get(url: string): Promise<Reply>;
  post(url: string, body: string): Promise<Reply>;
}

/** A save with no run started yet: the only kind a stored save may replace. */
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
 * alias, an empty save is never sent, and a stored save only ever replaces an
 * empty one. The latest save posted under an alias is the one restored.
 */
export class SaveSync {
  private readonly url: string;
  private readonly io: SaveTransport;
  private readonly iid: string;
  private readonly who: string;
  private last = "";

  constructor(url: string, io: SaveTransport, id: { iid: string; who: string }) {
    this.url = url;
    this.io = io;
    this.iid = id.iid;
    this.who = id.who;
  }

  async restore(current: SaveData): Promise<SaveData | null> {
    if (!this.who || !emptySave(current)) {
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
    if (emptySave(data)) {
      return null;
    }
    this.last = serializeSave(data);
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
    const body = JSON.stringify({ v: SCHEMA_VERSION, iid: this.iid, who: this.who, save });
    const reply = await this.io.post(this.url, body).catch(() => null);
    if (!reply?.ok) {
      this.last = "";
      return false;
    }
    return true;
  }
}
