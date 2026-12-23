import React, { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleProp, View } from 'react-native';
import { usePhoto } from '../media/photos';

/**
 * Rezeptfoto aus dem Medienspeicher (`media:<id>`) oder einer dauerhaften https-Adresse.
 * Ist das Foto (noch) nicht verfügbar oder nicht ladbar, erscheint der Ersatz (gezeichneter Teller).
 */
export function RecipePhoto({ uri, style, fallback, label, testID, cover = true, overlay }: { uri?: string; style: StyleProp<ImageStyle>; fallback: React.ReactNode; label?: string; testID?: string; cover?: boolean; /** nur über einem echten Foto (z. B. Quelle) */ overlay?: React.ReactNode }) {
  const shown = usePhoto(uri);
  const [failed, setFailed] = useState<string | undefined>();
  useEffect(() => setFailed(undefined), [shown]);
  if (!shown || failed === shown) return <>{fallback}</>;
  const img = (
    <Image
      testID={testID}
      source={{ uri: shown }}
      style={style}
      resizeMode={cover ? 'cover' : 'contain'}
      onError={() => setFailed(shown)}
      accessibilityIgnoresInvertColors
      accessibilityLabel={label}
      {...{ dataSet: { photo: uri?.startsWith('media:') ? 'media' : 'url' } }}
    />
  );
  return overlay ? (
    <View>
      {img}
      {overlay}
    </View>
  ) : (
    img
  );
}

/**
 * Hauptbild eines Rezepts: das Titelbild; lässt es sich nicht laden, das nächste vorhandene Foto.
 * Der Ersatz (Platzhalter) erscheint nur, wenn kein Foto vorhanden oder keines ladbar ist.
 */
export function PhotoChain({ uris, fallback, ...rest }: { uris: string[]; style: StyleProp<ImageStyle>; fallback: React.ReactNode; label?: string; testID?: string; cover?: boolean; overlay?: React.ReactNode }) {
  if (!uris.length) return <>{fallback}</>;
  const [first, ...more] = uris;
  return <RecipePhoto uri={first} {...rest} fallback={more.length ? <PhotoChain uris={more} fallback={fallback} {...rest} /> : fallback} />;
}
