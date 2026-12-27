import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { STAGES, StageTimeline } from '@/components/charts/stage-timeline';
import { CalmCard } from '@/components/ui/calm-card';
import { PopHero } from '@/components/ui/pop-hero';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Stagger } from '@/components/ui/stagger';
import { type SleepDay, sleepDay } from '@/health/detail';
import { clock, hm, startOfDay, weekdayLong } from '@/health/days';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Sleep (screen doc: .claude/screens/sleep.md): night-gradient summary + calm cards. ‹ › for earlier nights. */
export default function SleepScreen() {
  const t = useMidnightPop();
  const db = useSQLiteContext();
  const { savedVersion } = useBand().state;
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState<SleepDay | null | undefined>(undefined);
  const night = day?.night ?? (day === null ? null : undefined);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    sleepDay(db, startOfDay(now, offset), startOfDay(now, offset + 1))
      .then(setDay)
      .catch(() => setDay(null));
  }, [db, savedVersion, offset, now]);

  const dayLabel = offset === 0 ? 'Last night' : `Night before ${weekdayLong(startOfDay(now, offset))}`;

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content}>
      <Stagger>
      <ScreenHeader title="Sleep" />
      <View style={styles.nav}>
        <NavButton label="‹" hint="Earlier night" onPress={() => setOffset((o) => o - 1)} />
        <Text style={[styles.navLabel, { color: t.text }]}>{dayLabel}</Text>
        <NavButton label="›" hint="Later night" onPress={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset === 0} />
      </View>

      {night ? (
        <>
          <PopHero variant="night">
            <View accessible accessibilityLabel={`Asleep ${hm(night.asleepMinutes)}. In bed ${clock(night.bedMs)} to ${clock(night.wakeMs)}.${night.score != null ? ` Score ${night.score}.` : ''}`}>
              <Text style={styles.heroLabel}>Asleep</Text>
              <Text style={styles.heroValue}>{hm(night.asleepMinutes)}</Text>
              <Text style={styles.heroSub}>
                {clock(night.bedMs)} – {clock(night.wakeMs)}
                {night.score != null ? `  ·  score ${night.score}` : ''}
                {night.stagesComplete ? `  ·  woke ${night.awakenings}×` : ''}
              </Text>
            </View>
          </PopHero>

          {night.stagesComplete ? (
            <>
              <CalmCard title="Stages">
                <StageTimeline night={night} />
              </CalmCard>
              <CalmCard title="Time in each stage">
                {STAGES.map((s) => (
                  <View key={s.key} style={styles.row} accessible accessibilityLabel={`${s.label}: ${hm(night.minutesByStage[s.key])}`}>
                    <View style={[styles.swatch, { backgroundColor: t.sleep[s.key] }]} />
                    <Text style={[styles.rowLabel, { color: t.text }]}>{s.label}</Text>
                    <Text style={[styles.rowValue, { color: t.text }]}>{hm(night.minutesByStage[s.key])}</Text>
                  </View>
                ))}
              </CalmCard>
            </>
          ) : (
            <CalmCard title="Stages">
              <Text style={[styles.note, { color: t.mute }]}>
                The band didn&apos;t send a complete stage breakdown for this night, so this shows the time from falling asleep to waking.
              </Text>
            </CalmCard>
          )}
          {day && day.naps.length > 0 ? (
            <CalmCard title="Naps">
              {day.naps.map((n) => (
                <View key={n.bedMs} style={styles.row} accessible accessibilityLabel={`Nap ${clock(n.bedMs)} to ${clock(n.wakeMs)}, ${hm(n.asleepMinutes)}`}>
                  <Text style={[styles.rowLabel, { color: t.text }]}>
                    {clock(n.bedMs)} – {clock(n.wakeMs)}
                  </Text>
                  <Text style={[styles.rowValue, { color: t.text }]}>{hm(n.asleepMinutes)}</Text>
                </View>
              ))}
              <View style={[styles.row, styles.total, { borderTopColor: t.line }]} accessible accessibilityLabel={`Total sleep ${hm(day.totalMinutes)}`}>
                <Text style={[styles.rowLabel, { color: t.text }]}>Total sleep</Text>
                <Text style={[styles.rowValue, { color: t.text }]}>{hm(day.totalMinutes)}</Text>
              </View>
            </CalmCard>
          ) : null}
        </>
      ) : night === null ? (
        <CalmCard>
          <Text style={[styles.note, { color: t.mute }]}>
            No sleep recorded for this night. Wear the band to bed, then open MyTracker in the morning.
          </Text>
        </CalmCard>
      ) : null}
      </Stagger>
    </ScrollView>
  );
}

function NavButton({ label, hint, onPress, disabled }: { label: string; hint: string; onPress: () => void; disabled?: boolean }) {
  const t = useMidnightPop();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={hint}
      style={[styles.navButton, { backgroundColor: t.card, borderColor: t.line, opacity: disabled ? 0.35 : 1 }]}>
      <Text style={[styles.navText, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  navLabel: { flex: 1, textAlign: 'center', fontFamily: Font.bold, fontSize: 16 },
  navButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  navText: { fontFamily: Font.extrabold, fontSize: 22, marginTop: -2 },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { fontFamily: Font.extrabold, fontSize: 40, letterSpacing: -1.8, color: '#fff', marginTop: 4, fontVariant: ['tabular-nums'] },
  heroSub: { fontFamily: Font.semibold, fontSize: 14, color: 'rgba(255,255,255,0.9)', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  rowLabel: { flex: 1, fontFamily: Font.semibold, fontSize: 15 },
  rowValue: { fontFamily: Font.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18 },
  total: { borderTopWidth: 1, paddingTop: 10, marginTop: 2 },
});
