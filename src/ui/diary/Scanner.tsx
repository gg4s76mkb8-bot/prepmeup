/**
 * Kamera-Barcodescanner (EAN/UPC). Die Kamera startet erst nach Antippen; ohne Kamera
 * oder ohne Freigabe bleiben manuelle Barcode-Eingabe und Produktsuche verfügbar.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Button, Notice } from '../components';
import { C, F, R, S } from '../theme';

const webCameraAvailable = () => Platform.OS !== 'web' || (typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia);

export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const [perm, request] = useCameraPermissions();
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const done = useRef(false);

  if (!webCameraAvailable()) {
    return <Notice testID="scan-no-camera" icon="camera-outline" text="Auf diesem Gerät ist keine Kamera verfügbar. Gib den Barcode unten ein oder suche das Produkt." />;
  }

  const start = async () => {
    setError('');
    const r = perm?.granted ? perm : await request().catch(() => undefined);
    if (r?.granted) setActive(true);
    else setError(r && !r.canAskAgain ? 'Kein Kamerazugriff. Du kannst ihn in den Einstellungen erlauben – oder den Barcode unten eingeben.' : 'Kein Kamerazugriff. Gib den Barcode unten ein oder suche das Produkt.');
  };

  if (!active) {
    return (
      <View style={{ gap: S.sm }}>
        <View style={{ height: 150, borderRadius: R.lg, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', gap: S.sm }}>
          <Ionicons name="barcode-outline" size={56} color={C.white} />
          <Text style={[F.small, { color: '#D5DEE8' }]}>Barcode vor die Kamera halten</Text>
        </View>
        <Button testID="scan-camera-start" label="Kamera starten" icon="camera-outline" onPress={start} />
        {error ? <Notice testID="scan-denied" tone="warn" text={error} /> : null}
      </View>
    );
  }

  return (
    <View style={{ height: 260, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.navy }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onMountError={() => {
          setActive(false);
          setError('Die Kamera konnte nicht gestartet werden. Gib den Barcode unten ein.');
        }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !data) return;
          done.current = true;
          setActive(false);
          onCode(data);
          setTimeout(() => (done.current = false), 1500);
        }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', left: '12%', right: '12%', top: '38%', height: '24%', borderWidth: 3, borderColor: C.pink, borderRadius: 12 }} />
    </View>
  );
}
