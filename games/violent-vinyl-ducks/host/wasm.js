/** Reads what the game passes: every slice arrives as an address and a length. */
const decoder = new TextDecoder();
const encoder = new TextEncoder();

export class Memory {
  /** @param {() => WebAssembly.Exports} exports */
  constructor(exports) {
    this.exports = exports;
  }

  get buffer() {
    return this.exports().memory.buffer;
  }

  bytes(at, length) {
    return new Uint8Array(this.buffer, at, length);
  }

  words(at, length) {
    return new Uint32Array(this.buffer, at, length);
  }

  floats(at, length) {
    return new Float32Array(this.buffer, at, length);
  }

  text(at, length) {
    return decoder.decode(this.bytes(at, length));
  }

  /** Copies text into the game's memory for one call. */
  lend(text, call) {
    const bytes = encoder.encode(text);
    if (bytes.length === 0) {
      return call(0, 0);
    }
    const { blood_alloc: alloc, blood_free: free } = this.exports();
    const at = alloc(bytes.length, 16) >>> 0;
    if (at === 0) {
      throw new Error("The game is out of memory");
    }
    this.bytes(at, bytes.length).set(bytes);
    try {
      return call(at, bytes.length);
    } finally {
      free(at, bytes.length);
    }
  }
}

/** Says where a Blood trap happened. The module keeps it at a fixed address: kind, expression, name. */
export function explain(exports, error) {
  if (error?.name !== "RuntimeError" || !exports?.__blood_last_trap_ptr) {
    return error;
  }
  const view = new DataView(exports.memory.buffer, exports.__blood_last_trap_ptr() >>> 0, 16);
  const [kind, expression, name, length] = [0, 4, 8, 12].map((at) => view.getUint32(at, true));
  const where =
    length > 0 ? decoder.decode(new Uint8Array(exports.memory.buffer, name, length)) : name;
  return new Error(`Blood trap ${kind} in ${where}, expression ${expression}`, { cause: error });
}
