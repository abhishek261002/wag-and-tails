import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { colors, spacing } from '@wag/design-tokens';
import { Icon, BackArrow } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { peekCached, putCached } from '../../src/lib/cached';
import { useAuthStore } from '../../src/store/auth.store';
import { goBack } from '../../src/lib/nav';
import { ChatComposer, ChatThread, pickChatPhoto, useChat, type ChatMsg } from '../../src/components/ChatThread';

export default function MessagingScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const userId = useAuthStore((s) => s.userId);
  const chat = useChat(`chat:${bookingId}`, userId);
  const { receive, arrive } = chat;
  const [conversationId, setConversationId] = useState<string | null>(() => peekCached<string>(`chat-id:${bookingId}`) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Fetch messages for a known conversation
  const refreshMessages = useCallback(async (convId: string) => {
    try {
      receive((await wagApi.messaging.getMessages(convId)) as unknown as ChatMsg[]);
      setFailed(false);
    } catch { setFailed(true); }
  }, [receive]);

  // Get-or-create conversation, join the booking's realtime room for
  // live delivery, and keep a 4s poll running as a fallback — same
  // primary-socket/fallback-poll pattern used by the live tracking screen.
  useEffect(() => {
    if (!bookingId) return;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let left = false;

    wagApi.realtime.connect();
    wagApi.realtime.joinBooking(bookingId);

    const offMessage = wagApi.realtime.on('message:sent', (payload: any) => {
      if (payload.bookingId !== bookingId) return;
      arrive({ ...payload, id: payload.messageId });
    });

    wagApi.messaging.getOrCreateConversation(bookingId)
      .then((conv: any) => {
        if (left) return;
        setConversationId(conv.id);
        putCached(`chat-id:${bookingId}`, conv.id);
        refreshMessages(conv.id);
        // Start polling now that we have a real conv ID
        pollTimer = setInterval(() => refreshMessages(conv.id), 4000);
      })
      .catch(() => { if (!left) setFailed(true); });

    return () => {
      left = true;
      if (pollTimer) clearInterval(pollTimer);
      offMessage();
      wagApi.realtime.disconnect();
    };
  }, [bookingId, refreshMessages, arrive, attempt]);

  const send = async (content: string) => {
    if (!conversationId) return false;
    const key = chat.add({ content });
    try {
      const saved = await wagApi.messaging.sendMessage({ conversationId, content });
      chat.settle(key, saved as unknown as ChatMsg);
      await refreshMessages(conversationId);
      return true;
    } catch {
      chat.drop(key);
      return false; // the text goes back in the box
    }
  };

  const sendPhoto = async () => {
    if (!conversationId) return;
    const file = await pickChatPhoto();
    if (!file) return;
    const key = chat.add({ content: 'Photo', attachmentType: 'image', localUri: file.uri });
    try {
      const { url } = await wagApi.messaging.uploadAttachment(conversationId, file);
      const saved = await wagApi.messaging.sendMessage({ conversationId, content: 'Photo', attachmentUrl: url, attachmentType: 'image' });
      chat.settle(key, saved as unknown as ChatMsg);
      await refreshMessages(conversationId);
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
        <Text style={styles.title}>Messages</Text>
        <View style={{ width: 50 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ChatThread
          chat={chat}
          me={userId}
          what="your messages"
          failed={failed}
          onRetry={() => setAttempt((n) => n + 1)}
          empty={
            <View style={styles.empty}>
              <Icon name="chat" size={32} color={colors.textDisabled} />
              <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
            </View>
          }
        />
        <ChatComposer disabled={!conversationId} onSend={send} onPhoto={sendPhoto} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.borderLight, backgroundColor: colors.white },
  title: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: spacing[2] },
});
