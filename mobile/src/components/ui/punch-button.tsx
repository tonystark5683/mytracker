import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Font, Radius, useMidnightPop } from '@/theme/midnight-pop';

const SHADOW = 5;

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  accessibilityHint?: string;
};

/**
 * Midnight Pop "punch" button: cream, ink border, hard offset shadow.
 * Pressing pushes it into its shadow. Shadow is a View behind it so it
 * looks the same on iOS and Android.
 */
export function PunchButton({ label, onPress, disabled, loading, icon, accessibilityHint }: Props) {
  const t = useMidnightPop();
  const reduceMotion = useReducedMotion();
  const press = useSharedValue(0);

  const faceStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: press.value * SHADOW }, { translateY: press.value * SHADOW }],
  }));

  const setPressed = (on: boolean) => {
    const to = on ? 1 : 0;
    press.value = reduceMotion ? to : withSpring(to, { damping: 15, stiffness: 400 });
  };

  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPressIn={() => {
        setPressed(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }}
      onPressOut={() => setPressed(false)}
      onPress={onPress}
      style={[styles.wrap, inactive && styles.inactive]}>
      <View style={[styles.shadow, { backgroundColor: t.punchShadow, borderRadius: Radius.button }]} />
      <Animated.View
        style={[
          styles.face,
          { backgroundColor: t.cream, borderColor: t.ink, borderRadius: Radius.button },
          faceStyle,
        ]}>
        {loading ? <ActivityIndicator color={t.ink} /> : icon}
        <Text style={[styles.label, { color: t.ink }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { minHeight: 52, marginRight: SHADOW, marginBottom: SHADOW },
  inactive: { opacity: 0.55 },
  shadow: { position: 'absolute', top: SHADOW, left: SHADOW, right: -SHADOW, bottom: -SHADOW },
  face: {
    minHeight: 52,
    borderWidth: 2.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  label: { fontFamily: Font.extrabold, fontSize: 16 },
});
