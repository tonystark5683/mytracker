import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { HeartReading } from '@/health/detail';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

import { useDrawIn } from './use-draw-in';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const H = 180;
const LEFT = 30;
const BOTTOM = 20;
const GAP_BREAK_MS = 30 * 60_000;
const GRID = [60, 100, 140];

type Props = { readings: HeartReading[]; startMs: number; endMs: number; ticks: { atMs: number; label: string }[] };

/**
 * Today's heart-rate line with a light area fill (dataviz: 2 pt line, recessive grid, one axis).
 * Breaks the line where the band sent nothing for 30+ minutes. Press and drag for the exact value.
 */
export function HeartLine({ readings, startMs, endMs, ticks }: Props) {
  const t = useMidnightPop();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<HeartReading | null>(null);
  const progress = useDrawIn(`${readings.length}-${width}`, 1800);

  const plotW = Math.max(0, width - LEFT - 6);
  const plotH = H - BOTTOM - 8;
  const bpms = readings.map((r) => r.bpm);
  const lo = Math.min(50, ...bpms.map((b) => b - 10));
  const hi = Math.max(150, ...bpms.map((b) => b + 10));
  const x = (ms: number) => LEFT + ((ms - startMs) / (endMs - startMs)) * plotW;
  const y = (bpm: number) => 8 + (1 - (bpm - lo) / (hi - lo)) * plotH;

  const { line, area } = useMemo(() => {
    let l = '';
    let a = '';
    let segStart = -1;
    readings.forEach((r, i) => {
      const brk = i === 0 || r.atMs - readings[i - 1].atMs > GAP_BREAK_MS;
      if (brk) {
        if (segStart >= 0) a += `L${x(readings[i - 1].atMs)},${8 + plotH}L${x(readings[segStart].atMs)},${8 + plotH}Z`;
        segStart = i;
        l += `M${x(r.atMs)},${y(r.bpm)}`;
        a += `M${x(r.atMs)},${y(r.bpm)}`;
      } else {
        l += `L${x(r.atMs)},${y(r.bpm)}`;
        a += `L${x(r.atMs)},${y(r.bpm)}`;
      }
    });
    if (segStart >= 0 && readings.length) a += `L${x(readings.at(-1)!.atMs)},${8 + plotH}L${x(readings[segStart].atMs)},${8 + plotH}Z`;
    return { line: l, area: a };
    // x/y depend only on these inputs
  }, [readings, width, lo, hi]); // eslint-disable-line react-hooks/exhaustive-deps

  const clipProps = useAnimatedProps(() => ({ width: (plotW + 6) * progress.value }));

  const pick = (locationX: number) => {
    if (!readings.length || plotW <= 0) return;
    const ms = startMs + ((locationX - LEFT) / plotW) * (endMs - startMs);
    let best = readings[0];
    for (const r of readings) if (Math.abs(r.atMs - ms) < Math.abs(best.atMs - ms)) best = r;
    setPicked(best);
  };

  const summary = readings.length
    ? `Heart rate today: ${readings.length} readings from ${Math.min(...bpms)} to ${Math.max(...bpms)} beats per minute. Latest ${readings.at(-1)!.bpm}.`
    : 'No heart-rate readings today yet.';

  return (
    <View>
      <Text style={[styles.readout, { color: picked ? t.text : t.mute }]} accessibilityLiveRegion="polite">
        {picked ? `${picked.bpm} bpm at ${time(picked.atMs)}` : 'Press and drag the chart for exact values'}
      </Text>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={summary}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
        onResponderRelease={() => setPicked(null)}
        onResponderTerminate={() => setPicked(null)}>
        {width > 0 ? (
          <Svg width={width} height={H}>
            <Defs>
              <ClipPath id="hl-reveal">
                <AnimatedRect x={LEFT} y={0} height={H} animatedProps={clipProps} />
              </ClipPath>
            </Defs>
            {GRID.map((g) =>
              g > lo && g < hi ? (
                <G key={g}>
                  <Line x1={LEFT} x2={width - 6} y1={y(g)} y2={y(g)} stroke={t.line} strokeWidth={1} />
                  <SvgText x={LEFT - 6} y={y(g) + 4} fill={t.mute} fontSize={11} fontFamily={Font.medium} textAnchor="end">
                    {g}
                  </SvgText>
                </G>
              ) : null,
            )}
            {ticks.map((tk) => (
              <SvgText key={tk.atMs} x={x(tk.atMs)} y={H - 4} fill={t.mute} fontSize={11} fontFamily={Font.medium} textAnchor="middle">
                {tk.label}
              </SvgText>
            ))}
            <G clipPath="url(#hl-reveal)">
              <Path d={area} fill={t.heartLine} fillOpacity={0.12} />
              <Path d={line} stroke={t.heartLine} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              {readings.length === 1 ? <Circle cx={x(readings[0].atMs)} cy={y(readings[0].bpm)} r={4} fill={t.heartLine} /> : null}
            </G>
            {picked ? (
              <G>
                <Line x1={x(picked.atMs)} x2={x(picked.atMs)} y1={8} y2={8 + plotH} stroke={t.mute} strokeWidth={1} />
                <Circle cx={x(picked.atMs)} cy={y(picked.bpm)} r={5} fill={t.heartLine} stroke={t.plot} strokeWidth={2} />
              </G>
            ) : null}
          </Svg>
        ) : (
          <View style={{ height: H }} />
        )}
      </View>
    </View>
  );
}

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const styles = StyleSheet.create({
  readout: { fontFamily: Font.semibold, fontSize: 14, marginBottom: 6, fontVariant: ['tabular-nums'] },
});
