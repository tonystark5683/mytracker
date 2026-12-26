import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { Radius, useMidnightPop } from '@/theme/midnight-pop';

type Props = { children: ReactNode; variant?: 'pop' | 'night'; style?: ViewStyle };

/** Midnight Pop gradient hero card. Use at most one per screen. */
export function PopHero({ children, variant = 'pop', style }: Props) {
  const t = useMidnightPop();
  const colors = variant === 'night' ? t.nightGradient : t.gradient;
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.card, style]}>
      <View pointerEvents="none" style={styles.highlight} />
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.pop, padding: 20, overflow: 'hidden' },
  highlight: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    right: -60,
    top: -70,
    backgroundColor: 'rgba(255,255,255,0.11)',
  },
});
