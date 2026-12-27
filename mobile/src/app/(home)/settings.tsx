import { useClerk, useUser } from '@clerk/expo';
import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { type AlertPrefs, hhmm } from '@/band/alert-filter';
import { CalmCard } from '@/components/ui/calm-card';
import { GOAL_STEPS, type Goals, useGoals } from '@/health/goals';
import { Stepper } from '@/components/ui/stepper';
import { Stagger } from '@/components/ui/stagger';
import { type Activity, activitySince, type AppError, clearErrors, getSetting, listErrors, setSetting } from '@/health/store';
import { IS_IPAD, useServerSync } from '@/sync/server-sync';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Settings (D-045): account, goals, band, personal health info, about. Calm cards only. */
export default function SettingsScreen() {
  const t = useMidnightPop();
  const { user } = useUser();
  const { signOut } = useClerk();
  const band = useBand();
  const { remembered, connection } = band.state;

  const onSignOut = () =>
    Alert.alert('Sign out?', 'Your health data stays on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/sign-in');
        },
      },
    ]);

  const onForget = () =>
    Alert.alert('Forget this band?', 'MyTracker stops reconnecting to it. Saved data stays. You can connect again from the Band tab.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: () => band.forgetBand() },
    ]);

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stagger>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: t.app },
          headerTintColor: t.text,
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: Font.extrabold },
        }}
      />
      <CalmCard title="Account">
        <Row label="Signed in as" value={user?.primaryEmailAddress?.emailAddress ?? '—'} />
        <Button label="Sign out" onPress={onSignOut} danger />
      </CalmCard>

      <GoalsCard />

      <CalmCard title="My band">
        <Row label="Band" value={remembered?.name ?? 'None yet'} />
        <Row label="Status" value={statusText(connection)} />
        {remembered ? (
          <>
            <Button label="Band settings" onPress={() => router.push('/band-settings')} />
            {connection !== 'ready' ? <Button label="Reconnect" onPress={band.sync} /> : null}
            <Button label="Forget this band" onPress={onForget} danger />
          </>
        ) : (
          <Text style={[styles.note, { color: t.mute }]}>Connect your band once in the Band tab; MyTracker then reconnects by itself.</Text>
        )}
      </CalmCard>

      <AlertsCard />

      <CalmCard title="Personal health info">
        <Text style={[styles.note, { color: t.mute }]}>Stored only on this phone. Used later for more accurate distance and calories.</Text>
        <NumberField settingKey="profile.heightCm" label="Height" unit="cm" min={100} max={250} />
        <NumberField settingKey="profile.weightKg" label="Weight" unit="kg" min={25} max={300} decimals />
        <NumberField settingKey="profile.birthYear" label="Birth year" unit="" min={1900} max={new Date().getFullYear()} />
      </CalmCard>

      <CloudCard />

      <BackgroundCard />

      <ErrorLogCard />

      <CalmCard title="About">
        <Row label="Version" value={Constants.expoConfig?.version ?? '—'} />
        <Text style={[styles.note, { color: t.mute }]}>
          Your health data is stored only on this phone. MyTracker isn&apos;t made by Samsung. The band protocol builds on the
          open-source projects Fit3-App and Fit3Bridge (GPL-3.0).
        </Text>
      </CalmCard>
      </Stagger>
    </ScrollView>
  );
}

/** Daily goals (D-089): steps and active minutes also go to the band (D-080). */
function GoalsCard() {
  const t = useMidnightPop();
  const { goals, setGoal } = useGoals();
  const item = (key: keyof Goals, label: string, format: (v: number) => string) => (
    <Stepper
      label={label}
      value={goals[key]}
      display={format(goals[key])}
      min={GOAL_STEPS[key].min}
      max={GOAL_STEPS[key].max}
      step={GOAL_STEPS[key].step}
      onChange={(v) => setGoal(key, v)}
    />
  );
  return (
    <CalmCard title="Daily goals">
      {item('steps', 'Steps', (v) => v.toLocaleString('en-US'))}
      {item('activeMinutes', 'Active minutes', (v) => `${v} min`)}
      {item('sleepMinutes', 'Sleep', (v) => `${Math.floor(v / 60)} h${v % 60 ? ` ${v % 60} min` : ''}`)}
      <Text style={[styles.note, { color: t.mute }]}>Steps and active minutes are also set on your band.</Text>
    </CalmCard>
  );
}

/** Alerts on the band (Cycle 5): test buzz, call alerts, keep-alive, and how to set up Shortcuts. */
function AlertsCard() {
  const t = useMidnightPop();
  const band = useBand();
  const calls = useSettingSwitch('alerts.calls', true, band.setCallAlerts);
  const keepAlive = useSettingSwitch('alerts.keepAlive', false, band.setKeepAlive);
  const prefs = band.state.alertPrefs;
  const setPrefs = (p: AlertPrefs) => band.setAlertPrefs(p);
  const setQuiet = (k: 'startMin' | 'endMin', v: number) => setPrefs({ ...prefs, quiet: { ...prefs.quiet, [k]: v } });
  return (
    <CalmCard title="Alerts on the band">
      <Button label="Send a test buzz" onPress={band.testBuzz} />
      <ToggleRow label="Call alerts" hint="Band shows 'Incoming call' (iOS hides who's calling)" value={calls.value} onChange={calls.set} />
      <ToggleRow label="Messages" hint="From your Messages automation in Shortcuts" value={prefs.messages} onChange={(v) => setPrefs({ ...prefs, messages: v })} />
      <ToggleRow label="Mail" hint="From your Mail automation in Shortcuts" value={prefs.mail} onChange={(v) => setPrefs({ ...prefs, mail: v })} />
      <ToggleRow label="Other" hint="Any other Shortcut that uses Send to band" value={prefs.other} onChange={(v) => setPrefs({ ...prefs, other: v })} />
      <ToggleRow
        label="Quiet hours"
        hint={`Messages, Mail and Other stay off the band ${hhmm(prefs.quiet.startMin)}–${hhmm(prefs.quiet.endMin)}. Calls still ring.`}
        value={prefs.quiet.on}
        onChange={(v) => setPrefs({ ...prefs, quiet: { ...prefs.quiet, on: v } })}
      />
      {prefs.quiet.on ? (
        <>
          <Stepper label="From" value={prefs.quiet.startMin} display={hhmm(prefs.quiet.startMin)} min={0} max={23 * 60 + 30} step={30} onChange={(v) => setQuiet('startMin', v)} />
          <Stepper label="Until" value={prefs.quiet.endMin} display={hhmm(prefs.quiet.endMin)} min={0} max={23 * 60 + 30} step={30} onChange={(v) => setQuiet('endMin', v)} />
        </>
      ) : null}
      <ToggleRow
        label="Keep running for call alerts"
        hint="Calls reach the band only while MyTracker runs. This keeps it running in the background with silent audio, which uses more battery."
        value={keepAlive.value}
        onChange={keepAlive.set}
      />
      <Text style={[styles.note, { color: t.mute }]}>
        Messages and Mail: open the Shortcuts app → Automation → + → Message (or Email) → choose senders → Run Immediately → add the action
        &quot;Send to band&quot; (MyTracker) with the sender as Title and the message as Message.
      </Text>
    </CalmCard>
  );
}

/** A yes/no setting stored in the phone's settings table. */
function useSettingSwitch(key: string, fallback: boolean, apply: (on: boolean) => void) {
  const db = useSQLiteContext();
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    getSetting(db, key)
      .then((v) => v !== null && setValue(v === '1'))
      .catch(() => {});
  }, [db, key]);
  // `apply` stores the setting and switches the native feature.
  const set = (v: boolean) => {
    setValue(v);
    apply(v);
  };
  return { value, set };
}

function ToggleRow({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useMidnightPop();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
        <Text style={[styles.note, { color: t.mute }]}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.card2 }} accessibilityLabel={label} />
    </View>
  );
}

/** Server sync status (Cycle 6): iPhone uploads, iPad downloads. */
function CloudCard() {
  const t = useMidnightPop();
  const { status, syncNow } = useServerSync();
  const when = status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet';
  return (
    <CalmCard title="Cloud backup">
      <Row label={IS_IPAD ? 'Last download' : 'Last upload'} value={status.running ? 'Syncing…' : when} />
      {!IS_IPAD ? <Row label="Waiting to upload" value={`${status.waiting} records`} /> : null}
      {status.lastError ? (
        <Text style={[styles.note, { color: t.mute }]}>Last try didn&apos;t reach the server ({status.lastError}). It tries again automatically.</Text>
      ) : null}
      <Button label="Sync now" onPress={syncNow} />
      <Text style={[styles.note, { color: t.mute }]}>
        {IS_IPAD
          ? 'This iPad shows the history your iPhone uploads. Data is stored in your MyTracker server and MongoDB, only for your account.'
          : 'Your health history is copied to your own MyTracker server (MongoDB), so your iPad can show it. Only your account can read it.'}
      </Text>
    </CalmCard>
  );
}

/** What the app did in the background in the last 24 h (Cycle 4): band messages, wake-ups, time connected. */
function BackgroundCard() {
  const t = useMidnightPop();
  const db = useSQLiteContext();
  const [a, setA] = useState<(Activity & { hours: number }) | null>(null);
  const [since] = useState(() => Date.now() - 24 * 3_600_000);

  useEffect(() => {
    activitySince(db, since)
      .then(setA)
      .catch(() => {});
  }, [db, since]);

  const hours = a ? a.connectedMs / 3_600_000 : 0;
  return (
    <CalmCard title="Background activity (24 h)">
      <Row label="Connected in background" value={a ? `${Math.floor(hours)}h ${String(Math.round((hours % 1) * 60)).padStart(2, '0')}m` : '—'} />
      <Row label="Band messages" value={a ? a.messages.toLocaleString('en-US') : '—'} />
      <Row label="Wake-ups" value={a ? `${a.wakes.toLocaleString('en-US')}${hours >= 1 ? ` (${Math.round(a.wakes / hours)}/h)` : ''}` : '—'} />
      <Text style={[styles.note, { color: t.mute }]}>
        Counted while MyTracker is in the background and still connected to the band. Each wake-up costs a little battery.
      </Text>
    </CalmCard>
  );
}

/** On-phone crash log (D-049): count, latest error, Share, Clear. */
function ErrorLogCard() {
  const t = useMidnightPop();
  const db = useSQLiteContext();
  const [errors, setErrors] = useState<AppError[]>([]);

  useEffect(() => {
    listErrors(db, 200)
      .then(setErrors)
      .catch(() => {});
  }, [db]);

  const text = () =>
    errors.map((e) => `${new Date(e.atMs).toISOString()} [${e.where}] ${e.message}${e.stack ? `\n${e.stack}` : ''}`).join('\n\n');

  const onClear = () =>
    Alert.alert('Clear the error log?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          clearErrors(db)
            .then(() => setErrors([]))
            .catch(() => {});
        },
      },
    ]);

  return (
    <CalmCard title="Error log">
      <Row label="Errors saved" value={String(errors.length)} />
      {errors[0] ? (
        <Text style={[styles.note, { color: t.mute }]} numberOfLines={2}>
          Latest: {errors[0].message}
        </Text>
      ) : (
        <Text style={[styles.note, { color: t.mute }]}>No errors. If the app ever hits one, it&apos;s saved here (only on this phone).</Text>
      )}
      {errors.length > 0 ? (
        <>
          <Button label="Share error log" onPress={() => Share.share({ message: text() }).catch(() => {})} />
          <Button label="Clear" onPress={onClear} danger />
        </>
      ) : null}
    </CalmCard>
  );
}

function statusText(c: string): string {
  return c === 'ready' ? 'Connected' : c === 'connecting' || c === 'connected' ? 'Connecting…' : 'Not connected';
}

function Row({ label, value }: { label: string; value: string }) {
  const t = useMidnightPop();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: t.mute }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Button({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const t = useMidnightPop();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: t.card2, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <Text style={[styles.buttonText, { color: danger ? t.danger : t.text }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A number saved to the phone's settings table when you leave the field, or leave the page
 * while still typing. Out-of-range values aren't saved.
 */
function NumberField({ settingKey, label, unit, min, max, decimals }: { settingKey: string; label: string; unit: string; min: number; max: number; decimals?: boolean }) {
  const t = useMidnightPop();
  const db = useSQLiteContext();
  const [text, setTextState] = useState('');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef('');
  const dirty = useRef(false);
  const mounted = useRef(true);

  const setText = (v: string) => {
    latest.current = v;
    dirty.current = true;
    setTextState(v);
  };

  /** Validate and save `value`; returns an error message or null. */
  const save = useCallback(
    (value: string): string | null => {
      const trimmed = value.trim().replace(',', '.');
      if (trimmed === '') {
        setSetting(db, settingKey, null).catch(() => {});
        dirty.current = false;
        return null;
      }
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < min || n > max || (!decimals && !Number.isInteger(n))) {
        return `Enter ${decimals ? 'a number' : 'a whole number'} from ${min} to ${max}`;
      }
      setSetting(db, settingKey, String(n)).catch(() => {});
      dirty.current = false;
      return null;
    },
    [db, settingKey, min, max, decimals],
  );

  useEffect(() => {
    mounted.current = true;
    getSetting(db, settingKey)
      .then((v) => {
        // Don't replace what the user has already started typing.
        if (mounted.current && !dirty.current) {
          latest.current = v ?? '';
          setTextState(v ?? '');
        }
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
      // Leaving the page with an unsaved edit: save it now.
      if (dirty.current) save(latest.current);
    };
  }, [db, settingKey, save]);

  const onEndEditing = () => setError(save(latest.current));

  return (
    <View>
      <View style={styles.row}>
        <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
        <View style={styles.inputWrap}>
          <TextInput
            value={text}
            onChangeText={setText}
            onEndEditing={onEndEditing}
            keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
            placeholder="—"
            placeholderTextColor={t.mute}
            accessibilityLabel={`${label}${unit ? ` in ${unit}` : ''}`}
            style={[styles.input, { color: t.text, backgroundColor: t.card2 }]}
          />
          {unit ? <Text style={[styles.unit, { color: t.mute }]}>{unit}</Text> : null}
        </View>
      </View>
      {error ? <Text style={[styles.error, { color: t.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  rowLabel: { fontFamily: Font.semibold, fontSize: 16 },
  rowValue: { fontFamily: Font.medium, fontSize: 15, flexShrink: 1, textAlign: 'right' },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  button: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Font.bold, fontSize: 16 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { minWidth: 88, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, fontFamily: Font.semibold, fontSize: 16, textAlign: 'right' },
  unit: { fontFamily: Font.medium, fontSize: 14, width: 24 },
  error: { fontFamily: Font.medium, fontSize: 13, marginTop: 4, textAlign: 'right' },
});
