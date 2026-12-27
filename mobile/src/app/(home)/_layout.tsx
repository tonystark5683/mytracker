import { useAuth } from '@clerk/expo';
import { type ErrorBoundaryProps, Redirect, Stack } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BandProvider, useBand } from '@/band/band-link';
import { GoalsProvider } from '@/health/goals';
import { attachCrashLog, logCrash } from '@/health/crash-log';
import { DB_NAME, migrate } from '@/health/store';
import { ServerSyncProvider } from '@/sync/server-sync';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Signed-in area. Signed-out users are sent to sign-in. */
export default function HomeLayout() {
  const { isLoaded, isSignedIn } = useAuth();

  // Wait for Clerk to restore the saved session, so sign-in doesn't flash at startup.
  if (!isLoaded) return null;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return (
    <SQLiteProvider databaseName={DB_NAME} onInit={migrate}>
      <BandWithStore>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings', headerBackTitle: 'Today' }} />
          <Stack.Screen name="band-settings" options={{ headerShown: true, title: 'Band settings', headerBackTitle: 'Settings' }} />
          <Stack.Screen name="band-tiles" options={{ headerShown: true, title: 'Tiles', headerBackTitle: 'Back' }} />
        </Stack>
      </BandWithStore>
    </SQLiteProvider>
  );
}

/** The band connection saves health data to the phone's database before acking the band. */
function BandWithStore({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  useEffect(
    () =>
      attachCrashLog(db, (e) => {
        db.runSync(
          'INSERT INTO app_errors (at_ms, place, message, stack) VALUES (?, ?, ?, ?)',
          e.atMs, e.where.slice(0, 100), e.message.slice(0, 1000), e.stack?.slice(0, 4000) ?? null,
        );
      }),
    [db],
  );
  return (
    <BandProvider db={db}>
      <GoalsWithBand db={db}>
        <ServerSyncProvider db={db}>{children}</ServerSyncProvider>
      </GoalsWithBand>
    </BandProvider>
  );
}

/** Goals for every screen; a change also goes to the band (D-089). */
function GoalsWithBand({ db, children }: { db: ReturnType<typeof useSQLiteContext>; children: ReactNode }) {
  const band = useBand();
  const sync = useRef(band.syncGoals);
  useEffect(() => {
    sync.current = band.syncGoals;
  });
  const onChange = useCallback(() => sync.current(), []);
  return (
    <GoalsProvider db={db} onChange={onChange}>
      {children}
    </GoalsProvider>
  );
}

/** Shown instead of the signed-in screens if one of them throws (golden rule 10). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useMidnightPop();
  useEffect(() => logCrash('screen', error), [error]);
  return (
    <View style={[styles.error, { backgroundColor: t.app }]}>
      <Text style={[styles.errorTitle, { color: t.text }]} accessibilityRole="header">
        Something went wrong
      </Text>
      <Text style={[styles.errorBody, { color: t.mute }]}>
        It&apos;s saved in the error log (Settings). Your health data is safe on this phone.
      </Text>
      <Pressable
        onPress={retry}
        accessibilityRole="button"
        style={({ pressed }) => [styles.errorButton, { backgroundColor: t.accent, opacity: pressed ? 0.8 : 1 }]}>
        <Text style={[styles.errorButtonText, { color: t.accentInk }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  errorTitle: { fontFamily: Font.extrabold, fontSize: 25, letterSpacing: -0.9 },
  errorBody: { fontFamily: Font.medium, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  errorButton: { minHeight: 48, minWidth: 160, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  errorButtonText: { fontFamily: Font.extrabold, fontSize: 16 },
});
