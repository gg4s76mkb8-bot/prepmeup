/** Kompaktes Dropdown-Menü (Drei-Punkte, Plus oder Text mit Pfeil). */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { IconButton, IconName } from './components';
import { C, F, FONT, R, shadow } from './theme';

export interface MenuItem {
  testID: string;
  icon: IconName;
  label: string;
  /** kurzer Zusatz unter dem Eintrag (z. B. „ChatGPT, Notizen & mehr“) */
  sub?: string;
  /** dezent hervorgehoben (Candy Pink bzw. Harbor-Akzent) */
  accent?: boolean;
  onPress: () => void;
}

/** Kompaktes Dropdown: als Drei-Punkte-Knopf oder als Text mit Pfeil (trigger) */
export function DropMenu({ testID, label, items, trigger, selected, icon, bg, color }: { testID: string; label: string; items: MenuItem[]; trigger?: string; selected?: string; icon?: IconName; bg?: string; color?: string }) {
  const { width } = useWindowDimensions();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ top: number; right: number }>();
  const show = () => ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setPos({ top: y + h + 6, right: Math.max(8, width - x - w) }));
  return (
    <View ref={ref} collapsable={false}>
      {trigger ? (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={show} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingLeft: 10 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{trigger}</Text>
          <Ionicons name="chevron-down" size={15} color={C.navy} accessibilityElementsHidden />
        </Pressable>
      ) : (
        <IconButton testID={testID} icon={icon ?? 'ellipsis-horizontal'} label={label} onPress={show} bg={bg ?? C.card} color={color} />
      )}
      <Modal visible={!!pos} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPos(undefined)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(19,38,58,0.14)' }} onPress={() => setPos(undefined)} accessibilityLabel="Menü schließen" testID={`${testID}-backdrop`}>
          {pos && (
            <View testID={`${testID}-list`} accessibilityRole="menu" style={[{ position: 'absolute', top: pos.top, right: pos.right, minWidth: 230, backgroundColor: C.card, borderRadius: R.md, paddingVertical: 6, borderWidth: 1, borderColor: C.line }, shadow]}>
              {items.map((it) => (
                <Pressable
                  key={it.testID}
                  testID={it.testID}
                  accessibilityRole="menuitem"
                  aria-checked={selected ? selected === it.testID : undefined}
                  onPress={() => {
                    setPos(undefined);
                    if (Platform.OS === 'ios') setTimeout(it.onPress, 350);
                    else it.onPress();
                  }}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: it.sub ? 56 : 46, paddingHorizontal: 16 }, it.accent && { backgroundColor: C.pinkSoft, marginHorizontal: 6, borderRadius: R.sm, paddingHorizontal: 10 }, pressed && { backgroundColor: C.coast }]}
                >
                  <Ionicons name={it.icon} size={19} color={C.navy} />
                  <View style={{ flex: 1 }}>
                    <Text style={[F.body, { fontFamily: selected === it.testID ? FONT[700] : FONT[500] }]}>{it.label}</Text>
                    {it.sub ? <Text style={[F.tiny, { color: C.muted }]}>{it.sub}</Text> : null}
                  </View>
                  {selected === it.testID && <Ionicons name="checkmark" size={18} color={C.navy} />}
                </Pressable>
              ))}
            </View>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

