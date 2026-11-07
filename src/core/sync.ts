/**
 * Account sync. The app stays local-first: everything is saved on the device as before,
 * and a copy is kept in the learner's account so other devices can pick it up.
 * Only runs when the app is built with the account settings (see .env.example).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { PROGRESS_KEYS, useStore } from './store';
import { mergeSnapshots, type Snapshot } from './merge';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const accounts: SupabaseClient | null = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

export interface SyncState {
  status: 'off' | 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';
  email?: string;
  lastSynced?: string;
  error?: string;
}

let state: SyncState = { status: accounts ? 'signed-out' : 'off' };
const listeners = new Set<() => void>();
const setState = (next: Partial<SyncState>) => {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
};
export const useSync = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );

let userId: string | null = null;
let lastPushed = '';
let applying = false;
let timer: number | undefined;

function snapshot(): Snapshot {
  const s = useStore.getState();
  return { savedAt: new Date().toISOString(), ...(Object.fromEntries(PROGRESS_KEYS.map((k) => [k, s[k]])) as Omit<Snapshot, 'savedAt'>) };
}

/** Compares content only, ignoring when the copy was taken. */
const fingerprint = (s: Snapshot) => JSON.stringify({ ...s, savedAt: undefined });

async function push(data: Snapshot) {
  if (!accounts || !userId) return;
  const print = fingerprint(data);
  if (print === lastPushed) return setState({ status: 'synced', lastSynced: new Date().toISOString() });
  setState({ status: 'syncing' });
  const { error } = await accounts.from('progress').upsert({ user_id: userId, data, updated_at: new Date().toISOString() });
  if (error) return setState({ status: navigator.onLine ? 'error' : 'offline', error: error.message });
  lastPushed = print;
  setState({ status: 'synced', lastSynced: new Date().toISOString(), error: undefined });
}

/** Pulls the account's copy, merges it with this device's, and saves the result to both. */
export async function syncNow() {
  if (!accounts || !userId) return;
  if (!navigator.onLine) return setState({ status: 'offline' });
  setState({ status: 'syncing' });
  const { data: row, error } = await accounts.from('progress').select('data').eq('user_id', userId).maybeSingle();
  if (error) return setState({ status: 'error', error: error.message });
  const local = snapshot();
  const merged = row?.data ? mergeSnapshots(local, row.data as Snapshot) : local;
  if (fingerprint(merged) !== fingerprint(local)) {
    applying = true;
    const { savedAt: _ignored, ...progress } = merged;
    useStore.setState(progress);
    applying = false;
  }
  await push(merged);
}

const friendly = (message: string) =>
  /fetch|network|load failed/i.test(message) ? "Couldn't reach the account service. Check your connection and try again." : message;

function explain(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first: open the link Supabase sent you, then sign in.';
  if (/signups? not allowed|signup is disabled/i.test(message)) return 'New accounts are switched off for this Primer.';
  if (/already registered/i.test(message)) return 'There’s already an account with this email. Sign in instead.';
  if (/rate limit/i.test(message)) return 'Too many attempts. Wait a few minutes, then try again.';
  return friendly(message);
}

export async function signIn(email: string, password: string) {
  if (!accounts) throw new Error('Accounts aren’t set up for this copy of Primer.');
  const { error } = await accounts.auth.signInWithPassword({ email, password });
  if (error) throw new Error(explain(error.message));
}

/** Creates the account. Returns true when the email still needs confirming. */
export async function createAccount(email: string, password: string): Promise<boolean> {
  if (!accounts) throw new Error('Accounts aren’t set up for this copy of Primer.');
  const { data, error } = await accounts.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  if (error) throw new Error(explain(error.message));
  return !data.session;
}

export async function signOut() {
  await accounts?.auth.signOut();
}

/** Starts syncing: on sign-in, on reconnecting, on returning to the app, and shortly after each change. */
let started = false;
export function startSync() {
  if (!accounts || started) return;
  started = true;
  accounts.auth.onAuthStateChange((event, session) => {
    const id = session?.user.id ?? null;
    if (!id) {
      userId = null;
      lastPushed = '';
      return setState({ status: 'signed-out', email: undefined, lastSynced: undefined });
    }
    const isNew = id !== userId;
    userId = id;
    setState({ email: session?.user.email });
    // Supabase advises not awaiting other calls inside this callback.
    if (isNew || event === 'SIGNED_IN') setTimeout(syncNow, 0);
  });
  useStore.subscribe(() => {
    if (applying || !userId) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => push(snapshot()), 1500);
  });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow());
}
