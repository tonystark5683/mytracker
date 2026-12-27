import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Two-or-more option switch (Day / Week). */
export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useMidnightPop();
  return (
    <View style={[styles.wrap, { backgroundColor: t.card2 }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.item, on && { backgroundColor: t.accent }]}>
            <Text style={[styles.text, { color: on ? t.accentInk : t.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  item: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: Font.bold, fontSize: 15 },
});
