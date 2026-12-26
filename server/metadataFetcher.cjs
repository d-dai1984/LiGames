'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns');
const net = require('node:net');

const MAX_HTML_BYTES = 512 * 1024;
const MAX_COVER_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const DANGEROUS_SCHEME_RE = /^(javascript|data|vbscript|file|mailto|tel|ftp):/i;
const HTTP_SCHEME_RE = /^https?:\/\//i;

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark 198.18.0.0/15
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip) {
  const raw = String(ip || '').trim().toLowerCase();
  if (!raw) return true;
  if (raw.startsWith('::ffff:')) {
    const mapped = raw.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
  }
  if (net.isIPv4(raw)) {
    return isPrivateOrReservedIpv4(raw);
  }
  if (net.isIPv6(raw)) {
    if (raw === '::' || raw === '::1') return true;
    const firstHextet = parseInt(raw.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

function normalizePublicUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (DANGEROUS_SCHEME_RE.test(trimmed)) return null;

  const candidate = HTTP_SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) return null;
  } else {
    if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
      return null;
    }
  }
  return parsed.toString();
}

async function assertPublicHost(hostname, dnsLookupImpl = null) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked local or invalid hostname');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`Blocked private or reserved IP: ${host}`);
    }
    return [{ address: host, family: net.isIP(host) }];
  }

  const lookup = dnsLookupImpl || ((h) => dns.promises.lookup(h, { all: true }));
  const records = await lookup(host);
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`DNS lookup returned no records for ${host}`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Blocked private IP resolved for ${host}: ${rec.address}`);
    }
  }
  return records;
}

function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function saveUploadedCover({ buffer, coversDir, prefix = 'cover' }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty image payload');
  }
  if (buffer.length > MAX_COVER_BYTES) {
    throw new Error('Cover image exceeds 3 MB size limit');
  }
  const format = detectImageFormat(buffer);
  if (!format) {
    throw new Error('Unsupported or invalid image format (only JPEG, PNG, WebP, GIF allowed)');
  }
  fs.mkdirSync(coversDir, { recursive: true });
  const safePrefix = String(prefix || 'cover').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'cover';
  const fileName = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${format.ext}`;
  const tmpPath = path.join(coversDir, `.${fileName}.tmp`);
  const finalPath = path.join(coversDir, fileName);
  fs.writeFileSync(tmpPath, buffer, { mode: 0o644 });
  fs.chmodSync(tmpPath, 0o644);
  fs.renameSync(tmpPath, finalPath);
  fs.chmodSync(finalPath, 0o644);
  return {
    fileName,
    filePath: finalPath,
    url: `./covers/${fileName}`,
    mime: format.mime,
    bytes: buffer.length,
  };
}

function detectLaunchModeFromHeaders(headers) {
  if (!headers) return 'iframe';
  const get = (name) =>
    typeof headers.get === 'function' ? headers.get(name) : headers[name.toLowerCase()];

  const xfo = String(get('x-frame-options') || '').trim().toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) {
    return 'new-tab';
  }

  const csp = String(get('content-security-policy') || '');
  if (csp) {
    const match = csp.match(/frame-ancestors\s+([^;]+)/i);
    if (match) {
      const value = match[1].trim().toLowerCase();
      const tokens = value.split(/\s+/).filter(Boolean);
      const allowsAll = tokens.includes('*') || tokens.includes('https:') || tokens.includes('https://game.divis.vip');
      if (!allowsAll) {
        return 'new-tab';
      }
    }
  }
  return 'iframe';
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html, attrName, attrValue) {
  const tagRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[0];
    const keyRe = new RegExp(`${attrName}\\s*=\\s*["']${attrValue}["']`, 'i');
    if (!keyRe.test(tag)) continue;
    const contentMatch = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (contentMatch) {
      const val = decodeHtmlEntities(contentMatch[1] ?? contentMatch[2] ?? contentMatch[3] ?? '');
      if (val) return val;
    }
  }
  return null;
}

function extractLinkHref(html, relPattern) {
  const tagRe = /<link\b[^>]*>/gi;
  let match;
  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = tag.match(/rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!relMatch) continue;
    const rel = (relMatch[1] ?? relMatch[2] ?? relMatch[3] ?? '').toLowerCase();
    if (!relPattern.test(rel)) continue;
    const hrefMatch = tag.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (hrefMatch) {
      const href = decodeHtmlEntities(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '');
      if (href) return href;
    }
  }
  return null;
}

function resolveMaybeRelativeUrl(candidate, baseUrl) {
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate, baseUrl).toString();
    return normalizePublicUrl(resolved);
  } catch {
    return null;
  }
}

function parseHtmlMetadata(html, baseUrl) {
  const safeHtml = String(html || '');
  const titleMatch = safeHtml.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i);
  const ogTitle = extractMetaContent(safeHtml, 'property', 'og:title');
  const twTitle = extractMetaContent(safeHtml, 'name', 'twitter:title');
  const rawTitle = ogTitle || twTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : null);

  const ogDesc = extractMetaContent(safeHtml, 'property', 'og:description');
  const twDesc = extractMetaContent(safeHtml, 'name', 'twitter:description');
  const metaDesc = extractMetaContent(safeHtml, 'name', 'description');
  const description = ogDesc || twDesc || metaDesc || null;

  const imageCandidates = [
    extractMetaContent(safeHtml, 'property', 'og:image'),
    extractMetaContent(safeHtml, 'property', 'og:image:secure_url'),
    extractMetaContent(safeHtml, 'name', 'twitter:image'),
    extractLinkHref(safeHtml, /apple-touch-icon/),
    extractLinkHref(safeHtml, /(^|\s)icon(\s|$)/),
  ]
    .map((c) => resolveMaybeRelativeUrl(c, baseUrl))
    .filter(Boolean);

  return {
    title: rawTitle ? rawTitle.slice(0, 80) : null,
    description: description ? description.slice(0, 240) : null,
    imageCandidates: Array.from(new Set(imageCandidates)),
  };
}

async function readResponseBytesWithLimit(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const ab = await res.arrayBuffer();
    return Buffer.from(ab.slice(0, maxBytes));
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      if (total + buf.length > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) chunks.push(buf.subarray(0, remaining));
        try {
          await reader.cancel();
        } catch {}
        break;
      }
      chunks.push(buf);
      total += buf.length;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
  return Buffer.concat(chunks);
}

async function safeFetchPublic(url, { fetchImpl = globalThis.fetch, dnsLookupImpl = null, timeoutMs = 4000, headers = {} } = {}) {
  let currentUrl = normalizePublicUrl(url);
  if (!currentUrl) {
    throw new Error('Invalid or non-public URL');
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = new URL(currentUrl);
    await assertPublicHost(parsed.hostname, dnsLookupImpl);

    const res = await fetchImpl(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'LiGamesArcadeBot/1.0 (+https://game.divis.vip)',
        Accept: 'text/html,application/xhtml+xml,image/*,*/*;q=0.8',
        ...headers,
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Redirect (${res.status}) without Location header`);
      if (hop === MAX_REDIRECTS) throw new Error('Too many redirects');
      const nextUrl = resolveMaybeRelativeUrl(loc, currentUrl);
      if (!nextUrl) throw new Error(`Blocked redirect target: ${loc}`);
      currentUrl = nextUrl;
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects');
}

async function tryDownloadCoverCandidate(imgUrl, { coversDir, fetchImpl, dnsLookupImpl, timeoutMs = 3000 }) {
  const { res } = await safeFetchPublic(imgUrl, { fetchImpl, dnsLookupImpl, timeoutMs });
  if (!res.ok) return null;
  const buf = await readResponseBytesWithLimit(res, MAX_COVER_BYTES + 1);
  if (buf.length === 0 || buf.length > MAX_COVER_BYTES) return null;
  if (!detectImageFormat(buf)) return null;
  return saveUploadedCover({ buffer: buf, coversDir, prefix: 'sub' });
}

async function tryExternalFallbackCover({
  targetUrl,
  coversDir,
  fallbackUrl,
  fallbackToken,
  fetchImpl = globalThis.fetch,
  dnsLookupImpl = null,
  timeoutMs = 6000,
}) {
  const safeFallbackUrl = normalizePublicUrl(fallbackUrl);
  if (!safeFallbackUrl) return null;
  await assertPublicHost(new URL(safeFallbackUrl).hostname, dnsLookupImpl);

  const headers = { 'Content-Type': 'application/json' };
  if (fallbackToken) {
    headers.Authorization = `Bearer ${fallbackToken}`;
  }

  const res = await fetchImpl(safeFallbackUrl, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    headers,
    body: JSON.stringify({ url: targetUrl, width: 960, height: 720 }),
  });

  if (!res.ok) return null;
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const body = await res.json();
    if (body && typeof body.imageUrl === 'string') {
      return tryDownloadCoverCandidate(body.imageUrl, {
        coversDir,
        fetchImpl,
        dnsLookupImpl,
        timeoutMs: 3000,
      });
    }
    return null;
  }

  const buf = await readResponseBytesWithLimit(res, MAX_COVER_BYTES + 1);
  if (buf.length === 0 || buf.length > MAX_COVER_BYTES) return null;
  if (!detectImageFormat(buf)) return null;
  return saveUploadedCover({ buffer: buf, coversDir, prefix: 'sub' });
}

async function fetchSubmissionMetadata({
  url,
  coversDir,
  fallbackUrl = '',
  fallbackToken = '',
  fetchImpl = globalThis.fetch,
  dnsLookupImpl = null,
  targetTimeoutMs = 4000,
  fallbackTimeoutMs = 6000,
}) {
  let fetchedTitle = null;
  let fetchedDescription = null;
  let fetchedCoverUrl = null;
  let detectedLaunchMode = 'new-tab';
  let fetchStatus = 'ok';
  let fetchError = null;

  try {
    const { res, finalUrl } = await safeFetchPublic(url, {
      fetchImpl,
      dnsLookupImpl,
      timeoutMs: targetTimeoutMs,
    });
    detectedLaunchMode = detectLaunchModeFromHeaders(res.headers);
    if (!res.ok) {
      fetchStatus = 'error';
      fetchError = `HTTP ${res.status}`;
    } else {
      const htmlBuf = await readResponseBytesWithLimit(res, MAX_HTML_BYTES);
      const html = htmlBuf.toString('utf8');
      const parsed = parseHtmlMetadata(html, finalUrl);
      fetchedTitle = parsed.title;
      fetchedDescription = parsed.description;

      for (const candidate of parsed.imageCandidates.slice(0, 3)) {
        try {
          const saved = await tryDownloadCoverCandidate(candidate, {
            coversDir,
            fetchImpl,
            dnsLookupImpl,
            timeoutMs: 3000,
          });
          if (saved) {
            fetchedCoverUrl = saved.url;
            break;
          }
        } catch {}
      }
    }
  } catch (err) {
    const msg = String(err?.cause?.message || err?.message || err);
    const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(msg);
    fetchStatus = isTimeout ? 'timeout' : 'error';
    fetchError = msg.slice(0, 200);
  }

  if (!fetchedCoverUrl && fallbackUrl) {
    try {
      const savedFallback = await tryExternalFallbackCover({
        targetUrl: url,
        coversDir,
        fallbackUrl,
        fallbackToken,
        fetchImpl,
        dnsLookupImpl,
        timeoutMs: fallbackTimeoutMs,
      });
      if (savedFallback) {
        fetchedCoverUrl = savedFallback.url;
      }
    } catch {}
  }

  return {
    fetchedTitle,
    fetchedDescription,
    fetchedCoverUrl,
    detectedLaunchMode,
    fetchStatus,
    fetchError,
  };
}

module.exports = {
  MAX_HTML_BYTES,
  MAX_COVER_BYTES,
  normalizePublicUrl,
  isPrivateOrReservedIp,
  assertPublicHost,
  detectImageFormat,
  detectLaunchModeFromHeaders,
  parseHtmlMetadata,
  saveUploadedCover,
  fetchSubmissionMetadata,
};
