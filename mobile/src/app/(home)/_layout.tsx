import { useAuth } from '@clerk/expo';
import { Redirect } from 'expo-router';

import AppTabs from '@/components/app-tabs';

/** Signed-in area. Signed-out users are sent to sign-in. */
export default function HomeLayout() {
  const { isLoaded, isSignedIn } = useAuth();

  // Wait for Clerk to restore the saved session, so sign-in doesn't flash at startup.
  if (!isLoaded) return null;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return <AppTabs />;
}
