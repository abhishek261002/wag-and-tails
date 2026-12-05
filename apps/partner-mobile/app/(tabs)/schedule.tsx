import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Badge, Icon, jobStatusLabel } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { format, isToday, isTomorrow, isYesterday, startOfDay } from 'date-fns';

export default function ScheduleScreen() {
  // null until the server answers, so a failed or slow request is never shown as "no jobs".
  const [jobs, setJobs] = useState<any[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    wagApi.partner.getMyJobs().then((data) => setJobs(data as any[])).catch(() => setFailed(true));
  }, []);

  // Reload each time the tab is opened: a job may have been accepted, moved or finished since.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const groupedJobs = (jobs ?? []).reduce((acc: Record<string, any[]>, job) => {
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

  const dateLabel = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    if (isToday(d)) return 'Today';
    if (isTomorrow(d)) return 'Tomorrow';
    if (isYesterday(d)) return 'Yesterday';
    return format(d, 'EEEE, d MMM');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Schedule</Text>
      </View>

      {jobs === null ? (
        <TouchableOpacity style={styles.empty} onPress={load} disabled={!failed} accessibilityRole="button">
          <Text style={styles.emptyText}>{failed ? 'Could not load your schedule. Tap to try again.' : 'Loading...'}</Text>
        </TouchableOpacity>
      ) : sections.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="cal" size={36} color={colors.textDisabled} />
          <Text style={styles.emptyText}>No scheduled jobs yet</Text>
        </View>
      ) : (
        <FlatList
          data={sections}
          keyExtractor={([date]) => date}
          contentContainerStyle={styles.list}
          renderItem={({ item: [dateStr, dayJobs] }) => (
            <View style={styles.daySection}>
              <Text style={styles.dayLabel}>{dateLabel(dateStr)}</Text>
              {(dayJobs as any[]).map((job) => (
                <TouchableOpacity
                  key={job.bookingId}
                  onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.bookingId } })}
                >
                  <Card style={styles.jobCard}>
                    <View style={styles.jobRow}>
                      <Icon name={job.type === 'grooming' ? 'scissors' : 'route'} size={18} color={colors.marigoldDark} />
                      <View style={styles.jobInfo}>
                        <Text style={styles.jobPet}>{job.petName} · {job.petBreed}</Text>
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
                </TouchableOpacity>
              ))}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary },
  list: { paddingHorizontal: spacing[4], paddingBottom: spacing[10] },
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
