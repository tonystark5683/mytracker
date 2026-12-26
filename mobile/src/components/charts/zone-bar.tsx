import { StyleSheet, Text, View } from 'react-native';

import type { Zone } from '@/health/zones';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

const LABEL: Record<Zone, string> = { rest: 'Rest', light: 'Light', hard: 'Hard' };

/** Time in each heart-rate zone: one stacked bar plus a labelled legend (never colour alone). */
export function ZoneBar({ minutes, ranges }: { minutes: Record<Zone, number>; ranges: Record<Zone, string> }) {
  const t = useMidnightPop();
  const total = minutes.rest + minutes.light + minutes.hard;
  const zones: Zone[] = ['rest', 'light', 'hard'];
  return (
    <View accessible accessibilityLabel={zones.map((z) => `${LABEL[z]} ${minutes[z]} minutes`).join(', ')}>
      <View style={[styles.bar, { backgroundColor: t.card2 }]}>
        {total > 0
          ? zones.map((z) =>
              minutes[z] > 0 ? <View key={z} style={{ flex: minutes[z], backgroundColor: t.zones[z], marginRight: 2 }} /> : null,
            )
          : null}
      </View>
      {zones.map((z) => (
        <View key={z} style={styles.row}>
          <View style={[styles.swatch, { backgroundColor: t.zones[z] }]} />
          <Text style={[styles.label, { color: t.text }]}>{LABEL[z]}</Text>
          <Text style={[styles.range, { color: t.mute }]}>{ranges[z]}</Text>
          <Text style={[styles.value, { color: t.text }]}>{minutes[z]} min</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 14, borderRadius: 7, overflow: 'hidden', flexDirection: 'row', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: 10 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  label: { fontFamily: Font.semibold, fontSize: 15, width: 52 },
  range: { fontFamily: Font.medium, fontSize: 13, flex: 1 },
  value: { fontFamily: Font.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
});
