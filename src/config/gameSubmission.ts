export interface GameSubmissionConfig {
  title: string;
  badge: string;
  subtitle: string;
  placeholder: string;
  ctaLabel: string;
  submittingLabel: string;
  successToastMessage: string;
  apiEndpoint: string;
  livePortalUrl: string;
}

export type SubmittedGameUrlValidationResult =
  | {
      valid: true;
      normalizedUrl: string;
    }
  | {
      valid: false;
      errorMessage: string;
    };

export type BackendSubmissionResult =
  | {
      ok: true;
      duplicate: boolean;
      message: string;
    }
  | {
      ok: false;
      errorMessage: string;
    };

export const GAME_SUBMISSION_CONFIG: GameSubmissionConfig = {
  title: '登记我的小游戏',
  badge: '一键投稿',
  subtitle:
    '有好玩的网页小游戏？直接贴上网址提交，系统会自动抓取简介与封面并在审核后上架展示。',
  placeholder: '粘贴小游戏网址 https://...',
  ctaLabel: '提交登记',
  submittingLabel: '提交中...',
  successToastMessage: '提交成功！已进入审核队列，审核通过后将自动上架',
  apiEndpoint: '/api/submissions',
  livePortalUrl: 'https://game.divis.vip/',
};

const DANGEROUS_SCHEME_RE = /^(javascript|data|vbscript|file|mailto|tel):/i;
const HTTP_SCHEME_RE = /^https?:\/\//i;

export function normalizeSubmittedGameUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (DANGEROUS_SCHEME_RE.test(trimmed)) return null;

  const candidate = HTTP_SCHEME_RE.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname;
    if (
      !host ||
      !host.includes('.') ||
      host.startsWith('.') ||
      host.endsWith('.')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateSubmittedGameUrl(
  rawUrl: string,
): SubmittedGameUrlValidationResult {
  if (!rawUrl.trim()) {
    return { valid: false, errorMessage: '请先输入小游戏网址' };
  }

  const normalizedUrl = normalizeSubmittedGameUrl(rawUrl);
  if (!normalizedUrl) {
    return {
      valid: false,
      errorMessage: '请输入有效的小游戏网址（例如 https://example.com）',
    };
  }

  return { valid: true, normalizedUrl };
}

export function interpretSubmissionResponse(
  httpStatus: number,
  body: unknown,
): BackendSubmissionResult {
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : null;

  if (httpStatus >= 200 && httpStatus < 300 && record && record.ok === true) {
    const duplicate = record.duplicate === true;
    const message =
      typeof record.message === 'string' && record.message.trim().length > 0
        ? record.message.trim()
        : GAME_SUBMISSION_CONFIG.successToastMessage;
    return { ok: true, duplicate, message };
  }

  const errorMessage =
    record && typeof record.error === 'string' && record.error.trim().length > 0
      ? record.error.trim()
      : '提交暂时失败，请检查网络后重试';

  return { ok: false, errorMessage };
}

export async function submitGameUrlToBackend(
  normalizedUrl: string,
  honeypot = '',
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<BackendSubmissionResult> {
  try {
    const response = await fetchImpl(GAME_SUBMISSION_CONFIG.apiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url: normalizedUrl, _honey: honeypot }),
    });

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return interpretSubmissionResponse(response.status, body);
  } catch {
    return {
      ok: false,
      errorMessage: '提交暂时失败，请检查网络后重试',
    };
  }
}
