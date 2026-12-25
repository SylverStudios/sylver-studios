export interface ArtEntry {
  key: string;
  file: string;
  type: "image" | "sheet";
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  loop: boolean;
  bodyRadius: number;
  originX: number | undefined;
  originY: number | undefined;
  slice: [number, number, number, number] | undefined;
}

export interface AudioEntry {
  key: string;
  files: Array<string>;
  type: "sfx" | "music";
  volume: number;
  variants: number;
  loop: boolean;
}

export const ART_BASE = "assets/art/";
export const AUDIO_BASE = "assets/audio/";

type JsonValue = string | number | boolean | null | Array<JsonValue> | Dict;

interface Dict {
  [key: string]: JsonValue | undefined;
}

function isDict(v: unknown): v is Dict {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function finite(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function entriesOf(json: unknown): Array<unknown> {
  if (Array.isArray(json)) {
    return json;
  }
  if (isDict(json)) {
    const list = json.entries ?? json.assets ?? json.items;
    if (Array.isArray(list)) {
      return list;
    }
  }
  return [];
}

function parseSlice(v: unknown): [number, number, number, number] | undefined {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return [v, v, v, v];
  }
  if (
    Array.isArray(v) &&
    v.length === 4 &&
    v.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    const [l, t, r, b] = v.map((n) => Math.max(0, Math.floor(Number(n))));
    return [l ?? 0, t ?? 0, r ?? 0, b ?? 0];
  }
  return undefined;
}

export function parseArtManifest(json: unknown): Array<ArtEntry> {
  const out: Array<ArtEntry> = [];
  for (const raw of entriesOf(json)) {
    if (!isDict(raw)) {
      continue;
    }
    const key = str(raw.key);
    const file = str(raw.file);
    if (!key || !file) {
      continue;
    }
    const type = raw.type === "sheet" ? "sheet" : "image";
    const frames = Math.max(1, Math.floor(finite(raw.frames, 1)));
    out.push({
      key,
      file,
      type,
      frameWidth: Math.max(0, Math.floor(finite(raw.frameWidth, 0))),
      frameHeight: Math.max(0, Math.floor(finite(raw.frameHeight, 0))),
      frames,
      fps: Math.max(0, finite(raw.fps, 0)),
      loop: raw.loop !== false,
      bodyRadius: Math.max(0, finite(raw.bodyRadius, 0)),
      originX:
        typeof raw.originX === "number" && Number.isFinite(raw.originX) ? raw.originX : undefined,
      originY:
        typeof raw.originY === "number" && Number.isFinite(raw.originY) ? raw.originY : undefined,
      slice: parseSlice(raw.slice),
    });
  }
  return out;
}

export function parseAudioManifest(json: unknown): Array<AudioEntry> {
  const out: Array<AudioEntry> = [];
  for (const raw of entriesOf(json)) {
    if (!isDict(raw)) {
      continue;
    }
    const key = str(raw.key);
    if (!key) {
      continue;
    }
    const files = Array.isArray(raw.files)
      ? raw.files.filter((f): f is string => typeof f === "string")
      : [];
    const single = str(raw.file);
    if (single) {
      files.push(single);
    }
    if (files.length === 0) {
      continue;
    }
    out.push({
      key,
      files,
      type: raw.type === "music" ? "music" : "sfx",
      volume: Math.min(2, Math.max(0, finite(raw.volume, 1))),
      variants: Math.max(1, Math.floor(finite(raw.variants, 1))),
      loop: raw.loop === true || (raw.loop !== false && raw.type === "music"),
    });
  }
  return out;
}

export async function fetchManifest<T>(
  url: string,
  parse: (json: unknown) => Array<T>,
): Promise<Array<T>> {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) {
      return [];
    }
    const type = res.headers.get("content-type") ?? "";
    const text = await res.text();
    if (type.includes("text/html") || /^\s*</.test(text)) {
      return [];
    }
    const parsed: unknown = JSON.parse(text);
    return parse(parsed);
  } catch {
    return [];
  }
}
