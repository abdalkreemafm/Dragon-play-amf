import { getSupabaseBrowserClient } from './supabaseClient';
import { getTelegramRawInitData } from '../utils/telegram';
import { buildTelegramBootstrapRequest } from './telegramSessionRequest';

export interface TelegramBootstrapResult {
  ok: true;
  profileId: string;
  binding: 'create' | 'update';
}

export async function bootstrapTelegramSession(): Promise<TelegramBootstrapResult | null> {
  const initData = getTelegramRawInitData();
  const supabase = getSupabaseBrowserClient();
  if (!initData || !supabase) return null;

  const current = await supabase.auth.getSession();
  let session = current.data.session;
  if (!session) {
    const anonymous = await supabase.auth.signInAnonymously();
    if (anonymous.error || !anonymous.data.session) return null;
    session = anonymous.data.session;
  }

  const request = buildTelegramBootstrapRequest(initData, session.access_token);
  if (!request) return null;

  const response = await fetch('/api/telegram/bootstrap', {
    method: 'POST',
    headers: request.headers,
    body: request.body,
  });
  if (!response.ok) return null;
  return (await response.json()) as TelegramBootstrapResult;
}
