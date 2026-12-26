import { useClerk, useUser } from '@clerk/expo';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PopHero } from '@/components/ui/pop-hero';
import { PunchButton } from '@/components/ui/punch-button';
import { Font, Radius, useMidnightPop } from '@/theme/midnight-pop';

/**
 * Placeholder home until the real Today screen (Cycle 3).
 * Proves sign-in works and the session survives a restart.
 */
export default function HomeScreen() {
  const t = useMidnightPop();
  const { user } = useUser();
  const { signOut } = useClerk();
  const email = user?.primaryEmailAddress?.emailAddress ?? 'your account';

  const onSignOut = async () => {
    await signOut();
    router.replace('/sign-in');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.app }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <Text style={[styles.title, { color: t.text }]}>Signed in</Text>
          <Text style={[styles.sub, { color: t.mute }]}>{email}</Text>
        </View>

        <PopHero>
          <Text style={styles.heroLabel}>Your band</Text>
          <Text style={styles.heroTitle}>Not connected yet</Text>
          <Text style={styles.heroBody}>
            Pairing with your Galaxy Fit3 arrives in the next cycle. Sign-in is working.
          </Text>
        </PopHero>

        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.cardTitle, { color: t.text }]}>Check: stay signed in</Text>
          <Text style={[styles.sub, { color: t.mute }]}>
            Close MyTracker completely and open it again. You should land here, not on sign-in.
          </Text>
        </View>

        <PunchButton label="Sign out" onPress={onSignOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 20, paddingBottom: 120 },
  title: { fontFamily: Font.extrabold, fontSize: 30, letterSpacing: -1.1 },
  sub: { fontFamily: Font.medium, fontSize: 15, lineHeight: 21, marginTop: 4 },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroTitle: { fontFamily: Font.extrabold, fontSize: 28, letterSpacing: -1, color: '#fff', marginTop: 6 },
  heroBody: { fontFamily: Font.medium, fontSize: 15, lineHeight: 21, color: 'rgba(255,255,255,0.9)', marginTop: 8 },
  card: { borderRadius: Radius.calm, borderWidth: 1, padding: 16 },
  cardTitle: { fontFamily: Font.bold, fontSize: 16 },
});
