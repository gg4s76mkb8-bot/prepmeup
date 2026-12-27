/**
 * Zeile mit Wischgeste wie in iOS-Listen: nach links wischen zeigt ein rotes „Löschen“ mit Papierkorb,
 * weit wischen löscht direkt. Antippen öffnet die Bearbeitung. Kein dauerhaft sichtbarer Papierkorb.
 * Mit Maus oder Tastatur bleibt das Löschen über die Bearbeitungsansicht erreichbar.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, View } from 'react-native';
import { F, FONT } from '../theme';

/** Systemrot für die Löschaktion (in beiden Designs gleich, Kontrast zu Weiß ≥ 4,5 : 1) */
export const DELETE_RED = '#C8373A';
const ACTION_W = 96;

export function SwipeRow({ children, onPress, onDelete, testID, label }: { children: React.ReactNode; onPress: () => void; onDelete: () => void; testID: string; label: string }) {
  const x = useRef(new Animated.Value(0)).current;
  const pos = useRef(0);
  const width = useRef(320);
  const [open, setOpen] = useState(false);
  const moved = useRef(false);
  const snap = (to: number) => {
    pos.current = to;
    setOpen(to !== 0);
    Animated.spring(x, { toValue: to, useNativeDriver: false, bounciness: 0, speed: 24 }).start();
  };
  const remove = () => {
    Animated.timing(x, { toValue: -width.current, duration: 160, useNativeDriver: false }).start(() => {
      onDelete();
      x.setValue(0);
      pos.current = 0;
      setOpen(false);
    });
  };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => {
        moved.current = true;
      },
      onPanResponderMove: (_e, g) => x.setValue(Math.min(0, pos.current + g.dx)),
      onPanResponderRelease: (_e, g) => {
        const to = pos.current + g.dx;
        setTimeout(() => (moved.current = false), 50);
        if (to < -Math.max(180, width.current * 0.6)) remove();
        else if (to < -ACTION_W / 2 || g.vx < -0.5) snap(-ACTION_W);
        else snap(0);
      },
      onPanResponderTerminate: () => snap(pos.current),
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;
  return (
    <View testID={testID} onLayout={(e) => (width.current = e.nativeEvent.layout.width)} style={{ overflow: 'hidden', borderRadius: 12 }}>
      <View style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: ACTION_W, backgroundColor: DELETE_RED, borderRadius: 12 }}>
        <Pressable
          testID={`${testID}-delete`}
          accessibilityRole="button"
          accessibilityLabel={`${label} löschen`}
          onPress={remove}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}
          {...{ tabIndex: open ? 0 : -1 }}
        >
          <Ionicons name="trash-outline" size={22} color="#FFFFFF" />
          <Text style={[F.tiny, { color: '#FFFFFF', fontFamily: FONT[700] }]}>Löschen</Text>
        </Pressable>
      </View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
        <Pressable
          testID={`${testID}-open`}
          accessibilityRole="button"
          accessibilityLabel={`${label} bearbeiten`}
          accessibilityActions={[{ name: 'delete', label: 'Löschen' }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && onDelete()}
          onPress={() => {
            if (moved.current) return;
            if (pos.current !== 0) snap(0);
            else onPress();
          }}
        >
          {children}
        </Pressable>
      </Animated.View>
    </View>
  );
}
