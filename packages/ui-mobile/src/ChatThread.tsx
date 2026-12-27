import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { colors, radii, spacing } from '@wag/design-tokens';
import { orderMessages } from '@wag/shared-types';
import { Appear, Bone, Bones, Icon, ListState, MeltList, Photo, peekCached, putCached } from './index';

// The support chat and the chat with a groomer or walker: one list, one set of bubbles, one place to type.

export interface ChatMsg {
  id: string;
  senderId: string;
  senderName?: string | null;
  senderRole?: string | null;
  content: string;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  sentAt: string;
  /** Stays the same when a message just sent gets its real id, so its bubble is not drawn again. */
  key?: string;
  /** Sent from here, not confirmed yet. */
  pending?: boolean;
  /** The picture on this phone, shown instead of downloading our own photo back. */
  localUri?: string;
}

const keyOf = (m: ChatMsg) => m.key ?? m.id;
const same = (a: ChatMsg, b: ChatMsg) =>
  a.content === b.content && (a.attachmentUrl ?? null) === (b.attachmentUrl ?? null) && (a.senderName ?? null) === (b.senderName ?? null);

/** Adds what the server sent. Gives back the very same list when there is nothing new, so polling redraws nothing. */
function merge(prev: ChatMsg[], incoming: ChatMsg[], me: string | null, matchPending: boolean): ChatMsg[] {
  const byId = new Map(prev.map((m) => [m.id, m]));
  let changed = false;
  for (const m of incoming) {
    const cur = byId.get(m.id);
    if (cur && same(cur, m)) continue;
    changed = true;
    if (cur) { byId.set(m.id, { ...m, key: cur.key, localUri: cur.localUri }); continue; }
    // Our own message can come back over the live connection before the answer to sending it does.
    const mine = matchPending && m.senderId === me
      ? [...byId.values()].find((p) => p.pending && p.content === m.content && (p.attachmentType ?? null) === (m.attachmentType ?? null))
      : undefined;
    if (mine) byId.delete(mine.id);
    byId.set(m.id, { ...m, key: mine?.key, localUri: mine?.localUri });
  }
  return changed ? orderMessages([...byId.values()]) : prev;
}

export interface Chat {
  /** Oldest first. */
  messages: ChatMsg[];
  /** The server has answered at least once, now or on an earlier visit. */
  ready: boolean;
  fresh: Set<string>;
  /** The messages the server listed. */
  receive: (list: ChatMsg[]) => void;
  /** One message that just arrived. */
  arrive: (m: ChatMsg) => void;
  /** Shows a message being sent; returns its key for `settle` or `drop`. */
  add: (m: Pick<ChatMsg, 'content' | 'attachmentType' | 'localUri'>) => string;
  settle: (key: string, saved: ChatMsg | undefined) => void;
  drop: (key: string) => void;
}

/** Remembered until the app closes (never written to the phone), so a chat opens with its messages already there. */
export function useChat(cacheKey: string, me: string | null): Chat {
  const [messages, setMessages] = useState<ChatMsg[]>(() => peekCached<ChatMsg[]>(cacheKey) ?? []);
  const [ready, setReady] = useState(() => peekCached(cacheKey) !== undefined);
  const now = useRef({ list: messages, ready }).current;
  const fresh = useRef(new Set<string>()).current;

  // These never change while the chat is open, so the screen can hand them to its live connection once.
  const actions = useMemo(() => {
    const show = (next: ChatMsg[]) => {
      if (next === now.list) return;
      if (now.ready) {
        const had = new Set(now.list.map(keyOf));
        next.forEach((m) => { if (!had.has(keyOf(m))) fresh.add(keyOf(m)); });
      }
      now.list = next;
      setMessages(next);
    };
    const remember = () => { if (now.ready) putCached(cacheKey, now.list.filter((m) => !m.pending)); };
    return {
      receive: (list: ChatMsg[]) => {
        show(merge(now.list, list, me, now.ready));
        now.ready = true;
        setReady(true);
        remember();
      },
      arrive: (m: ChatMsg) => { show(merge(now.list, [m], me, now.ready)); remember(); },
      add: (m: Pick<ChatMsg, 'content' | 'attachmentType' | 'localUri'>) => {
        const key = `sending_${Date.now()}`;
        const last = now.list[now.list.length - 1];
        // Never above the last message, even if this phone's clock is slow.
        const at = Math.max(Date.now(), last ? new Date(last.sentAt).getTime() + 1 || 0 : 0);
        show([...now.list, { ...m, id: key, key, senderId: me ?? '', sentAt: new Date(at).toISOString(), pending: true }]);
        return key;
      },
      settle: (key: string, saved: ChatMsg | undefined) => {
        if (!saved?.id) return;
        const rest = now.list.filter((m) => !(m.pending && m.key === key));
        if (rest.length === now.list.length) return;
        const mine = now.list.find((m) => m.pending && m.key === key);
        show(rest.some((m) => m.id === saved.id) ? rest : orderMessages([...rest, { ...saved, key, localUri: mine?.localUri }]));
        remember();
      },
      drop: (key: string) => show(now.list.filter((m) => !(m.pending && m.key === key))),
    };
  }, [cacheKey, me, now, fresh]);
  return { messages, ready, fresh, ...actions };
}

const Bubble = memo(function Bubble({ m, me, fresh, mediaUrl }: { m: ChatMsg; me: string | null; fresh: Set<string>; mediaUrl: (url: string | null | undefined) => string | undefined }) {
  // Only a message that arrives while the chat is open fades in, and only once.
  const [arrives] = useState(() => fresh.delete(keyOf(m)));
  const mine = m.senderId === me;
  const body = m.senderRole === 'system' ? (
    <Text style={styles.systemMsg}>{m.content}</Text>
  ) : (
    <View style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleThem]}>
      {!mine && <Text style={styles.senderName}>{m.senderName}</Text>}
      {m.attachmentType === 'image' && (m.localUri || m.attachmentUrl) ? (
        <View>
          <Photo uri={m.localUri ?? mediaUrl(m.attachmentUrl)} style={styles.attachmentImage} recyclingKey={keyOf(m)} />
          {m.pending && <View style={styles.sendingPhoto}><ActivityIndicator color={colors.white} /></View>}
        </View>
      ) : (
        <Text style={[styles.msgText, mine && styles.msgTextMe]}>{m.content}</Text>
      )}
      <Text style={[styles.time, mine && styles.timeMe]}>
        {new Date(m.sentAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
  );
  return arrives ? <Appear>{body}</Appear> : body;
});

export const ChatBones = ({ what }: { what: string }) => (
  <Bones what={what} style={styles.bones}>
    <Bone w="62%" h={58} r={radii.xl} />
    <Bone w="46%" h={58} r={radii.xl} style={{ alignSelf: 'flex-end' }} />
    <Bone w="70%" h={76} r={radii.xl} />
  </Bones>
);

/**
 * The messages. The list is drawn from the bottom up (`inverted`), so it opens on the newest message without
 * scrolling there, stays put when the keyboard opens, and does not move while someone reads older messages.
 */
export function ChatThread({ mediaUrl, chat, me, what, header, empty, failed, onRetry }: {
  /** The app's resolveMediaUrl: makes the full address of a picture kept on our server. */
  mediaUrl: (url: string | null | undefined) => string | undefined;
  chat: Chat; me: string | null; what: string; header?: React.ReactElement | null; empty: React.ReactNode; failed: boolean; onRetry: () => void;
}) {
  const listRef = useRef<FlatList<ChatMsg>>(null);
  const { messages, ready, fresh } = chat;
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const newest = newestFirst[0];
  const sentKey = newest?.pending ? newest.key : undefined;
  useEffect(() => { if (sentKey) listRef.current?.scrollToOffset({ offset: 0, animated: true }); }, [sentKey]);

  const renderItem = useCallback(({ item }: { item: ChatMsg }) => <Bubble m={item} me={me} fresh={fresh} mediaUrl={mediaUrl} />, [me, fresh, mediaUrl]);

  return (
    <MeltList ready={ready || failed} placeholder={<ChatBones what={what} />}>
      {!ready && failed ? (
        <ListState loading={false} failed onRetry={onRetry} what={what} />
      ) : messages.length === 0 ? (
        <ScrollView contentContainerStyle={styles.list}>{header}{empty}</ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          inverted
          data={newestFirst}
          keyExtractor={keyOf}
          renderItem={renderItem}
          // A short chat still starts at the top of the page.
          contentContainerStyle={[styles.list, styles.listUp]}
          ListFooterComponent={header}
          maintainVisibleContentPosition={KEEP_PLACE}
          showsVerticalScrollIndicator={false}
          initialNumToRender={14}
          maxToRenderPerBatch={10}
          windowSize={9}
        />
      )}
    </MeltList>
  );
}
const KEEP_PLACE = { minIndexForVisible: 0, autoscrollToTopThreshold: 120 };

/** Its own component, so typing redraws this bar and not the messages. */
export function ChatComposer({ disabled = false, onSend, onPhoto }: {
  disabled?: boolean;
  /** False puts the text back in the box. */
  onSend: (text: string) => Promise<boolean>;
  onPhoto: () => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const off = !text.trim() || busy || disabled;

  const send = async () => {
    if (off) return;
    const content = text.trim();
    setBusy(true);
    setText('');
    if (!(await onSend(content))) setText((cur) => (cur.trim() ? `${content}\n${cur}` : content));
    setBusy(false);
  };
  const photo = async () => { setBusy(true); try { await onPhoto(); } finally { setBusy(false); } };

  return (
    <View style={styles.inputRow}>
      <TouchableOpacity style={styles.attachBtn} onPress={photo} disabled={busy || disabled} accessibilityLabel="Attach photo">
        <Icon name="cam" size={20} color={colors.textMuted} />
      </TouchableOpacity>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder="Type a message…"
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={500}
        accessibilityLabel="Message input"
      />
      <TouchableOpacity style={[styles.sendBtn, off && styles.sendBtnDisabled]} onPress={send} disabled={off} accessibilityLabel="Send message">
        <Icon name="send" size={18} color={colors.white} />
      </TouchableOpacity>
    </View>
  );
}

/** Asks for photo access and lets the person pick one. Null when nothing was picked. */
export async function pickChatPhoto(): Promise<{ uri: string; name: string; type: string } | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Permission needed', 'Allow photo access to share a picture.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  const asset = result.canceled ? null : result.assets?.[0];
  return asset ? { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' } : null;
}

const styles = StyleSheet.create({
  list: { padding: spacing[4], gap: spacing[2] },
  listUp: { flexGrow: 1, justifyContent: 'flex-end' },
  bones: { padding: spacing[4], gap: spacing[2] },
  systemMsg: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, textAlign: 'center', fontStyle: 'italic', marginVertical: spacing[2] },
  bubble: { maxWidth: '80%', borderRadius: radii.xl, padding: spacing[3] },
  bubbleMe: { backgroundColor: colors.brandBrown, alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: colors.white, alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.borderLight },
  senderName: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.textMuted, marginBottom: 3 },
  msgText: { fontFamily: 'Inter', fontSize: 15, color: colors.textPrimary },
  msgTextMe: { color: colors.white },
  attachmentImage: { width: 200, height: 200, borderRadius: radii.lg },
  sendingPhoto: { ...(StyleSheet.absoluteFill as object), borderRadius: radii.lg, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  time: { fontFamily: 'Inter', fontSize: 10, color: colors.textMuted, marginTop: 4, textAlign: 'right' },
  timeMe: { color: 'rgba(255,255,255,0.6)' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing[2], padding: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white },
  attachBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, backgroundColor: colors.canvas, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, paddingHorizontal: spacing[4], paddingVertical: spacing[2], fontFamily: 'Inter', fontSize: 15, color: colors.textPrimary, maxHeight: 100 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: colors.borderMedium },
});
