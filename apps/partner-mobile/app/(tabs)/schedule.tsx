import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, Switch } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { Card, Badge, Icon, ListState, Loaded, Press, jobStatusLabel, useCached } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { petTitle } from '../../src/lib/petTitle';
import { wagApi } from '../../src/lib/api';
import { format, isToday, isTomorrow, isYesterday, startOfDay } from 'date-fns';

export default function ScheduleScreen() {
  // The same answer the Jobs tab keeps, so this tab opens complete. Asked again on each visit.
  const { data, failed, refresh: load } = useCached<any[]>('jobs:mine', () => wagApi.partner.getMyJobs() as Promise<any[]>, { pollMs: 30_000 });
  const jobs = data ?? null;
  // Cancelled jobs are noise for a partner planning the day, so they are hidden unless asked for.
  const [showCancelled, setShowCancelled] = useState(false);

  const cancelledCount = (jobs ?? []).filter((j) => j.status === 'cancelled').length;
  const visibleJobs = (jobs ?? []).filter((j) => showCancelled || j.status !== 'cancelled');

  const groupedJobs = visibleJobs.reduce((acc: Record<string, any[]>, job) => {
    const date = job.scheduledAt ? new Date(job.scheduledAt).toDateString() : 'Unscheduled';
    if (!acc[date]) acc[date] = [];
    acc[date]!.push(job);
    return acc;
  }, {});

  // Today and the days ahead come first, soonest first; finished days follow, most recent first. Within a day, by time.
  const time = (j: any) => (j.scheduledAt ? new Date(j.scheduledAt).getTime() : 0);
  const dayMs = (s: string) => new Date(s).getTime();
  const today0 = startOfDay(new Date()).getTime();
  const all = Object.entries(groupedJobs).map(([d, js]) => [d, [...js].sort((a, b) => time(a) - time(b))] as [string, any[]]);
  const sections = [
    ...all.filter(([d]) => !(dayMs(d) < today0)).sort(([a], [b]) => dayMs(a) - dayMs(b)),
    ...all.filter(([d]) => dayMs(d) < today0).sort(([a], [b]) => dayMs(b) - dayMs(a)),
  ];
  // Say so when today has nothing, so an empty top of the list does not look like a fault.
  const todayKey = new Date().toDateString();
  const hasToday = sections.some(([d]) => d === todayKey);

  const dateLabel = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    if (isToday(d)) return 'Today';
    if (isTomorrow(d)) return 'Tomorrow';
    if (isYesterday(d)) return 'Yesterday';
    return format(d, 'EEEE, d MMM');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Schedule</Text>
        {cancelledCount > 0 && (
          <View style={styles.filter}>
            <Text style={styles.filterText}>Show cancelled · {cancelledCount}</Text>
            <Switch
              value={showCancelled}
              onValueChange={setShowCancelled}
              trackColor={{ false: colors.borderLight, true: colors.success }}
              thumbColor={colors.white}
              accessibilityLabel={`Show cancelled jobs, ${cancelledCount}`}
            />
          </View>
        )}
      </View>

      <Loaded ready={jobs !== null} fill placeholder={<View style={styles.list}><ListState loading failed={failed} onRetry={load} what="your schedule" /></View>}>
      {sections.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="cal" size={36} color={colors.textDisabled} />
          <Text style={styles.emptyText}>{cancelledCount > 0 && !showCancelled ? 'No active jobs. Only cancelled ones.' : 'No scheduled jobs yet'}</Text>
        </View>
      ) : (
        <FlatList
          data={sections}
          keyExtractor={([date]) => date}
          contentContainerStyle={styles.list}
          ListHeaderComponent={hasToday ? null : (
            <View style={styles.daySection}>
              <Text style={styles.dayLabel}>Today</Text>
              <View style={styles.quietDay}><Text style={styles.quietText}>Nothing booked today</Text></View>
            </View>
          )}
          renderItem={({ item: [dateStr, dayJobs] }) => (
            <View style={styles.daySection}>
              <Text style={styles.dayLabel}>{dateLabel(dateStr)}</Text>
              {(dayJobs as any[]).map((job) => (
                <Press
                  key={job.bookingId}
                  onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.bookingId } })}
                >
                  <Card style={styles.jobCard}>
                    <View style={styles.jobRow}>
                      <Icon name={job.type === 'grooming' ? 'scissors' : 'route'} size={18} color={colors.marigoldDark} />
                      <View style={styles.jobInfo}>
                        <Text style={styles.jobPet}>{petTitle(job.petName, job.petBreed)}</Text>
                        {job.scheduledAt && (
                          <Text style={styles.jobTime}>{format(new Date(job.scheduledAt), 'h:mm a')}</Text>
                        )}
                      </View>
                      <Badge
                        variant={job.status === 'completed' ? 'success' : job.status === 'in_progress' ? 'marigold' : 'default'}
                        label={jobStatusLabel(job.status)}
                      />
                    </View>
                    {job.petCareNotes && (
                      <View style={styles.careNoteRow}>
                        <Icon name="doc" size={11} color={colors.textMuted} />
                        <Text style={styles.careNotePreview} numberOfLines={1}>{job.petCareNotes}</Text>
                      </View>
                    )}
                  </Card>
                </Press>
              ))}
            </View>
          )}
        />
      )}
      </Loaded>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filter: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, borderRadius: radii.full, paddingLeft: spacing[3], paddingVertical: 2, paddingRight: spacing[1] },
  filterText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  quietDay: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderLight, borderRadius: radii.md, paddingVertical: spacing[3], paddingHorizontal: spacing[4] },
  quietText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary },
  list: { paddingHorizontal: spacing[5], paddingBottom: spacing[10] },
  daySection: { marginBottom: spacing[4] },
  dayLabel: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing[2] },
  jobCard: { marginBottom: spacing[2], padding: spacing[4] },
  jobRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  jobInfo: { flex: 1 },
  jobPet: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  jobTime: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 2 },
  careNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing[2] },
  careNotePreview: { flex: 1, fontFamily: 'Inter', fontSize: 12, color: colors.warning },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: 'Inter', fontSize: 15, color: colors.textMuted, marginTop: spacing[3] },
});
