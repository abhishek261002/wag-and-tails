import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, ScrollView, TextInput, TouchableOpacity,
  KeyboardAvoidingView, ActivityIndicator, Alert,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from '../src/components/Screen';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Appear, Bone, Icon, LiveDot, Photo } from '@wag/ui-mobile';
import type { AiChatMessage } from '@wag/shared-types';
import { wagApi, resolveMediaUrl } from '../src/lib/api';
import { peekCached, putCached, useCached } from '../src/lib/cached';
import { goBack } from '../src/lib/nav';
import { useDrWoofStore } from '../src/store/drWoof.store';
import { ChatBones } from '../src/components/ChatThread';
import { MeltList } from '../src/components/MeltList';
import { ReportAnswerSheet } from '../src/components/ReportAnswerSheet';

type Picked = { uri: string; name: string; type: string };
// `localPhoto` is the picture on this phone, shown until the saved copy (`imageUrl`) comes back from the server.
type ChatItem = AiChatMessage & { failed?: boolean; retryText?: string; retryPhoto?: Picked; localPhoto?: string };

const MAX_CHARS = 500;

/** The open chat, remembered until the app closes (never written to the phone). */
const CHAT_KEY = 'drwoof:chat';
type OpenChat = { sessionId: string | null; messages: ChatItem[] };

/**
 * Dr. Woof: one pet-care assistant that knows all of the customer's pets (profile, medical history, vaccinations,
 * care notes, grooming and walks) and can also answer general questions about animals. It only talks about pets
 * and animals; the server enforces that and the safety rules (no diagnoses or doses, emergencies go to a vet).
 */
export default function DrWoofScreen() {
  const petsList = useCached('pets', () => wagApi.pets.list(), { persist: true });
  const config = useCached('drwoof:config', () => wagApi.ai.drWoofConfig());
  const [messages, setMessages] = useState<ChatItem[]>(() => peekCached<OpenChat>(CHAT_KEY)?.messages ?? []);
  const [sessionId, setSessionId] = useState<string | null>(() => peekCached<OpenChat>(CHAT_KEY)?.sessionId ?? null);
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(() => !messages.length);
  // Going up empties the box where the customer types.
  const [cleared, setCleared] = useState(0);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(() => new Set());
  const listRef = useRef<FlatList<ChatItem>>(null);
  const inFlight = useRef(false);
  const fresh = useRef(new Set<string>()).current;
  // Goes up when the open chat changes, so a history that arrives late never replaces what was just sent.
  const turn = useRef(0);
  const opening = useRef(false);
  const [opened, setOpened] = useState(0);
  const consumeRequest = useDrWoofStore((st) => st.consume);
  const sessionRef = useRef<string | null>(null);
  sessionRef.current = sessionId;

  const start = useCallback((id: string | null, list: ChatItem[]) => {
    setSessionId(id);
    setMessages((cur) => (JSON.stringify(cur) === JSON.stringify(list) ? cur : list));
  }, []);
  useEffect(() => { putCached<OpenChat>(CHAT_KEY, { sessionId, messages: messages.filter((m) => !m.failed) }); }, [sessionId, messages]);

  const openSession = useCallback(async (id: string) => {
    const mine = ++turn.current;
    // The chat being left stays underneath, so it is still there if the other one cannot be opened.
    if (id !== sessionRef.current) { opening.current = true; setOpened((n) => n + 1); setLoadingHistory(true); }
    try {
      const history = await wagApi.ai.getSessionMessages(id);
      if (mine === turn.current) start(id, history as ChatItem[]);
    } catch {
      if (mine === turn.current) Alert.alert('Could not open this chat', 'Please check your connection and try again.');
    } finally {
      opening.current = false;
      if (mine === turn.current) setLoadingHistory(false);
    }
  }, [start]);

  // Coming back from the History screen: open the chosen chat, start a new one, or clear the open chat if it was deleted.
  useFocusEffect(useCallback(() => {
    const r = consumeRequest();
    if (!r) return;
    if (r.kind === 'open') openSession(r.sessionId);
    else if (r.kind === 'new' || (r.kind === 'deleted' && r.sessionId === sessionRef.current)) {
      turn.current += 1;
      setLoadingHistory(false);
      start(null, []); setCleared((n) => n + 1);
    }
  }, [consumeRequest, openSession, start]));

  useEffect(() => {
    // Pick the latest conversation back up.
    const mine = turn.current;
    (async () => {
      try {
        const sessions = await wagApi.ai.drWoofSessions();
        putCached('drwoof:sessions', sessions);
        const latest = sessions[0];
        if (latest) {
          const history = await wagApi.ai.getSessionMessages(latest.id);
          if (mine === turn.current) start(latest.id, history as ChatItem[]);
        } else if (mine === turn.current) start(null, []);
      } catch {
        // An empty chat is fine if history can't be loaded.
      } finally {
        if (mine === turn.current) setLoadingHistory(false);
      }
    })();
  }, [start]);

  const send = useCallback(async (raw: string, attached?: Picked | null) => {
    const text = raw.trim().slice(0, MAX_CHARS);
    // The ref guards against a double tap sending the same message twice before `sending` re-renders.
    if ((!text && !attached) || inFlight.current || opening.current) return;
    inFlight.current = true;
    turn.current += 1;
    const mine = turn.current;
    const chatId = sessionRef.current;
    setLoadingHistory(false);
    setCleared((n) => n + 1);
    setSending(true);

    const userMsg: ChatItem = {
      id: `tmp_${Date.now()}`,
      sessionId: chatId ?? '',
      role: 'user',
      content: text,
      refusalReason: null,
      suggestedActions: [],
      createdAt: new Date().toISOString(),
      localPhoto: attached?.uri,
    };
    fresh.add(userMsg.id);
    setMessages((prev) => [...prev.filter((m) => !m.failed), userMsg]);

    try {
      const uploaded = attached ? await wagApi.ai.uploadDrWoofImage(attached) : null;
      const res = await wagApi.ai.drWoof(text, chatId ?? undefined, uploaded?.url);
      // Another chat was opened meanwhile: the reply belongs to the one it was asked in.
      if (mine !== turn.current) return;
      setSessionId(res.sessionId);
      fresh.add(res.message.id);
      setMessages((prev) => [...prev, res.message]);
    } catch (err: any) {
      if (mine !== turn.current) return;
      const tooFast = err?.statusCode === 429 || /too quickly/i.test(err?.message ?? '');
      const id = `err_${Date.now()}`;
      fresh.add(id);
      setMessages((prev) => [
        ...prev,
        {
          id,
          sessionId: chatId ?? '',
          role: 'assistant',
          content: tooFast
            ? 'You are sending messages too quickly. Please wait a few minutes and try again.'
            : "I couldn't reach the server. Check your connection and tap Retry.",
          refusalReason: null,
          suggestedActions: [],
          createdAt: new Date().toISOString(),
          failed: !tooFast,
          retryText: text,
          retryPhoto: attached ?? undefined,
        },
      ]);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }, [fresh]);

  const newChat = () => {
    if (!messages.length) return;
    Alert.alert('Start a new chat?', 'Dr. Woof will not remember this conversation in the new one. Your pets\' records stay as they are.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'New chat', onPress: () => { turn.current += 1; start(null, []); setCleared((n) => n + 1); } },
    ]);
  };

  const pets = petsList.data ?? [];
  const names = pets.map((p) => p.name);
  const first = names[0] ?? 'my pet';
  const quick = [
    names.length ? `Are ${names.length > 1 ? "my pets'" : `${first}'s`} vaccinations up to date?` : 'When should puppies get their first vaccines?',
    names.length ? `What should I feed ${first}?` : 'How often should I groom my dog?',
    'My pet is scratching a lot. What could it be?',
    'What are safe treats for dogs and cats?',
  ];
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const lastAssistantId = newestFirst.find((m) => m.role === 'assistant')?.id;
  const sentId = newestFirst[0]?.role === 'user' ? newestFirst[0].id : undefined;
  useEffect(() => { if (sentId) listRef.current?.scrollToOffset({ offset: 0, animated: true }); }, [sentId]);
  const subtitle = petsList.loading ? ' ' : names.length ? `Knows ${names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`}` : 'Pet care questions, answered';

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back" style={styles.iconBtn}>
            <Icon name="back" size={22} color={colors.brandBrown} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <View style={styles.avatar}><Icon name="paw" size={18} color={colors.marigoldDark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Dr. Woof</Text>
              <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => router.push('/dr-woof-history' as any)} accessibilityLabel="Chat history" style={styles.iconBtn}>
            <Icon name="clock" size={20} color={colors.brandBrown} />
          </TouchableOpacity>
          <TouchableOpacity onPress={newChat} accessibilityLabel="New chat" style={styles.iconBtn} disabled={!messages.length}>
            <Icon name="plus" size={20} color={messages.length ? colors.brandBrown : colors.textDisabled} />
          </TouchableOpacity>
        </View>

        <MeltList key={opened} ready={!loadingHistory && (messages.length > 0 || !petsList.loading)} placeholder={<ChatBones what="your chat" />}>
          {messages.length === 0 ? (
            <ScrollView contentContainerStyle={styles.start} keyboardShouldPersistTaps="handled">
              <View style={styles.empty}>
                <View style={styles.bigAvatar}><Icon name="paw" size={34} color={colors.marigoldDark} /></View>
                <Text style={styles.emptyTitle}>Hi, I'm Dr. Woof</Text>
                <Text style={styles.emptySub}>
                  Ask me anything about your pets or animals in general: health, food, behaviour, grooming, medicines and more.
                  I'm not a vet, so for anything serious please see one.
                </Text>
                <View style={styles.quickWrap}>
                  {quick.map((q) => (
                    <TouchableOpacity key={q} style={styles.quick} onPress={() => send(q)} accessibilityLabel={q}>
                      <Text style={styles.quickText}>{q}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </ScrollView>
          ) : (
            // Drawn from the bottom up, so it opens on the newest message without scrolling there.
            <FlatList
              ref={listRef}
              inverted
              data={newestFirst}
              keyExtractor={(m) => m.id}
              contentContainerStyle={styles.list}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              initialNumToRender={10}
              maxToRenderPerBatch={8}
              windowSize={9}
              // The list is upside down, so its header is what sits under the newest message.
              ListHeaderComponent={
                sending ? (
                  <Appear style={styles.typingWrap}>
                    <View style={[styles.bubble, styles.aiBubble, styles.typing]}>
                      <View style={styles.typingDotBox}><LiveDot style={styles.typingDot} /></View>
                      <Text style={styles.typingText}>Dr. Woof is thinking…</Text>
                    </View>
                  </Appear>
                ) : null
              }
              renderItem={({ item }) => <Message msg={item} fresh={fresh} onSend={send} showActions={item.id === lastAssistantId && !sending} onReport={setReporting} reported={reported.has(item.id)} />}
            />
          )}
        </MeltList>

        <Text style={styles.disclaimer}>Dr. Woof gives general guidance and is not a substitute for a vet.</Text>
        <Composer cleared={cleared} sending={sending} photos={config.data ? !!config.data.imagesEnabled : config.loading ? null : false} onSend={send} />
      </KeyboardAvoidingView>
      <ReportAnswerSheet messageId={reporting} onClose={() => setReporting(null)} onReported={(id) => setReported((cur) => new Set(cur).add(id))} />
    </SafeAreaView>
  );
}

const Message = memo(function Message({ msg, fresh, onSend, showActions, onReport, reported }: {
  msg: ChatItem; fresh: Set<string>; onSend: (text: string, photo?: Picked | null) => void; showActions: boolean; onReport: (id: string) => void; reported: boolean;
}) {
  // Only a message added while the chat is open fades in, and only once.
  const [arrives] = useState(() => fresh.delete(msg.id));
  const picture = msg.localPhoto ?? resolveMediaUrl(msg.imageUrl);
  const body = (
    <>
      <View style={[styles.bubble, msg.role === 'user' ? styles.userBubble : styles.aiBubble, msg.failed && styles.errorBubble]}>
        {!!picture && <Photo uri={picture} style={styles.photo} recyclingKey={msg.id} accessibilityLabel="Photo you sent" />}
        {!!msg.content && <Text style={[styles.bubbleText, msg.role === 'user' ? styles.userText : styles.aiText, !!picture && { marginTop: spacing[2] }]} selectable>{msg.content}</Text>}
        {msg.failed && (!!msg.retryText || !!msg.retryPhoto) && (
          <TouchableOpacity onPress={() => onSend(msg.retryText ?? '', msg.retryPhoto)} style={styles.retryRow} accessibilityLabel="Retry">
            <Icon name="refresh" size={13} color={colors.error} />
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        )}
      </View>
      {msg.role === 'assistant' && !msg.id.startsWith('err_') && (
        reported ? <View style={styles.report}><Text style={styles.reportText}>Reported. Thank you.</Text></View> : (
          <TouchableOpacity onPress={() => onReport(msg.id)} style={styles.report} accessibilityRole="button" accessibilityLabel="Report this answer" hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}>
            <Icon name="alert" size={12} color={colors.textMuted} />
            <Text style={styles.reportText}>Report this answer</Text>
          </TouchableOpacity>
        )
      )}
      {msg.role === 'assistant' && showActions && (msg.suggestedActions?.length ?? 0) > 0 && (
        <View style={styles.suggestions}>
          {msg.suggestedActions.map((s: string) => (
            <TouchableOpacity key={s} style={styles.chip} onPress={() => onSend(s)} accessibilityLabel={s}>
              <Text style={styles.chipText}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </>
  );
  return arrives ? <Appear style={styles.message}>{body}</Appear> : <View style={styles.message}>{body}</View>;
});

/** Its own component, so typing redraws this bar and not the chat. `photos` is null until we know if they are allowed. */
const Composer = memo(function Composer({ cleared, sending, photos, onSend }: {
  cleared: number; sending: boolean; photos: boolean | null; onSend: (text: string, photo?: Picked | null) => void;
}) {
  const [input, setInput] = useState('');
  const [photo, setPhoto] = useState<Picked | null>(null);
  const [seen, setSeen] = useState(cleared);
  if (seen !== cleared) { setSeen(cleared); setInput(''); setPhoto(null); }

  const pickPhoto = async (fromCamera: boolean) => {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', fromCamera ? 'Allow camera access to take a photo.' : 'Allow photo access to share a picture with Dr. Woof.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = !res.canceled ? res.assets?.[0] : null;
    if (a) setPhoto({ uri: a.uri, name: a.fileName ?? 'photo.jpg', type: a.mimeType ?? 'image/jpeg' });
  };

  const choosePhoto = () => Alert.alert('Add a photo', 'Share a photo of your pet with Dr. Woof.', [
    { text: 'Take a photo', onPress: () => pickPhoto(true) },
    { text: 'Choose from gallery', onPress: () => pickPhoto(false) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const off = (!input.trim() && !photo) || sending;
  return (
    <>
      {!!photo && (
        <View style={styles.preview}>
          <Photo uri={photo.uri} style={styles.previewImg} />
          <Text style={styles.previewText}>Photo ready to send</Text>
          <TouchableOpacity onPress={() => setPhoto(null)} accessibilityLabel="Remove photo" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Icon name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}
      <View style={styles.inputBar}>
        {photos === null ? <Bone w={44} h={44} r={22} /> : photos && (
          <TouchableOpacity style={styles.attachBtn} onPress={choosePhoto} disabled={sending} accessibilityLabel="Add a photo">
            <Icon name="cam" size={20} color={colors.brandBrown} />
          </TouchableOpacity>
        )}
        <TextInput
          style={styles.textInput}
          value={input}
          onChangeText={setInput}
          placeholder="Ask Dr. Woof…"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_CHARS}
          accessibilityLabel="Message input"
        />
        <TouchableOpacity style={[styles.sendBtn, off && styles.sendBtnDisabled]} onPress={() => onSend(input, photo)} disabled={off} accessibilityLabel="Send message">
          {sending ? <ActivityIndicator size="small" color={colors.white} /> : <Icon name="send" size={19} color={colors.white} />}
        </TouchableOpacity>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[4], paddingVertical: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.borderLight, backgroundColor: colors.white },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginHorizontal: spacing[2] },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '800', color: colors.textPrimary },
  headerSub: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted },
  start: { padding: spacing[5], paddingBottom: spacing[4], flexGrow: 1 },
  // Upside down: paddingTop is the space under the newest message. The space between messages belongs to each message.
  list: { paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[5] - spacing[3], flexGrow: 1, justifyContent: 'flex-end' },
  message: { paddingTop: spacing[3] },
  typingWrap: { paddingTop: spacing[6] },
  empty: { alignItems: 'center', paddingTop: spacing[8] },
  bigAvatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: 'Inter', fontSize: typography.fontSize.xl, fontWeight: '800', color: colors.textPrimary, marginTop: spacing[4] },
  emptySub: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted, textAlign: 'center', marginTop: spacing[2], maxWidth: 310, lineHeight: 20 },
  quickWrap: { marginTop: spacing[6], width: '100%', gap: spacing[2] },
  quick: { backgroundColor: colors.white, borderRadius: radii.lg, padding: spacing[3], borderWidth: 1, borderColor: colors.borderLight },
  quickText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textSecondary },
  bubble: { maxWidth: '86%', borderRadius: radii.xl, padding: spacing[4] },
  userBubble: { backgroundColor: colors.brandBrown, alignSelf: 'flex-end', borderBottomRightRadius: radii.xs },
  aiBubble: { backgroundColor: colors.white, alignSelf: 'flex-start', borderBottomLeftRadius: radii.xs, borderWidth: 1, borderColor: colors.borderLight },
  errorBubble: { backgroundColor: colors.errorLight, borderColor: colors.error },
  typing: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  typingDotBox: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  typingDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.marigold },
  typingText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted },
  bubbleText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, lineHeight: 22 },
  userText: { color: colors.white },
  aiText: { color: colors.textPrimary },
  retryRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing[2] },
  retryText: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, fontWeight: '700', color: colors.error },
  report: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: spacing[1], marginLeft: spacing[1], paddingVertical: spacing[1] },
  reportText: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2], maxWidth: '92%' },
  chip: { backgroundColor: colors.marigoldBg, borderRadius: radii.xl, paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  chipText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.marigoldDark, fontWeight: '600' },
  photo: { width: 200, height: 150, borderRadius: radii.lg, backgroundColor: colors.biscuitLight },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2], backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.borderLight },
  previewImg: { width: 44, height: 44, borderRadius: radii.md },
  previewText: { flex: 1, fontFamily: 'Inter', fontSize: 13, color: colors.textSecondary },
  attachBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing[1] },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing[3], padding: spacing[4], paddingTop: spacing[2], backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.borderLight },
  textInput: { flex: 1, borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.xl, paddingHorizontal: spacing[4], paddingVertical: spacing[3], fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textPrimary, maxHeight: 110 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { opacity: 0.4 },
});
