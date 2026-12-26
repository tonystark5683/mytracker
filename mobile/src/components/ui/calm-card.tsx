import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Font, Radius, useMidnightPop } from '@/theme/midnight-pop';

/** Midnight Pop calm card: the default surface (settings, lists, charts). */
export function CalmCard({ title, children, style }: { title?: string; children: ReactNode; style?: ViewStyle }) {
  const t = useMidnightPop();
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }, style]}>
      {title ? (
        <Text style={[styles.title, { color: t.mute }]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.calm, borderWidth: 1, padding: 18, gap: 12 },
  title: { fontFamily: Font.semibold, fontSize: 13, letterSpacing: 0.4, textTransform: 'uppercase' },
});
