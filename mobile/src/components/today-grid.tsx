import * as Haptics from 'expo-haptics';
import { type Href, router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  LinearTransition,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { PunchTile } from '@/components/ui/punch-tile';
import { nearestCell, TODAY_TILE_NAMES, type TodayTileId } from '@/health/today-tiles';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

export type TileContent = { title: string; value: string; unit: string; note: string; inverted?: boolean; href?: Href };
type Rect = { x: number; y: number; w: number; h: number };

/**
 * Today's punch tiles, editable like the iPhone home screen (D-109): press and hold a tile to edit;
 * then drag a tile (hold briefly, then move) to reorder, tap − to remove, + to add. Done ends it.
 * VoiceOver: each tile in edit mode has "Move earlier", "Move later" and "Remove" actions.
 */
export function TodayGrid({
  tiles,
  content,
  editing,
  onStartEdit,
  onMove,
  onRemove,
  onAdd,
}: {
  tiles: TodayTileId[];
  content: (id: TodayTileId) => TileContent;
  editing: boolean;
  onStartEdit: () => void;
  onMove: (from: number, to: number) => void;
  onRemove: (id: TodayTileId) => void;
  onAdd: () => void;
}) {
  const rects = useRef<Rect[]>([]);
  const cells = useSharedValue<Rect[]>([]);
  const onLayoutCell = (i: number, r: Rect) => {
    rects.current[i] = r;
    cells.value = rects.current.slice(0, tiles.length);
  };

  return (
    <View style={styles.grid}>
      {tiles.map((id, i) => (
        <DraggableTile
          key={id}
          id={id}
          index={i}
          count={tiles.length}
          content={content(id)}
          editing={editing}
          cells={cells}
          onLayoutCell={onLayoutCell}
          onStartEdit={onStartEdit}
          onMove={onMove}
          onRemove={onRemove}
        />
      ))}
      {editing ? <AddCell onPress={onAdd} /> : null}
    </View>
  );
}

function DraggableTile({
  id,
  index,
  count,
  content: c,
  editing,
  cells,
  onLayoutCell,
  onStartEdit,
  onMove,
  onRemove,
}: {
  id: TodayTileId;
  index: number;
  count: number;
  content: TileContent;
  editing: boolean;
  cells: SharedValue<Rect[]>;
  onLayoutCell: (i: number, r: Rect) => void;
  onStartEdit: () => void;
  onMove: (from: number, to: number) => void;
  onRemove: (id: TodayTileId) => void;
}) {
  const t = useMidnightPop();
  const reduceMotion = useReducedMotion();
  const ink = c.inverted ? t.cream : t.ink;
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const lifted = useSharedValue(0);
  const wiggle = useSharedValue(0);

  // Gentle wiggle while editing (off under Reduce Motion), like the iPhone home screen.
  useEffect(() => {
    if (editing && !reduceMotion) {
      wiggle.value = withRepeat(withSequence(withTiming(-1, { duration: 120 }), withTiming(1, { duration: 120 })), -1, true);
    } else {
      cancelAnimation(wiggle);
      wiggle.value = withTiming(0, { duration: 100 });
    }
  }, [editing, reduceMotion, wiggle]);

  const drop = (from: number, to: number) => {
    if (to >= 0 && to !== from) {
      Haptics.selectionAsync().catch(() => {});
      onMove(from, to);
    }
  };

  const pan = usePanGesture({
    enabled: editing,
    activateAfterLongPress: 180,
    onActivate: () => {
      'worklet';
      lifted.value = withTiming(1, { duration: 120 });
    },
    onUpdate: (e) => {
      'worklet';
      tx.value = e.translationX;
      ty.value = e.translationY;
    },
    onDeactivate: () => {
      'worklet';
      const me = cells.value[index];
      const to = me ? nearestCell(cells.value, me.x + me.w / 2 + tx.value, me.y + me.h / 2 + ty.value) : -1;
      tx.value = 0;
      ty.value = 0;
      lifted.value = withTiming(0, { duration: 120 });
      scheduleOnRN(drop, index, to);
    },
  });

  const animated = useAnimatedStyle(() => ({
    zIndex: lifted.value > 0 ? 10 : 0,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: 1 + lifted.value * 0.05 },
      { rotate: `${wiggle.value * 1.2}deg` },
    ],
  }));

  const label = `${c.title}: ${c.value === '—' ? 'no reading yet' : `${c.value} ${c.unit}`}. ${c.note}`;

  return (
    <Animated.View
      entering={ZoomIn.delay(80 + index * 60).springify().damping(12)}
      layout={LinearTransition.springify().damping(18)}
      style={[styles.cell, animated]}
      onLayout={(e) => {
        const { x, y, width, height } = e.nativeEvent.layout;
        onLayoutCell(index, { x, y, w: width, h: height });
      }}>
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={() => !editing && c.href && router.push(c.href)}
          onLongPress={() => {
            if (editing) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onStartEdit();
          }}
          delayLongPress={450}
          accessibilityRole={editing ? undefined : c.href ? 'button' : undefined}
          accessibilityLabel={label}
          accessibilityHint={editing ? undefined : 'Press and hold to edit tiles'}
          accessibilityActions={
            editing
              ? [
                  ...(index > 0 ? [{ name: 'earlier', label: 'Move earlier' }] : []),
                  ...(index < count - 1 ? [{ name: 'later', label: 'Move later' }] : []),
                  { name: 'remove', label: 'Remove' },
                ]
              : [{ name: 'longpress', label: 'Edit tiles' }]
          }
          onAccessibilityAction={(e) => {
            const a = e.nativeEvent.actionName;
            if (a === 'earlier') onMove(index, index - 1);
            else if (a === 'later') onMove(index, index + 1);
            else if (a === 'remove') onRemove(id);
            else if (a === 'longpress') onStartEdit();
          }}
          style={({ pressed }) => ({ transform: [{ translateX: pressed && !editing ? 3 : 0 }, { translateY: pressed && !editing ? 3 : 0 }] })}>
          <PunchTile inverted={c.inverted}>
            <Text style={[styles.tileTitle, { color: ink }]}>{c.title}</Text>
            <Text style={[styles.tileValue, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
              {c.value}
              {c.value !== '—' && c.unit ? <Text style={styles.tileUnit}> {c.unit}</Text> : null}
            </Text>
            <Text style={[styles.tileNote, { color: ink }]} numberOfLines={1}>
              {c.note}
            </Text>
          </PunchTile>
        </Pressable>
      </GestureDetector>
      {editing ? (
        <Pressable
          onPress={() => onRemove(id)}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${TODAY_TILE_NAMES[id]}`}
          hitSlop={10}
          style={[styles.remove, { backgroundColor: t.ink, borderColor: t.cream }]}>
          <Text style={[styles.removeText, { color: t.cream }]}>−</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

function AddCell({ onPress }: { onPress: () => void }) {
  const t = useMidnightPop();
  return (
    <Animated.View entering={ZoomIn.springify().damping(14)} layout={LinearTransition} style={styles.cell}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Add a tile"
        style={({ pressed }) => [styles.add, { borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[styles.addPlus, { color: t.text }]}>+</Text>
        <Text style={[styles.addText, { color: t.mute }]}>Add tile</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  cell: { width: '48%' },
  tileTitle: { fontFamily: Font.bold, fontSize: 13 },
  tileValue: { fontFamily: Font.extrabold, fontSize: 32, letterSpacing: -1.4, marginTop: 8, fontVariant: ['tabular-nums'] },
  tileUnit: { fontFamily: Font.bold, fontSize: 14, letterSpacing: 0 },
  tileNote: { fontFamily: Font.medium, fontSize: 13, marginTop: 4, opacity: 0.75 },
  remove: { position: 'absolute', top: -8, left: -8, width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontFamily: Font.extrabold, fontSize: 18, marginTop: -2 },
  add: { minHeight: 128, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  addPlus: { fontFamily: Font.extrabold, fontSize: 30 },
  addText: { fontFamily: Font.semibold, fontSize: 14 },
});
