import { describe, expect, it } from 'vitest';
import {
  GAME_SUBMISSION_CONFIG,
  interpretSubmissionResponse,
  normalizeSubmittedGameUrl,
  submitGameUrlToBackend,
  validateSubmittedGameUrl,
} from '../config/gameSubmission';

describe('Game submission configuration (same-origin backend)', () => {
  it('configures exact bottom banner copy, same-origin API endpoint, and live portal URL', () => {
    expect(GAME_SUBMISSION_CONFIG.title).toBe('登记我的小游戏');
    expect(GAME_SUBMISSION_CONFIG.ctaLabel).toBe('提交登记');
    expect(GAME_SUBMISSION_CONFIG.successToastMessage).toContain('提交成功');
    expect(GAME_SUBMISSION_CONFIG.apiEndpoint).toBe('/api/submissions');
    expect(GAME_SUBMISSION_CONFIG.livePortalUrl).toBe('https://game.divis.vip/');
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

describe('interpretSubmissionResponse and submitGameUrlToBackend', () => {
  it('interprets 201 queued, 200 duplicate, and error responses cleanly', () => {
    expect(
      interpretSubmissionResponse(201, {
        ok: true,
        id: 12,
        duplicate: false,
        message: '提交成功！已进入审核队列',
      }),
    ).toEqual({
      ok: true,
      duplicate: false,
      message: '提交成功！已进入审核队列',
    });

    expect(
      interpretSubmissionResponse(200, {
        ok: true,
        duplicate: true,
        message: '该网址已经在审核队列中，无需重复提交',
      }),
    ).toEqual({
      ok: true,
      duplicate: true,
      message: '该网址已经在审核队列中，无需重复提交',
    });

    const failed = interpretSubmissionResponse(429, {
      ok: false,
      error: '提交过于频繁，请稍后再试',
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.errorMessage).toBe('提交过于频繁，请稍后再试');
    }
  });

  it('posts JSON payload with url and honeypot to /api/submissions', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> | null = null;
    const mockFetch = async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ ok: true, id: 5, duplicate: false, message: '提交成功！已进入审核队列' }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    };

    const res = await submitGameUrlToBackend(
      'https://cool.example.com/',
      '',
      mockFetch as typeof fetch,
    );
    expect(capturedUrl).toBe('/api/submissions');
    expect(capturedBody).toEqual({ url: 'https://cool.example.com/', _honey: '' });
    expect(res).toEqual({
      ok: true,
      duplicate: false,
      message: '提交成功！已进入审核队列',
    });
  });
});
