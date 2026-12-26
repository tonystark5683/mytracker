import { isClerkAPIResponseError, useSignIn, useSignUp, useSSO } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PopHero } from '@/components/ui/pop-hero';
import { PunchButton } from '@/components/ui/punch-button';
import { Font, Radius, useMidnightPop } from '@/theme/midnight-pop';

type Step = 'email' | 'code';
type Mode = 'signIn' | 'signUp';

/**
 * One screen that signs in, or creates the account if the email is new.
 * Email code (no password) or Google. Works in Expo Go.
 * Feature doc: .claude/features/auth.md
 */
export default function SignInScreen() {
  const t = useMidnightPop();
  const { signIn, fetchStatus: signInStatus } = useSignIn();
  const { signUp, fetchStatus: signUpStatus } = useSignUp();
  const { startSSOFlow } = useSSO();

  const [step, setStep] = useState<Step>('email');
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const busy = signInStatus === 'fetching' || signUpStatus === 'fetching';

  const goHome = async ({ session }: { session: { currentTask?: unknown } | null }) => {
    // Session tasks (e.g. forced MFA) aren't enabled for this app; stay here if one appears.
    if (session?.currentTask) {
      setMessage('Clerk needs one more step for this account. Check the Clerk dashboard settings.');
      return;
    }
    router.replace('/');
  };

  const explain = (error: unknown) => {
    if (isClerkAPIResponseError(error)) {
      const first = error.errors[0];
      return first?.longMessage ?? first?.message ?? 'Something went wrong. Try again.';
    }
    return error instanceof Error ? error.message : 'Something went wrong. Try again.';
  };

  const sendCode = async () => {
    setMessage(null);
    const emailAddress = email.trim();
    if (!emailAddress.includes('@')) {
      setMessage('Enter your email address.');
      return;
    }

    const { error } = await signIn.emailCode.sendCode({ emailAddress });
    if (!error) {
      setMode('signIn');
      setStep('code');
      return;
    }

    // New email: create the account instead, with the same code flow.
    if (isClerkAPIResponseError(error) && error.errors[0]?.code === 'form_identifier_not_found') {
      const created = await signUp.create({ emailAddress });
      if (created.error) return setMessage(explain(created.error));
      const sent = await signUp.verifications.sendEmailCode();
      if (sent.error) return setMessage(explain(sent.error));
      setMode('signUp');
      setStep('code');
      return;
    }
    setMessage(explain(error));
  };

  const verify = async () => {
    setMessage(null);
    const value = code.trim();
    if (value.length < 6) {
      setMessage('Enter the 6-digit code from your email.');
      return;
    }

    if (mode === 'signIn') {
      const { error } = await signIn.emailCode.verifyCode({ code: value });
      if (error) return setMessage(explain(error));
      if (signIn.status === 'complete') {
        await signIn.finalize({ navigate: goHome });
      } else {
        setMessage('This account needs an extra sign-in step that MyTracker does not support yet.');
      }
      return;
    }

    const { error } = await signUp.verifications.verifyEmailCode({ code: value });
    if (error) return setMessage(explain(error));
    if (signUp.status === 'complete') {
      await signUp.finalize({ navigate: goHome });
    } else {
      setMessage('Clerk needs more details to create this account. Check the dashboard settings.');
    }
  };

  const resend = async () => {
    setMessage(null);
    const { error } =
      mode === 'signIn'
        ? await signIn.emailCode.sendCode()
        : await signUp.verifications.sendEmailCode();
    setMessage(error ? explain(error) : 'New code sent.');
  };

  const changeEmail = () => {
    signIn.reset();
    signUp.reset();
    setCode('');
    setMessage(null);
    setStep('email');
  };

  const withGoogle = async () => {
    setMessage(null);
    setGoogleBusy(true);
    try {
      const { createdSessionId, setActive } = await startSSOFlow({ strategy: 'oauth_google' });
      // createdSessionId is null when the user closes the browser: not an error.
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        router.replace('/');
      }
    } catch (err) {
      setMessage(explain(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: t.card, borderColor: t.line, color: t.text, fontFamily: Font.semibold },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.app }]}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <PopHero>
            <Text style={styles.heroLabel}>MyTracker</Text>
            <Text style={styles.heroTitle}>Your Galaxy Fit3,{'\n'}on your iPhone.</Text>
            <Text style={styles.heroBody}>
              Sign in to keep your steps, heart rate and sleep saved across your iPhone and iPad.
            </Text>
          </PopHero>

          {step === 'email' ? (
            <View style={styles.block}>
              <Text style={[styles.label, { color: t.mute }]} nativeID="emailLabel">
                Email
              </Text>
              <TextInput
                accessibilityLabelledBy="emailLabel"
                style={inputStyle}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={t.mute}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={sendCode}
              />
              <PunchButton label="Send me a code" onPress={sendCode} loading={busy} />

              <View style={styles.orRow}>
                <View style={[styles.rule, { backgroundColor: t.line }]} />
                <Text style={[styles.or, { color: t.mute }]}>or</Text>
                <View style={[styles.rule, { backgroundColor: t.line }]} />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                onPress={withGoogle}
                disabled={googleBusy}
                style={({ pressed }) => [
                  styles.calmButton,
                  { backgroundColor: t.card, borderColor: t.line },
                  (pressed || googleBusy) && styles.calmPressed,
                ]}>
                <Text style={[styles.calmButtonText, { color: t.text }]}>
                  {googleBusy ? 'Opening Google…' : 'Continue with Google'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.block}>
              <Text style={[styles.title, { color: t.text }]}>Check your email</Text>
              <Text style={[styles.body, { color: t.mute }]}>
                We sent a 6-digit code to {email.trim()}.
              </Text>
              <TextInput
                accessibilityLabel="6-digit code"
                style={[inputStyle, styles.codeInput]}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                placeholderTextColor={t.mute}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={verify}
              />
              <PunchButton
                label={mode === 'signUp' ? 'Create my account' : 'Sign in'}
                onPress={verify}
                loading={busy}
              />
              <View style={styles.linkRow}>
                <Pressable accessibilityRole="button" onPress={resend} hitSlop={12}>
                  <Text style={[styles.link, { color: t.accent }]}>Send a new code</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={changeEmail} hitSlop={12}>
                  <Text style={[styles.link, { color: t.mute }]}>Use a different email</Text>
                </Pressable>
              </View>
            </View>
          )}

          {message ? (
            <Text accessibilityLiveRegion="polite" style={[styles.message, { color: t.text }]}>
              {message}
            </Text>
          ) : null}

          {/* Clerk bot protection mount point (needed on web, harmless on iPhone). */}
          <View nativeID="clerk-captcha" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 24, flexGrow: 1, justifyContent: 'center' },
  heroLabel: { fontFamily: Font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroTitle: {
    fontFamily: Font.extrabold,
    fontSize: 32,
    lineHeight: 34,
    letterSpacing: -1.2,
    color: '#fff',
    marginTop: 8,
  },
  heroBody: {
    fontFamily: Font.medium,
    fontSize: 15,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 10,
  },
  block: { gap: 14 },
  label: { fontFamily: Font.semibold, fontSize: 13 },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: Radius.button,
    paddingHorizontal: 16,
    fontSize: 17,
  },
  codeInput: { fontSize: 26, letterSpacing: 8, textAlign: 'center' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 2 },
  rule: { flex: 1, height: 1 },
  or: { fontFamily: Font.medium, fontSize: 13 },
  calmButton: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calmPressed: { transform: [{ scale: 0.97 }], opacity: 0.85 },
  calmButtonText: { fontFamily: Font.bold, fontSize: 16 },
  title: { fontFamily: Font.extrabold, fontSize: 25, letterSpacing: -0.9 },
  body: { fontFamily: Font.medium, fontSize: 15, lineHeight: 21 },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  link: { fontFamily: Font.semibold, fontSize: 14, paddingVertical: 10 },
  message: { fontFamily: Font.medium, fontSize: 14, textAlign: 'center' },
});
