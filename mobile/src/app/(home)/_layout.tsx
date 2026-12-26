import { useAuth } from '@clerk/expo';
import { Redirect, Stack } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import type { ReactNode } from 'react';

import { BandProvider } from '@/band/band-link';
import { DB_NAME, migrate } from '@/health/store';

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
        </Stack>
      </BandWithStore>
    </SQLiteProvider>
  );
}

/** The band connection saves health data to the phone's database before acking the band. */
function BandWithStore({ children }: { children: ReactNode }) {
  return <BandProvider db={useSQLiteContext()}>{children}</BandProvider>;
}
