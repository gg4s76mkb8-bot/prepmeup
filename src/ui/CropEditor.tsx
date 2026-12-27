import React, { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Text, View } from 'react-native';
import { Pt, Quad, fullQuad } from '../domain/docDetect';
import { Button, Row } from './components';
import { C, F, R, S } from './theme';

const HANDLE = 30;
const LABELS = ['oben links', 'oben rechts', 'unten rechts', 'unten links'];

/**
 * „Bildausschnitt anpassen“ – vier Ecken ziehen wie beim Dokumentenscan. Die Ecken dürfen schräg liegen,
 * der Ausschnitt wird danach perspektivisch entzerrt. Tastatur/Screenreader: Ecken mit den Pfeil-Buttons verschieben.
 */
export function CropEditor({
  uri,
  width,
  height,
  initial,
  onApply,
  onCancel,
  testID = 'crop',
}: {
  uri: string;
  width: number;
  height: number;
  initial?: Quad;
  onApply: (q: Quad) => void;
  onCancel: () => void;
  testID?: string;
}) {
  const [box, setBox] = useState(0);
  const [quad, setQuad] = useState<Quad>(initial ?? fullQuad(width, height, 0.04));
  const quadRef = useRef(quad);
  quadRef.current = quad;
  // Anzeige: Bild passt in die verfügbare Breite, höchstens 420 px hoch
  const scale = box && width && height ? Math.min(box / width, 420 / height) : 0;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const move = (i: number, p: Pt) =>
    setQuad((q) => q.map((c, j) => (j === i ? { x: Math.max(0, Math.min(width, p.x)), y: Math.max(0, Math.min(height, p.y)) } : c)) as Quad);

  const responders = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        let start: Pt = { x: 0, y: 0 };
        return PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onMoveShouldSetPanResponder: () => true,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: () => (start = quadRef.current[i]),
          onPanResponderMove: (_e, g) => scaleRef.current && move(i, { x: start.x + g.dx / scaleRef.current, y: start.y + g.dy / scaleRef.current }),
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, height],
  );

  const W = width * scale;
  const H = height * scale;
  const pts = quad.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  const step = Math.max(width, height) * 0.02;

  return (
    <View testID={testID} style={{ gap: S.sm }} onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      <Text style={[F.small, { color: C.navy }]}>Ecken auf den Rand des Rezepts ziehen.</Text>
      {scale > 0 && (
        <View style={{ width: W, height: H, alignSelf: 'center', borderRadius: R.sm, overflow: 'visible' }}>
          <Image source={{ uri }} style={{ width: W, height: H, borderRadius: R.sm }} accessibilityIgnoresInvertColors />
          {pts.map((a, i) => {
            const b = pts[(i + 1) % 4];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            return (
              <View
                key={`l${i}`}
                pointerEvents="none"
                style={{ position: 'absolute', left: (a.x + b.x) / 2 - len / 2, top: (a.y + b.y) / 2 - 1.5, width: len, height: 3, backgroundColor: C.pink, transform: [{ rotate: `${ang}rad` }] }}
              />
            );
          })}
          {pts.map((p, i) => (
            <View
              key={`h${i}`}
              testID={`${testID}-corner-${i}`}
              accessibilityLabel={`Ecke ${LABELS[i]}`}
              {...responders[i].panHandlers}
              style={{
                position: 'absolute',
                left: p.x - HANDLE / 2,
                top: p.y - HANDLE / 2,
                width: HANDLE,
                height: HANDLE,
                borderRadius: HANDLE / 2,
                backgroundColor: 'rgba(255,255,255,0.85)',
                borderWidth: 3,
                borderColor: C.pink,
                cursor: 'grab',
              } as object}
            />
          ))}
        </View>
      )}
      <Row gap={8} style={{ justifyContent: 'center' }}>
        <Button testID={`${testID}-full`} small kind="soft" icon="scan-outline" label="Ganzes Bild" onPress={() => setQuad(fullQuad(width, height))} />
        <Button testID={`${testID}-shrink`} small kind="soft" icon="contract-outline" label="Enger" a11y="Ausschnitt verkleinern" onPress={() => setQuad((q) => shrink(q, step, width, height))} />
      </Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}>
          <Button testID={`${testID}-apply`} icon="sparkles-outline" label="Rezept auslesen" onPress={() => onApply(quad)} />
        </View>
        <Button testID={`${testID}-cancel`} kind="ghost" label="Abbrechen" onPress={onCancel} />
      </Row>
    </View>
  );
}

function shrink(q: Quad, d: number, w: number, h: number): Quad {
  const cx = q.reduce((s, p) => s + p.x, 0) / 4;
  const cy = q.reduce((s, p) => s + p.y, 0) / 4;
  return q.map((p) => {
    const dx = cx - p.x;
    const dy = cy - p.y;
    const l = Math.hypot(dx, dy) || 1;
    return { x: Math.max(0, Math.min(w, p.x + (dx / l) * d)), y: Math.max(0, Math.min(h, p.y + (dy / l) * d)) };
  }) as Quad;
}
