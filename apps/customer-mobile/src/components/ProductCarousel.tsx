import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Bone, Bones, Icon, inr, Loaded, Photo, Press } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../lib/api';
import { useCached, warmCached } from '../lib/cached';
import { useBackOnline } from '../hooks/useBackOnline';
import { TextBone } from './TextBone';

const COUNT = 7;

/** The store's own first page, so the Store tab and this strip share one answer. */
const getFront = () => wagApi.store.listProducts({ page: 1, pageSize: 20 });
/** Asks again, for pull-to-refresh on the home page. */
export const refreshHomeProducts = () => warmCached('store:front', getFront, true);

/** A short strip of store products on the home page, with "See all" going to the Store tab. Hidden if the store is empty. */
export const ProductCarousel = React.memo(function ProductCarousel() {
  const { data, refresh } = useCached('store:front', getFront, { persist: true });
  useBackOnline(refresh);
  const products = useMemo(() => (data?.data ?? []).filter((p) => p.isActive !== false).slice(0, COUNT), [data]);

  return (
    <Loaded ready={data !== undefined} placeholder={<StripBones />}>
      {products.length > 0 && (<>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Shop for your pet</Text>
          <Text style={styles.sub}>Food, treats and grooming care</Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/(tabs)/store' as any)} accessibilityRole="button" accessibilityLabel="See all products">
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {products.map((p) => {
          const img = resolveMediaUrl(p.imageUrls?.[0]);
          const off = Number(p.mrp) > Number(p.retailPrice) ? Math.round((1 - Number(p.retailPrice) / Number(p.mrp)) * 100) : 0;
          return (
            <Press
              key={p.id}
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => router.push({ pathname: '/store/[id]', params: { id: p.id } } as any)}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${inr(Number(p.retailPrice))}`}
            >
              <View style={styles.imgBox}>
                <Photo uri={img} style={styles.img} fallback={<Icon name="bag" size={26} color={colors.textDisabled} />} />
                {off > 0 && <View style={styles.off}><Text style={styles.offText}>{off}% off</Text></View>}
              </View>
              <Text style={styles.name} numberOfLines={2}>{p.name}</Text>
              <Text style={styles.price}>{inr(Number(p.retailPrice))}</Text>
            </Press>
          );
        })}
        <TouchableOpacity style={[styles.card, styles.more]} onPress={() => router.push('/(tabs)/store' as any)} accessibilityRole="button" accessibilityLabel="See all products">
          <View style={styles.moreIcon}><Icon name="chev" size={18} color={colors.brandBrown} /></View>
          <Text style={styles.moreText}>See all</Text>
        </TouchableOpacity>
      </ScrollView>
      </>)}
    </Loaded>
  );
});

function StripBones() {
  return (
    <Bones what="products">
      <View style={styles.head}>
        <View style={{ flex: 1 }}><TextBone style={styles.title} w={150} /><TextBone style={styles.sub} w={190} /></View>
      </View>
      <View style={[styles.row, styles.bones]}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.card}>
            <Bone w="100%" h={76} r={radii.md} />
            <TextBone style={styles.name} w="85%" />
            <TextBone style={styles.price} w="50%" />
          </View>
        ))}
      </View>
    </Bones>
  );
}

const CARD_W = 112;
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing[5], marginBottom: spacing[3] },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.25 },
  sub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  seeAll: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.marigoldDark },
  row: { gap: spacing[3], paddingRight: spacing[2] },
  bones: { flexDirection: 'row', overflow: 'hidden' },
  card: { width: CARD_W, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.lg, padding: spacing[2] },
  imgBox: { height: 76, borderRadius: radii.md, backgroundColor: colors.biscuitLighter, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  off: { position: 'absolute', top: 4, left: 4, backgroundColor: colors.success, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  offText: { fontFamily: 'Inter', fontSize: 9.5, fontWeight: '800', color: colors.white },
  name: { fontFamily: 'Inter', fontSize: 11.5, fontWeight: '600', color: colors.textPrimary, marginTop: 6, minHeight: 30, lineHeight: 15 },
  price: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', color: colors.brandBrown, marginTop: 2 },
  more: { alignItems: 'center', justifyContent: 'center', gap: spacing[2], width: 84, backgroundColor: colors.biscuitLighter },
  moreIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '800', color: colors.brandBrown },
});
