import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBand } from '@/band/band-link';
import { BandStatusPill } from '@/components/band-status-pill';
import { PopHero } from '@/components/ui/pop-hero';
import { type TileContent, TodayGrid } from '@/components/today-grid';
import { Rings } from '@/components/ui/rings';
import { useGoals } from '@/health/goals';
import { useServerSync } from '@/sync/server-sync';
import type { WeatherForecast } from '@/band/protocol/weather';
import { todaySummary, type TodaySummary } from '@/health/store';
import { loadTodayTiles, moveTile, saveTodayTiles, TODAY_TILE_NAMES, TODAY_TILES, type TodayTileId } from '@/health/today-tiles';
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
  const { savedVersion, battery } = band.state;
  // Editable tiles (D-109): which and in what order, saved on the phone.
  const [tiles, setTiles] = useState<TodayTileId[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    loadTodayTiles(db).then(setTiles).catch(() => setTiles(['heart', 'spo2', 'stress', 'calories']));
  }, [db]);
  const changeTiles = (next: TodayTileId[]) => {
    setTiles(next);
    saveTodayTiles(db, next).catch(() => {});
  };
  const available = TODAY_TILES;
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
          {/* Battery chip next to the gear (owner's choice, kept with the status pill). */}
          {battery ? (
            <View
              style={[styles.chip, { backgroundColor: t.card, borderColor: t.line }]}
              accessibilityLabel={`Band battery ${battery.percent} percent${battery.charging ? ', charging' : ''}`}>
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

        <BandStatusPill state={band.state} onReconnect={band.sync} />

        {band.state.findingPhone ? (
          <View style={[styles.editBar, { backgroundColor: t.card, borderColor: t.accent }]} accessibilityLiveRegion="assertive">
            <Text style={[styles.editText, { color: t.text }]}>Your band is looking for this iPhone</Text>
            <Pressable onPress={band.stopPhoneRinging} accessibilityRole="button" hitSlop={10} style={[styles.done, { backgroundColor: t.accent }]}>
              <Text style={[styles.doneText, { color: t.accentInk }]}>Stop</Text>
            </Pressable>
          </View>
        ) : null}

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

        {editing ? (
          <View style={[styles.editBar, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.editText, { color: t.text }]}>Hold and drag to move · − to remove</Text>
            <Pressable onPress={() => setEditing(false)} accessibilityRole="button" hitSlop={10} style={[styles.done, { backgroundColor: t.accent }]}>
              <Text style={[styles.doneText, { color: t.accentInk }]}>Done</Text>
            </Pressable>
          </View>
        ) : null}

        {tiles ? (
          <TodayGrid
            tiles={tiles}
            editing={editing}
            content={(id) => tileContent(id, day, battery, GOALS, band.state.weather)}
            onStartEdit={() => setEditing(true)}
            onMove={(from, to) => changeTiles(moveTile(tiles, from, to))}
            onRemove={(id) => changeTiles(tiles.filter((x) => x !== id))}
            onAdd={() => setAdding(true)}
          />
        ) : null}
        {tiles && tiles.length === 0 && !editing ? (
          <Pressable onPress={() => setEditing(true)} accessibilityRole="button">
            <Text style={[styles.emptyTiles, { color: t.mute }]}>No tiles. Tap here to add some.</Text>
          </Pressable>
        ) : null}

        <Modal visible={adding} transparent animationType="slide" onRequestClose={() => setAdding(false)}>
          <Pressable style={styles.backdrop} onPress={() => setAdding(false)} accessibilityLabel="Close" />
          <View style={[styles.sheet, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.sheetTitle, { color: t.text }]} accessibilityRole="header">
              Add a tile
            </Text>
            {available.filter((id) => !tiles?.includes(id)).length === 0 ? (
              <Text style={[styles.editText, { color: t.mute }]}>All tiles are already on Today.</Text>
            ) : (
              available
                .filter((id) => !tiles?.includes(id))
                .map((id) => (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    onPress={() => {
                      changeTiles([...(tiles ?? []), id]);
                      setAdding(false);
                    }}
                    style={({ pressed }) => [styles.sheetRow, { backgroundColor: t.card2, opacity: pressed ? 0.8 : 1 }]}>
                    <Text style={[styles.sheetRowText, { color: t.text }]}>{TODAY_TILE_NAMES[id]}</Text>
                    <Text style={[styles.sheetRowText, { color: t.accent }]}>Add</Text>
                  </Pressable>
                ))
            )}
          </View>
        </Modal>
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

/** What each Today tile shows (D-109). */
function tileContent(
  id: TodayTileId,
  day: TodaySummary | null,
  battery: { percent: number; charging: boolean } | null,
  goals: { steps: number; activeMinutes: number },
  weather: WeatherForecast | null,
): TileContent {
  switch (id) {
    case 'heart':
      return {
        title: 'Heart',
        value: day?.heartRate ? String(day.heartRate.value) : '—',
        unit: 'bpm',
        note: day?.heartRate ? `${day.heartRate.min}–${day.heartRate.max} today` : 'No reading yet',
        href: '/heart',
      };
    case 'spo2':
      return { title: 'Blood oxygen', value: day?.spo2 ? String(day.spo2.value) : '—', unit: '%', note: day?.spo2 ? at(day.spo2.atMs) : 'No reading yet' };
    case 'stress':
      return { title: 'Stress', value: day?.stress ? String(day.stress.value) : '—', unit: '/100', note: day?.stress ? at(day.stress.atMs) : 'No reading yet' };
    case 'calories':
      return { title: 'Calories', value: day ? fmt(Math.round(day.kcal)) : '—', unit: 'kcal', note: 'from steps', inverted: true, href: '/steps' };
    case 'restingHr':
      return { title: 'Resting HR', value: day?.heartRate ? String(day.heartRate.min) : '—', unit: 'bpm', note: day?.heartRate ? 'lowest today' : 'No reading yet', href: '/heart' };
    case 'distance':
      return { title: 'Distance', value: day ? (day.meters / 1000).toFixed(1) : '—', unit: 'km', note: 'today', href: '/steps' };
    case 'battery':
      return { title: 'Band battery', value: battery ? String(battery.percent) : '—', unit: '%', note: battery ? (battery.charging ? 'charging' : 'on the band') : 'not connected', href: '/band-lab' };
    case 'steps':
      return { title: 'Steps', value: fmt(day?.steps), unit: '', note: `goal ${fmt(goals.steps)}`, href: '/steps' };
    case 'activeMinutes':
      return { title: 'Active', value: String(day?.activeMinutes ?? 0), unit: 'min', note: `goal ${goals.activeMinutes} min`, href: '/steps' };
    case 'sleep':
      return { title: 'Sleep', value: day?.sleep ? hm(day.sleep.minutes) : '—', unit: '', note: day?.sleep ? 'last night' : 'No sleep yet', href: '/sleep' };
    case 'weather':
      return weather
        ? { title: weather.place.name, value: String(Math.round(weather.temperature)), unit: '°C', note: `${Math.round(weather.high)}° / ${Math.round(weather.low)}° · ${weatherWord(weather.code)}` }
        : { title: 'Weather', value: '—', unit: '', note: 'Turn on in Band settings' };
  }
}

/** A short word for a WMO weather code. */
function weatherWord(code: number): string {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'showers';
  if (code >= 85 && code <= 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

const fmt = (n: number | undefined) => (n === undefined ? '—' : n.toLocaleString('en-US'));
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
const at = (ms: number) => `at ${new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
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
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  heroLabels: { flex: 1, gap: 8 },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { fontFamily: Font.extrabold, fontSize: 24, letterSpacing: -0.8, color: '#fff', fontVariant: ['tabular-nums'] },
  heroExtra: { fontFamily: Font.semibold, fontSize: 13, letterSpacing: 0, color: 'rgba(255,255,255,0.85)' },
  editBar: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, paddingLeft: 14, paddingRight: 6, minHeight: 52 },
  editText: { flex: 1, fontFamily: Font.semibold, fontSize: 14 },
  done: { minHeight: 40, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: Font.bold, fontSize: 15 },
  emptyTiles: { fontFamily: Font.semibold, fontSize: 15, textAlign: 'center', paddingVertical: 20 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, padding: 20, paddingBottom: 40, gap: 10 },
  sheetTitle: { fontFamily: Font.extrabold, fontSize: 20, marginBottom: 6 },
  sheetRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52, borderRadius: 14, paddingHorizontal: 16 },
  sheetRowText: { fontFamily: Font.bold, fontSize: 16 },
});
