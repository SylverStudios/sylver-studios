export const VOICES: Record<string, { layers: Array<number>; rate?: number }>;
export function renderVoice(
  name: string,
  sampleRate: number,
  layer?: number,
  take?: number,
  midi?: number,
): Array<Float32Array>;
