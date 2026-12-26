/**
 * What this browser keeps between visits. Where storage is blocked, merely touching it throws, and
 * where it is full, writing does. The game goes on either way.
 */
export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Where storage is blocked there is nothing to forget.
  }
}

/** False when the browser would not keep it. */
export function keep(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
