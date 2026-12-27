import { Children, isValidElement, type ReactNode } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';

/**
 * Midnight Pop motion (D-103): each child rises in with a soft spring, 60 ms after the one before.
 * Only on first appearance. Reanimated skips entering animations when iOS Reduce Motion is on
 * (ReduceMotion.System is the default). Put it directly inside a ScrollView's content.
 */
export function Stagger({ children }: { children: ReactNode }) {
  return (
    <>
      {Children.toArray(children).map((child, i) => (
        <Animated.View
          key={isValidElement(child) && child.key != null ? child.key : i}
          entering={FadeInDown.delay(Math.min(i, 8) * 60)
            .springify()
            .damping(18)}>
          {child}
        </Animated.View>
      ))}
    </>
  );
}
