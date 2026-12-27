import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon, type IconName } from './Icon';
import { Photo } from './Photo';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { DogFace, CatFace, pickDogArt } from './dogArt';

/** What the store is narrowed down to. Everything that is set must be true of a product. */
export interface StoreFilters {
  pet?: 'dog' | 'cat';
  size?: string;
  categoryId?: string;
  combo?: boolean;
  best?: boolean;
}

/** The choices the server offers (GET /store/filters) plus the store's categories. */
export interface StoreFilterOptions {
  pets: { key: 'dog' | 'cat'; label: string; count: number }[];
  sizes: { key: string; label: string; count: number }[];
  combos: { count: number; imageUrl: string | null };
  categories: { id: string; name: string }[];
}

/** Before the server answers, or when it is too old to know the filters: pets only. */
export const NO_STORE_FILTERS: Omit<StoreFilterOptions, 'categories'> = {
  pets: [{ key: 'dog', label: 'Dogs', count: 0 }, { key: 'cat', label: 'Cats', count: 0 }],
  sizes: [],
  combos: { count: 0, imageUrl: null },
};

export const storeFilterCount = (f: StoreFilters) => [f.pet, f.size, f.categoryId, f.combo, f.best].filter(Boolean).length;

/** The filters as the server's query (GET /store/products). */
export const storeFilterQuery = (f: StoreFilters) => ({
  tag: f.pet,
  size: f.size,
  categoryId: f.categoryId,
  combo: f.combo ? (1 as const) : undefined,
  best: f.best ? (1 as const) : undefined,
});

/** What to call the filtered list: "Medium", "Dogs", "Harnesses"; "Filtered products" when several are on. */
export function storeFilterTitle(f: StoreFilters, options: StoreFilterOptions) {
  if (storeFilterCount(f) !== 1) return 'Filtered products';
  if (f.pet) return options.pets.find((p) => p.key === f.pet)?.label ?? 'Products';
  if (f.size) return `Size ${options.sizes.find((s) => s.key === f.size)?.label ?? ''}`.trim();
  if (f.categoryId) return options.categories.find((c) => c.id === f.categoryId)?.name ?? 'Products';
  return f.combo ? 'Combos' : 'Bestsellers';
}

const DOG_ART = pickDogArt('Simba');
const CAT_ART = pickDogArt('Mochi');
const SIZE_ORDER = ['xs', 's', 'm', 'l', 'xl', 'xxl'];

/** Round pictures at the top of the store: Dogs, Cats, Combos, Bestsellers. */
export const PetTypeRow = React.memo(function PetTypeRow({ options, bestImageUrl, onPick }: {
  options: StoreFilterOptions;
  /** A bestseller's photo; null leaves the Bestsellers circle out. */
  bestImageUrl: string | null;
  onPick: (f: StoreFilters) => void;
}) {
  return (
    <View style={styles.petRow}>
      {options.pets.map((p) => (
        <Circle key={p.key} label={p.label} onPress={() => onPick({ pet: p.key })}>
          {p.key === 'dog' ? <DogFace art={DOG_ART} gradId="store-dog" /> : <CatFace art={CAT_ART} gradId="store-cat" />}
        </Circle>
      ))}
      {options.combos.count > 0 && <Circle label="Combos" onPress={() => onPick({ combo: true })}><CirclePhoto uri={options.combos.imageUrl} icon="gift" /></Circle>}
      {bestImageUrl !== null && <Circle label="Bestsellers" onPress={() => onPick({ best: true })}><CirclePhoto uri={bestImageUrl} icon="star" /></Circle>}
    </View>
  );
});

const CirclePhoto = ({ uri, icon }: { uri: string | null; icon: IconName }) => (
  <Photo uri={uri} style={styles.circlePhoto} fallback={<Icon name={icon} size={28} color={colors.brandBrown} />} />
);

function Circle({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <TouchableOpacity style={styles.circleItem} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Show ${label}`}>
      <View style={styles.circle}>{children}</View>
      <Text style={styles.circleText} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

/** "Shop by size": one card per size, the paw growing with it. */
export const SizeRow = React.memo(function SizeRow({ sizes, onPick }: { sizes: StoreFilterOptions['sizes']; onPick: (f: StoreFilters) => void }) {
  if (!sizes.length) return null;
  return (
    <View>
      <Text style={styles.heading}>Shop by size</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sizeRow}>
        {sizes.map((s) => (
          <TouchableOpacity key={s.key} style={styles.sizeCard} onPress={() => onPick({ size: s.key })} accessibilityRole="button" accessibilityLabel={`Show size ${s.label}, ${s.count} products`}>
            <View style={styles.sizePaw}><Icon name="paw" size={20 + Math.max(0, SIZE_ORDER.indexOf(s.key)) * 6} color={colors.marigoldDark} /></View>
            <Text style={styles.sizeName} numberOfLines={1}>{s.label}</Text>
            <Text style={styles.sizeCount}>{s.count} {s.count === 1 ? 'product' : 'products'}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
});

/** The chips above a filtered list: each turns a filter on or off; Size and Category open the filter sheet. */
export function FilterChips({ filters, options, onChange, onOpen }: {
  filters: StoreFilters;
  options: StoreFilterOptions;
  onChange: (f: StoreFilters) => void;
  onOpen: () => void;
}) {
  const size = options.sizes.find((s) => s.key === filters.size);
  const category = options.categories.find((c) => c.id === filters.categoryId);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipLine} keyboardShouldPersistTaps="handled">
      {options.pets.map((p) => (
        <Chip key={p.key} label={p.label} on={filters.pet === p.key} onPress={() => onChange({ ...filters, pet: filters.pet === p.key ? undefined : p.key })} />
      ))}
      {options.sizes.length > 0 && (
        <Chip label={size?.label ?? 'Size'} on={!!size} more={!size} onPress={() => (size ? onChange({ ...filters, size: undefined }) : onOpen())} />
      )}
      <Chip label={category?.name ?? 'Category'} on={!!category} more={!category} onPress={() => (category ? onChange({ ...filters, categoryId: undefined }) : onOpen())} />
      {options.combos.count > 0 && <Chip label="Combos" on={!!filters.combo} onPress={() => onChange({ ...filters, combo: filters.combo ? undefined : true })} />}
      <Chip label="Bestsellers" on={!!filters.best} onPress={() => onChange({ ...filters, best: filters.best ? undefined : true })} />
    </ScrollView>
  );
}

function Chip({ label, on, more, onPress }: { label: string; on: boolean; more?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.chip, on && styles.chipOn]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? `${label}, on. Tap to remove` : label}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
      {on && <Icon name="close" size={11} color={colors.white} />}
      {more && <Icon name="chevD" size={13} color={colors.textSecondary} />}
    </TouchableOpacity>
  );
}

/** All the filters together. Nothing changes in the store until "Show … products" is pressed. */
export function StoreFilterSheet({ visible, filters, options, countOf, onApply, onClose }: {
  visible: boolean;
  filters: StoreFilters;
  options: StoreFilterOptions;
  /** How many products these filters would show. */
  countOf: (f: StoreFilters) => Promise<number>;
  onApply: (f: StoreFilters) => void;
  onClose: () => void;
}) {
  const { height } = useWindowDimensions();
  const [draft, setDraft] = useState<StoreFilters>(filters);
  const [count, setCount] = useState<number | null>(null);
  const asked = useRef(0);

  // Set while drawing, so the sheet never opens on the choices of last time.
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    if (visible) { setDraft(filters); setCount(null); }
  }
  useEffect(() => {
    if (!visible) return;
    // Only the newest question may answer: taps come faster than replies.
    const mine = ++asked.current;
    // The last number stays for the short moment most answers take, so the button does not flicker on each tap. "No
    // products match" goes at once: it locks the button.
    setCount((n) => n || null);
    const slow = setTimeout(() => setCount(null), 450);
    countOf(draft).then((n) => { if (mine === asked.current) { clearTimeout(slow); setCount(n); } }).catch(() => {});
    return () => clearTimeout(slow);
  }, [visible, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (part: StoreFilters) => setDraft((d) => ({ ...d, ...part }));
  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="auto">
      <View style={styles.sheetHead}>
        <Text style={styles.sheetTitle} accessibilityRole="header">Filters</Text>
        {storeFilterCount(draft) > 0 && (
          <TouchableOpacity onPress={() => setDraft({})} hitSlop={12} accessibilityRole="button"><Text style={styles.clearAll}>Clear all</Text></TouchableOpacity>
        )}
      </View>
      <ScrollView style={{ maxHeight: height * 0.58 }} contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
        <Group title="Pet">
          {options.pets.map((p) => <Choice key={p.key} label={p.label} on={draft.pet === p.key} onPress={() => pick({ pet: draft.pet === p.key ? undefined : p.key })} />)}
        </Group>
        {options.sizes.length > 0 && (
          <Group title="Size">
            {options.sizes.map((s) => <Choice key={s.key} label={s.label} on={draft.size === s.key} onPress={() => pick({ size: draft.size === s.key ? undefined : s.key })} />)}
          </Group>
        )}
        {options.categories.length > 0 && (
          <Group title="Product category">
            {options.categories.map((c) => <Choice key={c.id} label={c.name} on={draft.categoryId === c.id} onPress={() => pick({ categoryId: draft.categoryId === c.id ? undefined : c.id })} />)}
          </Group>
        )}
        <Group title="Show only">
          {options.combos.count > 0 && <Choice label="Combos" on={!!draft.combo} onPress={() => pick({ combo: draft.combo ? undefined : true })} />}
          <Choice label="Bestsellers" on={!!draft.best} onPress={() => pick({ best: draft.best ? undefined : true })} />
        </Group>
      </ScrollView>
      <View style={styles.sheetFoot}>
        <Button onPress={() => onApply(draft)} disabled={count === 0} fullWidth>
          {count === null ? 'Show products' : count === 0 ? 'No products match' : `Show ${count} ${count === 1 ? 'product' : 'products'}`}
        </Button>
      </View>
    </BottomSheet>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.choices}>{children}</View>
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.choice, on && styles.choiceOn]} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  petRow: { flexDirection: 'row', paddingHorizontal: spacing[5] - 4, paddingTop: spacing[2] },
  circleItem: { flex: 1, alignItems: 'center' },
  circle: { width: 68, height: 68, borderRadius: 34, overflow: 'hidden', backgroundColor: colors.white, borderWidth: 2, borderColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  circlePhoto: { width: '100%', height: '100%' },
  circleText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, marginTop: 7 },
  heading: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary, paddingHorizontal: spacing[5], marginTop: 26, marginBottom: 12 },
  sizeRow: { gap: 10, paddingHorizontal: spacing[5] },
  sizeCard: { width: 104, borderRadius: 20, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, paddingVertical: 12, alignItems: 'center' },
  sizePaw: { width: 64, height: 60, borderRadius: 16, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center' },
  sizeName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary, marginTop: 9 },
  sizeCount: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
  chipLine: { gap: 8, paddingHorizontal: spacing[5], paddingBottom: spacing[4] },
  chip: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: radii.full, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.white },
  chipOn: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  chipText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  chipTextOn: { color: colors.white },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingBottom: spacing[2] },
  sheetTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  clearAll: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.marigoldDark },
  sheetBody: { paddingHorizontal: spacing[5], paddingBottom: spacing[3] },
  sheetFoot: { paddingHorizontal: spacing[5], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight },
  group: { marginTop: spacing[4] },
  groupTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary, marginBottom: 10 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radii.full, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  choiceOn: { borderColor: colors.brandBrown, backgroundColor: colors.brandBrown },
  choiceText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  choiceTextOn: { color: colors.white },
});
