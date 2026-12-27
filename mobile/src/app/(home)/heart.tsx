import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { HeartLine } from '@/components/charts/heart-line';
import { ZoneBar } from '@/components/charts/zone-bar';
import { CalmCard } from '@/components/ui/calm-card';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Segmented } from '@/components/ui/segmented';
import { Stagger } from '@/components/ui/stagger';
import { type HeartDay, heartDay, rangesByDay } from '@/health/detail';
import { clock, lastDays, startOfDay, weekdayLong } from '@/health/days';
import { getSetting } from '@/health/store';
import { maxHeartRate } from '@/health/zones';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Heart rate (screen doc: .claude/screens/heart-rate.md). Calm cards only. Day + Week (D-053). */
export default function HeartScreen() {
  const t = useMidnightPop();
  const db = useSQLiteContext();
  const { savedVersion } = useBand().state;
  const [view, setView] = useState<'day' | 'week'>('day');
  const [day, setDay] = useState<HeartDay | null>(null);
  const [week, setWeek] = useState<{ startMs: number; min: number | null; max: number | null }[]>([]);
  const [maxHr, setMaxHr] = useState<{ max: number; assumed: boolean }>({ max: 190, assumed: true });
  const [now] = useState(() => Date.now());

  useEffect(() => {
    getSetting(db, 'profile.birthYear')
      .then(async (by) => {
        const m = maxHeartRate(by ? Number(by) : null, now);
        setMaxHr(m);
        setDay(await heartDay(db, startOfDay(now), startOfDay(now, 1), m.max));
        const b = lastDays(now, 7);
        const ranges = await rangesByDay(db, b);
        setWeek(ranges.map((r, i) => ({ startMs: b[i], ...r })));
      })
      .catch(() => {});
  }, [db, savedVersion, now]);

  const pct = (p: number) => Math.round(maxHr.max * p);
  const ranges = { rest: `under ${pct(0.5)} bpm`, light: `${pct(0.5)}–${pct(0.7)} bpm`, hard: `over ${pct(0.7)} bpm` };
  const ticks = [0, 6, 12, 18, 24].map((h) => ({ atMs: startOfDay(now) + h * 3_600_000, label: h === 24 ? '' : `${String(h).padStart(2, '0')}:00` }));

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content}>
      <Stagger>
      <ScreenHeader title="Heart rate" />
      <Segmented options={[{ key: 'day', label: 'Today' }, { key: 'week', label: 'Week' }]} value={view} onChange={setView} />

      {view === 'day' ? (
        <>
          <View style={styles.stats}>
            <Stat label="Latest" value={day?.latest ? `${day.latest.bpm}` : '—'} sub={day?.latest ? clock(day.latest.atMs) : 'no reading'} />
            <Stat label="Resting" value={day?.min != null ? `${day.min}` : '—'} sub="lowest today" />
            <Stat label="Max" value={day?.max != null ? `${day.max}` : '—'} sub="highest today" />
          </View>
          <CalmCard title="Today">
            {day && day.readings.length ? (
              <HeartLine readings={day.readings} startMs={startOfDay(now)} endMs={startOfDay(now, 1)} ticks={ticks} />
            ) : (
              <Text style={[styles.empty, { color: t.mute }]}>No heart-rate readings today yet. Connect the band and pull down on Today.</Text>
            )}
          </CalmCard>
          <CalmCard title="Zones today">
            <ZoneBar minutes={day?.zoneMinutes ?? { rest: 0, light: 0, hard: 0 }} ranges={ranges} />
            <Text style={[styles.note, { color: t.mute }]}>
              Max heart rate {maxHr.max} bpm (220 − age).{maxHr.assumed ? ' Age 30 assumed: add your birth year in Settings.' : ''}
            </Text>
          </CalmCard>
        </>
      ) : (
        <CalmCard title="Last 7 days">
          <WeekRanges days={week} />
        </CalmCard>
      )}
      </Stagger>
    </ScrollView>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  const t = useMidnightPop();
  return (
    <View style={[styles.stat, { backgroundColor: t.card, borderColor: t.line }]} accessible accessibilityLabel={`${label}: ${value === '—' ? 'no data' : `${value} beats per minute`}, ${sub}`}>
      <Text style={[styles.statLabel, { color: t.mute }]}>{label}</Text>
      <Text style={[styles.statValue, { color: t.text }]}>
        {value}
        {value !== '—' ? <Text style={styles.statUnit}> bpm</Text> : null}
      </Text>
      <Text style={[styles.statSub, { color: t.mute }]}>{sub}</Text>
    </View>
  );
}

/** Each day's lowest–highest heart rate as a bar on a shared 40–180 bpm scale, with the numbers written out. */
function WeekRanges({ days }: { days: { startMs: number; min: number | null; max: number | null }[] }) {
  const t = useMidnightPop();
  const LO = 40;
  const HI = 180;
  return (
    <View style={{ gap: 6 }}>
      {days.map((d) => (
        <View
          key={d.startMs}
          style={styles.weekRow}
          accessible
          accessibilityLabel={`${weekdayLong(d.startMs)}: ${d.min != null ? `${d.min} to ${d.max} beats per minute` : 'no readings'}`}>
          <Text style={[styles.weekDay, { color: t.text }]}>{weekdayLong(d.startMs).split(' ')[0].slice(0, 3)}</Text>
          <View style={[styles.weekTrack, { backgroundColor: t.card2 }]}>
            {d.min != null && d.max != null ? (
              <View
                style={{
                  position: 'absolute',
                  left: `${((d.min - LO) / (HI - LO)) * 100}%`,
                  width: `${Math.max(2, ((d.max - d.min) / (HI - LO)) * 100)}%`,
                  top: 0,
                  bottom: 0,
                  borderRadius: 5,
                  backgroundColor: t.heartLine,
                }}
              />
            ) : null}
          </View>
          <Text style={[styles.weekValue, { color: d.min != null ? t.text : t.mute }]}>{d.min != null ? `${d.min}–${d.max}` : '—'}</Text>
        </View>
      ))}
      <Text style={[styles.note, { color: t.mute }]}>History builds up from the day the band was set up with MyTracker.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 18, padding: 12 },
  statLabel: { fontFamily: Font.semibold, fontSize: 13 },
  statValue: { fontFamily: Font.extrabold, fontSize: 26, letterSpacing: -1, marginTop: 4, fontVariant: ['tabular-nums'] },
  statUnit: { fontFamily: Font.bold, fontSize: 13, letterSpacing: 0 },
  statSub: { fontFamily: Font.medium, fontSize: 13, marginTop: 2 },
  empty: { fontFamily: Font.medium, fontSize: 15, lineHeight: 21 },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18, marginTop: 6 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  weekDay: { fontFamily: Font.semibold, fontSize: 14, width: 34 },
  weekTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  weekValue: { fontFamily: Font.bold, fontSize: 14, width: 64, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
