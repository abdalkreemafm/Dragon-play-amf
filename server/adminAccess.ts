import type { SupabaseClient } from '@supabase/supabase-js';

export interface AdminAccessRequest {
  headers?: Record<string, string | string[] | undefined>;
}

export interface AdminProfile {
  id: string;
  role: 'admin';
}

export class AdminAccessError extends Error {
  readonly code: 'MISSING_AUTHORIZATION' | 'INVALID_SUPABASE_SESSION' | 'ADMIN_PROFILE_NOT_FOUND' | 'ADMIN_REQUIRED';

  constructor(code: AdminAccessError['code']) {
    super(code);
    this.name = 'AdminAccessError';
    this.code = code;
  }
}

function headerValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export async function requireAdminProfile(
  req: AdminAccessRequest,
  supabase: SupabaseClient,
): Promise<AdminProfile> {
  const authorization = headerValue(req.headers?.authorization);
  if (!authorization.startsWith('Bearer ')) {
    throw new AdminAccessError('MISSING_AUTHORIZATION');
  }

  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) {
    throw new AdminAccessError('MISSING_AUTHORIZATION');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    throw new AdminAccessError('INVALID_SUPABASE_SESSION');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    throw new AdminAccessError('ADMIN_PROFILE_NOT_FOUND');
  }
  if (profile.role !== 'admin') {
    throw new AdminAccessError('ADMIN_REQUIRED');
  }

  return { id: String(profile.id), role: 'admin' };
}
