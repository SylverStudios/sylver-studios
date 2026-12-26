export const BACKING: Record<
  "shield" | "mace",
  Record<"attack", Array<{ voice: string; grid: string; tier?: number; bar?: number }>>
>;
export const FORMS: Record<24, Array<{ chords: Array<{ root: number; pad: Array<number> }> }>>;
export const VOICES: Record<string, { layers: Array<number>; rate?: number }>;
export function renderVoice(
  name: string,
  sampleRate: number,
  layer?: number,
  take?: number,
  midi?: number,
): Array<Float32Array>;
