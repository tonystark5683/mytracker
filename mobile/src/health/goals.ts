/**
 * Daily goals (D-044, editable since Cycle 7, D-089). Stored in the phone's settings table;
 * steps and active minutes are also sent to the band (D-080, band-link `syncGoals`).
 */
import { createContext, createElement, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getSetting, type HealthDb, setSetting } from './store';

export type Goals = { steps: number; activeMinutes: number; sleepMinutes: number };

/** Defaults, used until the owner changes them. */
export const GOALS: Goals = {
  steps: 10_000,
  activeMinutes: 30,
  sleepMinutes: 8 * 60,
};

/** Allowed values. Steps and active minutes follow the band's own limits (goals.ts in protocol). */
export const GOAL_STEPS = {
  steps: { min: 1000, max: 50_000, step: 500 },
  activeMinutes: { min: 30, max: 360, step: 5 },
  sleepMinutes: { min: 4 * 60, max: 12 * 60, step: 30 },
} as const;

const KEYS: Record<keyof Goals, string> = {
  steps: 'goals.steps',
  activeMinutes: 'goals.activeMinutes',
  sleepMinutes: 'goals.sleepMinutes',
};

/** Keep a value inside its range, on its step. */
export function clampGoal(key: keyof Goals, v: number): number {
  const { min, max, step } = GOAL_STEPS[key];
  if (!Number.isFinite(v)) return GOALS[key];
  return Math.min(max, Math.max(min, Math.round(v / step) * step));
}

export async function loadGoals(db: HealthDb): Promise<Goals> {
  const out = { ...GOALS };
  for (const k of Object.keys(KEYS) as (keyof Goals)[]) {
    const v = await getSetting(db, KEYS[k]);
    if (v !== null && v !== '') out[k] = clampGoal(k, Number(v));
  }
  return out;
}

export async function saveGoal(db: HealthDb, key: keyof Goals, value: number): Promise<number> {
  const v = clampGoal(key, value);
  await setSetting(db, KEYS[key], String(v));
  return v;
}

type GoalsContext = { goals: Goals; setGoal: (key: keyof Goals, value: number) => void };
const Ctx = createContext<GoalsContext>({ goals: GOALS, setGoal: () => {} });

/** Goals for every screen. `onChange` runs after a change is saved (band-link sends them to the band). */
export function GoalsProvider({ db, onChange, children }: { db: HealthDb; onChange: () => void; children: ReactNode }) {
  const [goals, setGoals] = useState<Goals>(GOALS);
  // Holding + sends many changes: tell the band once, 1.5 s after the last one.
  const [debounce] = useState(() => ({ current: null as ReturnType<typeof setTimeout> | null }));
  useEffect(() => {
    loadGoals(db).then(setGoals).catch(() => {});
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [db, debounce]);
  const setGoal = useCallback(
    (key: keyof Goals, value: number) => {
      const v = clampGoal(key, value);
      setGoals((g) => ({ ...g, [key]: v }));
      saveGoal(db, key, v)
        .then(() => {
          if (key === 'sleepMinutes') return;
          if (debounce.current) clearTimeout(debounce.current);
          debounce.current = setTimeout(onChange, 1_500);
        })
        .catch(() => {});
    },
    [db, onChange, debounce],
  );
  const value = useMemo(() => ({ goals, setGoal }), [goals, setGoal]);
  return createElement(Ctx.Provider, { value }, children);
}

export const useGoals = (): GoalsContext => useContext(Ctx);
