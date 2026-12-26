export interface AdminSubmission {
  id: number;
  rawUrl: string;
  normalizedUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  fetchedTitle: string | null;
  fetchedDescription: string | null;
  fetchedCoverUrl: string | null;
  detectedLaunchMode: 'iframe' | 'new-tab';
  fetchStatus: 'pending' | 'fetching' | 'ok' | 'timeout' | 'error';
  fetchError: string | null;
  emailStatus: 'pending' | 'sent' | 'failed' | 'skipped';
  emailError: string | null;
  approvedGameId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminGame {
  id: string;
  kind: 'builtin' | 'external';
  title: string;
  shortTitle: string;
  description: string;
  tagline: string;
  heroSubhead: string | null;
  heroDescription: string | null;
  summary: string;
  categories: string[];
  highlights: string[];
  playersLabel: string;
  controlLabel: string;
  ctaLabel: string;
  accentTone: string;
  posterTone: string;
  posterTitle: string;
  posterSubtitle: string;
  badgeLabel: string;
  screenshotUrl: string;
  heroImageUrl: string;
  externalUrl: string | null;
  launchMode: 'iframe' | 'new-tab' | null;
  status: 'published' | 'hidden';
  heroSlot: number;
  sortOrder: number;
  healthStatus: 'unchecked' | 'ok' | 'broken' | 'timeout';
  healthHttpCode: number | null;
  healthError: string | null;
  healthCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSettings {
  notifyEnabled: boolean;
  notifyMode: 'auto' | 'smtp' | 'webhook';
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpPassConfigured: boolean;
  notifyTo: string;
  notifyWebhookUrl: string;
  notifyWebhookToken: string;
  notifyWebhookTokenConfigured: boolean;
  coverFallbackUrl: string;
  coverFallbackToken: string;
  coverFallbackTokenConfigured: boolean;
  detectedClientIp?: string;
  hasXRealIp?: boolean;
  hasXForwardedFor?: boolean;
}

const MAX_COVER_UPLOAD_BYTES = 3 * 1024 * 1024;

async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<T> {
  const res = await fetchImpl(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body && !(init.body instanceof Blob)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(init.headers || {}),
    },
  });

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }

  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `请求失败 (HTTP ${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export function fetchAdminSession(fetchImpl: typeof fetch = globalThis.fetch) {
  return requestJson<{ authenticated: boolean; bootstrapActive: boolean }>(
    '/api/admin/session',
    { method: 'GET' },
    fetchImpl,
  );
}

export function adminLogin(
  password: string,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; bootstrapActive: boolean }>(
    '/api/admin/login',
    { method: 'POST', body: JSON.stringify({ password }) },
    fetchImpl,
  );
}

export function adminLogout(fetchImpl: typeof fetch = globalThis.fetch) {
  return requestJson<{ ok: boolean }>(
    '/api/admin/logout',
    { method: 'POST', body: JSON.stringify({}) },
    fetchImpl,
  );
}

export function updateAdminPassword(
  currentPassword: string,
  newPassword: string,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; bootstrapActive: boolean }>(
    '/api/admin/password',
    { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) },
    fetchImpl,
  );
}

export function fetchAdminSubmissions(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending',
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ submissions: AdminSubmission[]; pendingCount: number }>(
    `/api/admin/submissions?status=${encodeURIComponent(status)}`,
    { method: 'GET' },
    fetchImpl,
  );
}

export function refetchAdminSubmission(
  id: number,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; submission: AdminSubmission }>(
    `/api/admin/submissions/${id}/refetch`,
    { method: 'POST', body: JSON.stringify({}) },
    fetchImpl,
  );
}

export function approveAdminSubmission(
  id: number,
  overrides: Record<string, unknown>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; game: AdminGame; submission: AdminSubmission }>(
    `/api/admin/submissions/${id}/approve`,
    { method: 'POST', body: JSON.stringify(overrides) },
    fetchImpl,
  );
}

export function rejectAdminSubmission(
  id: number,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; submission: AdminSubmission }>(
    `/api/admin/submissions/${id}/reject`,
    { method: 'POST', body: JSON.stringify({}) },
    fetchImpl,
  );
}

export function fetchAdminGames(fetchImpl: typeof fetch = globalThis.fetch) {
  return requestJson<{ games: AdminGame[] }>(
    '/api/admin/games',
    { method: 'GET' },
    fetchImpl,
  );
}

export function createAdminGame(
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; game: AdminGame }>(
    '/api/admin/games',
    { method: 'POST', body: JSON.stringify(payload) },
    fetchImpl,
  );
}

export function patchAdminGame(
  id: string,
  patch: Record<string, unknown>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; game: AdminGame }>(
    `/api/admin/games/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
    fetchImpl,
  );
}

export function reorderAdminGames(
  orderedIds: string[],
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; games: AdminGame[] }>(
    '/api/admin/games/reorder',
    { method: 'PUT', body: JSON.stringify({ orderedIds }) },
    fetchImpl,
  );
}

export function deleteAdminGame(
  id: string,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean }>(
    `/api/admin/games/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    fetchImpl,
  );
}

export function checkAllExternalGamesHealth(
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{
    ok: boolean;
    checkedCount: number;
    brokenCount: number;
    timeoutCount: number;
    games: AdminGame[];
  }>(
    '/api/admin/games/check-health',
    { method: 'POST', body: JSON.stringify({}) },
    fetchImpl,
  );
}

export function checkSingleExternalGameHealth(
  id: string,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{ ok: boolean; game: AdminGame }>(
    `/api/admin/games/${encodeURIComponent(id)}/check-health`,
    { method: 'POST', body: JSON.stringify({}) },
    fetchImpl,
  );
}

export async function uploadCoverBinary(
  file: Blob,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  if (file.size === 0) {
    throw new Error('请选择有效的图片文件');
  }
  if (file.size > MAX_COVER_UPLOAD_BYTES) {
    throw new Error('封面图片不能超过 3 MB');
  }
  return requestJson<{ ok: boolean; url: string; bytes: number; mime: string }>(
    '/api/admin/covers/upload',
    {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    },
    fetchImpl,
  );
}

export function fetchAdminSettings(fetchImpl: typeof fetch = globalThis.fetch) {
  return requestJson<AdminSettings>(
    '/api/admin/settings',
    { method: 'GET' },
    fetchImpl,
  );
}

export function saveAdminSettings(
  patch: Partial<AdminSettings>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<AdminSettings & { ok: boolean }>(
    '/api/admin/settings',
    { method: 'PUT', body: JSON.stringify(patch) },
    fetchImpl,
  );
}

export function testAdminNotification(
  channel?: 'smtp' | 'webhook',
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return requestJson<{
    ok: boolean;
    channel: string | null;
    status: string;
    error: string | null;
  }>(
    '/api/admin/settings/test-email',
    { method: 'POST', body: JSON.stringify(channel ? { channel } : {}) },
    fetchImpl,
  );
}

export interface ClipboardItemLike {
  kind?: string;
  type?: string;
  getAsFile?: () => File | null;
}

export function extractImageFileFromClipboard(
  items: ArrayLike<ClipboardItemLike> | null | undefined,
): File | null {
  if (!items) return null;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (
      item &&
      typeof item.type === 'string' &&
      item.type.toLowerCase().startsWith('image/') &&
      typeof item.getAsFile === 'function'
    ) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
