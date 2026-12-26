import { useEffect } from 'react';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type RingSpec = { progress: number; color: string };

type Props = { rings: RingSpec[]; size?: number; stroke?: number; track?: string };

/**
 * Concentric activity rings (outer first). Each draws in from the top over ~1.4 s,
 * staggered; Reduce Motion shows them complete at once. Values above 1 show a full ring.
 */
export function Rings({ rings, size = 112, stroke = 10, track = 'rgba(255,255,255,0.2)' }: Props) {
  const c = size / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} accessible={false}>
      <G transform={`rotate(-90 ${c} ${c})`}>
        {rings.map((r, i) => {
          const radius = c - stroke / 2 - i * (stroke + 3);
          return (
            <G key={i}>
              <Circle cx={c} cy={c} r={radius} stroke={track} strokeWidth={stroke} fill="none" />
              <Arc cx={c} radius={radius} stroke={stroke} color={r.color} progress={r.progress} delay={i * 120} />
            </G>
          );
        })}
      </G>
    </Svg>
  );
}

function Arc({ cx, radius, stroke, color, progress, delay }: { cx: number; radius: number; stroke: number; color: string; progress: number; delay: number }) {
  const reduceMotion = useReducedMotion();
  const circumference = 2 * Math.PI * radius;
  const p = useSharedValue(0);
  const target = Math.max(0, Math.min(1, progress));

  useEffect(() => {
    p.value = reduceMotion ? target : withDelay(delay, withTiming(target, { duration: 1400, easing: Easing.out(Easing.cubic) }));
  }, [target, delay, reduceMotion, p]);

  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - p.value) }));

  return (
    <AnimatedCircle
      cx={cx}
      cy={cx}
      r={radius}
      stroke={color}
      strokeWidth={stroke}
      strokeLinecap="round"
      fill="none"
      strokeDasharray={`${circumference} ${circumference}`}
      animatedProps={animatedProps}
    />
  );
}
