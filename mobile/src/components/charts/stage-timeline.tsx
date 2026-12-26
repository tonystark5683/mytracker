import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Line, Rect, Text as SvgText } from 'react-native-svg';

import type { SleepNight, StageName } from '@/health/detail';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

import { useDrawIn } from './use-draw-in';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
/** Row order from the design system: Awake, REM, Light, Deep. */
export const STAGES: { key: StageName; label: string }[] = [
  { key: 'awake', label: 'Awake' },
  { key: 'rem', label: 'REM' },
  { key: 'light', label: 'Light' },
  { key: 'deep', label: 'Deep' },
];
const LEFT = 52;
const ROW = 26;
const AXIS = 20;

/** Sleep stages across the night, one labelled row per stage; wipes left to right. Tap a block for its length. */
export function StageTimeline({ night }: { night: SleepNight }) {
  const t = useMidnightPop();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<SleepNight['stages'][number] | null>(null);
  const progress = useDrawIn(`${night.bedMs}-${width}`, 1600);
  const plotW = Math.max(0, width - LEFT - 4);
  const span = night.wakeMs - night.bedMs;
  const x = (ms: number) => LEFT + ((ms - night.bedMs) / span) * plotW;
  const height = STAGES.length * ROW + AXIS;
  const clipProps = useAnimatedProps(() => ({ width: (plotW + 4) * progress.value }));

  const hours: number[] = [];
  const first = new Date(night.bedMs);
  first.setMinutes(0, 0, 0);
  for (let h = first.getTime() + 3_600_000; h < night.wakeMs; h += 2 * 3_600_000) hours.push(h);

  return (
    <View>
      <Text style={[styles.readout, { color: picked ? t.text : t.mute }]} accessibilityLiveRegion="polite">
        {picked
          ? `${STAGES.find((s) => s.key === picked.stage)?.label}: ${Math.round((picked.endMs - picked.startMs) / 60_000)} min, ${time(picked.startMs)}–${time(picked.endMs)}`
          : 'Tap a block for its length'}
      </Text>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel={`Sleep stages from ${time(night.bedMs)} to ${time(night.wakeMs)}`}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <ClipPath id="st-reveal">
                <AnimatedRect x={LEFT} y={0} height={height} animatedProps={clipProps} />
              </ClipPath>
            </Defs>
            {STAGES.map((s, i) => (
              <G key={s.key}>
                <SvgText x={0} y={i * ROW + 17} fill={t.text} fontSize={12} fontFamily={Font.semibold}>
                  {s.label}
                </SvgText>
                <Rect x={LEFT} y={i * ROW + 4} width={plotW} height={ROW - 8} rx={4} fill={t.card2} />
              </G>
            ))}
            <G clipPath="url(#st-reveal)">
              {night.stages.map((seg) => {
                const row = STAGES.findIndex((s) => s.key === seg.stage);
                return (
                  <Rect
                    key={`${seg.startMs}-${seg.stage}`}
                    x={x(seg.startMs)}
                    y={row * ROW + 4}
                    width={Math.max(2, x(seg.endMs) - x(seg.startMs) - 1)}
                    height={ROW - 8}
                    rx={3}
                    fill={t.sleep[seg.stage]}
                    onPress={() => setPicked(seg)}
                  />
                );
              })}
            </G>
            {hours.map((h) => (
              <G key={h}>
                <Line x1={x(h)} x2={x(h)} y1={STAGES.length * ROW} y2={STAGES.length * ROW + 4} stroke={t.mute} />
                <SvgText x={x(h)} y={height - 3} fill={t.mute} fontSize={11} fontFamily={Font.medium} textAnchor="middle">
                  {new Date(h).toLocaleTimeString([], { hour: 'numeric' })}
                </SvgText>
              </G>
            ))}
          </Svg>
        ) : (
          <View style={{ height }} />
        )}
      </View>
    </View>
  );
}

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const styles = StyleSheet.create({
  readout: { fontFamily: Font.semibold, fontSize: 14, marginBottom: 6 },
});
