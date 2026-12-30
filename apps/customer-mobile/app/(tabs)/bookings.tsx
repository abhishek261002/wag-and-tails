import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { missedTime, MISSED_LABEL } from '../../src/lib/missed';
import { SafeAreaView } from '../../src/components/Screen';
import { format, isToday, isTomorrow } from 'date-fns';
import { PetAvatar, Icon, inr, Loaded, LiveDot, Press, Skeleton } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { onAppReturn, peekCached, putCached, useCached, warmCached } from '../../src/lib/cached';

type Scope = 'upcoming' | 'past';
type TypeFilter = 'all' | 'grooming' | 'walking';
/** How far to look: 0 = no limit. Upcoming reads "Next 7 days", Past reads "Last 7 days". */
type Days = 0 | 7 | 30 | 60 | 90;
const DAY_CHOICES: Days[] = [7, 30, 60, 90];

const PAGE_SIZE = 15;
const POLL_MS = 15_000;

interface Pill { label: string; tone: 'orange' | 'tan' | 'green' | 'grey' | 'red'; dot?: boolean }

const STATUS_PILL: Record<string, Pill> = {
  confirmed: { label: 'Confirmed', tone: 'tan' },
  needs_partner: { label: 'Finding partner', tone: 'tan' },
  searching_partner: { label: 'Finding partner', tone: 'tan' },
  assigned: { label: 'Partner assigned', tone: 'tan' },
  accepted: { label: 'Partner assigned', tone: 'tan' },
  partner_on_the_way: { label: 'On the way', tone: 'orange', dot: true },
  arrived: { label: 'Arrived', tone: 'green', dot: true },
  in_progress: { label: 'In progress', tone: 'green', dot: true },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
  refunded: { label: 'Refunded', tone: 'grey' },
  expired: { label: 'Expired', tone: 'red' },
};

const TRACKABLE = new Set(['partner_on_the_way', 'arrived', 'in_progress']);
const RESCHEDULABLE = new Set(['confirmed', 'needs_partner', 'assigned']);

function when(b: any): string {
  const d = new Date(b.scheduledAt ?? b.createdAt);
  if (isToday(d)) return `Today, ${format(d, 'h:mm a')}`;
  if (isTomorrow(d)) return `Tomorrow, ${format(d, 'h:mm a')}`;
  return format(d, 'EEE, d MMM · h:mm a');
}

function partnerLine(b: any): string {
  const p = b.partner?.user?.profile;
  const name = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || b.deskGroomer;
  const code = `#${String(b.id).slice(-8).toUpperCase()}`;
  return name ? `${name} · ${code}` : code;
}

const NONE: any[] = [];

/** Bookings, per the prototype: two big tabs (Upcoming / Past), a card per booking with the actions that matter. */
export default function BookingsScreen() {
  const [scope, setScope] = useState<Scope>('upcoming');
  const [type, setType] = useState<TypeFilter>('all');
  const [days, setDays] = useState<Days>(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rowBottom, setRowBottom] = useState(0);
  // Each tab and filter remembers its own list, so switching back to one shows it straight away.
  const key = `bookings:${scope}|${type}|${days}`;
  const [shown, setShown] = useState<{ key: string; items: any[]; total: number } | null>(null);
  const now = shown?.key === key ? shown : peekCached<{ key: string; items: any[]; total: number }>(key) ?? null;
  const items: any[] = now?.items ?? NONE;
  const total = now?.total ?? 0;
  const loading = !now;
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const pets = useCached<any[]>('pets', () => wagApi.pets.list(), { persist: true });
  const petPhotos = useMemo<Record<string, string | null>>(() => Object.fromEntries((pets.data ?? []).map((p) => [p.id, p.avatarUrl])), [pets.data]);
  const request = useRef(0);
  // How many pages are on screen, and for which tab and filter.
  const pages = useRef(1);
  const shownFor = useRef('');

  // Everything on screen, from the top (also used by pull-to-refresh and the poll), so refreshing never throws away
  // older bookings that were scrolled to. A response for an older tab/filter is discarded.
  const refresh = useCallback(async () => {
    const mine = ++request.current;
    if (shownFor.current !== key) {
      shownFor.current = key;
      pages.current = 1;
    }
    setFailed(false);
    try {
      const count = pages.current;
      const results = await Promise.all(Array.from({ length: count }, (_, i) =>
        wagApi.bookings.list({ scope, type: type === 'all' ? undefined : type, days: days || undefined, page: i + 1, pageSize: PAGE_SIZE })));
      // Superseded, or another page was added while this was on its way: the next refresh covers it.
      if (mine !== request.current || pages.current !== count) return;
      const seen = new Set<string>();
      const next = { key, items: results.flatMap((r) => r.data as any[]).filter((b) => !seen.has(b.id) && !!seen.add(b.id)), total: results[results.length - 1]!.total };
      putCached(key, next);
      // Nothing new: the same objects stay, and no card is drawn again.
      setShown((cur) => (cur?.key === key && JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
      // The ones most likely to be opened, so their pages open complete.
      if (scope === 'upcoming') next.items.slice(0, 2).forEach((b) => { if (!peekCached(`booking:${b.id}`)) warmCached(`booking:${b.id}`, () => wagApi.bookings.get(b.id)); });
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, [key, scope, type, days]);

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || items.length >= total) return;
    const mine = request.current;
    const next = pages.current + 1;
    setLoadingMore(true);
    try {
      const res = await wagApi.bookings.list({ scope, type: type === 'all' ? undefined : type, days: days || undefined, page: next, pageSize: PAGE_SIZE });
      if (mine !== request.current) return;
      const seen = new Set(items.map((b) => b.id));
      pages.current = next;
      setShown({ key, items: [...items, ...(res.data as any[]).filter((b) => !seen.has(b.id))], total: res.total });
    } catch { /* the next scroll retries */ }
    finally { setLoadingMore(false); }
  }, [loadingMore, loading, items, total, key, scope, type, days]);

  // Reload on focus and every 15 s while visible, so a partner accepting or setting off shows without a refresh.
  useFocusEffect(useCallback(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    const stop = onAppReturn(refresh);
    return () => { clearInterval(t); stop(); };
  }, [refresh]));

  const onRefresh = async () => { setRefreshing(true); await refresh(); setRefreshing(false); };

  const open = (b: any) => router.push({ pathname: '/booking/[id]', params: { id: b.id } });
  const track = (b: any) => router.push({ pathname: '/booking/confirmed', params: { id: b.id } });
  const reschedule = (b: any) => router.push({ pathname: '/booking/reschedule', params: { id: b.id } });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Bookings</Text>
        <Text style={styles.sub}>Grooming and walks</Text>
      </View>

      {/* The two tabs that matter */}
      <View style={styles.tabs}>
        {(['upcoming', 'past'] as Scope[]).map((s) => (
          <TouchableOpacity key={s} style={[styles.tab, scope === s && styles.tabActive]} onPress={() => { setScope(s); setMenuOpen(false); }} accessibilityRole="tab" accessibilityState={{ selected: scope === s }}>
            <Text style={[styles.tabText, scope === s && styles.tabTextActive]}>{s === 'upcoming' ? 'Upcoming' : 'Past'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Quiet secondary filter */}
      <View style={styles.filters} onLayout={(e) => setRowBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
        {(['all', 'grooming', 'walking'] as TypeFilter[]).map((f) => (
          <TouchableOpacity key={f} onPress={() => setType(f)} style={[styles.filter, type === f && styles.filterActive]} accessibilityRole="button" accessibilityState={{ selected: type === f }}>
            <Text style={[styles.filterText, type === f && styles.filterTextActive]}>{f === 'all' ? 'All' : f === 'grooming' ? 'Grooming' : 'Walking'}</Text>
          </TouchableOpacity>
        ))}
        {/* How far to look, at the end of the same row: one small dropdown for both Upcoming and Past */}
        <TouchableOpacity
          onPress={() => setMenuOpen((o) => !o)}
          style={[styles.dayPill, days > 0 && styles.dayPillOn]}
          accessibilityRole="button"
          accessibilityLabel={days ? `Showing ${scope === 'upcoming' ? 'the next' : 'the last'} ${days} days. Change` : 'Choose how many days to show'}
          accessibilityState={{ expanded: menuOpen }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={[styles.dayPillText, days > 0 && styles.dayPillTextOn]}>{days ? `${days} days` : 'Any time'}</Text>
            <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chev" size={12} color={days > 0 ? colors.white : colors.textPrimary} /></View>
          </View>
        </TouchableOpacity>
      </View>

      <Loaded key={key} ready={!loading || failed} placeholder={<View style={styles.list}><Skeleton kind="rows" what="your bookings" /></View>} fill>
      <FlatList
        data={items}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.marigold} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading && !failed ? null
          : failed ? (
            <TouchableOpacity onPress={() => refresh()}><Text style={styles.error}>Could not load your bookings. Tap to try again.</Text></TouchableOpacity>
          ) : (
            days > 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>{`Nothing in the ${scope === 'upcoming' ? 'next' : 'last'} ${days} days`}</Text>
                <TouchableOpacity onPress={() => setDays(0)} accessibilityRole="button"><Text style={styles.emptyLink}>{scope === 'upcoming' ? 'Show all upcoming' : 'Show all past'}</Text></TouchableOpacity>
              </View>
            ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>{scope === 'upcoming' ? 'Nothing coming up' : 'No past bookings yet'}</Text>
              <Text style={styles.emptyBody}>{scope === 'upcoming' ? 'Book a groom or a walk and it will show up here.' : 'Finished and cancelled bookings appear here.'}</Text>
            </View>
            )
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: spacing[4] }} color={colors.brandBrown} /> : null}
        renderItem={({ item: b }) => {
          const pill = missedTime(b) ? { label: MISSED_LABEL, tone: 'tan' as const } : (b.deskGroomer && b.status === 'needs_partner' ? STATUS_PILL['assigned'] : STATUS_PILL[b.status]) ?? { label: String(b.status).replace(/_/g, ' '), tone: 'tan' as const };
          const live = b.status === 'partner_on_the_way';
          const service = b.type === 'grooming' ? b.packageName ?? 'Grooming' : `${b.durationMinutes ?? 30} min walk`;
          return (
            <Press style={styles.card} onPress={() => open(b)} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={`${service} for ${b.petName}, ${pill.label}`}>
              <View style={styles.cardTop}>
                <View style={live ? styles.liveRing : undefined}>
                  <PetAvatar species={(b as any).petSpecies} name={b.petName} imageUrl={resolveMediaUrl(petPhotos[b.petId] ?? null)} size={48} ringState={live ? 'active' : 'idle'} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.service} numberOfLines={1}>{service}</Text>
                    <View style={[styles.pill, styles[`pill_${pill.tone}` as const]]}>
                      {pill.dot && <LiveDot style={[styles.pillDot, pill.tone === 'orange' ? styles.dotOn : styles.dotGreen]} />}
                      <Text style={[styles.pillText, styles[`pillText_${pill.tone}` as const]]}>{pill.label}</Text>
                    </View>
                  </View>
                  <Text style={styles.line} numberOfLines={1}>{b.petName} · {when(b)}</Text>
                  <Text style={styles.line} numberOfLines={1}>{partnerLine(b)}</Text>
                </View>
              </View>

              <View style={styles.divider} />
              <View style={styles.cardBottom}>
                <Text style={styles.price}>{inr(b.total ?? 0)}</Text>
                <View style={styles.actions}>
                  {TRACKABLE.has(b.status) ? (
                    <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => track(b)} accessibilityLabel="Track"><Text style={styles.btnPrimaryText}>Track</Text></TouchableOpacity>
                  ) : (
                    <>
                      {RESCHEDULABLE.has(b.status) && (
                        <TouchableOpacity style={[styles.btn, styles.btnOutline]} onPress={() => reschedule(b)} accessibilityLabel="Reschedule"><Text style={styles.btnOutlineText}>Reschedule</Text></TouchableOpacity>
                      )}
                      <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => open(b)} accessibilityLabel="Details"><Text style={styles.btnPrimaryText}>Details</Text></TouchableOpacity>
                    </>
                  )}
                </View>
              </View>
            </Press>
          );
        }}
      />
      </Loaded>

      {menuOpen && (
        <>
          {/* Tapping anywhere else closes the list */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel="Close the list" />
          <View style={[styles.menu, { top: rowBottom + 4 }]}>
            {[...DAY_CHOICES, 0 as Days].map((d) => {
              const label = d ? `${scope === 'upcoming' ? 'Next' : 'Last'} ${d} days` : scope === 'upcoming' ? 'All upcoming' : 'All past';
              return (
                <TouchableOpacity key={d} style={[styles.menuRow, d === 0 && { borderBottomWidth: 0 }]} onPress={() => { setDays(d); setMenuOpen(false); }} accessibilityRole="radio" accessibilityState={{ selected: days === d }}>
                  <Text style={[styles.menuText, days === d && styles.menuTextOn]}>{label}</Text>
                  <View style={[styles.radio, days === d && styles.radioOn]}>{days === d && <View style={styles.radioDot} />}</View>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: spacing[5], paddingTop: spacing[4] },
  title: { fontFamily: 'PlusJakartaSans-ExtraBold', fontSize: 30, color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: 2 },

  tabs: { flexDirection: 'row', marginHorizontal: spacing[5], marginTop: spacing[4], backgroundColor: colors.biscuitLight, borderRadius: radii.xl, padding: 4 },
  tab: { flex: 1, height: 44, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: colors.white, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  tabText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: colors.textMuted },
  tabTextActive: { fontWeight: '800', color: colors.textPrimary },

  filters: { flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[5], marginTop: spacing[3] },
  filter: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  filterActive: { backgroundColor: colors.biscuitLight },
  filterText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '600', color: colors.textMuted },
  filterTextActive: { color: colors.brandBrown, fontWeight: '800' },
  dayPill: { marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: colors.borderMedium, backgroundColor: colors.white },
  dayPillOn: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  dayPillText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '700', color: colors.textSecondary },
  dayPillTextOn: { color: colors.white },
  menu: { position: 'absolute', right: spacing[5], width: 196, backgroundColor: colors.white, borderRadius: radii.lg, paddingHorizontal: spacing[3], paddingVertical: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  menuText: { fontFamily: 'Inter', fontSize: 14.5, color: colors.textPrimary },
  menuTextOn: { fontWeight: '800' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  emptyLink: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.brandBrown, marginTop: spacing[3] },

  list: { paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[10], gap: spacing[3] },
  error: { fontFamily: 'Inter', fontSize: 14, color: colors.error, textAlign: 'center', marginTop: spacing[8] },
  empty: { alignItems: 'center', marginTop: spacing[10], paddingHorizontal: spacing[6] },
  emptyTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  emptyBody: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing[1] },

  card: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4] },
  cardTop: { flexDirection: 'row', gap: spacing[3] },
  liveRing: { borderRadius: 40, padding: 4, backgroundColor: colors.marigoldBg },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[2] },
  service: { flex: 1, fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  line: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 3 },

  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pill_orange: { backgroundColor: colors.marigold },
  pill_tan: { backgroundColor: colors.marigoldBg },
  pill_green: { backgroundColor: colors.successLight },
  pill_grey: { backgroundColor: colors.biscuitLight },
  pill_red: { backgroundColor: '#FDECEC' },
  pillText: { fontFamily: 'Inter', fontSize: 11.5, fontWeight: '800' },
  pillText_orange: { color: colors.white },
  pillText_tan: { color: colors.marigoldDark },
  pillText_green: { color: colors.success },
  pillText_grey: { color: colors.textSecondary },
  pillText_red: { color: colors.error },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { backgroundColor: colors.white },
  dotGreen: { backgroundColor: colors.success },

  divider: { height: 1, backgroundColor: colors.borderLight, marginVertical: spacing[3] },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  price: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  actions: { flexDirection: 'row', gap: spacing[2] },
  btn: { height: 40, borderRadius: radii.md, paddingHorizontal: spacing[4], alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.brandBrown },
  btnPrimaryText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.white },
  btnOutline: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.borderMedium },
  btnOutlineText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
});
