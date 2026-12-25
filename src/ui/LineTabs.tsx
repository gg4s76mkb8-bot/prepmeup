import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { C, FONT, S } from './theme';

/** Schlichte Tabs: dunkelblaue Schrift, Akzentlinie unter dem aktiven Tab */
export function LineTabs<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string; testID?: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: S.md }} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} testID={o.testID} accessibilityRole="tab" aria-selected={on} onPress={() => onChange(o.value)} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 6 }}>
            <Text style={{ fontFamily: on ? FONT[700] : FONT[500], fontSize: 17, color: C.navy }}>{o.label}</Text>
            <View style={{ alignSelf: 'stretch', height: 3, borderRadius: 2, backgroundColor: on ? C.pink : C.line }} />
          </Pressable>
        );
      })}
    </View>
  );
}

