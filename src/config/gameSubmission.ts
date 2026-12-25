export interface GameSubmissionConfig {
  title: string;
  badge: string;
  subtitle: string;
  placeholder: string;
  ctaLabel: string;
  submittingLabel: string;
  successToastMessage: string;
  recipientEmail: string;
  ajaxEndpoint: string;
  sourceLabel: string;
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

export type FormSubmitInterpretResult =
  | {
      ok: true;
      pendingActivation: boolean;
    }
  | {
      ok: false;
      pendingActivation: false;
      errorMessage: string;
    };

export const GAME_SUBMISSION_CONFIG: GameSubmissionConfig = {
  title: '登记我的小游戏',
  badge: '一键投稿',
  subtitle:
    '有好玩的网页小游戏？直接贴上网址提交即可，截图与作者信息由我们收录时统一整理。',
  placeholder: '粘贴小游戏网址 https://...',
  ctaLabel: '提交登记',
  submittingLabel: '提交中...',
  successToastMessage: '提交成功！已收到你的小游戏网址，我们会尽快收录',
  recipientEmail: 'd-dai1984@qq.com',
  ajaxEndpoint: 'https://formsubmit.co/ajax/d-dai1984@qq.com',
  sourceLabel: 'LiGames 小游戏游乐场 (https://d-dai1984.github.io/LiGames/)',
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

export function buildUrlOnlyFormSubmitPayload(
  normalizedUrl: string,
): Record<string, string> {
  const host = new URL(normalizedUrl).hostname;
  return {
    _subject: `【小游戏游乐场】新小游戏网址投稿：${host}`,
    _template: 'table',
    _captcha: 'false',
    _honey: '',
    游戏网址: normalizedUrl,
    提交来源: GAME_SUBMISSION_CONFIG.sourceLabel,
  };
}

export function interpretFormSubmitResponse(
  httpStatus: number,
  body: unknown,
): FormSubmitInterpretResult {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    const success = record.success;
    const message = typeof record.message === 'string' ? record.message : '';

    if (success === true || success === 'true') {
      return { ok: true, pendingActivation: false };
    }

    if (/needs activation|activate form/i.test(message)) {
      return { ok: true, pendingActivation: true };
    }
  }

  if (httpStatus >= 200 && httpStatus < 300 && body === null) {
    return { ok: true, pendingActivation: false };
  }

  return {
    ok: false,
    pendingActivation: false,
    errorMessage: '提交暂时失败，请检查网络后重试',
  };
}
