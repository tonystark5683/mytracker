import { useEffect } from 'react';
import { Easing, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

/** 0 → 1 over `duration` (instant under Reduce Motion). Re-runs when `key` changes. */
export function useDrawIn(key: unknown, duration = 1400, delay = 0) {
  const reduceMotion = useReducedMotion();
  const p = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      p.value = 1;
      return;
    }
    p.value = 0;
    p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
  }, [key, duration, delay, reduceMotion, p]);
  return p;
}
