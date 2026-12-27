import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBand } from '@/band/band-link';
import { PopHero } from '@/components/ui/pop-hero';
import { PunchTile } from '@/components/ui/punch-tile';
import { Rings } from '@/components/ui/rings';
import { useGoals } from '@/health/goals';
import { useServerSync } from '@/sync/server-sync';
import { todaySummary, type TodaySummary } from '@/health/store';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/**
 * Today (design: design/e-midnight-pop.html screen 2; screen doc: .claude/screens/today.md).
 * Reads the phone's store; the band link saves new data and bumps `savedVersion`.
 */
export default function TodayScreen() {
  const t = useMidnightPop();
  const { goals: GOALS } = useGoals();
  const db = useSQLiteContext();
  const band = useBand();
  const { syncNow } = useServerSync();
  const { savedVersion, connection, healthReady, remembered, battery, lastSyncAt } = band.state;
  const [day, setDay] = useState<TodaySummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    todaySummary(db, start.getTime(), end.getTime())
      .then(setDay)
      .catch(() => {});
  }, [db]);

  // Reload when the screen shows and whenever the band saves new records.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, savedVersion]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onRefresh = () => {
    setRefreshing(true);
    band.sync();
    syncNow();
    load();
    setTimeout(() => setRefreshing(false), 1200);
  };

  const status = statusLine({ connection, healthReady, remembered: !!remembered, lastSyncAt });
  const sleep = day?.sleep;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.app }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.mute} />}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: t.text }]} accessibilityRole="header">
              {greeting()}
            </Text>
            <Text style={[styles.sub, { color: t.mute }]}>{dateLine()}</Text>
          </View>
          {battery ? (
            <View style={[styles.chip, { backgroundColor: t.card, borderColor: t.line }]} accessibilityLabel={`Band battery ${battery.percent} percent`}>
              <View style={[styles.dot, { backgroundColor: t.accent }]} />
              <Text style={[styles.chipText, { color: t.text }]}>{battery.percent}%</Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            hitSlop={8}
            style={({ pressed }) => [styles.gear, { backgroundColor: t.card, borderColor: t.line, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={[styles.gearIcon, { color: t.text }]}>⚙︎</Text>
          </Pressable>
        </View>

        <Text style={[styles.status, { color: t.mute }]} accessibilityLiveRegion="polite">
          {status}
        </Text>

        <Animated.View entering={FadeInDown.springify().damping(18)}>
          <PopHero>
            <View
              style={styles.heroRow}
              accessible
              accessibilityLabel={`Steps ${fmt(day?.steps)} of ${GOALS.steps}. Active minutes ${day?.activeMinutes ?? 0} of ${GOALS.activeMinutes}. Sleep ${sleep ? hm(sleep.minutes) : 'no data'}.`}>
              <Rings
                size={112}
                rings={[
                  { progress: (day?.steps ?? 0) / GOALS.steps, color: '#ffffff' },
                  { progress: (day?.activeMinutes ?? 0) / GOALS.activeMinutes, color: '#c8f03c' },
                  { progress: (sleep?.minutes ?? 0) / GOALS.sleepMinutes, color: '#ffd9e4' },
                ]}
              />
              <View style={styles.heroLabels}>
                <HeroStat label="Steps" value={fmt(day?.steps)} extra={day && day.meters > 0 ? `${(day.meters / 1000).toFixed(1)} km` : undefined} href="/steps" />
                <HeroStat label="Active min" value={String(day?.activeMinutes ?? 0)} href="/steps" />
                <HeroStat label="Sleep" value={sleep ? hm(sleep.minutes) : '—'} href="/sleep" />
              </View>
            </View>
          </PopHero>
        </Animated.View>

        <View style={styles.grid}>
          <Tile
            index={0}
            title="Heart"
            value={day?.heartRate ? String(day.heartRate.value) : '—'}
            unit="bpm"
            note={day?.heartRate ? `${day.heartRate.min}–${day.heartRate.max} today` : 'No reading yet'}
            href="/heart"
          />
          <Tile index={1} title="Blood oxygen" value={day?.spo2 ? String(day.spo2.value) : '—'} unit="%" note={day?.spo2 ? at(day.spo2.atMs) : 'No reading yet'} />
          <Tile index={2} title="Stress" value={day?.stress ? String(day.stress.value) : '—'} unit="/100" note={day?.stress ? at(day.stress.atMs) : 'No reading yet'} />
          <Tile index={3} title="Calories" value={day ? fmt(Math.round(day.kcal)) : '—'} unit="kcal" note="from steps" inverted href="/steps" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type DetailHref = '/heart' | '/sleep' | '/steps';

function HeroStat({ label, value, extra, href }: { label: string; value: string; extra?: string; href: DetailHref }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="button" accessibilityHint={`Opens ${label} details`} hitSlop={4} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Text style={styles.heroLabel}>{label}</Text>
      <Text style={styles.heroValue}>
        {value}
        {extra ? <Text style={styles.heroExtra}>  {extra}</Text> : null}
      </Text>
    </Pressable>
  );
}

function Tile({ index, title, value, unit, note, inverted, href }: { index: number; title: string; value: string; unit: string; note: string; inverted?: boolean; href?: DetailHref }) {
  const t = useMidnightPop();
  const ink = inverted ? t.cream : t.ink;
  return (
    <Animated.View entering={ZoomIn.delay(80 + index * 60).springify().damping(12)} style={styles.cell}>
      <Pressable
        disabled={!href}
        onPress={() => href && router.push(href)}
        accessibilityRole={href ? 'button' : undefined}
        style={({ pressed }) => ({ transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }] })}>
      <PunchTile inverted={inverted} accessibilityLabel={`${title}: ${value === '—' ? 'no reading yet' : `${value} ${unit}`}. ${note}`}>
        <Text style={[styles.tileTitle, { color: ink }]}>{title}</Text>
        <Text style={[styles.tileValue, { color: ink }]}>
          {value}
          {value !== '—' ? <Text style={styles.tileUnit}> {unit}</Text> : null}
        </Text>
        <Text style={[styles.tileNote, { color: ink }]}>{note}</Text>
      </PunchTile>
      </Pressable>
    </Animated.View>
  );
}

function statusLine(s: { connection: string; healthReady: boolean; remembered: boolean; lastSyncAt: number | null }): string {
  if (s.connection === 'ready' && s.healthReady) return s.lastSyncAt ? `Band connected · synced ${ago(s.lastSyncAt)}` : 'Band connected · syncing…';
  if (s.connection === 'ready' || s.connection === 'connected') return 'Band connected · setting up…';
  if (s.connection === 'connecting') return 'Connecting to your band…';
  if (!s.remembered) return 'No band yet: connect it once in the Band tab';
  return 'Band not connected · pull down to try again';
}

const fmt = (n: number | undefined) => (n === undefined ? '—' : n.toLocaleString('en-US'));
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
const at = (ms: number) => `at ${new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000);
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}
function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
const dateLine = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 16, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1 },
  title: { fontFamily: Font.extrabold, fontSize: 25, letterSpacing: -0.9 },
  sub: { fontFamily: Font.medium, fontSize: 14, marginTop: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, height: 32 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontFamily: Font.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
  gear: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  gearIcon: { fontSize: 20 },
  status: { fontFamily: Font.medium, fontSize: 13, marginTop: -6 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  heroLabels: { flex: 1, gap: 8 },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { fontFamily: Font.extrabold, fontSize: 24, letterSpacing: -0.8, color: '#fff', fontVariant: ['tabular-nums'] },
  heroExtra: { fontFamily: Font.semibold, fontSize: 13, letterSpacing: 0, color: 'rgba(255,255,255,0.85)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  cell: { width: '48%' },
  tileTitle: { fontFamily: Font.bold, fontSize: 13 },
  tileValue: { fontFamily: Font.extrabold, fontSize: 32, letterSpacing: -1.4, marginTop: 8, fontVariant: ['tabular-nums'] },
  tileUnit: { fontFamily: Font.bold, fontSize: 14, letterSpacing: 0 },
  tileNote: { fontFamily: Font.medium, fontSize: 13, marginTop: 4, opacity: 0.75 },
});
