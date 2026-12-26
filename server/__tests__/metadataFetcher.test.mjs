import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fetcher = require('../metadataFetcher.cjs');

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const VALID_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

test('normalizePublicUrl accepts public http/https and rejects dangerous/local URLs', () => {
  assert.equal(fetcher.normalizePublicUrl('example.com/game'), 'https://example.com/game');
  assert.equal(fetcher.normalizePublicUrl('  https://demo.site/play/ '), 'https://demo.site/play/');
  assert.equal(fetcher.normalizePublicUrl('javascript:alert(1)'), null);
  assert.equal(fetcher.normalizePublicUrl('http://localhost:3000'), null);
  assert.equal(fetcher.normalizePublicUrl('http://127.0.0.1/test'), null);
  assert.equal(fetcher.normalizePublicUrl('http://10.0.0.5/test'), null);
});

test('isPrivateOrReservedIp & assertPublicHost block IPv4/IPv6 private, loopback, mapped, and mixed DNS records', async () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.2',
    '169.254.169.254',
    '100.64.0.1',
    '::1',
    '0:0:0:0:0:0:0:1',
    '0000:0000:0000:0000:0000:0000:0000:0001',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:7f00:0001',
    '::ffff:a00:1',
    '::ffff:c0a8:101',
    '::ffff:a9fe:a9fe',
    '0:0:0:0:0:ffff:127.0.0.1',
    '0fc0::1',
    '2002:7f00:0001::',
    '64:ff9b::127.0.0.1',
    'fe80::1',
    'fc00::1',
  ]) {
    assert.equal(fetcher.isPrivateOrReservedIp(ip), true, `expected private: ${ip}`);
  }
  assert.equal(fetcher.isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(fetcher.isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'), false);

  await assert.rejects(
    () =>
      fetcher.assertPublicHost('mixed.example.com', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.9', family: 4 },
      ]),
    /private|blocked/i,
  );
});

test('detectLaunchModeFromHeaders handles ALLOW-FROM, trailing slash, and comma-joined CSP headers', () => {
  assert.equal(fetcher.detectLaunchModeFromHeaders(new Headers({ 'x-frame-options': 'DENY' })), 'new-tab');
  assert.equal(fetcher.detectLaunchModeFromHeaders(new Headers({ 'x-frame-options': 'SAMEORIGIN' })), 'new-tab');
  assert.equal(fetcher.detectLaunchModeFromHeaders(new Headers({ 'x-frame-options': 'ALLOW-FROM https://other.example' })), 'new-tab');
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" })),
    'new-tab',
  );
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': "frame-ancestors 'none', default-src *" })),
    'new-tab',
  );
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': "frame-ancestors 'none', frame-ancestors *" })),
    'new-tab',
  );
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': 'frame-ancestors https://game.divis.vip/' })),
    'iframe',
  );
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': "frame-ancestors 'self' https://other.com" })),
    'new-tab',
  );
  assert.equal(
    fetcher.detectLaunchModeFromHeaders(new Headers({ 'content-security-policy': 'frame-ancestors *' })),
    'iframe',
  );
  assert.equal(fetcher.detectLaunchModeFromHeaders(new Headers({})), 'iframe');
});

test('parseHtmlMetadata survives out-of-range numeric entities and decodes hex entities', () => {
  const meta = fetcher.parseHtmlMetadata(
    '<title>Test &#99999999; &#x1F3AE; Game</title>',
    'https://example.com/',
  );
  assert.ok(meta.title.includes('Test'));
  assert.ok(meta.title.includes('🎮'));
});

test('saveUploadedCover enforces 0755 on newly created coversDir even under umask 077', () => {
  const prevUmask = process.umask(0o077);
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-umask-'));
  const nestedCovers = path.join(parent, 'covers');
  try {
    const saved = fetcher.saveUploadedCover({ buffer: VALID_PNG, coversDir: nestedCovers, prefix: 'um' });
    assert.equal(fs.statSync(nestedCovers).mode & 0o777, 0o755);
    assert.equal(fs.statSync(saved.filePath).mode & 0o777, 0o644);
  } finally {
    process.umask(prevUmask);
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test('detectImageFormat & saveUploadedCover validate magic bytes, enforce 3MB cap, and set mode 0644', () => {
  assert.equal(fetcher.detectImageFormat(VALID_PNG)?.ext, 'png');
  assert.equal(fetcher.detectImageFormat(VALID_JPEG)?.ext, 'jpg');
  assert.equal(fetcher.detectImageFormat(VALID_WEBP)?.ext, 'webp');
  assert.equal(fetcher.detectImageFormat(Buffer.from('<html>not an image</html>')), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-covers-'));
  try {
    const saved = fetcher.saveUploadedCover({ buffer: VALID_PNG, coversDir: dir, prefix: 'test' });
    assert.match(saved.url, /^\.\/covers\/test-.*\.png$/);
    const stat = fs.statSync(saved.filePath);
    assert.equal(stat.mode & 0o777, 0o644);

    assert.throws(
      () => fetcher.saveUploadedCover({ buffer: Buffer.from('not-image'), coversDir: dir }),
      /image/i,
    );
    assert.throws(
      () => fetcher.saveUploadedCover({ buffer: Buffer.alloc(3 * 1024 * 1024 + 16), coversDir: dir }),
      /3\s*MB|size|large/i,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fetchSubmissionMetadata parses HTML metadata, downloads og:image with 0644, and blocks private redirects', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-fetch-'));
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  try {
    const html = `<!doctype html><html><head>
      <title>星际迷航 · MiniGame</title>
      <meta property="og:description" content="指尖躲避陨石的霓虹飞船小游戏">
      <meta property="og:image" content="/assets/poster.jpg">
    </head><body></body></html>`;

    const mockFetch = async (url) => {
      if (url === 'https://space.example.com/play') {
        return new Response(html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'SAMEORIGIN' },
        });
      }
      if (url === 'https://space.example.com/assets/poster.jpg') {
        return new Response(VALID_JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      throw new Error(`unexpected url ${url}`);
    };

    const result = await fetcher.fetchSubmissionMetadata({
      url: 'https://space.example.com/play',
      coversDir: dir,
      fetchImpl: mockFetch,
      dnsLookupImpl: publicDns,
    });
    assert.equal(result.fetchStatus, 'ok');
    assert.equal(result.fetchedTitle, '星际迷航 · MiniGame');
    assert.equal(result.fetchedDescription, '指尖躲避陨石的霓虹飞船小游戏');
    assert.equal(result.detectedLaunchMode, 'new-tab');
    assert.match(result.fetchedCoverUrl, /^\.\/covers\/sub-.*\.jpg$/);

    // Redirect to private IP must be blocked
    const redirectFetch = async () =>
      new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } });
    const blocked = await fetcher.fetchSubmissionMetadata({
      url: 'https://evil-redir.example.com/',
      coversDir: dir,
      fetchImpl: redirectFetch,
      dnsLookupImpl: publicDns,
    });
    assert.equal(blocked.fetchStatus, 'error');
    assert.match(blocked.fetchError, /private|blocked|local/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fetchSubmissionMetadata calls optional external fallback hook when HTML has no cover image', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-fallback-'));
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  let fallbackAuth = null;
  try {
    const mockFetch = async (url, init) => {
      if (url === 'https://plain.example.com/') {
        return new Response('<html><head><title>纯文字小游戏</title></head></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      if (url === 'https://shot.fallback.example/capture') {
        fallbackAuth = init?.headers?.Authorization || init?.headers?.authorization || null;
        return new Response(VALID_WEBP, { status: 200, headers: { 'content-type': 'image/webp' } });
      }
      throw new Error(`unexpected url ${url}`);
    };

    const result = await fetcher.fetchSubmissionMetadata({
      url: 'https://plain.example.com/',
      coversDir: dir,
      fallbackUrl: 'https://shot.fallback.example/capture',
      fallbackToken: 'secret-tok',
      fetchImpl: mockFetch,
      dnsLookupImpl: publicDns,
    });
    assert.equal(result.fetchStatus, 'ok');
    assert.equal(fallbackAuth, 'Bearer secret-tok');
    assert.match(result.fetchedCoverUrl, /^\.\/covers\/sub-.*\.webp$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkExternalGameHealth handles 200, HEAD 405->GET fallback, 404 broken, timeout, and SSRF block', async () => {
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

  // HEAD 405 -> fallback GET 200 => ok
  const methodsSeen = [];
  const okRes = await fetcher.checkExternalGameHealth({
    url: 'https://alive.example.com/',
    dnsLookupImpl: publicDns,
    fetchImpl: async (_u, init) => {
      methodsSeen.push(init.method);
      if (init.method === 'HEAD') return new Response(null, { status: 405 });
      return new Response('<html>ok</html>', { status: 200 });
    },
  });
  assert.deepEqual(methodsSeen, ['HEAD', 'GET']);
  assert.equal(okRes.healthStatus, 'ok');
  assert.equal(okRes.healthHttpCode, 200);

  // 404 => broken
  const brokenRes = await fetcher.checkExternalGameHealth({
    url: 'https://gone.example.com/',
    dnsLookupImpl: publicDns,
    fetchImpl: async () => new Response('Not Found', { status: 404 }),
  });
  assert.equal(brokenRes.healthStatus, 'broken');
  assert.equal(brokenRes.healthHttpCode, 404);

  // TimeoutError => timeout
  const timeoutRes = await fetcher.checkExternalGameHealth({
    url: 'https://slow.example.com/',
    dnsLookupImpl: publicDns,
    fetchImpl: async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(timeoutRes.healthStatus, 'timeout');

  // Private IP => broken (blocked)
  const ssrfRes = await fetcher.checkExternalGameHealth({
    url: 'https://internal.example.com/',
    dnsLookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
    fetchImpl: async () => new Response('ok', { status: 200 }),
  });
  assert.equal(ssrfRes.healthStatus, 'broken');
  assert.match(ssrfRes.healthError, /private|blocked/i);
});
