import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { type BandLinkState } from '@/band/band-link';
import { pillInfo } from '@/band/pill-info';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

/**
 * Today's band status (D-095): connected + battery + last sync, or not connected with a tap to
 * reconnect. Calm surface; the dot is never the only signal (the text says the state).
 */
export function BandStatusPill({ state, onReconnect }: { state: BandLinkState; onReconnect: () => void }) {
  const t = useMidnightPop();
  // "synced 3 min ago" stays current: the clock ticks every 30 s.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const info = pillInfo(state, Math.max(now, state.lastSyncAt ?? 0));
  const dotColor = info.kind === 'ok' ? t.accent : info.kind === 'off' ? t.danger : t.mute;

  // The dot breathes while connecting; still under Reduce Motion.
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (info.kind === 'busy' && !reduce) pulse.value = withRepeat(withTiming(0.3, { duration: 700 }), -1, true);
    else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [info.kind, reduce, pulse]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const onPress =
    info.kind === 'ok' ? () => router.push('/band-settings') : info.kind === 'none' ? () => router.push('/band-lab') : info.hint ? onReconnect : undefined;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={info.text}
      accessibilityHint={info.hint || undefined}
      accessibilityLiveRegion="polite"
      hitSlop={6}
      style={({ pressed }) => [styles.pill, { backgroundColor: t.card, borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}>
      <Animated.View
        style={[
          styles.dot,
          info.kind === 'off' || info.kind === 'none' ? { borderWidth: 2, borderColor: dotColor } : { backgroundColor: dotColor },
          dotStyle,
        ]}
      />
      <Text style={[styles.text, { color: t.text }]} numberOfLines={1}>
        {info.text}
      </Text>
      {onPress ? <Text style={[styles.chev, { color: t.mute }]}>›</Text> : <View />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 40, borderWidth: 1, borderRadius: 999, paddingLeft: 14, paddingRight: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { fontFamily: Font.semibold, fontSize: 14, flexShrink: 1, fontVariant: ['tabular-nums'] },
  chev: { fontFamily: Font.bold, fontSize: 18, marginTop: -2 },
});
