import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Font, useMidnightPop } from '@/theme/midnight-pop';

type Props = {
  label: string;
  value: number;
  /** Text shown for the value (e.g. "10,000" or "30 min"). */
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  disabled?: boolean;
};

/** − value + row for a calm card. Hold a button to keep counting. VoiceOver: swipe up/down to adjust. */
export function Stepper({ label, value, display, min, max, step, onChange, disabled }: Props) {
  const t = useMidnightPop();
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (repeat.current) clearInterval(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stop, []);

  const bump = (dir: 1 | -1) => {
    const next = Math.min(max, Math.max(min, latest.current + dir * step));
    if (next === latest.current) return;
    latest.current = next;
    onChange(next);
  };
  const press = (dir: 1 | -1) => {
    Haptics.selectionAsync().catch(() => {});
    bump(dir);
  };
  const hold = (dir: 1 | -1) => {
    stop();
    repeat.current = setInterval(() => bump(dir), 120);
  };

  const btn = (dir: 1 | -1) => {
    const off = disabled || (dir < 0 ? value <= min : value >= max);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${dir < 0 ? 'Decrease' : 'Increase'} ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => press(dir)}
        onLongPress={() => hold(dir)}
        onPressOut={stop}
        hitSlop={4}
        style={({ pressed }) => [styles.btn, { backgroundColor: t.card2, opacity: off ? 0.35 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
        <Text style={[styles.btnText, { color: t.text }]}>{dir < 0 ? '−' : '+'}</Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[styles.row, disabled && { opacity: 0.5 }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: display }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (disabled) return;
        bump(e.nativeEvent.actionName === 'increment' ? 1 : -1);
      }}>
      <Text style={[styles.label, { color: t.text }]}>{label}</Text>
      <View style={styles.controls}>
        {btn(-1)}
        <Text style={[styles.value, { color: t.text }]}>{display}</Text>
        {btn(1)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, gap: 12 },
  label: { fontFamily: Font.semibold, fontSize: 16, flexShrink: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: Font.bold, fontSize: 22, lineHeight: 26 },
  value: { fontFamily: Font.bold, fontSize: 16, minWidth: 72, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
