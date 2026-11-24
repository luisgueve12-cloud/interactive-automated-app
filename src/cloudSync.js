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

export async function signUpWithEmail(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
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

export async function saveWorkspace(userId, workspaceData, nextRevision = 1) {
  const { data, error } = await supabase
    .from('workspaces')
    .upsert(
      {
        user_id: userId,
        data: workspaceData,
        revision: nextRevision,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select('data, revision, updated_at')
    .single();

  if (error) throw error;
  return data;
}
