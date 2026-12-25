import { describe, expect, it } from 'vitest';
import {
  buildFormSubmitPayload,
  buildSubmissionMailtoUrl,
  GAME_SUBMISSION_CONFIG,
  interpretFormSubmitResponse,
  normalizeSubmittedGameUrl,
  validateGameSubmissionDraft,
} from '../config/gameSubmission';

describe('Game submission configuration', () => {
  it('configures exact bottom banner title, CTA, and confirmed QQ email endpoint', () => {
    expect(GAME_SUBMISSION_CONFIG.title).toBe('登记我的小游戏');
    expect(GAME_SUBMISSION_CONFIG.ctaLabel).toBe('登记我的小游戏');
    expect(GAME_SUBMISSION_CONFIG.recipientEmail).toBe('d-dai1984@qq.com');
    expect(GAME_SUBMISSION_CONFIG.ajaxEndpoint).toBe(
      'https://formsubmit.co/ajax/d-dai1984@qq.com',
    );
    expect(GAME_SUBMISSION_CONFIG.subtitle.trim().length).toBeGreaterThan(0);
  });
});

describe('normalizeSubmittedGameUrl', () => {
  it('accepts and normalizes valid https and http URLs with surrounding whitespace', () => {
    expect(
      normalizeSubmittedGameUrl('  https://lizi.sparkstation.cn  '),
    ).toBe('https://lizi.sparkstation.cn/');
    expect(
      normalizeSubmittedGameUrl('http://dafeilaoshi666.github.io/skywhale/'),
    ).toBe('http://dafeilaoshi666.github.io/skywhale/');
  });

  it('prepends https:// for bare public domains with paths', () => {
    expect(
      normalizeSubmittedGameUrl('zwxll.github.io/galaxy-christmas-tree'),
    ).toBe('https://zwxll.github.io/galaxy-christmas-tree');
  });

  it('rejects empty, dangerous, or non-domain strings', () => {
    expect(normalizeSubmittedGameUrl('')).toBeNull();
    expect(normalizeSubmittedGameUrl('   ')).toBeNull();
    expect(normalizeSubmittedGameUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSubmittedGameUrl('data:text/html,hi')).toBeNull();
    expect(normalizeSubmittedGameUrl('mailto:d-dai1984@qq.com')).toBeNull();
    expect(normalizeSubmittedGameUrl('not-a-domain')).toBeNull();
    expect(normalizeSubmittedGameUrl('http://localhost:5173')).toBeNull();
  });
});

describe('validateGameSubmissionDraft', () => {
  it('rejects drafts missing game title or valid URL with clear Chinese messages', () => {
    const missingTitle = validateGameSubmissionDraft({
      gameTitle: '   ',
      gameUrl: 'https://example.com/game',
    });
    expect(missingTitle.valid).toBe(false);
    if (!missingTitle.valid) {
      expect(missingTitle.errorMessage).toContain('游戏名称');
    }

    const badUrl = validateGameSubmissionDraft({
      gameTitle: '弹珠大作战',
      gameUrl: 'javascript:alert(1)',
    });
    expect(badUrl.valid).toBe(false);
    if (!badUrl.valid) {
      expect(badUrl.errorMessage).toContain('链接');
    }
  });

  it('returns trimmed and normalized fields when valid', () => {
    const result = validateGameSubmissionDraft({
      gameTitle: '  弹珠大作战  ',
      gameUrl: '  example.github.io/pinball  ',
      gameplaySummary: '  单指触控物理弹珠  ',
      authorContact: '  小红书@测试作者  ',
    });

    expect(result).toEqual({
      valid: true,
      normalized: {
        gameTitle: '弹珠大作战',
        gameUrl: 'https://example.github.io/pinball',
        gameplaySummary: '单指触控物理弹珠',
        authorContact: '小红书@测试作者',
      },
    });
  });
});

describe('buildFormSubmitPayload and response interpretation', () => {
  it('builds structured table email payload for FormSubmit AJAX', () => {
    const payload = buildFormSubmitPayload({
      gameTitle: '星河弹珠',
      gameUrl: 'https://example.github.io/star-pinball',
      gameplaySummary: '',
      authorContact: '',
    });

    expect(payload).toEqual({
      _subject: '【小游戏游乐场】新小游戏投稿：星河弹珠',
      _template: 'table',
      _captcha: 'false',
      _honey: '',
      游戏名称: '星河弹珠',
      游戏链接: 'https://example.github.io/star-pinball',
      玩法简介: '未填写',
      作者称呼或联系方式: '未填写',
      提交来源: 'LiGames 小游戏游乐场 (https://d-dai1984.github.io/LiGames/)',
    });
  });

  it('interprets both activated success and pre-activation queued responses as accepted', () => {
    expect(interpretFormSubmitResponse(200, { success: 'true' })).toEqual({
      ok: true,
      pendingActivation: false,
    });
    expect(interpretFormSubmitResponse(200, { success: true })).toEqual({
      ok: true,
      pendingActivation: false,
    });

    expect(
      interpretFormSubmitResponse(200, {
        success: 'false',
        message:
          "This form needs Activation. We've sent you an email containing an 'Activate Form' link. Just click it and your form will be actived!",
      }),
    ).toEqual({
      ok: true,
      pendingActivation: true,
    });

    const failed = interpretFormSubmitResponse(500, {
      success: 'false',
      message: 'Internal error',
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.errorMessage.length).toBeGreaterThan(0);
    }
  });

  it('builds a clean mailto fallback link to d-dai1984@qq.com', () => {
    const href = buildSubmissionMailtoUrl({
      gameTitle: '星河弹珠',
      gameUrl: 'https://example.github.io/star-pinball',
      gameplaySummary: '双人同屏弹珠',
      authorContact: '阿明',
    });

    expect(href.startsWith('mailto:d-dai1984@qq.com?subject=')).toBe(true);
    expect(decodeURIComponent(href)).toContain('星河弹珠');
    expect(decodeURIComponent(href)).toContain(
      'https://example.github.io/star-pinball',
    );
  });
});
