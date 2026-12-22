import { Ionicons } from '@expo/vector-icons';
import React, { useContext, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, PanResponderInstance, Platform, StyleProp, View, ViewStyle } from 'react-native';
import { ScrollLock } from './components';
import { BRAND, shadow } from './theme';

/**
 * Liste, deren Einträge sich nur über einen Ziehgriff (drei Striche) verschieben lassen.
 * Touch (Smartphone/iPad) und Maus (Computer); die übrigen Einträge rücken animiert zur Seite.
 * Für Screenreader und Tastatur: Aktionen „nach oben/unten“ bzw. Pfeiltasten am Griff.
 */
export function SortableList({
  keys,
  renderItem,
  onMove,
  gap = 8,
  testID,
  handleLabel,
  style,
}: {
  /** stabile Schlüssel je Eintrag (in aktueller Reihenfolge) */
  keys: string[];
  renderItem: (index: number, handle: React.ReactNode) => React.ReactNode;
  onMove: (from: number, to: number) => void;
  gap?: number;
  testID?: string;
  handleLabel: (index: number) => string;
  style?: StyleProp<ViewStyle>;
}) {
  const lockScroll = useContext(ScrollLock);
  const heights = useRef(new Map<string, number>());
  const offsets = useRef(new Map<string, Animated.Value>());
  const shifts = useRef(new Map<string, number>());
  const responders = useRef(new Map<string, PanResponderInstance>());
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const drag = useRef<{ key: string; from: number; to: number } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const resetPending = useRef(false);

  const offset = (k: string) => {
    let v = offsets.current.get(k);
    if (!v) offsets.current.set(k, (v = new Animated.Value(0)));
    return v;
  };
  const h = (k: string) => heights.current.get(k) ?? 60;

  // nach dem Umsortieren: Verschiebungen zurücksetzen, sobald die neue Reihenfolge gezeichnet ist
  useLayoutEffect(() => {
    if (!resetPending.current) return;
    resetPending.current = false;
    for (const v of offsets.current.values()) v.setValue(0);
    shifts.current.clear();
    setActive(null);
  }, [keys]);

  const targetFor = (from: number, dy: number) => {
    const ks = keysRef.current;
    let top = 0;
    const tops = ks.map((k) => {
      const t = top;
      top += h(k) + gap;
      return t;
    });
    const center = tops[from] + h(ks[from]) / 2 + dy;
    let to = from;
    for (let j = 0; j < ks.length; j++) {
      if (center >= tops[j] && center < tops[j] + h(ks[j]) + gap) to = j;
    }
    if (center < 0) to = 0;
    if (center >= top) to = ks.length - 1;
    return to;
  };

  const layoutShifts = (from: number, to: number) => {
    const ks = keysRef.current;
    const dist = h(ks[from]) + gap;
    ks.forEach((k, j) => {
      if (j === from) return;
      const want = from < to && j > from && j <= to ? -dist : to < from && j >= to && j < from ? dist : 0;
      if ((shifts.current.get(k) ?? 0) === want) return;
      shifts.current.set(k, want);
      Animated.timing(offset(k), { toValue: want, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    });
  };

  const finalOffset = (from: number, to: number) => {
    const ks = keysRef.current;
    let d = 0;
    if (to > from) for (let j = from + 1; j <= to; j++) d += h(ks[j]) + gap;
    if (to < from) for (let j = to; j < from; j++) d -= h(ks[j]) + gap;
    return d;
  };

  const finish = () => {
    const d = drag.current;
    drag.current = null;
    lockScroll(false);
    if (!d) return;
    Animated.timing(offset(d.key), { toValue: finalOffset(d.from, d.to), duration: 140, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => {
      if (d.from === d.to) {
        for (const v of offsets.current.values()) v.setValue(0);
        shifts.current.clear();
        setActive(null);
        return;
      }
      resetPending.current = true;
      onMoveRef.current(d.from, d.to);
    });
  };

  const responder = (k: string) => {
    let r = responders.current.get(k);
    if (r) return r;
    r = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        const from = keysRef.current.indexOf(k);
        if (from < 0) return;
        drag.current = { key: k, from, to: from };
        lockScroll(true);
        setActive(k);
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        if (!d) return;
        offset(k).setValue(g.dy);
        const to = targetFor(d.from, g.dy);
        if (to !== d.to) {
          d.to = to;
          layoutShifts(d.from, to);
        }
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
    responders.current.set(k, r);
    return r;
  };

  const moveBy = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= keys.length) return;
    onMove(index, to);
  };

  return (
    <View testID={testID} style={[{ gap }, style]}>
      {keys.map((k, i) => {
        const isActive = active === k;
        const handle = (
          <View
            testID={`${testID ?? 'sortable'}-handle-${i}`}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={handleLabel(i)}
            accessibilityActions={[
              { name: 'increment', label: 'Nach unten verschieben' },
              { name: 'decrement', label: 'Nach oben verschieben' },
            ]}
            onAccessibilityAction={(e) => moveBy(i, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
            {...((Platform.OS === 'web'
              ? {
                  focusable: true,
                  onKeyDown: (e: any) => {
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      moveBy(i, e.key === 'ArrowUp' ? -1 : 1);
                    }
                  },
                }
              : null) as object)}
            {...responder(k).panHandlers}
            hitSlop={8}
            style={[
              { width: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
              Platform.OS === 'web' ? ({ cursor: isActive ? 'grabbing' : 'grab', touchAction: 'none', userSelect: 'none' } as object) : null,
            ]}
          >
            <Ionicons name="reorder-three" size={26} color={BRAND.harborNavy} style={{ opacity: isActive ? 1 : 0.75 }} />
          </View>
        );
        return (
          <Animated.View
            key={k}
            testID={`${testID ?? 'sortable'}-item-${i}`}
            {...{ dataSet: { dragging: isActive ? 'true' : 'false' } }}
            onLayout={(e) => heights.current.set(k, e.nativeEvent.layout.height)}
            style={[
              { transform: [{ translateY: offset(k) }] },
              isActive && { zIndex: 10, elevation: 6, ...shadow, transform: [{ translateY: offset(k) }, { scale: 1.02 }] },
            ]}
          >
            {renderItem(i, handle)}
          </Animated.View>
        );
      })}
    </View>
  );
}
