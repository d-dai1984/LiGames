import { describe, expect, it } from 'vitest';
import {
  buildUrlOnlyFormSubmitPayload,
  GAME_SUBMISSION_CONFIG,
  interpretFormSubmitResponse,
  normalizeSubmittedGameUrl,
  validateSubmittedGameUrl,
} from '../config/gameSubmission';

describe('Game submission configuration (URL-only)', () => {
  it('configures exact bottom banner title, CTA, toast copy, and confirmed QQ email endpoint', () => {
    expect(GAME_SUBMISSION_CONFIG.title).toBe('登记我的小游戏');
    expect(GAME_SUBMISSION_CONFIG.ctaLabel).toBe('提交登记');
    expect(GAME_SUBMISSION_CONFIG.successToastMessage).toContain('提交成功');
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

describe('validateSubmittedGameUrl', () => {
  it('rejects empty and invalid URLs with clear Chinese messages', () => {
    const emptyRes = validateSubmittedGameUrl('   ');
    expect(emptyRes.valid).toBe(false);
    if (!emptyRes.valid) {
      expect(emptyRes.errorMessage).toBe('请先输入小游戏网址');
    }

    const badRes = validateSubmittedGameUrl('javascript:alert(1)');
    expect(badRes.valid).toBe(false);
    if (!badRes.valid) {
      expect(badRes.errorMessage).toContain('网址');
    }

    const localRes = validateSubmittedGameUrl('http://localhost:5173');
    expect(localRes.valid).toBe(false);
  });

  it('returns normalizedUrl when valid', () => {
    expect(
      validateSubmittedGameUrl('  zwxll.github.io/galaxy-christmas-tree  '),
    ).toEqual({
      valid: true,
      normalizedUrl: 'https://zwxll.github.io/galaxy-christmas-tree',
    });
  });
});

describe('buildUrlOnlyFormSubmitPayload and response interpretation', () => {
  it('builds minimal URL-only table payload for FormSubmit AJAX', () => {
    const payload = buildUrlOnlyFormSubmitPayload(
      'https://zwxll.github.io/galaxy-christmas-tree',
    );

    expect(payload).toEqual({
      _subject: '【小游戏游乐场】新小游戏网址投稿：zwxll.github.io',
      _template: 'table',
      _captcha: 'false',
      _honey: '',
      游戏网址: 'https://zwxll.github.io/galaxy-christmas-tree',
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
});
