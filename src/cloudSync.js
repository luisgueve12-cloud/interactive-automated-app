import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabaseUrl = 'https://pjlprqlsbxinltrbtdaf.supabase.co';
const supabaseAnonKey = 'sb_publishable_S1sdFn5vL9hALOmLaK2v7Q_EovZYGsE';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data?.user ?? null;
}

export async function refreshSession() {
  const { data, error } = await supabase.auth.refreshSession();
  if (error) return null;
  return data?.session ?? null;
}

export async function signUpWithEmail(email, password, name = '') {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function loadWorkspace(userId) {
  const { data, error } = await supabase
    .from('workspaces')
    .select('data, revision, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export class WorkspaceConflictError extends Error {
  constructor() {
    super('This workspace changed in another tab or device. Reload to get the latest version, then try again.');
    this.name = 'WorkspaceConflictError';
  }
}

// Optimistic concurrency: the write only lands if the stored revision is still the one we loaded.
export async function saveWorkspace(userId, workspaceData, nextRevision = 1) {
  const row = { data: workspaceData, revision: nextRevision, updated_at: new Date().toISOString() };
  const table = supabase.from('workspaces');
  const query = nextRevision <= 1
    ? table.insert({ user_id: userId, ...row })
    : table.update(row).eq('user_id', userId).eq('revision', nextRevision - 1);
  const { data, error } = await query.select('data, revision, updated_at').maybeSingle();
  if (error) {
    if (error.code === '23505') throw new WorkspaceConflictError();
    throw error;
  }
  if (!data) throw new WorkspaceConflictError();
  return data;
}

export async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}
