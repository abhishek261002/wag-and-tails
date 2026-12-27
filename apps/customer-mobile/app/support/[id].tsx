import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { colors, spacing, radii } from '@wag/design-tokens';
import type { SupportTicket } from '@wag/api-client';
import { Icon, Badge, ticketStatusLabel, BackArrow } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { peekCached, useCached } from '../../src/lib/cached';
import { useAuthStore } from '../../src/store/auth.store';
import { goBack } from '../../src/lib/nav';
import { ChatComposer, ChatThread, pickChatPhoto, useChat, type ChatMsg } from '../../src/components/ChatThread';

const STATUS_VARIANT: Record<string, any> = { open: 'warning', in_progress: 'marigold', resolved: 'success' };

export default function SupportTicketScreen() {
  const { id: ticketId } = useLocalSearchParams<{ id: string }>();
  const userId = useAuthStore((s) => s.userId);
  const full = useCached<SupportTicket>(ticketId ? `support:ticket:${ticketId}` : null, () => wagApi.support.getTicket(ticketId!));
  // The row tapped on the support page already has the subject, status and first message.
  const ticket = full.data ?? peekCached<SupportTicket[]>('support:tickets')?.find((t) => t.id === ticketId);
  const chat = useChat(`support:chat:${ticketId}`, userId);
  const { receive, arrive } = chat;
  const [failed, setFailed] = useState(false);

  const refreshMessages = useCallback(async () => {
    if (!ticketId) return;
    try {
      receive((await wagApi.support.getMessages(ticketId)) as unknown as ChatMsg[]);
      setFailed(false);
    } catch { setFailed(true); }
  }, [ticketId, receive]);

  // Same primary-socket/fallback-poll pattern used by the booking chat
  // screen — connect, join the ticket's room, and keep a poll running in
  // case the socket connection drops.
  useEffect(() => {
    if (!ticketId) return;

    wagApi.realtime.connect();
    wagApi.realtime.joinSupportTicket(ticketId);

    const offMessage = wagApi.realtime.on('support:message_sent', (payload: any) => {
      if (payload.ticketId !== ticketId) return;
      arrive({ ...payload, id: payload.messageId });
    });

    refreshMessages();
    const pollTimer = setInterval(refreshMessages, 4000);

    return () => {
      clearInterval(pollTimer);
      offMessage();
      wagApi.realtime.disconnect();
    };
  }, [ticketId, refreshMessages, arrive]);

  const send = async (content: string) => {
    if (!ticketId) return false;
    const key = chat.add({ content });
    try {
      chat.settle(key, (await wagApi.support.sendMessage(ticketId, { content })) as unknown as ChatMsg);
      await refreshMessages();
      return true;
    } catch {
      chat.drop(key);
      return false; // the text goes back in the box
    }
  };

  const sendPhoto = async () => {
    if (!ticketId) return;
    const file = await pickChatPhoto();
    if (!file) return;
    const key = chat.add({ content: 'Photo', attachmentType: 'image', localUri: file.uri });
    try {
      const { url } = await wagApi.support.uploadAttachment(ticketId, file);
      const saved = await wagApi.support.sendMessage(ticketId, { content: 'Photo', attachmentUrl: url, attachmentType: 'image' });
      chat.settle(key, saved as unknown as ChatMsg);
      await refreshMessages();
    } catch {
      chat.drop(key);
      Alert.alert('Error', 'Could not send photo');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{ticket?.subject ?? (full.loading ? ' ' : 'Support')}</Text>
        {ticket && <Badge variant={STATUS_VARIANT[ticket.status] ?? 'default'} label={ticketStatusLabel(ticket.status)} />}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ChatThread
          // The first message sits above the chat, so the two are shown together.
          chat={{ ...chat, ready: chat.ready && (!!ticket || !full.loading) }}
          me={userId}
          what="your messages"
          failed={failed}
          onRetry={refreshMessages}
          header={ticket ? (
            <View style={styles.originalCard}>
              <Text style={styles.originalLabel}>Original message</Text>
              <Text style={styles.originalText}>{ticket.description}</Text>
            </View>
          ) : null}
          empty={
            <View style={styles.empty}>
              <Icon name="help" size={32} color={colors.textDisabled} />
              <Text style={styles.emptyText}>Our team will reply here shortly</Text>
            </View>
          }
        />
        <ChatComposer onSend={send} onPhoto={sendPhoto} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.borderLight, backgroundColor: colors.white },
  title: { flex: 1, fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  originalCard: { backgroundColor: colors.biscuitLighter, borderRadius: radii.lg, padding: spacing[3], marginBottom: spacing[3] },
  originalLabel: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  originalText: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textPrimary, lineHeight: 19 },
  empty: { alignItems: 'center', paddingTop: spacing[10] },
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: spacing[2] },
});
