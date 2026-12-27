import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Font, useMidnightPop } from '@/theme/midnight-pop';

import { useDrawIn } from './use-draw-in';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const H = 170;
const TOP = 22;
const BOTTOM = 22;
/** Any day with steps shows at least this much bar, so low days stay visible (D-101). */
const MIN_BAR = 6;

export type DayBar = { label: string; longLabel: string; steps: number; isToday: boolean };

/**
 * Steps per day on a punch tile (ink on cream). Goal days are filled with the accent AND get a tick
 * above (never colour alone); the goal line is labelled. Bars grow from the baseline. Tap a bar.
 */
export function WeekBars({ days, goal }: { days: DayBar[]; goal: number }) {
  const t = useMidnightPop();
  const [width, setWidth] = useState(0);
  // Today is selected when the page opens, so its count shows (D-101).
  const [picked, setPicked] = useState<number | null>(() => {
    const i = days.findIndex((d) => d.isToday);
    return i >= 0 ? i : null;
  });
  const progress = useDrawIn(`${days.map((d) => d.steps).join(',')}-${width}`, 900);
  const max = Math.max(goal * 1.15, ...days.map((d) => d.steps));
  const plotH = H - TOP - BOTTOM;
  const slot = width / days.length;
  const barW = Math.min(28, slot * 0.6);
  const y = (v: number) => TOP + (1 - v / max) * plotH;
  const sel = picked !== null ? days[picked] : null;

  return (
    <View>
      <Text style={[styles.readout, { color: t.ink }]} accessibilityLiveRegion="polite">
        {sel
          ? `${sel.longLabel}: ${sel.steps.toLocaleString('en-US')} steps${sel.steps >= goal ? ' · goal met' : ''}`
          : 'Tap a day'}
      </Text>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={days.map((d) => `${d.longLabel} ${d.steps} steps${d.steps >= goal ? ', goal met' : ''}`).join('. ')}>
        {width > 0 ? (
          <Svg width={width} height={H}>
            <Line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke={t.ink} strokeWidth={1.5} strokeDasharray="5 4" />
            <SvgText x={width} y={y(goal) - 5} fill={t.ink} fontSize={11} fontFamily={Font.bold} textAnchor="end">
              {`Goal ${goal.toLocaleString('en-US')}`}
            </SvgText>
            {days.map((d, i) => (
              <Bar
                key={i}
                cx={slot * i + slot / 2}
                barW={barW}
                top={y(d.steps)}
                hasSteps={d.steps > 0}
                base={TOP + plotH}
                met={d.steps >= goal}
                progress={progress}
                onPress={() => setPicked(i)}
                label={d.label}
                bold={d.isToday || picked === i}
              />
            ))}
          </Svg>
        ) : (
          <View style={{ height: H }} />
        )}
      </View>
    </View>
  );
}

function Bar({ cx, barW, top, base, hasSteps, met, progress, onPress, label, bold }: {
  cx: number; barW: number; top: number; base: number; hasSteps: boolean; met: boolean;
  progress: ReturnType<typeof useDrawIn>; onPress: () => void; label: string; bold: boolean;
}) {
  const t = useMidnightPop();
  const full = hasSteps ? Math.max(MIN_BAR, base - top) : 0;
  const barTop = base - full;
  const props = useAnimatedProps(() => ({ y: base - full * progress.value, height: full * progress.value }));
  return (
    <G>
      {/* Bigger invisible hit target than the bar (dataviz interaction rule). */}
      <Rect x={cx - barW / 2 - 6} y={0} width={barW + 12} height={base + 20} fill="transparent" onPress={onPress} />
      {full > 0 ? (
        <AnimatedRect x={cx - barW / 2} width={barW} rx={4} fill={met ? t.accent : t.white} stroke={t.ink} strokeWidth={2} animatedProps={props} onPress={onPress} />
      ) : null}
      {met ? <Path d={`M${cx - 5} ${barTop - 9} l4 4 l7 -8`} stroke={t.ink} strokeWidth={2.2} fill="none" strokeLinecap="round" /> : null}
      <SvgText x={cx} y={base + 16} fill={t.ink} fontSize={12} fontFamily={bold ? Font.extrabold : Font.medium} textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

const styles = StyleSheet.create({
  readout: { fontFamily: Font.bold, fontSize: 14, marginBottom: 6, fontVariant: ['tabular-nums'] },
});
