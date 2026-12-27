import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PopHero } from '@/components/ui/pop-hero';
import { PunchButton } from '@/components/ui/punch-button';
import { Stagger } from '@/components/ui/stagger';
import { useBand } from '@/band/band-link';
import { Font, Radius, useMidnightPop } from '@/theme/midnight-pop';

/**
 * Band tab (D-102): status, scan/connect, battery/steps/firmware, Band settings and Find my band.
 * The Cycle 1 lab tools (Get steps, Set time, Settings test, protocol log) sit in a collapsed
 * "Developer tools" card. Screen doc: .claude/screens/band-lab.md
 */
export default function BandLabScreen() {
  const t = useMidnightPop();
  const band = useBand();
  const { watchLog } = band;
  const [devOpen, setDevOpen] = useState(false);
  // The live protocol log updates only while it's open on screen (golden rule 10).
  useFocusEffect(useCallback(() => (devOpen ? watchLog() : undefined), [devOpen, watchLog]));
  const s = band.state;
  const connected = s.connection === 'ready';

  const status = !s.available
    ? 'Needs the MyTracker build'
    : s.connection === 'ready'
      ? s.setup === 'ready' ? 'Connected and set up' : 'Connected, setting up…'
      : s.connection === 'connecting' || s.connection === 'connected' ? 'Connecting… accept pairing if asked'
        : s.connection === 'failed' ? 'Connection failed'
          : s.connection === 'disconnected' ? 'Disconnected'
            : s.bluetooth === 'poweredOff' ? 'Bluetooth is off'
              : s.bluetooth === 'unauthorized' ? 'Bluetooth permission needed'
                : 'Not connected';

  const card = [styles.card, { backgroundColor: t.card, borderColor: t.line }];
  const label = [styles.label, { color: t.mute }];
  const value = [styles.value, { color: t.text }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.app }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Stagger>
        <Text style={[styles.title, { color: t.text }]} accessibilityRole="header">
          Band
        </Text>

        <PopHero>
          <Text style={styles.heroLabel}>{s.remembered?.name ?? 'Galaxy Fit3'}</Text>
          <Text style={styles.heroTitle}>{status}</Text>
          {s.message ? <Text style={styles.heroBody}>{s.message}</Text> : null}
          {s.available ? null : (
            <Text style={styles.heroBody}>
              {"Expo Go can't use Bluetooth. Install the MyTracker development build with Sideloadly."}
            </Text>
          )}
        </PopHero>

        {s.available && !connected ? (
          <View style={styles.block}>
            <PunchButton
              label={s.scanning ? 'Scanning… tap to stop' : 'Scan for my band'}
              onPress={s.scanning ? band.stopScan : band.scan}
            />
            {s.devices.map((d) => (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={`Connect to ${d.name}`}
                onPress={() => band.connect(d.id)}
                style={({ pressed }) => [card, styles.deviceRow, pressed && styles.pressed]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.deviceName, { color: t.text }]}>{d.name}</Text>
                  <Text style={label}>{d.connected ? 'Already connected to iPhone' : `Signal ${d.rssi} dBm`}</Text>
                </View>
                <Text style={[styles.link, { color: t.accent }]}>Connect</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {connected ? (
          <View style={styles.block}>
            <View style={styles.grid}>
              <View style={card}>
                <Text style={label}>Battery</Text>
                <Text style={value}>{s.battery ? `${s.battery.percent}%${s.battery.charging ? ' ⚡' : ''}` : '—'}</Text>
              </View>
              <View style={card}>
                <Text style={label}>Steps today</Text>
                <Text style={value}>{s.stepsToday ?? '—'}</Text>
              </View>
              <View style={card}>
                <Text style={label}>Firmware</Text>
                <Text style={[styles.small, { color: t.text }]}>{s.firmware ?? '—'}</Text>
              </View>
              <View style={card}>
                <Text style={label}>Health</Text>
                <Text style={[styles.small, { color: t.text }]}>{s.healthReady ? 'Ready' : s.setup === 'ready' ? 'Starting…' : 'Waiting'}</Text>
              </View>
            </View>
            <View style={styles.row}>
              <SmallButton label="Band settings" onPress={() => router.push('/band-settings')} />
              <SmallButton label={s.findingBand ? 'Stop ringing' : 'Find my band'} onPress={s.findingBand ? band.stopFindBand : band.findBand} />
            </View>
          </View>
        ) : null}

        <View style={card}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: devOpen }}
            onPress={() => setDevOpen((o) => !o)}
            style={styles.devHeader}>
            <Text style={[styles.cardTitle, { color: t.text }]}>Developer tools</Text>
            <Text style={[styles.link, { color: t.mute }]}>{devOpen ? 'Hide' : 'Show'}</Text>
          </Pressable>
          {devOpen ? (
            <View style={styles.block}>
              {connected ? (
                <>
                  <View style={styles.row}>
                    <SmallButton label="Get steps" onPress={band.readSteps} />
                    <SmallButton label="Set time" onPress={band.syncTime} />
                  </View>
                  <View style={styles.row}>
                    <SmallButton label="Battery" onPress={band.readBattery} />
                    <SmallButton label="Disconnect" onPress={band.disconnect} />
                  </View>
                  {/* Cycle 7 (D-084): try every band setting on the real band; results go to the log. */}
                  <SmallButton
                    label={s.settingsTestRunning ? 'Testing… (~2 min)' : 'Settings test'}
                    onPress={() => {
                      if (!s.settingsTestRunning) band.runSettingsTest();
                    }}
                  />
                </>
              ) : null}
              <View style={styles.logHeader}>
                <Text style={[styles.cardTitle, { color: t.text }]}>Protocol log</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={12}
                  onPress={() => Share.share({ message: band.logText() }).catch(() => {})}>
                  <Text style={[styles.link, { color: t.accent }]}>Share</Text>
                </Pressable>
              </View>
              {s.log.length === 0 ? (
                <Text style={label}>Nothing yet.</Text>
              ) : (
                s.log.slice(-60).map((l, i) => (
                  <Text key={`${l.at}-${i}`} style={[styles.log, { color: t.mute }]} selectable>
                    {l.text}
                  </Text>
                ))
              )}
            </View>
          ) : null}
        </View>
        </Stagger>
      </ScrollView>
    </SafeAreaView>
  );
}

function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useMidnightPop();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.small_btn, { backgroundColor: t.card, borderColor: t.line }, pressed && styles.pressed]}>
      <Text style={[styles.smallBtnText, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 16, paddingBottom: 120 },
  title: { fontFamily: Font.extrabold, fontSize: 30, letterSpacing: -1.1 },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroTitle: { fontFamily: Font.extrabold, fontSize: 24, letterSpacing: -0.8, color: '#fff', marginTop: 6 },
  heroBody: { fontFamily: Font.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.9)', marginTop: 8 },
  block: { gap: 12 },
  card: { borderRadius: Radius.calm, borderWidth: 1, padding: 14, flexGrow: 1, flexBasis: '45%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  label: { fontFamily: Font.semibold, fontSize: 13 },
  value: { fontFamily: Font.extrabold, fontSize: 28, letterSpacing: -1, marginTop: 4 },
  small: { fontFamily: Font.bold, fontSize: 14, marginTop: 6 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  deviceName: { fontFamily: Font.bold, fontSize: 16 },
  link: { fontFamily: Font.bold, fontSize: 15 },
  row: { flexDirection: 'row', gap: 10 },
  small_btn: { flex: 1, minHeight: 46, borderRadius: Radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  smallBtnText: { fontFamily: Font.bold, fontSize: 14 },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.85 },
  cardTitle: { fontFamily: Font.bold, fontSize: 16 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  devHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  log: { fontFamily: 'Menlo', fontSize: 11, lineHeight: 15 },
});
