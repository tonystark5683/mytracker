import { useAuth } from '@clerk/expo';
import { Redirect, Stack } from 'expo-router';

/** Public screens. Signed-in users are sent to the app. */
export default function AuthLayout() {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) return null;
  if (isSignedIn) return <Redirect href="/" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
