import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { Radius, useMidnightPop } from '@/theme/midnight-pop';

const SHADOW = 5;

type Props = { children: ReactNode; inverted?: boolean; style?: ViewStyle; accessibilityLabel?: string };

/**
 * Midnight Pop punch tile: cream, 2.5 pt ink border, hard 5 pt shadow (lime at night, ink by day).
 * `inverted` = ink tile with a cream border (Today's Calories tile). Only on Today, Steps, Alerts.
 */
export function PunchTile({ children, inverted, style, accessibilityLabel }: Props) {
  const t = useMidnightPop();
  return (
    <View style={[styles.wrap, style]} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
      <View style={[styles.shadow, { backgroundColor: t.punchShadow }]} />
      <View
        style={[
          styles.face,
          inverted ? { backgroundColor: t.ink, borderColor: t.cream } : { backgroundColor: t.cream, borderColor: t.ink },
        ]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginRight: SHADOW, marginBottom: SHADOW },
  shadow: { position: 'absolute', top: SHADOW, left: SHADOW, right: -SHADOW, bottom: -SHADOW, borderRadius: Radius.punch },
  face: { borderWidth: 2.5, borderRadius: Radius.punch, padding: 14, minHeight: 104 },
});
