/** Heart-rate zones (D-052): max = 220 − age; Rest < 50 %, Light 50–70 %, Hard > 70 %. */
export type Zone = 'rest' | 'light' | 'hard';

const ASSUMED_AGE = 30;

/** Max heart rate from the birth year in Settings; age 30 is assumed (and flagged) without one. */
export function maxHeartRate(birthYear: number | null, nowMs: number): { max: number; assumed: boolean } {
  const age = birthYear ? new Date(nowMs).getUTCFullYear() - birthYear : ASSUMED_AGE;
  return { max: 220 - age, assumed: !birthYear };
}

export function zoneOf(bpm: number, max: number): Zone {
  const share = bpm / max;
  return share < 0.5 ? 'rest' : share <= 0.7 ? 'light' : 'hard';
}
