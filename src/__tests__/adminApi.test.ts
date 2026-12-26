import { describe, expect, it } from 'vitest';
import {
  adminLogin,
  extractImageFileFromClipboard,
  fetchAdminSettings,
  reorderAdminGames,
  uploadCoverBinary,
} from '../admin/api';

describe('Admin API client & helpers', () => {
  it('posts login credentials with same-origin credentials and throws readable error on 401', async () => {
    let seenCreds: RequestCredentials | undefined;
    const okFetch = async (_url: string, init?: RequestInit) => {
      seenCreds = init?.credentials;
      return new Response(JSON.stringify({ ok: true, bootstrapActive: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const res = await adminLogin('secret1234', okFetch as typeof fetch);
    expect(seenCreds).toBe('same-origin');
    expect(res.bootstrapActive).toBe(true);

    const badFetch = async () =>
      new Response(JSON.stringify({ ok: false, error: '管理员口令不正确' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    await expect(adminLogin('wrong', badFetch as typeof fetch)).rejects.toThrow(
      '管理员口令不正确',
    );
  });

  it('sends PUT /api/admin/games/reorder and parses settings response', async () => {
    let method = '';
    let body = '';
    const mockFetch = async (url: string, init?: RequestInit) => {
      method = init?.method || 'GET';
      body = String(init?.body || '');
      if (url === '/api/admin/games/reorder') {
        return new Response(JSON.stringify({ ok: true, games: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          notifyEnabled: true,
          notifyMode: 'auto',
          smtpHost: 'smtp.qq.com',
          smtpPort: 465,
          smtpUser: 'bot@qq.com',
          smtpPass: '',
          smtpPassConfigured: true,
          notifyTo: 'd-dai1984@qq.com',
          notifyWebhookUrl: '',
          notifyWebhookToken: '',
          notifyWebhookTokenConfigured: false,
          coverFallbackUrl: '',
          coverFallbackToken: '',
          coverFallbackTokenConfigured: false,
        }),
        { status: 200 },
      );
    };

    await reorderAdminGames(['a', 'b'], mockFetch as typeof fetch);
    expect(method).toBe('PUT');
    expect(JSON.parse(body)).toEqual({ orderedIds: ['a', 'b'] });

    const settings = await fetchAdminSettings(mockFetch as typeof fetch);
    expect(settings.smtpPassConfigured).toBe(true);
    expect(settings.notifyMode).toBe('auto');
  });

  it('uploadCoverBinary rejects files larger than 3 MB before hitting network', async () => {
    const bigBlob = new Blob([new Uint8Array(3 * 1024 * 1024 + 8)], { type: 'image/png' });
    let called = false;
    const mockFetch = async () => {
      called = true;
      return new Response('{}', { status: 200 });
    };
    await expect(uploadCoverBinary(bigBlob, mockFetch as typeof fetch)).rejects.toThrow(/3\s*MB/);
    expect(called).toBe(false);
  });

  it('extractImageFileFromClipboard extracts first image item and ignores non-image items', () => {
    const fakeFile = new Blob(['png'], { type: 'image/png' }) as unknown as File;
    const items = [
      { kind: 'string', type: 'text/plain', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => fakeFile },
    ];
    expect(extractImageFileFromClipboard(items)).toBe(fakeFile);
    expect(extractImageFileFromClipboard([items[0]])).toBeNull();
  });
});
