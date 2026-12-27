import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { type DayBar, WeekBars } from '@/components/charts/week-bars';
import { CalmCard } from '@/components/ui/calm-card';
import { PunchTile } from '@/components/ui/punch-tile';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Stagger } from '@/components/ui/stagger';
import { stepsByDay } from '@/health/detail';
import { lastDays, weekdayLong, weekdayShort } from '@/health/days';
import { useGoals } from '@/health/goals';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Steps (screen doc: .claude/screens/steps.md): punch week chart + calm totals. */
export default function StepsScreen() {
  const t = useMidnightPop();
  const { goals: GOALS } = useGoals();
  const db = useSQLiteContext();
  const { savedVersion } = useBand().state;
  const [days, setDays] = useState<(DayBar & { meters: number })[]>([]);

  useEffect(() => {
    const now = Date.now();
    const b = lastDays(now, 7);
    stepsByDay(db, b)
      .then((rows) =>
        setDays(
          rows.map((r, i) => ({
            label: weekdayShort(b[i]),
            longLabel: weekdayLong(b[i]),
            steps: r.steps,
            meters: r.meters,
            isToday: i === rows.length - 1,
          })),
        ),
      )
      .catch(() => {});
  }, [db, savedVersion]);

  const total = days.reduce((n, d) => n + d.steps, 0);
  const meters = days.reduce((n, d) => n + d.meters, 0);
  const counted = days.filter((d) => d.steps > 0).length;
  const goalDays = days.filter((d) => d.steps >= GOALS.steps).length;

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content}>
      <Stagger>
      <ScreenHeader title="Steps" />
      <PunchTile>
        <Text style={[styles.tileTitle, { color: t.ink }]}>Last 7 days</Text>
        <Text style={[styles.total, { color: t.ink }]}>
          {total.toLocaleString('en-US')}
          <Text style={styles.totalUnit}> steps</Text>
        </Text>
        {days.length ? <WeekBars days={days} goal={GOALS.steps} /> : null}
      </PunchTile>

      <CalmCard title="This week">
        <Row label="Distance" value={`${(meters / 1000).toFixed(1)} km`} />
        <Row label="Daily average" value={counted ? Math.round(total / counted).toLocaleString('en-US') : '—'} />
        <Row label="Goal reached" value={`${goalDays} of 7 days`} />
      </CalmCard>
      <Text style={[styles.note, { color: t.mute }]}>
        Floors and workouts come later: the band&apos;s data for them isn&apos;t decoded yet. History builds up from the day the band was set up with MyTracker.
      </Text>
      </Stagger>
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const t = useMidnightPop();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: t.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  tileTitle: { fontFamily: Font.bold, fontSize: 13 },
  total: { fontFamily: Font.extrabold, fontSize: 34, letterSpacing: -1.5, marginTop: 4, marginBottom: 8, fontVariant: ['tabular-nums'] },
  totalUnit: { fontFamily: Font.bold, fontSize: 15, letterSpacing: 0 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40 },
  rowLabel: { fontFamily: Font.semibold, fontSize: 16 },
  rowValue: { fontFamily: Font.bold, fontSize: 16, fontVariant: ['tabular-nums'] },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18 },
});
