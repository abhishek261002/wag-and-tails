import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '@wag/design-tokens';
import { Button } from './Button';
import { Icon } from './Icon';
import { Skeleton } from './motion';
import { BackArrow } from '@wag/ui-mobile';

/**
 * What a list shows before it has anything to list. "Nothing here" is only true once the server has answered: until
 * then this says it is loading, or that it could not load and offers to try again.
 */
export function ListState({ loading, failed, onRetry, what, children }: {
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** What is being loaded, as in "Could not load your orders". */
  what: string;
  /** The empty state, shown only when loading finished and there really is nothing. */
  children?: React.ReactNode;
}) {
  if (failed) {
    return (
      <View style={styles.box}>
        <Icon name="alert" size={36} color={colors.textDisabled} />
        <Text style={styles.text} accessibilityLiveRegion="polite">Could not load {what}. Check your connection.</Text>
        <Button variant="outline" size="sm" onPress={onRetry} style={styles.button}>Try again</Button>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.bones}><Skeleton kind="rows" what={what} /></View>
    );
  }
  return <>{children}</>;
}

/** A whole page that is still loading, or failed to: it always has a way back, so nobody is stuck on it. */
export function PageState({ failed, onRetry, onBack, what }: { failed: boolean; onRetry: () => void; onBack: () => void; what: string }) {
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} hitSlop={{ top: 10, bottom: 10, left: 10, right: 20 }} accessibilityRole="button" accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
      </View>
      <View style={{ paddingHorizontal: spacing[5] }}><ListState loading failed={failed} onRetry={onRetry} what={what} /></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  topBar: { paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  bones: { alignSelf: 'stretch', paddingTop: spacing[2] },
  box: { alignItems: 'center', paddingTop: spacing[16], paddingHorizontal: spacing[5], gap: spacing[3] },
  text: { fontFamily: 'Inter', fontSize: 15, color: colors.textMuted, textAlign: 'center' },
  button: { minWidth: 140 },
});
