import type { Batch, TelemetryEvent } from "./schema.ts";
import { LIMITS, PLAYTEST_SERVICE, SCHEMA_VERSION, utf8Bytes } from "./schema.ts";

export interface Reply {
  ok: boolean;
  status: number;
  text: string;
}

export interface Transport {
  get(url: string): Promise<Reply>;
  post(url: string, body: string): Promise<Reply>;
  beacon(url: string, body: string): boolean;
  /** Runs work outside the current frame (idle callback or a new task). */
  defer(work: () => void): void;
  now(): number;
}

export interface Identity {
  sid: string;
  iid: string;
  build: string;
  who: string;
}

export type ClientState = "probing" | "on" | "off";

/**
 * A beacon that also sends a keepalive copy, only once the browser accepted the beacon:
 * some setups accept beacons and drop them silently (RJ's Firefox never delivered one).
 * The result is the beacon's alone, so a refused beacon leaves its batch with the
 * retrying sender; the server skips whichever copy lands second by (session, seq, idx).
 */
export function withKeepaliveCopy(
  beacon: (url: string, body: string) => boolean,
  keepalive: (url: string, body: string) => void,
): (url: string, body: string) => boolean {
  return (url, body) => {
    const accepted = beacon(url, body);
    if (accepted) {
      keepalive(url, body);
    }
    return accepted;
  };
}

/** Events kept in memory at most; the oldest go first when the server is unreachable. */
export const MAX_QUEUE = 2000;
/** A full batch this size is sent without waiting for the timer. */
export const FLUSH_AT = 60;
const MAX_BACKOFF_MS = 60_000;
const ENVELOPE_BYTES = 400;

/** Only the playtest server's own answer, at this schema version, turns the client on. */
export function isPlaytestServer(text: string): boolean {
  try {
    const body: unknown = JSON.parse(text);
    return (
      typeof body === "object" &&
      body !== null &&
      "service" in body &&
      body.service === PLAYTEST_SERVICE &&
      "v" in body &&
      body.v === SCHEMA_VERSION
    );
  } catch {
    return false;
  }
}

/** A reply that may come right when the server is back: no answer, rate limited, or a 5xx. */
function transient(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Batches the server will refuse however often they are sent: a bad envelope, too large, or a session owned by another install. */
function refused(status: number): boolean {
  return status === 400 || status === 409 || status === 413;
}

/**
 * Batches events to the playtest server. It probes the endpoint and turns itself
 * off for good when something other than the playtest server answers, so static
 * hosting and tests send nothing; when nothing answers, or the server is briefly
 * down, it probes again with a backoff and keeps the events. The install id and
 * tester name are only known (and kept) once the probe succeeds. Failed batches
 * keep their sequence number so the server can drop duplicates when a retry
 * repeats one that did land.
 */
export class PlaytestClient {
  state: ClientState = "probing";
  sent = 0;
  private readonly url: string;
  private readonly id: Identity;
  private readonly io: Transport;
  private queue: Array<TelemetryEvent> = [];
  /** Batches taken from the queue and not yet accepted, oldest first. */
  private held: Array<Batch> = [];
  private busy = false;
  private scheduled = false;
  private seq = 0;
  private failures = 0;
  private nextTry = 0;
  /** Batches already offered to sendBeacon in the current retry step. */
  private beaconed = new Set<Batch>();
  private beaconStep = -1;
  private ready: (() => { iid: string; who: string }) | null = null;

  constructor(url: string, base: { sid: string; build: string }, io: Transport) {
    this.url = url;
    this.id = { ...base, iid: "", who: "" };
    this.io = io;
  }

  get pending(): number {
    return this.queue.length + this.held.reduce((n, b) => n + b.events.length, 0);
  }

  /**
   * Probes the endpoint; on success `ready` supplies (and may store) the install id
   * and tester name. Resolves as soon as the probe answers, without waiting for the
   * queued events to be delivered; false while it is off or still waiting to probe
   * again, and a later probe that succeeds only turns telemetry on.
   */
  async probe(ready: () => { iid: string; who: string }): Promise<boolean> {
    this.ready = ready;
    return this.ask();
  }

  private async ask(): Promise<boolean> {
    if (this.state !== "probing" || this.busy || !this.ready) {
      return this.state === "on";
    }
    this.busy = true;
    const answer = await this.io.get(this.url).then(
      (reply): "on" | "off" | "later" =>
        reply.ok && isPlaytestServer(reply.text) ? "on" : transient(reply.status) ? "later" : "off",
      (): "later" => "later",
    );
    this.busy = false;
    if (answer === "later") {
      this.backoff();
      return false;
    }
    if (answer === "off") {
      this.state = "off";
      this.queue = [];
      return false;
    }
    Object.assign(this.id, this.ready());
    this.state = "on";
    this.failures = 0;
    this.nextTry = 0;
    void this.flush();
    return true;
  }

  private backoff(): void {
    this.failures++;
    this.nextTry = this.io.now() + Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.failures);
  }

  record(event: TelemetryEvent): void {
    if (this.state === "off") {
      return;
    }
    this.queue.push(event);
    this.bound();
    if (this.queue.length >= FLUSH_AT) {
      this.soon();
    }
  }

  /** Flushes outside the current frame. */
  soon(): void {
    if (this.state !== "on" || this.scheduled) {
      return;
    }
    this.scheduled = true;
    this.io.defer(() => {
      this.scheduled = false;
      void this.flush();
    });
  }

  async flush(): Promise<void> {
    if (this.busy || this.io.now() < this.nextTry) {
      return;
    }
    if (this.state === "probing") {
      await this.ask();
      return;
    }
    if (this.state !== "on") {
      return;
    }
    this.busy = true;
    try {
      for (let batch = this.next(); batch; batch = this.next()) {
        const status = await this.send(batch);
        if (status === "retry") {
          this.backoff();
          return;
        }
        this.settle(batch);
        this.failures = 0;
        if (status === "sent") {
          this.sent += batch.events.length;
        }
      }
    } finally {
      this.busy = false;
    }
  }

  /**
   * Sends everything left with sendBeacon, for pagehide and hidden tabs. Each held batch
   * is offered to sendBeacon at most once per retry step; what the browser refuses stays
   * held for the one serialized sender, under the same backoff, and the batch already in
   * flight is left to it.
   */
  beacon(): void {
    if (this.state !== "on") {
      return;
    }
    for (let b = this.take(); b; b = this.take()) {
      this.held.push(b);
    }
    if (this.nextTry !== this.beaconStep && this.io.now() >= this.nextTry) {
      this.beaconed.clear();
      this.beaconStep = this.nextTry;
    }
    const inFlight = this.busy ? this.held[0] : undefined;
    for (const b of this.held.slice()) {
      if (b === inFlight || this.beaconed.has(b)) {
        continue;
      }
      this.beaconed.add(b);
      if (this.io.beacon(this.url, JSON.stringify(b))) {
        this.settle(b);
        this.sent += b.events.length;
      }
    }
    void this.flush();
  }

  /** Keeps at most MAX_QUEUE events pending, dropping the oldest that are not in flight. */
  private bound(): void {
    let over = this.pending - MAX_QUEUE;
    const first = this.busy ? 1 : 0;
    while (over > 0 && this.held.length > first) {
      const [b] = this.held.splice(first, 1);
      this.beaconed.delete(b);
      over -= b.events.length;
    }
    if (over > 0) {
      this.queue.splice(0, over);
    }
  }

  /** The oldest unaccepted batch, taking a new one from the queue when none is held. */
  private next(): Batch | null {
    if (this.held.length === 0) {
      const b = this.take();
      if (!b) {
        return null;
      }
      this.held.push(b);
    }
    return this.held[0];
  }

  private settle(batch: Batch): void {
    const i = this.held.indexOf(batch);
    if (i >= 0) {
      this.held.splice(i, 1);
    }
    this.beaconed.delete(batch);
  }

  private take(): Batch | null {
    if (this.queue.length === 0) {
      return null;
    }
    let bytes = ENVELOPE_BYTES;
    let n = 0;
    while (n < this.queue.length && n < LIMITS.batchEvents) {
      const size = utf8Bytes(JSON.stringify(this.queue[n])) + 1;
      if (n > 0 && bytes + size > LIMITS.batchBytes) {
        break;
      }
      bytes += size;
      n++;
    }
    const events = this.queue.splice(0, n);
    return {
      v: SCHEMA_VERSION,
      sid: this.id.sid,
      iid: this.id.iid,
      build: this.id.build,
      who: this.id.who,
      seq: this.seq++,
      events,
    };
  }

  private async send(batch: Batch): Promise<"sent" | "dropped" | "retry"> {
    try {
      const reply = await this.io.post(this.url, JSON.stringify(batch));
      if (reply.ok) {
        return "sent";
      }
      return refused(reply.status) ? "dropped" : "retry";
    } catch {
      return "retry";
    }
  }
}
