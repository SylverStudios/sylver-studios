/** `?unlock=all`: a playtest session that may draft and read every feat-locked card, and writes none of it to the save. */
export function unlockAllParam(search: string): boolean {
  return new URLSearchParams(search).get("unlock") === "all";
}

/** The telemetry field that marks such a session and its runs; absent otherwise. */
export function unlockField(on: boolean): { unlock?: "all" } {
  return on ? { unlock: "all" } : {};
}
