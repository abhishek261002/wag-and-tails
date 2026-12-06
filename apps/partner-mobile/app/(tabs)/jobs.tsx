import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert, AppState,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PetAvatar, Button, Icon, inr, type IconName, ListState } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useModeStore } from '../../src/store/mode.store';
import { syncJobTracking } from '../../src/lib/jobTracking';
import { DuesBanner } from '../../src/components/DuesBanner';
import { AadhaarBanner } from '../../src/components/AadhaarBanner';
import { configurePartnerNotifications, notifyIncomingJob } from '../../src/lib/notifications';

type PartnerJobCard = {
  bookingId: string;
  type: string;
  petName: string;
  petBreed: string;
  petSpecies?: 'dog' | 'cat';
  petSize: string;
  petWeightKg: number | null;
  petCareNotes: string | null;
  customerName: string;
  customerRating: number;
  addressLine: string;
  distanceKm: number;
  scheduledAt: string | null;
  packageName?: string;
  addOns?: string[];
  durationMinutes?: number;
  partnerPayout: number;
  status: string;
  completedAt?: string | null;
  isDirectRequest?: boolean;
  requestExpiresAt?: string | null;
  petAggression?: string | null;
  source?: string;
  salaried?: boolean;
  reconfirmBy?: string | null;
  staffFlag?: string | null;
};

/** "Today 11:30 am" / "Sat 22 Nov, 9:00 am": website jobs are often days ahead. */
function when(at: string) {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `Today ${time}` : `${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}
const calm = (a?: string | null) => !a || /^calm/i.test(a);

type IncomingJob = {
  bookingId: string;
  type: string;
  petName: string;
  petBreed: string;
  petSpecies?: 'dog' | 'cat';
  addressLine: string;
  partnerPayout: number;
  /** The customer chose this partner specifically. */
  direct?: boolean;
};

const INCOMING_JOB_TIMEOUT_MS = 20000;

export default function JobsScreen() {
  const { mode, isOnline, setMode, setOnline } = useModeStore();
  const [openJobs, setOpenJobs] = useState<PartnerJobCard[]>([]);
  const [myJobs, setMyJobs] = useState<PartnerJobCard[]>([]);
  // Until the first answer arrives, "no jobs" would only be a guess.
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [incomingJob, setIncomingJob] = useState<IncomingJob | null>(null);
  const appStateRef = useRef(AppState.currentState);
  // Whether the server has said if this partner is online. Until then the screen does not claim either.
  const [onlineKnown, setOnlineKnown] = useState(false);
  const onlineAsked = useRef(false);
  // The real average from customer reviews; a partner with none yet sees "New", not an invented number.
  const [ratingText, setRatingText] = useState('–');
  const ratingAsked = useRef(false);

  // `isOnline` is local-only UI state (never persisted), so a fresh app launch always starts it at `false` regardless
  // of what the backend has recorded from a previous session. It is read from the server once, and again on every
  // reload until it has answered (getOpenJobs() goes by the server's value).
  const syncOnce = useCallback(() => {
    if (!onlineAsked.current) {
      onlineAsked.current = true;
      wagApi.partner.getProfile()
        .then((profile: any) => { setOnline(!!profile.isOnline); setOnlineKnown(true); })
        .catch(() => { onlineAsked.current = false; });
    }
    if (!ratingAsked.current) {
      ratingAsked.current = true;
      wagApi.partner.getReviews()
        .then((r) => setRatingText(r.count > 0 ? r.avg.toFixed(1) : 'New'))
        .catch(() => { ratingAsked.current = false; });
    }
  }, [setOnline]);

  useEffect(() => {
    configurePartnerNotifications();
    const sub = AppState.addEventListener('change', (next) => {
      appStateRef.current = next;
    });
    return () => sub.remove();
  }, []);

  // Tell the server where this partner is whenever the Jobs screen opens, so the "km" on each job card is true today and
  // not the last place a job took them. A slow or missing GPS fix never holds the list up (4 seconds at most).
  const lastFixAt = useRef(0);
  const shareLocation = useCallback(async () => {
    if (Date.now() - lastFixAt.current < 60_000) return;
    try {
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status === 'undetermined') status = (await Location.requestForegroundPermissionsAsync()).status;
      if (status !== 'granted') return;
      lastFixAt.current = Date.now();
      const fix = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      if (fix) await wagApi.partner.updateLocation(fix.coords.latitude, fix.coords.longitude);
    } catch { /* no location: the list still loads, with the last known distances */ }
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    syncOnce();
    await shareLocation();
    try {
      const [open, mine] = await Promise.all([
        wagApi.partner.getOpenJobs(),
        wagApi.partner.getMyJobs(),
      ]);
      setOpenJobs((open as PartnerJobCard[]).filter((j) => j.type === (mode === 'grooming' ? 'grooming' : 'walking')));
      setMyJobs((mine as PartnerJobCard[]).filter((j) => j.type === (mode === 'grooming' ? 'grooming' : 'walking')));
      syncJobTracking(mine as PartnerJobCard[]); // all jobs, both tabs
      setLoaded(true);
    } catch {
      // A failed refresh keeps the jobs already on screen; only a failed first load says so.
      setFailed(true);
    }
  }, [mode, syncOnce, shareLocation]);

  useEffect(() => { load(); }, [load]);
  // Also reload every time the screen comes back into view (after finishing a job, say), not only on first open.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Uber-style incoming-job popup: while online, a live socket connection
  // listens for jobs the backend is actively dispatching to this partner
  // (job:available for grooming, walk:request_sent for walking) and surfaces
  // them immediately rather than waiting for the next poll/refresh.
  useEffect(() => {
    if (!isOnline) {
      wagApi.realtime.disconnect();
      return;
    }
    wagApi.realtime.connect();
    // The popup is easy to miss (dismissed, 20s auto-hide, tab not
    // focused) — without also refreshing the list, a job the partner
    // didn't act on the popup for simply vanishes: it was never added to
    // `openJobs`, so "Open jobs" keeps showing 0 even though a booking
    // really was just dispatched to this partner.
    // In the foreground the in-app modal below is the notification. Only
    // once the app is actually backgrounded does this also need to reach
    // the OS notification tray via expo-notifications — otherwise a
    // foregrounded partner would get both the modal AND a system banner
    // for the same job.
    const notifyIfBackgrounded = (title: string, job: IncomingJob) => {
      if (appStateRef.current !== 'active') {
        notifyIncomingJob({ title, ...job });
      }
    };

    const offJob = wagApi.realtime.on('job:available', (payload: IncomingJob) => {
      setIncomingJob(payload);
      load();
      notifyIfBackgrounded('New grooming job available', payload);
    });
    const offWalk = wagApi.realtime.on('walk:request_sent', (payload: any) => {
      const job: IncomingJob = {
        bookingId: payload.bookingId,
        type: 'walking',
        petName: payload.petName,
        petBreed: payload.petBreed,
        addressLine: payload.pickupAddress,
        partnerPayout: payload.partnerPayout,
        direct: !!payload.direct,
      };
      setIncomingJob(job);
      load();
      notifyIfBackgrounded('New walk request', job);
    });
    // The booking desk can assign a job to this partner, take one back, move it or change its price.
    const offDesk = ['job:assigned', 'job:removed', 'job:updated'].map((ev) => wagApi.realtime.on(ev, () => { load(); }));
    return () => {
      offJob();
      offWalk();
      offDesk.forEach((off) => off());
      wagApi.realtime.disconnect();
    };
  }, [isOnline, load]);

  useEffect(() => {
    if (!incomingJob) return;
    const t = setTimeout(() => setIncomingJob(null), INCOMING_JOB_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [incomingJob]);

  // Dismissing an open job just hides it; declining a job a customer reserved for you tells them so
  // they can choose someone else straight away.
  const handleDismissIncoming = async () => {
    const job = incomingJob;
    setIncomingJob(null);
    if (job?.direct) {
      try {
        await wagApi.partner.rejectJob(job.bookingId);
      } catch {}
      await load();
    }
  };

  const handleAcceptIncoming = async () => {
    if (!incomingJob) return;
    const bookingId = incomingJob.bookingId;
    setIncomingJob(null);
    try {
      if (incomingJob.type === 'walking') {
        await wagApi.partner.acceptWalkRequest(bookingId);
      } else {
        await wagApi.partner.claimJob(bookingId);
      }
      await load();
      router.push({ pathname: '/job/[id]', params: { id: bookingId } });
    } catch (err: any) {
      Alert.alert('Could not accept', err?.response?.data?.message ?? err?.message ?? 'This job may have just been taken.');
    }
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const handleToggleOnline = async () => {
    setTogglingOnline(true);
    try {
      await wagApi.partner.setOnline(!isOnline);
      setOnline(!isOnline);
      load();
    } catch {
      Alert.alert('Error', 'Could not update status. Check your connection.');
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleDecline = async (bookingId: string) => {
    try {
      await wagApi.partner.rejectJob(bookingId);
    } catch (err: any) {
      Alert.alert('Could not decline', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
    }
    await load();
  };

  const handleClaim = async (bookingId: string, type?: string) => {
    setClaimingId(bookingId);
    try {
      // A waiting walk request is accepted through the walking flow; grooming is claimed.
      if (type === 'walking') await wagApi.partner.acceptWalkRequest(bookingId);
      else await wagApi.partner.claimJob(bookingId);
      await load();
    } catch (err: any) {
      Alert.alert('Could not claim', err?.response?.data?.message ?? err?.message ?? 'Job may have been taken.');
    } finally {
      setClaimingId(null);
    }
  };

  // Finished jobs stay in myJobs only so today's earnings can add them up; they are not 'left'.
  const activeJobs = myJobs.filter((j) => j.status !== 'completed' && j.status !== 'cancelled');
  const today = new Date().toDateString();
  const todayEarnings = myJobs
    .filter((j) => j.status === 'completed' && !!j.completedAt && new Date(j.completedAt).toDateString() === today)
    .reduce((s, j) => s + j.partnerPayout, 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandBrown} />}
        contentContainerStyle={styles.scrollContent}
      >
            <View style={styles.pagehead}>
              <View style={styles.headRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.eyebrow}>Partner</Text>
                  <Text style={styles.title}>{mode === 'grooming' ? 'Jobs' : 'Walks'}</Text>
                </View>
              </View>
            </View>

            {/* role switch — mirrors the prototype's .rolebar */}
            <View style={styles.pad}>
              <AadhaarBanner />
              <DuesBanner variant="banner" onChanged={load} />
              <View style={styles.rolebar}>
                {(['grooming', 'walking'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.roleBtn, mode === m && styles.roleBtnActive]}
                    onPress={() => setMode(m)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: mode === m }}
                  >
                    <Icon
                      name={m === 'grooming' ? 'scissors' : 'route'}
                      size={16}
                      color={mode === m ? colors.white : colors.textMuted}
                    />
                    <Text style={[styles.roleBtnText, mode === m && styles.roleBtnTextActive]}>
                      {m === 'grooming' ? 'Grooming' : 'Walking'}
                    </Text>
                    {m === 'grooming' && openJobs.length > 0 && mode === 'grooming' && (
                      <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{openJobs.length}</Text></View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>

              {/* availability bar */}
              <TouchableOpacity
                style={[styles.availbar, isOnline && styles.availbarOn]}
                onPress={handleToggleOnline}
                disabled={togglingOnline || !onlineKnown}
                accessibilityRole="switch"
                accessibilityState={{ checked: isOnline }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.availTitle, isOnline && styles.availTitleOn]}>{!onlineKnown ? (failed ? 'Status unknown' : 'Checking…') : isOnline ? 'Online' : 'Offline'}</Text>
                  <Text style={[styles.availSub, isOnline && styles.availSubOn]}>
                    {!onlineKnown ? 'Waiting for the server' : isOnline ? `Taking new jobs · ${mode === 'grooming' ? 'grooming' : 'walking'}` : 'You will not see new jobs'}
                  </Text>
                </View>
                <View style={[styles.switchTrack, isOnline && styles.switchTrackOn]}>
                  <View style={[styles.switchThumb, isOnline && styles.switchThumbOn]} />
                </View>
              </TouchableOpacity>

              {/* metrics row */}
              <View style={styles.metrics}>
                <Metric v={loaded ? inr(todayEarnings) : '–'} k="Today" />
                <Metric v={loaded ? String(activeJobs.length) : '–'} k="Jobs left" />
                <Metric v={ratingText} k="Rating" />
              </View>

              {/* Open jobs */}
              <SectionHead
                title="Open jobs"
                sub={!onlineKnown ? '' : !isOnline ? 'Paused while you are offline' : loaded ? `${openJobs.length} near you right now` : ''}
              />
              {!onlineKnown ? (
                <ListState loading={!failed} failed={failed} onRetry={load} what="jobs" />
              ) : !isOnline ? (
                <Empty icon="brief" title="You are offline" sub="Go online to see jobs near you." />
              ) : !loaded ? (
                <ListState loading={!failed} failed={failed} onRetry={load} what="jobs" />
              ) : openJobs.length === 0 ? (
                <Empty icon="brief" title="No open jobs right now" sub="New jobs appear here the moment a customer books." />
              ) : (
                openJobs.map((job) => (
                  <OpenJobCard
                    key={job.bookingId}
                    job={job}
                    claiming={claimingId === job.bookingId}
                    onClaim={() => handleClaim(job.bookingId, job.type)}
                    onDecline={() => handleDecline(job.bookingId)}
                  />
                ))
              )}

              {/* Today's schedule */}
              <SectionHead title="Your jobs" sub={loaded ? `${activeJobs.length} assigned` : ''} />
              {!loaded ? (
                <ListState loading={!failed} failed={failed} onRetry={load} what="your jobs" />
              ) : activeJobs.length === 0 ? (
                <Empty icon="cal" title="No jobs assigned" sub="Claim an open job to see it here." />
              ) : (
                activeJobs.map((job) => <AssignedJobCard key={job.bookingId} job={job} />)
              )}
            </View>
      </ScrollView>

      {incomingJob && (
        <View style={styles.incomingOverlay}>
          <View style={styles.incomingCard}>
            <View style={styles.incomingLabelRow}>
              <Icon name={incomingJob.type === 'grooming' ? 'scissors' : 'route'} size={15} color={colors.marigoldDark} />
              <Text style={styles.incomingLabel}>
                {incomingJob.direct ? 'A customer chose you' : incomingJob.type === 'grooming' ? 'New grooming job' : 'New walk request'}
              </Text>
            </View>
            <Text style={styles.incomingPet}>{incomingJob.petName} · {incomingJob.petBreed}</Text>
            <View style={styles.incomingAddressRow}>
              <Icon name="pin" size={13} color={colors.textMuted} />
              <Text style={styles.incomingAddress}>{incomingJob.addressLine}</Text>
            </View>
            <Text style={styles.incomingPayout}>{inr(incomingJob.partnerPayout)}</Text>
            <View style={styles.incomingActions}>
              <Button variant="outline" size="sm" onPress={handleDismissIncoming} style={{ flex: 1 }}>
                {incomingJob.direct ? 'Decline' : 'Dismiss'}
              </Button>
              <Button size="sm" onPress={handleAcceptIncoming} style={{ flex: 1 }}>
                Accept
              </Button>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

function Metric({ v, k }: { v: string; k: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricV}>{v}</Text>
      <Text style={styles.metricK}>{k}</Text>
    </View>
  );
}

function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSub}>{sub}</Text>
    </View>
  );
}

function Empty({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyArt}><Icon name={icon} size={26} color={colors.textDisabled} /></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySub}>{sub}</Text>
    </View>
  );
}

function OpenJobCard({ job, claiming, onClaim, onDecline }: { job: PartnerJobCard; claiming: boolean; onClaim: () => void; onDecline: () => void }) {
  return (
    <View style={styles.jobcard}>
      <View style={styles.jobcardTop}>
        <PetAvatar species={(job as any).petSpecies} name={job.petName} size={50} ringState="idle" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.jobcardTitleRow}>
            <Text style={styles.jobcardName} numberOfLines={1}>{job.packageName ?? job.petBreed}</Text>
            <Text style={styles.jobcardPayout}>{job.salaried ? 'Team job' : inr(job.partnerPayout)}</Text>
          </View>
          <Text style={styles.jobcardMeta} numberOfLines={1}>{job.petName} · {job.petSpecies === 'cat' ? 'Cat' : 'Dog'} · {job.petBreed} · {job.petSize}{job.petWeightKg ? `, ${job.petWeightKg}kg` : ''}</Text>
          <View style={styles.pillRow}>
            {job.scheduledAt && <Pill label={when(job.scheduledAt)} />}
            {job.source && job.source !== 'App' && <Pill label={job.source} />}
            {job.petAggression && !calm(job.petAggression) && <Pill label={job.petAggression.split('—')[0].trim()} accent />}
            <Pill label={`${job.distanceKm.toFixed(1)} km`} />
            {job.durationMinutes ? <Pill label={`${job.durationMinutes} min`} /> : null}
            {job.isDirectRequest && <Pill label="Requested for you" accent />}
            {job.addOns && job.addOns.length > 0 && <Pill label={`+${job.addOns.length} add-on`} accent />}
          </View>
        </View>
      </View>
      <View style={styles.jobcardFooter}>
        <Text style={styles.jobcardDim}>{job.addressLine}</Text>
        <View style={styles.jobcardActions}>
          {job.isDirectRequest && (
            <Button size="xs" variant="outline" onPress={onDecline}>
              Decline
            </Button>
          )}
          <Button size="xs" variant="primary" loading={claiming} onPress={onClaim}>
            {job.isDirectRequest ? 'Accept' : 'Claim job'}
          </Button>
        </View>
      </View>
    </View>
  );
}

function AssignedJobCard({ job }: { job: PartnerJobCard }) {
  return (
    <TouchableOpacity
      style={styles.jobcard}
      onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.bookingId } })}
    >
      <View style={styles.jobcardTop}>
        <PetAvatar species={(job as any).petSpecies} name={job.petName} size={48} ringState={job.status === 'in_progress' ? 'active' : 'idle'} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.jobcardTitleRow}>
            <Text style={styles.jobcardName} numberOfLines={1}>{job.packageName ?? `${job.durationMinutes ?? ''} min walk`}</Text>
            <Text style={styles.jobcardPayout}>{inr(job.partnerPayout)}</Text>
          </View>
          <Text style={styles.jobcardMeta} numberOfLines={1}>{job.petName} · {job.petSpecies === 'cat' ? 'Cat' : 'Dog'} · {job.petBreed} · {job.customerName}</Text>
          <View style={styles.pillRow}>
            {job.scheduledAt && <Pill label={when(job.scheduledAt)} />}
            {job.reconfirmBy && <Pill label="Confirm new time" accent />}
            {job.petAggression && !calm(job.petAggression) && <Pill label={job.petAggression.split('—')[0].trim()} accent />}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function Pill({ label, accent }: { label: string; accent?: boolean }) {
  return (
    <View style={[styles.pill, accent && styles.pillAccent]}>
      <Text style={[styles.pillText, accent && styles.pillTextAccent]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingBottom: spacing[10] },
  pad: { paddingHorizontal: spacing[5] },
  pagehead: { paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[3] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  eyebrow: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textMuted },
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary, marginTop: 2, letterSpacing: -0.5 },

  rolebar: { flexDirection: 'row', gap: spacing[2], backgroundColor: colors.surfaceAlt, borderRadius: radii.md, padding: 5, marginBottom: spacing[4] },
  roleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[1], paddingVertical: 11, borderRadius: radii.sm },
  roleBtnActive: { backgroundColor: colors.brandBrown },
  roleBtnText: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '600', color: colors.textMuted },
  roleBtnTextActive: { color: colors.white },
  roleBadge: { backgroundColor: colors.marigoldMid, borderRadius: 999, minWidth: 19, height: 19, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  roleBadgeText: { color: colors.white, fontSize: 10.5, fontWeight: '800' },

  availbar: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[4], borderRadius: radii.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, marginBottom: spacing[4] },
  availbarOn: { backgroundColor: colors.brandBrown, borderColor: 'transparent' },
  availTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.2 },
  availTitleOn: { color: colors.white },
  availSub: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  availSubOn: { color: 'rgba(255,255,255,0.7)' },
  switchTrack: { width: 46, height: 27, borderRadius: 999, backgroundColor: colors.borderMedium, padding: 3, justifyContent: 'center' },
  switchTrackOn: { backgroundColor: colors.success },
  switchThumb: { width: 21, height: 21, borderRadius: 999, backgroundColor: colors.white },
  switchThumbOn: { transform: [{ translateX: 19 }] },

  metrics: { flexDirection: 'row', backgroundColor: colors.borderLight, borderRadius: radii.lg, overflow: 'hidden', marginBottom: spacing[5] },
  metric: { flex: 1, backgroundColor: colors.white, paddingVertical: spacing[3], alignItems: 'center', gap: 3 },
  metricV: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 },
  metricK: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, color: colors.textMuted },

  sectionHead: { marginBottom: spacing[3], marginTop: spacing[2] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.25 },
  sectionSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 2 },

  empty: { alignItems: 'center', paddingVertical: spacing[8] },
  emptyArt: { width: 60, height: 60, borderRadius: 999, backgroundColor: colors.biscuitLighter, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[3] },
  emptyTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  emptySub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 4, textAlign: 'center' },

  jobcard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.lg, padding: spacing[4], marginBottom: spacing[3] },
  jobcardTop: { flexDirection: 'row', gap: spacing[3] },
  jobcardTitleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing[2] },
  jobcardName: { flex: 1, fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  jobcardPayout: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.marigoldDark },
  jobcardMeta: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2] },
  pill: { backgroundColor: colors.surfaceAlt, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillAccent: { backgroundColor: colors.marigoldBg },
  pillText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '600', color: colors.textMuted },
  pillTextAccent: { color: colors.marigoldDark },
  jobcardFooter: { marginTop: spacing[3], gap: spacing[2] },
  jobcardDim: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  jobcardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing[2] },

  incomingOverlay: {
    position: 'absolute', left: 0, right: 0, bottom: 0, top: 0,
    backgroundColor: 'rgba(28,16,6,0.45)', justifyContent: 'flex-end', padding: spacing[5],
  },
  incomingCard: {
    backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], gap: spacing[2],
    shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 8,
  },
  incomingLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  incomingLabel: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.marigoldDark, textTransform: 'uppercase', letterSpacing: 0.5 },
  incomingAddressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  incomingPet: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  incomingAddress: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  incomingPayout: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800', color: colors.success, marginTop: 2 },
  incomingActions: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[3] },
});
