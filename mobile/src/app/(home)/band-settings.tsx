import { router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { faceLabel, type WatchFace } from '@/band/protocol/faces';
import { type BandSettings, SCREEN_TIMEOUTS, type SettingChange } from '@/band/protocol/settings';
import { CalmCard } from '@/components/ui/calm-card';
import { Segmented } from '@/components/ui/segmented';
import { Stepper } from '@/components/ui/stepper';
import { requestWeatherPermission, weatherPermission } from '@/weather/weather-service';
import { Stagger } from '@/components/ui/stagger';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/**
 * Band settings (Cycle 7, D-087/D-088): opened from Settings → My band. Every change goes to the band,
 * which is then asked for its value, so the page shows what the band really has. While disconnected it
 * shows the last values greyed out (D-090). Sleep/theatre mode and double press are left out (D-086, D-091).
 */
export default function BandSettingsScreen() {
  const t = useMidnightPop();
  const band = useBand();
  const { bandSettings, faces, setup, findingBand } = band.state;
  const connected = setup === 'ready';
  const { shown, saving, failed, change } = usePendingSettings(bandSettings, band.changeSetting);

  // Fresh values each time the page opens while connected.
  const asked = useRef(false);
  useEffect(() => {
    if (!connected || asked.current) return;
    asked.current = true;
    band.readBandSettings();
    band.loadFaces();
  }, [connected, band]);

  const known = Object.keys(bandSettings).length > 0;
  const off = !connected;

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content}>
      <Stagger>
      {!connected ? (
        <CalmCard>
          <Text style={[styles.banner, { color: t.text }]}>Connect your band to change settings</Text>
          <Text style={[styles.note, { color: t.mute }]}>
            {known ? 'These are the values your band had last time it was connected.' : 'Nothing known yet: connect once from the Band tab.'}
          </Text>
        </CalmCard>
      ) : saving ? (
        <Text style={[styles.status, { color: t.mute }]} accessibilityLiveRegion="polite">
          Saving…
        </Text>
      ) : failed ? (
        <Text style={[styles.status, { color: t.danger }]} accessibilityLiveRegion="polite">
          The band didn&apos;t confirm the last change. Showing what it has now.
        </Text>
      ) : null}

      <CalmCard title="Display">
        <Stepper
          label="Brightness"
          value={shown.brightness ?? 5}
          display={shown.brightness === undefined ? '—' : String(shown.brightness)}
          min={1}
          max={10}
          step={1}
          disabled={off || shown.autoBrightness === true}
          onChange={(v) => change({ key: 'brightness', value: v })}
        />
        <Toggle label="Auto brightness" value={shown.autoBrightness} disabled={off} onChange={(v) => change({ key: 'autoBrightness', value: v })} />
        <Toggle
          label="Always-on display"
          hint="Shows the time when you lower your wrist. Uses more band battery."
          value={shown.alwaysOn}
          disabled={off}
          onChange={(v) => change({ key: 'alwaysOn', value: v })}
        />
        <Toggle label="Raise to wake" value={shown.raiseToWake} disabled={off} onChange={(v) => change({ key: 'raiseToWake', value: v })} />
        <Toggle label="Touch to wake" value={shown.touchToWake} disabled={off} onChange={(v) => change({ key: 'touchToWake', value: v })} />
        <Text style={[styles.label, { color: t.text }]}>Screen timeout</Text>
        <Disabled off={off}>
          <Segmented
            options={SCREEN_TIMEOUTS.filter((s) => s <= 30 || shown.timeoutSeconds === s).map((s) => ({ key: String(s), label: `${s}s` }))}
            value={String(shown.timeoutSeconds ?? '')}
            onChange={(v) => change({ key: 'timeoutSeconds', value: Number(v) })}
          />
        </Disabled>
      </CalmCard>

      <CalmCard title="Vibration">
        <Disabled off={off}>
          <Segmented
            options={[
              { key: '0', label: 'Normal' },
              { key: '1', label: 'Strong' },
            ]}
            value={shown.vibration === undefined ? '' : String(shown.vibration ? 1 : 0)}
            onChange={(v) => change({ key: 'vibration', value: Number(v) })}
          />
        </Disabled>
      </CalmCard>

      <CalmCard title="Wear">
        <Text style={[styles.label, { color: t.text }]}>Wrist</Text>
        <Disabled off={off}>
          <Segmented
            options={[
              { key: 'left', label: 'Left' },
              { key: 'right', label: 'Right' },
            ]}
            value={shown.rightWrist === undefined ? '' : shown.rightWrist ? 'right' : 'left'}
            onChange={(v) => change({ key: 'rightWrist', value: v === 'right' })}
          />
        </Disabled>
        <Text style={[styles.label, { color: t.text }]}>Button side</Text>
        <Disabled off={off}>
          <Segmented
            options={[
              { key: 'left', label: 'Left' },
              { key: 'right', label: 'Right' },
            ]}
            value={shown.buttonOnRight === undefined ? '' : shown.buttonOnRight ? 'right' : 'left'}
            onChange={(v) => change({ key: 'buttonOnRight', value: v === 'right' })}
          />
        </Disabled>
      </CalmCard>

      <CalmCard title="Watch face">
        {faces && faces.length ? (
          <View style={styles.faces}>
            {faces.map((f) => (
              <FaceChip key={f.wireId} face={f} disabled={off} onPress={() => band.selectFace(f)} />
            ))}
          </View>
        ) : (
          <Text style={[styles.note, { color: t.mute }]}>{connected ? 'Asking the band…' : 'Connect your band to see its watch faces.'}</Text>
        )}
        <Text style={[styles.note, { color: t.mute }]}>Faces already on the band. Adding new faces isn&apos;t possible from an iPhone.</Text>
      </CalmCard>

      <WeatherCard />

      <CalmCard title="Tiles">
        <Text style={[styles.note, { color: t.mute }]}>
          {band.state.tiles ? `${band.state.tiles.shown.length} shown on the band. Choose which and in what order.` : 'The swipe screens on your band.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/band-tiles')}
          style={({ pressed }) => [styles.button, { backgroundColor: t.card2, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <Text style={[styles.buttonText, { color: t.text }]}>Edit tiles</Text>
        </Pressable>
      </CalmCard>

      <CalmCard title="Find my band">
        <Text style={[styles.note, { color: t.mute }]}>The band rings like a call until you stop it (at most 30 s).</Text>
        <Pressable
          accessibilityRole="button"
          disabled={off}
          onPress={findingBand ? band.stopFindBand : band.findBand}
          style={({ pressed }) => [styles.button, { backgroundColor: findingBand ? t.accent : t.card2, opacity: off ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <Text style={[styles.buttonText, { color: findingBand ? t.accentInk : t.text }]}>{findingBand ? 'Stop ringing' : 'Ring my band'}</Text>
        </Pressable>
      </CalmCard>
      </Stagger>
    </ScrollView>
  );
}

/** Weather on the band (D-107): location permission, place, last update, refresh. */
function WeatherCard() {
  const t = useMidnightPop();
  const band = useBand();
  const { weather, weatherStatus } = band.state;
  const [perm, setPerm] = useState<'granted' | 'denied' | 'undetermined' | 'needs-build' | null>(null);
  useEffect(() => {
    weatherPermission().then(setPerm).catch(() => setPerm(null));
  }, []);
  const allow = async () => {
    const ok = await requestWeatherPermission().catch(() => false);
    setPerm(ok ? 'granted' : await weatherPermission().catch(() => 'denied' as const));
    if (ok) band.refreshWeather();
  };
  const updated = weather ? new Date(weather.updatedMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <CalmCard title="Weather on the band">
      {weather ? (
        <Text style={[styles.label, { color: t.text }]}>
          {Math.round(weather.temperature)}°C in {weather.place.name}
          <Text style={[styles.note, { color: t.mute }]}>{`  · updated ${updated}`}</Text>
        </Text>
      ) : null}
      <Text style={[styles.note, { color: t.mute }]}>
        {perm === 'granted'
          ? weatherStatus === 'offline'
            ? 'No internet for a fresh forecast: the band gets the last one.'
            : weatherStatus === 'no-location'
              ? 'No location yet: open MyTracker once outdoors or with Wi-Fi on.'
              : 'Uses your location (rounded to about 1 km) and Open-Meteo. The band asks every few hours.'
          : perm === 'needs-build'
            ? 'Weather comes with the next MyTracker build.'
            : perm === 'denied'
            ? 'Location is off for MyTracker. Turn it on in iPhone Settings → MyTracker → Location → While Using.'
            : 'Allow location so your band can show the local weather.'}
      </Text>
      {perm === 'granted' ? (
        <Pressable
          accessibilityRole="button"
          onPress={band.refreshWeather}
          style={({ pressed }) => [styles.button, { backgroundColor: t.card2, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <Text style={[styles.buttonText, { color: t.text }]}>Refresh weather</Text>
        </Pressable>
      ) : perm === 'undetermined' ? (
        <Pressable
          accessibilityRole="button"
          onPress={allow}
          style={({ pressed }) => [styles.button, { backgroundColor: t.accent, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <Text style={[styles.buttonText, { color: t.accentInk }]}>Allow location</Text>
        </Pressable>
      ) : null}
    </CalmCard>
  );
}

type Key = SettingChange['key'];
type Pending = { value: BandSettings[Key]; base: BandSettings; expired: boolean };

/**
 * Shows a change straight away, then the band's own value once it reports again (the report replaces
 * the `base` object). If the band reports something else, or nothing within 6 s, the page says so.
 * Derived on each render, so no effect has to copy state around.
 */
function usePendingSettings(fromBand: BandSettings, send: (c: SettingChange) => void) {
  const [pending, setPending] = useState<Partial<Record<Key, Pending>>>({});
  const timers = useRef(new Map<Key, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const map = timers.current;
    return () => map.forEach(clearTimeout);
  }, []);

  const shown: BandSettings = { ...fromBand };
  let saving = false;
  let failed = false;
  for (const [k, p] of Object.entries(pending) as [Key, Pending][]) {
    const waiting = p.base === fromBand && !p.expired;
    if (waiting) {
      (shown as Record<Key, unknown>)[k] = p.value;
      saving = true;
    } else if (p.base === fromBand ? p.expired : fromBand[k] !== undefined && fromBand[k] !== p.value) {
      // No report since the change and 6 s passed, or the band reported a different value.
      failed = true;
    }
  }

  const change = (c: SettingChange) => {
    setPending((all) => {
      // Keep only changes still waiting for the band; settled ones are done.
      const next: Partial<Record<Key, Pending>> = {};
      for (const [k, p] of Object.entries(all) as [Key, Pending][]) if (p.base === fromBand && !p.expired) next[k] = p;
      next[c.key] = { value: c.value, base: fromBand, expired: false };
      return next;
    });
    clearTimeout(timers.current.get(c.key));
    timers.current.set(
      c.key,
      setTimeout(() => {
        timers.current.delete(c.key);
        setPending((all) => {
          const p = all[c.key];
          return p && p.value === c.value ? { ...all, [c.key]: { ...p, expired: true } } : all;
        });
      }, 6_000),
    );
    send(c);
  };

  return { shown, saving, failed, change };
}

function Toggle({ label, hint, value, disabled, onChange }: { label: string; hint?: string; value: boolean | undefined; disabled: boolean; onChange: (v: boolean) => void }) {
  const t = useMidnightPop();
  return (
    <View style={[styles.toggleRow, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: t.text }]}>{label}</Text>
        {hint ? <Text style={[styles.note, { color: t.mute }]}>{hint}</Text> : null}
      </View>
      <Switch
        value={value === true}
        disabled={disabled || value === undefined}
        onValueChange={onChange}
        trackColor={{ true: t.accent, false: t.card2 }}
        accessibilityLabel={label}
        accessibilityHint={value === undefined ? 'Not known yet' : undefined}
      />
    </View>
  );
}

/** Greys out and blocks a control while the band isn't connected. */
function Disabled({ off, children }: { off: boolean; children: ReactNode }) {
  return (
    <View pointerEvents={off ? 'none' : 'auto'} style={off ? { opacity: 0.5 } : undefined} accessibilityState={{ disabled: off }}>
      {children}
    </View>
  );
}

function FaceChip({ face, disabled, onPress }: { face: WatchFace; disabled: boolean; onPress: () => void }) {
  const t = useMidnightPop();
  const label = faceLabel(face);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}${face.current ? ', current watch face' : ''}`}
      accessibilityState={{ selected: face.current, disabled }}
      disabled={disabled || face.current}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: face.current ? t.accent : t.card2, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}>
      <Text style={[styles.chipText, { color: face.current ? t.accentInk : t.text }]}>
        {label}
        {face.current ? ' ✓' : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  banner: { fontFamily: Font.bold, fontSize: 16 },
  status: { fontFamily: Font.semibold, fontSize: 14, textAlign: 'center' },
  label: { fontFamily: Font.semibold, fontSize: 16 },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: Font.bold, fontSize: 15 },
  button: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Font.bold, fontSize: 16 },
});

