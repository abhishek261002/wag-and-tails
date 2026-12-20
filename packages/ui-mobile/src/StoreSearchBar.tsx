import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Animated, Keyboard, Platform } from 'react-native';
import { colors, spacing } from '@wag/design-tokens';
import { Icon } from './Icon';

const HINT_MS = 2600;

export interface StoreSearchBarProps {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  /** Things worth searching for; shown one after another while the box is empty. */
  hints: string[];
  /** How many filters are on: the number on the filter button. */
  filterCount: number;
  onFilter: () => void;
}

/** The store's search: changing hints while it is empty, a clear button while it is not, and the filters beside it. */
export function StoreSearchBar({ value, onChange, onSubmit, hints, filterCount, onFilter }: StoreSearchBarProps) {
  const [focused, setFocused] = useState(false);
  const [hint, setHint] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const empty = value.length === 0;

  useEffect(() => {
    if (!empty || hints.length < 2) return;
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => {
        if (!finished) return;
        setHint((i) => (i + 1) % hints.length);
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, HINT_MS);
    return () => { clearInterval(t); fade.stopAnimation(); fade.setValue(1); };
  }, [empty, hints.length, fade]);

  return (
    <View style={styles.line}>
      <View style={[styles.box, focused && styles.boxOn]}>
        <Icon name="search" size={20} color={focused ? colors.marigoldDark : colors.brandBrown} />
        <View style={styles.field}>
          {empty && (
            <View style={styles.hint} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={styles.hintText}>Search </Text>
              <Animated.Text style={[styles.hintText, styles.hintWord, { opacity: fade }]} numberOfLines={1}>{hints[hint] ?? 'products'}</Animated.Text>
            </View>
          )}
          <TextInput
            style={[styles.input, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]}
            value={value}
            onChangeText={onChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            returnKeyType="search"
            onSubmitEditing={() => { onSubmit(); Keyboard.dismiss(); }}
            autoCorrect={false}
            accessibilityLabel="Search products"
          />
        </View>
        {!empty && (
          <TouchableOpacity style={styles.clear} onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="close" size={13} color={colors.brandBrown} />
          </TouchableOpacity>
        )}
      </View>
      <TouchableOpacity
        style={[styles.filter, filterCount > 0 && styles.filterOn]}
        onPress={() => { Keyboard.dismiss(); onFilter(); }}
        accessibilityRole="button"
        accessibilityLabel={filterCount ? `Filters, ${filterCount} on` : 'Filters'}
      >
        <Icon name="filter" size={21} color={filterCount > 0 ? colors.white : colors.brandBrown} />
        {filterCount > 0 && <View style={styles.count}><Text style={styles.countText}>{filterCount}</Text></View>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: spacing[5], marginBottom: spacing[3] },
  box: {
    flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderRadius: 26,
    backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.biscuitLight,
    elevation: 2, shadowColor: '#4A1E0B', shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
  },
  boxOn: { borderColor: colors.marigold },
  field: { flex: 1, height: '100%', justifyContent: 'center' },
  hint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center' },
  hintText: { fontFamily: 'Inter', fontSize: 15, color: colors.textMuted },
  hintWord: { flexShrink: 1, fontWeight: '700', color: colors.textSecondary },
  input: { height: '100%', padding: 0, fontFamily: 'Inter', fontSize: 15, color: colors.textPrimary },
  clear: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  filter: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  filterOn: { backgroundColor: colors.brandBrown },
  count: { position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.marigoldDark, borderWidth: 2, borderColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: 'Inter', fontSize: 10, fontWeight: '800', color: colors.white },
});
