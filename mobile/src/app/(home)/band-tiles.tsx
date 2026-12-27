import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useBand } from '@/band/band-link';
import { MAX_SHOWN_TILES, type TileLayout, tileName } from '@/band/protocol/tiles';
import { CalmCard } from '@/components/ui/calm-card';
import { Stagger } from '@/components/ui/stagger';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

const same = (a: TileLayout | null, b: TileLayout | null) =>
  !!a && !!b && a.shown.join() === b.shown.join() && [...a.hidden].sort().join() === [...b.hidden].sort().join();

/**
 * Tiles (Cycle 8): which swipe screens the band shows, and in which order (max 8). Edits stay on
 * the phone until Save; the band's list is read back after saving. Opened from Band settings.
 */
export default function BandTilesScreen() {
  const t = useMidnightPop();
  const band = useBand();
  const { tiles: fromBand, setup } = band.state;
  const connected = setup === 'ready';
  // Edits and saves remember which band list they started from (`base`). When the band sends a
  // new list (after our save, or after a change made on the band itself), the band's list wins.
  const [draft, setDraft] = useState<{ layout: TileLayout; base: TileLayout | null } | null>(null);
  const [saving, setSaving] = useState<{ sent: TileLayout; base: TileLayout | null; expired: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // Fresh list from the band each time the page opens while connected.
  const asked = useRef(false);
  useEffect(() => {
    if (connected && !asked.current) {
      asked.current = true;
      band.loadTiles();
    }
  }, [connected, band]);

  const saveState = !saving ? null : saving.base !== fromBand ? (same(saving.sent, fromBand) ? 'saved' : 'differs') : saving.expired ? 'timeout' : 'saving';
  const draftValid = !!draft && draft.base === fromBand;
  const layout = saveState === 'saving' ? saving!.sent : draftValid ? draft!.layout : fromBand;
  const dirty = draftValid && !same(draft!.layout, fromBand);
  const notice =
    saveState === 'differs'
      ? 'The band changed its tiles while saving. Showing what it has now.'
      : saveState === 'timeout'
        ? "The band didn't answer. Showing its last list."
        : draft && !draftValid && !same(draft.layout, fromBand)
          ? 'Your band\'s tiles changed. Showing what it has now.'
          : null;
  const off = !connected;

  const edit = (next: TileLayout) => {
    setSaving(null);
    setDraft({ layout: next, base: fromBand });
  };
  const move = (i: number, dir: -1 | 1) => {
    if (!layout) return;
    const shown = [...layout.shown];
    [shown[i], shown[i + dir]] = [shown[i + dir], shown[i]];
    edit({ ...layout, shown });
  };
  const hide = (id: number) => layout && edit({ shown: layout.shown.filter((x) => x !== id), hidden: [...layout.hidden, id] });
  const show = (id: number) => layout && edit({ shown: [...layout.shown, id], hidden: layout.hidden.filter((x) => x !== id) });
  const save = () => {
    if (!layout) return;
    const sent = layout;
    setSaving({ sent, base: fromBand, expired: false });
    setDraft(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaving((cur) => (cur && cur.sent === sent ? { ...cur, expired: true } : cur)), 8_000);
    band.setTiles(sent);
  };

  return (
    <ScrollView style={{ backgroundColor: t.app }} contentContainerStyle={styles.content}>
      <Stagger>
        {!layout ? (
          <CalmCard>
            <Text style={[styles.note, { color: t.mute }]}>{connected ? 'Asking the band for its tiles…' : 'Connect your band to see its tiles.'}</Text>
          </CalmCard>
        ) : null}

        {layout ? (
          <CalmCard title={`On your band · ${layout.shown.length} of ${MAX_SHOWN_TILES}`}>
            <Text style={[styles.note, { color: t.mute }]}>Swipe order on the band, top first.</Text>
            {layout.shown.map((id, i) => (
              <View key={id} style={styles.row}>
                <Text style={[styles.name, { color: t.text }]}>
                  {i + 1}. {tileName(id)}
                </Text>
                <Small label="↑" hint={`Move ${tileName(id)} up`} disabled={off || i === 0} onPress={() => move(i, -1)} />
                <Small label="↓" hint={`Move ${tileName(id)} down`} disabled={off || i === layout.shown.length - 1} onPress={() => move(i, 1)} />
                <Small label="Hide" hint={`Hide ${tileName(id)}`} disabled={off || layout.shown.length <= 1} onPress={() => hide(id)} />
              </View>
            ))}
          </CalmCard>
        ) : null}

        {layout && layout.hidden.length ? (
          <CalmCard title="Hidden">
            {layout.shown.length >= MAX_SHOWN_TILES ? (
              <Text style={[styles.note, { color: t.mute }]}>The band shows at most {MAX_SHOWN_TILES} tiles. Hide one to add another.</Text>
            ) : null}
            {layout.hidden.map((id) => (
              <View key={id} style={styles.row}>
                <Text style={[styles.name, { color: t.mute }]}>{tileName(id)}</Text>
                <Small label="Show" hint={`Show ${tileName(id)}`} disabled={off || layout.shown.length >= MAX_SHOWN_TILES} onPress={() => show(id)} />
              </View>
            ))}
          </CalmCard>
        ) : null}

        {layout ? (
          <View style={styles.actions}>
            {notice ? (
              <Text style={[styles.note, { color: t.mute, textAlign: 'center' }]} accessibilityLiveRegion="polite">
                {notice}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={off || !dirty || saveState === 'saving'}
              onPress={save}
              style={({ pressed }) => [
                styles.save,
                { backgroundColor: dirty && !off ? t.accent : t.card2, opacity: off ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
              ]}>
              <Text style={[styles.saveText, { color: dirty && !off ? t.accentInk : t.mute }]}>
                {saveState === 'saving' ? 'Saving…' : saveState === 'saved' && !dirty ? 'Saved on your band' : dirty ? 'Save to band' : 'No changes'}
              </Text>
            </Pressable>
            {dirty ? (
              <Pressable accessibilityRole="button" onPress={() => setDraft(null)} hitSlop={8}>
                <Text style={[styles.undo, { color: t.mute }]}>Undo changes</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Stagger>
    </ScrollView>
  );
}

function Small({ label, hint, disabled, onPress }: { label: string; hint: string; disabled: boolean; onPress: () => void }) {
  const t = useMidnightPop();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.small, { backgroundColor: t.card2, opacity: disabled ? 0.3 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
      <Text style={[styles.smallText, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 60 },
  note: { fontFamily: Font.medium, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  name: { flex: 1, fontFamily: Font.semibold, fontSize: 16 },
  small: { minWidth: 44, height: 44, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontFamily: Font.bold, fontSize: 15 },
  actions: { gap: 12, alignItems: 'center' },
  save: { alignSelf: 'stretch', minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: Font.bold, fontSize: 16 },
  undo: { fontFamily: Font.semibold, fontSize: 14 },
});
