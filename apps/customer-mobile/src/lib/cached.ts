import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';

/**
 * Remembers what the server last said, so a screen opens with its content already there and quietly updates itself,
 * instead of starting empty and jumping. Everything is wiped on sign-out (clearCached).
 */
const STORE_KEY = 'wag_screen_cache_v1';
const memory = new Map<string, unknown>();
const saved = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Goes up on sign-out: an answer that was on its way for the previous account is then dropped. */
let account = 0;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const out: Record<string, unknown> = {};
    saved.forEach((k) => { out[k] = memory.get(k); });
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(out)).catch(() => {});
  }, 800);
}

/** Reads the saved answers from the phone. Called once while the opening screen is up. */
export async function restoreCached() {
  const mine = account;
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw || mine !== account) return;
    for (const [k, v] of Object.entries(JSON.parse(raw))) {
      if (!memory.has(k)) { memory.set(k, v); saved.add(k); listeners.get(k)?.forEach((go) => go()); }
    }
  } catch { /* start empty */ }
}

export async function clearCached() {
  account += 1;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  memory.clear();
  saved.clear();
  await AsyncStorage.removeItem(STORE_KEY).catch(() => {});
}

export const peekCached = <T,>(key: string) => memory.get(key) as T | undefined;

/** Puts an answer in the cache. Returns without redrawing anything when nothing changed. */
export function putCached<T>(key: string, value: T, persist = false) {
  if (persist) saved.add(key);
  if (memory.has(key) && same(memory.get(key), value)) return;
  memory.set(key, value);
  listeners.get(key)?.forEach((go) => go());
  if (saved.has(key)) scheduleSave();
}

/** Fetches into the cache ahead of time. Never throws. */
export async function warmCached<T>(key: string, fetcher: () => Promise<T>, persist = false) {
  const mine = account;
  try { const v = await fetcher(); if (mine === account) putCached(key, v, persist); } catch { /* the screen asks again itself */ }
}

/** Less than this away does not count: permission questions, the photo picker and the payment window all leave the app briefly. */
const AWAY_MS = 15_000;
let leftAt = 0;
const returns = new Set<() => void>();
AppState.addEventListener('change', (state) => {
  if (state !== 'active') { leftAt ||= Date.now(); return; }
  const away = leftAt ? Date.now() - leftAt : 0;
  leftAt = 0;
  if (away >= AWAY_MS) returns.forEach((go) => go());
});
/** Runs `go` when the customer comes back to the app after a while. Returns the way to stop. */
export function onAppReturn(go: () => void) {
  returns.add(go);
  return () => { returns.delete(go); };
}

export interface Cached<T> {
  /** The last answer, straight away if there is one. `undefined` means the server has never answered. */
  data: T | undefined;
  /** Nothing to show yet and still asking: the only time to show placeholders. */
  loading: boolean;
  /** The last request failed (data may still hold the older answer). */
  failed: boolean;
  refresh: () => Promise<void>;
  /** Change the shown data at once, before the server confirms. */
  set: (next: T | ((cur: T | undefined) => T)) => void;
}

/**
 * `key` names the answer (include ids and filters); null means "not yet" and does nothing.
 * It asks again each time the screen comes into view, and every `pollMs` while it stays in view.
 * `persist` also keeps it for the next time the app is opened: only for small, everyday answers, never codes or tokens.
 */
export function useCached<T>(key: string | null, fetcher: () => Promise<T>, { persist = false, pollMs }: { persist?: boolean; pollMs?: number } = {}): Cached<T> {
  const [, redraw] = useState(0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const turn = useRef(0);
  const asking = useRef(false);
  const drawn = useRef<unknown>(undefined);
  drawn.current = key ? memory.get(key) : undefined;

  useEffect(() => {
    if (!key) return;
    const go = () => redraw((n) => n + 1);
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(go);
    // An answer that landed between drawing and subscribing would otherwise be missed.
    if (memory.get(key) !== drawn.current) go();
    return () => { listeners.get(key)?.delete(go); };
  }, [key]);

  const refresh = useCallback(async () => {
    if (!key) return;
    const mine = ++turn.current;
    const who = account;
    asking.current = true;
    try {
      const v = await fetchRef.current();
      // Only the newest request may write: a slow old answer must not replace a newer one.
      if (mine !== turn.current || who !== account) return;
      putCached(key, v, persist);
      setFailedKey(null);
    } catch {
      if (mine === turn.current && who === account) setFailedKey(key);
    } finally {
      if (mine === turn.current) asking.current = false;
    }
  }, [key, persist]);

  useFocusEffect(useCallback(() => {
    refresh();
    const stop = onAppReturn(refresh);
    if (!pollMs) return stop;
    // One question at a time: on a slow line a new one would otherwise throw the last answer away, for ever.
    const t = setInterval(() => { if (!asking.current) refresh(); }, pollMs);
    return () => { stop(); clearInterval(t); };
  }, [refresh, pollMs]));

  const set = useCallback((next: T | ((cur: T | undefined) => T)) => {
    if (!key) return;
    asking.current = false;
    turn.current += 1; // an answer already on its way is older than this change
    putCached(key, typeof next === 'function' ? (next as (c: T | undefined) => T)(memory.get(key) as T | undefined) : next, persist);
  }, [key, persist]);

  const data = key ? (memory.get(key) as T | undefined) : undefined;
  const failed = !!key && failedKey === key;
  return { data, loading: data === undefined && !failed, failed, refresh, set };
}

/**
 * useState that starts from the last answer of this session and keeps the newest one, so a page opened again is complete
 * at once. For pages that fetch and keep their own state; null means the server has never answered.
 */
export function useRemembered<T>(key: string) {
  const [value, setValue] = useState<T | null>(() => peekCached<T>(key) ?? null);
  useEffect(() => { if (value !== null) putCached(key, value); }, [key, value]);
  return [value, setValue] as const;
}
