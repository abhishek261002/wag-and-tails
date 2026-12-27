import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import { colors } from '@wag/design-tokens';
import { connectivity } from '@wag/api-client';

const FADE_MS = 180;
const seen = new Set<string>();

export interface PhotoProps {
  uri: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  fit?: ImageContentFit;
  /** Shown when there is no picture or it cannot be loaded. */
  fallback?: React.ReactNode;
  /** The colour that holds the picture's place while it arrives. */
  tint?: string;
  /** For pictures inside a recycled list row: pass the item's id so a row never flashes its previous picture. */
  recyclingKey?: string;
  /** 'high' for the one main picture of a screen. */
  priority?: 'low' | 'normal' | 'high';
  accessibilityLabel?: string;
}

/**
 * A picture from the internet or the phone. It keeps its space from the start, fades in when it is ready, and is
 * remembered on the phone, so the next visit shows it at once. Use this instead of React Native's Image.
 */
export function Photo({ uri, style, fit = 'cover', fallback, tint = colors.biscuitLighter, recyclingKey, priority, accessibilityLabel }: PhotoProps) {
  const [failedUri, setFailedUri] = React.useState<string | null>(null);
  const [shownUri, setShownUri] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // A picture that failed on a weak connection gets another chance when the connection is back.
  React.useEffect(() => {
    if (!failedUri) return;
    return connectivity.subscribe(() => { if (!connectivity.isOffline()) setFailedUri(null); });
  }, [failedUri]);
  if (!uri || failedUri === uri) {
    return <View style={[style as StyleProp<ViewStyle>, styles.center]}>{fallback}</View>;
  }
  return (
    <Image
      source={{ uri }}
      style={[shownUri !== uri && { backgroundColor: tint }, style]}
      contentFit={fit}
      // Already shown once since the app opened: it is in memory, so it is simply there.
      transition={seen.has(uri) ? 0 : FADE_MS}
      cachePolicy="memory-disk"
      recyclingKey={recyclingKey}
      priority={priority}
      onDisplay={() => {
        // The colour behind it stays until the fade is over; taken away earlier, the picture would blink.
        if (seen.has(uri)) { setShownUri(uri); return; }
        seen.add(uri);
        timer.current = setTimeout(() => setShownUri(uri), FADE_MS + 40);
      }}
      onError={() => setFailedUri(uri)}
      accessibilityLabel={accessibilityLabel}
      accessible={!!accessibilityLabel}
    />
  );
}

/** Fetches pictures ahead of time (the first ones a screen is about to show). Never throws. */
export function preloadPhotos(uris: (string | null | undefined)[]) {
  const list = uris.filter((u): u is string => !!u);
  if (list.length) Image.prefetch(list, 'memory-disk').catch(() => {});
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
