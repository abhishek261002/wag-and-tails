import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Linking, Image, TextInput, KeyboardAvoidingView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, SlideToComplete, LiveMapView, Icon, useElapsedSeconds, inr } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { CollectPaymentCard } from '../../src/components/CollectPaymentCard';
import * as ImagePicker from 'expo-image-picker';
import { useJobLocationBroadcast } from '../../src/hooks/useJobLocationBroadcast';
import { goBack, goTab } from '../../src/lib/nav';

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<any>(null);
  const [checklist, setChecklist] = useState<string[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [beforeUploading, setBeforeUploading] = useState(false);
  const [afterPhotos, setAfterPhotos] = useState<string[]>([]);
  const [completing, setCompleting] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [endOtpInput, setEndOtpInput] = useState('');
  // "Problem with this job?" panel: release, stop (with a reason) or customer not available (with a door photo).
  const [problem, setProblem] = useState<null | 'release' | 'stop'>(null);
  const [reason, setReason] = useState('');
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const b = await wagApi.bookings.get(id);
      setBooking(b);
      // Build checklist from package inclusions + add-ons
      const items: string[] = [];
      if ((b as any).package?.items) {
        (b as any).package.items.forEach((i: any) => items.push(i.description));
      }
      if ((b as any).addOns) {
        (b as any).addOns.forEach((a: any) => items.push(a.name));
      }
      setChecklist(items);
    } catch {}
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // The desk can move the booking, change its price or take it back at any time: refresh while the job is open.
  useEffect(() => {
    const live = booking && ['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'].includes(booking.status);
    if (!live) return;
    const t = setInterval(() => { load(); }, 20000);
    return () => clearInterval(t);
  }, [booking?.status, load]);

  const errMsg = (err: any, fallback: string) => err?.response?.data?.message ?? err?.message ?? fallback;

  const confirmTime = async () => {
    if (!id) return;
    setReporting(true);
    try {
      await wagApi.partner.confirmNewTime(id);
      await load();
    } catch (err: any) {
      Alert.alert('Could not confirm', errMsg(err, 'Please try again.'));
    } finally {
      setReporting(false);
    }
  };

  const submitProblem = async () => {
    if (!id || !problem || reason.trim().length < 3) return;
    setReporting(true);
    try {
      if (problem === 'release') {
        await wagApi.partner.releaseJob(id, reason.trim());
        Alert.alert('Job released', 'It has been offered to other partners and the desk has been told.', [
          { text: 'OK', onPress: () => goTab('/(tabs)/jobs') },
        ]);
      } else {
        await wagApi.partner.stopJob(id, reason.trim());
        Alert.alert('Desk alerted', 'The booking desk will call you shortly and decide what happens next.');
        await load();
      }
      setProblem(null);
      setReason('');
    } catch (err: any) {
      Alert.alert('Could not send', errMsg(err, 'Please try again.'));
    } finally {
      setReporting(false);
    }
  };

  // Customer not home: after waiting at the door (the server checks how long), with a photo of the door as proof.
  const reportNoShow = async () => {
    if (!id) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera needed', 'Allow camera access to photograph the door.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (result.canceled || !result.assets[0]) return;
    setReporting(true);
    try {
      const url = await wagApi.partner.uploadJobPhoto(id, asUpload(result.assets[0]));
      await wagApi.partner.customerNotAvailable(id, url);
      Alert.alert('Desk alerted', 'The customer and the booking desk have been told. Please wait for the desk to call you.');
      await load();
    } catch (err: any) {
      Alert.alert(err?.response?.data?.code === 'WAIT_LONGER' ? 'Please wait a little longer' : 'Could not send', errMsg(err, 'Please try again.'));
    } finally {
      setReporting(false);
    }
  };

  const toggleCheck = (item: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      next.has(item) ? next.delete(item) : next.add(item);
      return next;
    });
  };

  const pickAfterPhoto = async () => {
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      setAfterPhotos((p) => [...p, uri]);
    }
  };

  const asUpload = (a: ImagePicker.ImagePickerAsset) => ({
    uri: a.uri,
    name: a.fileName ?? `photo-${Date.now()}.jpg`,
    type: a.mimeType ?? 'image/jpeg',
  });

  // The before-photo is uploaded straight away and stored on the job; the server refuses the start
  // code until at least one exists.
  const takeBeforePhoto = async () => {
    if (!id) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera needed', 'Allow camera access to photograph the pet before starting.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    setBeforeUploading(true);
    try {
      const url = await wagApi.partner.uploadJobPhoto(id, asUpload(result.assets[0]));
      await wagApi.partner.addBeforePhotos(id, [url]);
      await load();
    } catch (err: any) {
      Alert.alert('Upload failed', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
    } finally {
      setBeforeUploading(false);
    }
  };

  const handleOnTheWay = async () => {
    if (!id) return;
    setTransitioning(true);
    try {
      await wagApi.partner.markOnTheWay(id);
      await load();
      // Straight into directions, like a delivery app.
      router.push({ pathname: '/navigate/[id]', params: { id } } as any);
    } catch (err: any) {
      Alert.alert('Error', err?.message);
    } finally {
      setTransitioning(false);
    }
  };

  const handleArrived = async () => {
    if (!id) return;
    setTransitioning(true);
    try {
      await wagApi.partner.markArrived(id);
      await load();
    } catch (err: any) {
      Alert.alert('Error', err?.message);
    } finally {
      setTransitioning(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!id || otpInput.length < 4) return;
    setTransitioning(true);
    try {
      await wagApi.partner.verifyStartOtp(id, otpInput);
      setOtpInput('');
      await load();
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === 'BEFORE_PHOTO_REQUIRED') {
        Alert.alert('Photo needed', data.message);
        await load();
      } else {
        Alert.alert('Incorrect code', data?.message ?? err?.message ?? 'Ask the customer for the code again.');
      }
    } finally {
      setTransitioning(false);
    }
  };

  const myLocation = useJobLocationBroadcast(
    !!booking && ['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'].includes(booking.status)
  );

  // Counts from the server's start time, so reopening the job does not restart it. The customer only sees the
  // end code once the planned walk time is over.
  const walkSeconds = useElapsedSeconds(booking?.sessionStartedAt, booking?.type === 'walking' && booking?.status === 'in_progress');

  // At least one after-photo is required regardless of checklist — the
  // server enforces this too (see PartnersService.completeJob), which now
  // also requires the end OTP the customer reads out once they have it.
  const canComplete = (checklist.length === 0 || checklist.every((i) => checked.has(i))) && afterPhotos.length > 0;

  const handleComplete = async () => {
    if (!id || endOtpInput.length < 4) return;
    setCompleting(true);
    try {
      // Device-local photo URIs are uploaded first; only stored URLs are sent to the server.
      const uploaded: string[] = [];
      for (const uri of afterPhotos) {
        uploaded.push(await wagApi.partner.uploadJobPhoto(id, { uri, name: `after-${Date.now()}.jpg`, type: 'image/jpeg' }));
      }
      await wagApi.partner.completeJob(id, {
        otp: endOtpInput,
        checklistItems: [...checked],
        afterPhotos: uploaded,
      });
      Alert.alert('Job Complete!', 'Great work! The customer has been notified.', [
        { text: 'OK', onPress: () => goTab('/(tabs)/jobs') },
      ]);
    } catch (err: any) {
      Alert.alert('Could not complete the job', err?.message ?? 'Check the code with the customer and try again.');
    } finally {
      setCompleting(false);
    }
  };

  const callCustomer = () => {
    if (booking?.customer?.phone) {
      Linking.openURL(`tel:${booking.customer.phone}`);
    }
  };

  // Turn-by-turn inside the app (the Google Maps fallback lives on that screen).
  const openNavigation = () => {
    if (booking?.address) router.push({ pathname: '/navigate/[id]', params: { id: id! } } as any);
  };

  if (!booking) {
    return (
      <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: colors.textMuted, fontFamily: 'Inter' }}>Loading job...</Text>
        </View>
      </KeyboardAvoidingView></SafeAreaView>
    );
  }

  const status = booking.status;
  const isGrooming = booking.type === 'grooming';
  const walkMinutes: number = booking.durationMinutes ?? 30;
  const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()}>
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.pageTitle}>{isGrooming ? 'Grooming Job' : 'Walk Job'}</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {booking.reconfirmBy && ['assigned', 'accepted'].includes(status) ? (
          <View style={styles.reconfirm}>
            <Text style={styles.reconfirmTitle}>This booking was moved</Text>
            <Text style={styles.reconfirmText}>
              New time: {booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'}.
              {' '}Confirm by {new Date(booking.reconfirmBy).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}, or it goes to other partners.
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing[2], marginTop: spacing[3] }}>
              <View style={{ flex: 1 }}><Button onPress={confirmTime} loading={reporting} fullWidth>I can do it</Button></View>
              <View style={{ flex: 1 }}><Button variant="outline" onPress={() => { setProblem('release'); setReason('Cannot make the new time'); }} fullWidth>I can't</Button></View>
            </View>
          </View>
        ) : null}
        {booking.staffFlag && ['customer_not_available', 'stopped'].includes(booking.staffFlag) ? (
          <View style={[styles.reconfirm, { backgroundColor: colors.errorLight }]}>
            <Text style={[styles.reconfirmTitle, { color: colors.error }]}>Waiting for the desk</Text>
            <Text style={[styles.reconfirmText, { color: colors.error }]}>You reported: {booking.staffFlag === 'stopped' ? 'job stopped' : 'customer not available'}{booking.staffFlagNote ? ` (${booking.staffFlagNote})` : ''}. The desk will call you.</Text>
          </View>
        ) : null}

        {!isGrooming && status === 'in_progress' && booking.sessionStartedAt ? (
          <Card style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Icon name="clock" size={15} color={colors.textPrimary} />
              <Text style={styles.sectionTitle}>{walkSeconds >= walkMinutes * 60 ? 'Planned walk time reached' : 'Walk time'}</Text>
            </View>
            <Text style={styles.walkClock}>{clock(walkSeconds)}</Text>
            <Text style={styles.walkClockSub}>of {walkMinutes} min planned</Text>
          </Card>
        ) : null}

        {/* Pet summary */}
        <Card style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Icon name="paw" size={15} color={colors.textPrimary} />
            <Text style={styles.sectionTitle}>Pet Details</Text>
          </View>
          {booking.wpRef ? (
            <Text style={styles.sourceLine}>{booking.wpSource === 'App' ? 'App booking' : `${booking.wpSource ?? 'Website'} booking`} · {booking.wpRef}</Text>
          ) : null}
          {booking.petAggression ? (
            <View style={[styles.careNote, !/^calm/i.test(booking.petAggression) && { backgroundColor: colors.errorLight }]}>
              <View style={styles.careNoteTitleRow}>
                <Icon name="alert" size={13} color={/^calm/i.test(booking.petAggression) ? colors.warning : colors.error} />
                <Text style={[styles.careNoteTitle, !/^calm/i.test(booking.petAggression) && { color: colors.error }]}>Temperament</Text>
              </View>
              <Text style={[styles.careNoteText, !/^calm/i.test(booking.petAggression) && { color: colors.error }]}>{booking.petAggression}</Text>
            </View>
          ) : null}
          <InfoRow label="Pet" value={`${booking.petName} — ${booking.petSpecies === 'cat' ? 'Cat' : 'Dog'}, ${booking.petBreed}`} />
          <InfoRow label="Size" value={booking.petSize} />
          {booking.pet?.weightKg && <InfoRow label="Weight" value={`${booking.pet.weightKg} kg`} />}
          {booking.pet?.coatType && <InfoRow label="Coat" value={booking.pet.coatType} />}
          {booking.pet?.isNeutered !== undefined && <InfoRow label="Neutered" value={booking.pet.isNeutered ? 'Yes' : 'No'} />}

          {/* Care notes — prominently shown */}
          {booking.petCareNotes && (
            <View style={styles.careNote}>
              <View style={styles.careNoteTitleRow}>
                <Icon name="doc" size={13} color={colors.warning} />
                <Text style={styles.careNoteTitle}>Care Notes (read carefully)</Text>
              </View>
              <Text style={styles.careNoteText}>{booking.petCareNotes}</Text>
            </View>
          )}
          {/* What the customer wrote for the groomer when booking, and the notes saved on the pet's profile. */}
          {!!(booking as any).notes && (
            <View style={styles.careNote}>
              <View style={styles.careNoteTitleRow}>
                <Icon name="doc" size={13} color={colors.warning} />
                <Text style={styles.careNoteTitle}>Note from the customer</Text>
              </View>
              <Text style={styles.careNoteText}>{(booking as any).notes}</Text>
            </View>
          )}
          {Array.isArray((booking.pet as any)?.careNotes) && (booking.pet as any).careNotes.length > 0 && (
            <View style={styles.careNote}>
              <View style={styles.careNoteTitleRow}>
                <Icon name="doc" size={13} color={colors.warning} />
                <Text style={styles.careNoteTitle}>Care notes for {booking.petName}</Text>
              </View>
              {(booking.pet as any).careNotes.map((n: any) => (
                <Text key={n.id} style={styles.careNoteText}>• {n.note}</Text>
              ))}
            </View>
          )}
          {booking.pet?.allergies && (
            <View style={[styles.careNote, { backgroundColor: colors.errorLight }]}>
              <View style={styles.careNoteTitleRow}>
                <Icon name="alert" size={13} color={colors.error} />
                <Text style={[styles.careNoteTitle, { color: colors.error }]}>Allergies</Text>
              </View>
              <Text style={[styles.careNoteText, { color: colors.error }]}>{booking.pet.allergies}</Text>
            </View>
          )}
        </Card>

        {/* Customer */}
        <Card style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Icon name="user" size={15} color={colors.textPrimary} />
            <Text style={styles.sectionTitle}>Customer</Text>
          </View>
          <View style={styles.customerRow}>
            <Text style={styles.customerName}>
              {booking.customer?.profile?.firstName} {booking.customer?.profile?.lastName}
            </Text>
            <View style={styles.customerActions}>
              <TouchableOpacity style={styles.iconBtn} onPress={callCustomer} accessibilityLabel="Call customer">
                <Icon name="phone" size={18} color={colors.brandBrown} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={() => router.push({ pathname: '/messaging/[bookingId]', params: { bookingId: id! } } as any)} accessibilityLabel="Message customer">
                <Icon name="chat" size={18} color={colors.brandBrown} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.iconBtn} onPress={openNavigation} accessibilityLabel="Navigate to customer">
                <Icon name="nav" size={18} color={colors.brandBrown} />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.addressRow}>
            <Icon name="pin" size={13} color={colors.textMuted} />
            <Text style={styles.addressText}>{booking.addressLine}</Text>
          </View>
        </Card>

        {/* Live map — see packages/ui-mobile/src/LiveMapView for the Ola
            Maps integration point. */}
        {['assigned', 'accepted', 'partner_on_the_way', 'arrived'].includes(status) && booking.address && (
          <View style={{ marginHorizontal: spacing[4], marginBottom: spacing[3] }}>
            <LiveMapView
              partner={myLocation ? { ...myLocation, label: 'You' } : null}
              destination={{ lat: booking.address.lat, lng: booking.address.lng, label: 'Customer' }}
            />
          </View>
        )}

        {/* Package / service */}
        {isGrooming && (
          <Card style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Icon name="scissors" size={15} color={colors.textPrimary} />
              <Text style={styles.sectionTitle}>Package</Text>
            </View>
            <Text style={styles.packageName}>{booking.packageName}</Text>
            {booking.addOns?.length > 0 && (
              <Text style={styles.addonsText}>
                + {booking.addOns.map((a: any) => a.name).join(', ')}
              </Text>
            )}
          </Card>
        )}

        {/* Checklist — only show when in_progress */}
        {status === 'in_progress' && checklist.length > 0 && (
          <Card style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Icon name="check" size={15} color={colors.textPrimary} />
              <Text style={styles.sectionTitle}>Checklist ({[...checked].length}/{checklist.length})</Text>
            </View>
            {checklist.map((item) => (
              <TouchableOpacity
                key={item}
                style={styles.checkItem}
                onPress={() => toggleCheck(item)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: checked.has(item) }}
              >
                <View style={[styles.checkbox, checked.has(item) && styles.checkboxDone]}>
                  {checked.has(item) && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>✓</Text>}
                </View>
                <Text style={[styles.checkLabel, checked.has(item) && styles.checkLabelDone]}>
                  {item}
                </Text>
              </TouchableOpacity>
            ))}
          </Card>
        )}

        {/* Photos */}
        {status === 'in_progress' && (
          <Card style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Icon name="cam" size={15} color={colors.textPrimary} />
              <Text style={styles.sectionTitle}>Photos</Text>
            </View>

            <Text style={styles.photoSubtitle}>
              After photos {afterPhotos.length > 0 ? `(${afterPhotos.length})` : ''} *
            </Text>
            <View style={styles.photoRow}>
              {afterPhotos.map((uri, i) => (
                <Image key={i} source={{ uri }} style={styles.photoThumb} />
              ))}
              <TouchableOpacity style={styles.addPhotoBtn} onPress={pickAfterPhoto} accessibilityLabel="Add after photo">
                <Text style={{ fontSize: 24, color: colors.textMuted }}>+</Text>
              </TouchableOpacity>
            </View>
            {afterPhotos.length === 0 && (
              <Text style={styles.requiredNote}>* At least 1 after photo required to complete</Text>
            )}
          </Card>
        )}

        {/* Payout */}
        <Card style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Icon name="wallet" size={15} color={colors.textPrimary} />
            <Text style={styles.sectionTitle}>Your Payout</Text>
          </View>
          <JobPayout booking={booking} />
        </Card>

        {/* Action buttons */}
        <View style={styles.actions}>
          {(status === 'assigned' || status === 'accepted') && (
            <Button onPress={handleOnTheWay} loading={transitioning} fullWidth>
              I'm on my way
            </Button>
          )}

          {status === 'partner_on_the_way' && (
            <View style={{ gap: spacing[2] }}>
              <Button variant="outline" onPress={openNavigation} fullWidth>Open directions</Button>
              <Button onPress={handleArrived} loading={transitioning} fullWidth>
                I've arrived
              </Button>
            </View>
          )}

          {status === 'arrived' && (
            <View style={styles.otpCard}>
              <Text style={styles.otpTitle}>1. Photograph the pet</Text>
              <Text style={styles.otpSubtitle}>Take a clear before-photo of the pet. It is required before the session can start.</Text>
              <View style={styles.photoRow}>
                {((booking.beforePhotos ?? []) as string[]).map((u: string, i: number) => (
                  <Image key={i} source={{ uri: resolveMediaUrl(u) }} style={styles.photoThumb} />
                ))}
                <TouchableOpacity style={styles.addPhotoBtn} onPress={takeBeforePhoto} disabled={beforeUploading} accessibilityLabel="Add before photo">
                  <Text style={{ fontSize: 24, color: colors.textMuted }}>{beforeUploading ? '…' : '+'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.otpTitle, { marginTop: spacing[4] }]}>2. Ask the customer for their code</Text>
              <Text style={styles.otpSubtitle}>They see a 4-digit code once you're assigned. Enter it to start.</Text>
              <TextInput
                style={styles.otpInput}
                value={otpInput}
                onChangeText={setOtpInput}
                placeholder="0000"
                keyboardType="number-pad"
                maxLength={4}
                accessibilityLabel="Start code"
              />
              <Button onPress={handleVerifyOtp} loading={transitioning} disabled={otpInput.length < 4 || (booking.beforePhotos ?? []).length === 0} fullWidth>
                Start session
              </Button>
            </View>
          )}

          {status === 'in_progress' && (
            <>
              {booking.paymentStatus !== 'paid' ? (
                <CollectPaymentCard bookingId={id!} amount={Number(booking.total)} onCollected={load} />
              ) : !canComplete ? (
                <View style={styles.cannotComplete}>
                  <View style={styles.cannotCompleteRow}>
                    <Icon name="alert" size={14} color={colors.warning} />
                    <Text style={styles.cannotCompleteText}>
                      {checklist.length > 0 && [...checked].length < checklist.length
                        ? 'Complete all checklist items first'
                        : 'Add at least one after photo'}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.otpCard}>
                  <Text style={styles.otpTitle}>Ask the customer for their end code</Text>
                  <Text style={styles.otpSubtitle}>
                    {isGrooming
                      ? 'They see a 4-digit code now that grooming is done. Enter it to finish.'
                      : `They see a 4-digit code once the ${walkMinutes} minutes of the walk are over. Enter it to finish.`}
                  </Text>
                  <TextInput
                    style={styles.otpInput}
                    value={endOtpInput}
                    onChangeText={setEndOtpInput}
                    placeholder="0000"
                    keyboardType="number-pad"
                    maxLength={4}
                    accessibilityLabel="End code"
                  />
                  <SlideToComplete onComplete={handleComplete} label="Slide to complete job" disabled={endOtpInput.length < 4 || completing} />
                </View>
              )}
            </>
          )}

          {status === 'completed' && (
            <View style={styles.completedBanner}>
              <Icon name="check" size={16} color={colors.success} />
              <Text style={styles.completedText}>Job completed</Text>
            </View>
          )}

          {/* Problems (flows 4.4): release before arriving, customer not home at the door, stop an unsafe job */}
          {['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'].includes(status) && (
            <View style={styles.problemBox}>
              <Text style={styles.problemTitle}>Problem with this job?</Text>
              {problem ? (
                <View style={{ gap: spacing[2] }}>
                  <Text style={styles.problemHint}>
                    {problem === 'release' ? 'Why can you not do this job? It will be offered to other partners.' : 'Why does the job have to stop? The desk will call you.'}
                  </Text>
                  <TextInput
                    style={styles.reasonInput}
                    value={reason}
                    onChangeText={setReason}
                    placeholder={problem === 'release' ? 'e.g. bike broke down' : 'e.g. dog is biting, not safe to continue'}
                    multiline
                    maxLength={200}
                    accessibilityLabel="Reason"
                  />
                  <View style={{ flexDirection: 'row', gap: spacing[2] }}>
                    <View style={{ flex: 1 }}><Button variant="outline" onPress={() => { setProblem(null); setReason(''); }} fullWidth>Back</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={submitProblem} loading={reporting} disabled={reason.trim().length < 3} fullWidth>{problem === 'release' ? 'Release job' : 'Alert the desk'}</Button></View>
                  </View>
                </View>
              ) : (
                <View style={{ gap: spacing[2] }}>
                  {['assigned', 'accepted', 'partner_on_the_way'].includes(status) && (
                    <Button variant="outline" onPress={() => setProblem('release')} fullWidth>I can't do this job</Button>
                  )}
                  {status === 'arrived' && (
                    <Button variant="outline" onPress={reportNoShow} loading={reporting} fullWidth>Customer not available</Button>
                  )}
                  {['arrived', 'in_progress'].includes(status) && (
                    <Button variant="outline" onPress={() => setProblem('stop')} fullWidth>Stop the job (unsafe)</Button>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  );
}

/**
 * Who gets what. Coupons, reward points and discounts are paid for by Wag & Tails, so the partner's share is worked
 * out on the full service value, which is what the customer pays plus any discount.
 */
function JobPayout({ booking }: { booking: any }) {
  const total = Number(booking.total);
  const discount = Number((booking.discountSource === 'partner' ? booking.partnerDiscountAmount : booking.discount) ?? 0);
  const value = total + discount;
  const pct = booking.commissionPct != null ? Number(booking.commissionPct) : null;
  const team = pct === 0;
  const fee = booking.commissionAmount != null ? Number(booking.commissionAmount) : Math.round(value * 0.2);
  const earnings = booking.partnerShareAmount != null ? Number(booking.partnerShareAmount) : value - fee;
  const paid = booking.paymentStatus === 'paid';
  const row = (label: string, amount: string, tone?: string) => (
    <View style={styles.payoutRow}>
      <Text style={[styles.payoutLabel, { flex: 1, paddingRight: spacing[3] }]}>{label}</Text>
      <Text style={[styles.payoutValue, tone ? { color: tone } : null]}>{amount}</Text>
    </View>
  );
  return (
    <>
      {discount > 0 && row('Service value', inr(value))}
      {discount > 0 && row('Customer discount, paid by Wag & Tails', inr(discount), colors.success)}
      {row(`${discount > 0 ? 'Customer pays' : 'Booking total'}${paid ? ' (paid)' : ' (collect after service)'}`, inr(total))}
      {team ? (
        <View style={[styles.payoutRow, styles.payoutTotal]}>
          <Text style={styles.payoutTotalLabel}>Team job</Text>
          <Text style={[styles.payoutValue, { color: colors.textMuted }]}>Salaried, no per-job split</Text>
        </View>
      ) : (
        <>
          {row(`Platform fee${pct != null ? ` (${pct}%${discount > 0 ? ` of ${inr(value)}` : ''})` : ''}`, `− ${inr(fee)}`, colors.error)}
          <View style={[styles.payoutRow, styles.payoutTotal]}>
            <Text style={styles.payoutTotalLabel}>Your earnings</Text>
            <Text style={styles.payoutTotalValue}>{inr(earnings)}</Text>
          </View>
          {earnings > total && booking.paymentMethod === 'cash_after_service' && (
            <Text style={styles.payoutLabel}>You collect {inr(total)} from the customer. Wag & Tails owes you the other {inr(earnings - total)}.</Text>
          )}
        </>
      )}
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  pageTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { paddingBottom: spacing[16] },
  section: { marginHorizontal: spacing[4], marginBottom: spacing[3] },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing[3] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  careNote: { backgroundColor: colors.warningLight, borderRadius: radii.md, padding: spacing[3], marginTop: spacing[3] },
  careNoteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  careNoteTitle: { fontFamily: 'Inter', fontSize: 12, fontWeight: '800', color: colors.warning },
  careNoteText: { fontFamily: 'Inter', fontSize: 13, color: colors.warning, lineHeight: 19 },
  customerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[2] },
  customerName: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  customerActions: { flexDirection: 'row', gap: spacing[2] },
  iconBtn: { width: 40, height: 40, borderRadius: radii.lg, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addressText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  packageName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  addonsText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 4 },
  checkItem: { flexDirection: 'row', gap: spacing[3], alignItems: 'center', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  checkboxDone: { backgroundColor: colors.success, borderColor: colors.success },
  checkLabel: { fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, flex: 1 },
  checkLabelDone: { color: colors.textMuted, textDecorationLine: 'line-through' },
  photoSubtitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: spacing[2] },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  photoThumb: { width: 76, height: 76, borderRadius: radii.md },
  addPhotoBtn: { width: 76, height: 76, borderRadius: radii.md, borderWidth: 2, borderColor: colors.borderLight, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  requiredNote: { fontFamily: 'Inter', fontSize: 11, color: colors.error, marginTop: spacing[2] },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  payoutLabel: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  payoutValue: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  payoutTotal: { borderBottomWidth: 0, marginTop: spacing[1] },
  payoutTotalLabel: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  payoutTotalValue: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.success },
  actions: { paddingHorizontal: spacing[5], marginTop: spacing[4] },
  cannotComplete: { backgroundColor: colors.warningLight, borderRadius: radii.xl, padding: spacing[4], alignItems: 'center' },
  cannotCompleteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cannotCompleteText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.warning },
  completedBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.successLight, borderRadius: radii.xl, padding: spacing[4] },
  completedText: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.success },
  otpCard: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], borderWidth: 1, borderColor: colors.borderLight, gap: spacing[3] },
  otpTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  otpSubtitle: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: -spacing[2] },
  otpInput: {
    borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.md,
    paddingVertical: spacing[3], paddingHorizontal: spacing[4], fontSize: 24,
    fontWeight: '800', letterSpacing: 8, textAlign: 'center', color: colors.textPrimary,
    fontFamily: 'Inter', backgroundColor: colors.white,
  },
  walkClock: { fontFamily: 'Inter', fontSize: 36, fontWeight: '800', color: colors.brandBrown, textAlign: 'center' },
  walkClockSub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  sourceLine: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600', color: colors.textMuted, marginBottom: spacing[2] },
  reconfirm: { marginHorizontal: spacing[4], marginBottom: spacing[3], backgroundColor: colors.warningLight, borderRadius: radii.xl, padding: spacing[4] },
  reconfirmTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.warning },
  reconfirmText: { fontFamily: 'Inter', fontSize: 13, color: colors.warning, marginTop: 4, lineHeight: 19 },
  problemBox: { marginTop: spacing[6], borderTopWidth: 1, borderTopColor: colors.borderLight, paddingTop: spacing[4], gap: spacing[3] },
  problemTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textSecondary },
  problemHint: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  reasonInput: { borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.md, padding: spacing[3], minHeight: 70, fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, backgroundColor: colors.white, textAlignVertical: 'top' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  infoLabel: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  infoValue: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.textPrimary, maxWidth: '60%', textAlign: 'right' },
});
