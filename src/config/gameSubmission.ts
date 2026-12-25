export interface GameSubmissionConfig {
  title: string;
  badge: string;
  subtitle: string;
  ctaLabel: string;
  recipientEmail: string;
  ajaxEndpoint: string;
  sourceLabel: string;
}

export interface GameSubmissionDraft {
  gameTitle: string;
  gameUrl: string;
  gameplaySummary?: string;
  authorContact?: string;
}

export interface NormalizedGameSubmission {
  gameTitle: string;
  gameUrl: string;
  gameplaySummary: string;
  authorContact: string;
}

export type GameSubmissionValidationResult =
  | {
      valid: true;
      normalized: NormalizedGameSubmission;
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

export interface SubmittedGameRecord {
  gameTitle: string;
  gameUrl: string;
  submittedAt: string;
}

export const GAME_SUBMISSION_CONFIG: GameSubmissionConfig = {
  title: '登记我的小游戏',
  badge: '欢迎投稿',
  subtitle:
    '做了好玩的网页小游戏？填上游戏链接提交登记，我们会收集整理并更新进游乐场列表。',
  ctaLabel: '登记我的小游戏',
  recipientEmail: 'd-dai1984@qq.com',
  ajaxEndpoint: 'https://formsubmit.co/ajax/d-dai1984@qq.com',
  sourceLabel: 'LiGames 小游戏游乐场 (https://d-dai1984.github.io/LiGames/)',
};

export const SUBMITTED_GAMES_STORAGE_KEY = 'ligames.submittedGames.v1';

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

export function validateGameSubmissionDraft(
  draft: GameSubmissionDraft,
): GameSubmissionValidationResult {
  const gameTitle = draft.gameTitle.trim();
  if (!gameTitle) {
    return { valid: false, errorMessage: '请填写小游戏名称' };
  }
  if (gameTitle.length > 60) {
    return { valid: false, errorMessage: '小游戏名称请控制在 60 字以内' };
  }

  const gameUrl = normalizeSubmittedGameUrl(draft.gameUrl);
  if (!gameUrl) {
    return {
      valid: false,
      errorMessage: '请填写有效的 http:// 或 https:// 小游戏链接',
    };
  }

  const gameplaySummary = (draft.gameplaySummary ?? '').trim().slice(0, 240);
  const authorContact = (draft.authorContact ?? '').trim().slice(0, 80);

  return {
    valid: true,
    normalized: {
      gameTitle,
      gameUrl,
      gameplaySummary,
      authorContact,
    },
  };
}

export function buildFormSubmitPayload(
  submission: NormalizedGameSubmission,
): Record<string, string> {
  return {
    _subject: `【小游戏游乐场】新小游戏投稿：${submission.gameTitle}`,
    _template: 'table',
    _captcha: 'false',
    _honey: '',
    游戏名称: submission.gameTitle,
    游戏链接: submission.gameUrl,
    玩法简介: submission.gameplaySummary || '未填写',
    作者称呼或联系方式: submission.authorContact || '未填写',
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
    errorMessage:
      '提交服务暂时繁忙，你也可以点击下方「用邮件直接发送」一键投递。',
  };
}

export function buildSubmissionMailtoUrl(draft: GameSubmissionDraft): string {
  const title = draft.gameTitle.trim() || '未命名小游戏';
  const url = normalizeSubmittedGameUrl(draft.gameUrl) ?? draft.gameUrl.trim();
  const summary = (draft.gameplaySummary ?? '').trim() || '未填写';
  const author = (draft.authorContact ?? '').trim() || '未填写';

  const subject = `【小游戏游乐场】新小游戏投稿：${title}`;
  const body = [
    `游戏名称：${title}`,
    `游戏链接：${url}`,
    `玩法简介：${summary}`,
    `作者称呼或联系方式：${author}`,
    `提交来源：${GAME_SUBMISSION_CONFIG.sourceLabel}`,
  ].join('\n');

  return `mailto:${GAME_SUBMISSION_CONFIG.recipientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function loadRecentSubmittedGames(): SubmittedGameRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SUBMITTED_GAMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SubmittedGameRecord =>
          Boolean(item) &&
          typeof item.gameTitle === 'string' &&
          typeof item.gameUrl === 'string' &&
          typeof item.submittedAt === 'string',
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function saveRecentSubmittedGame(
  submission: NormalizedGameSubmission,
): SubmittedGameRecord[] {
  const nextEntry: SubmittedGameRecord = {
    gameTitle: submission.gameTitle,
    gameUrl: submission.gameUrl,
    submittedAt: new Date().toISOString(),
  };
  const existing = loadRecentSubmittedGames().filter(
    (item) => item.gameUrl !== nextEntry.gameUrl,
  );
  const updated = [nextEntry, ...existing].slice(0, 5);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        SUBMITTED_GAMES_STORAGE_KEY,
        JSON.stringify(updated),
      );
    } catch {
      // Ignore storage quota / private mode failures
    }
  }
  return updated;
}
