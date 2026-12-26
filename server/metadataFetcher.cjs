'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns');
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');

const MAX_HTML_BYTES = 512 * 1024;
const MAX_COVER_BYTES = 3 * 1024 * 1024;
const MAX_JSON_FALLBACK_BYTES = 64 * 1024;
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

function parseIpv6ToHextets(rawIp) {
  const withoutZone = String(rawIp || '').trim().toLowerCase().split('%')[0];
  if (!withoutZone || !net.isIPv6(withoutZone)) return null;

  const halves = withoutZone.split('::');
  if (halves.length > 2) return null;

  function parseSide(side) {
    if (!side) return [];
    const tokens = side.split(':');
    const out = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        if (!net.isIPv4(tok)) return null;
        const octets = tok.split('.').map(Number);
        out.push((octets[0] << 8) | octets[1]);
        out.push((octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  }

  const left = parseSide(halves[0]);
  if (!left) return null;
  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(halves[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}

function isPrivateOrReservedIp(ip) {
  const raw = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!raw) return true;
  if (net.isIPv4(raw)) {
    return isPrivateOrReservedIpv4(raw);
  }
  const h = parseIpv6ToHextets(raw);
  if (!h) return true;

  // ::ffff:0:0/96 IPv4-mapped IPv6
  const allZeroPrefix6 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
  if (allZeroPrefix6 && h[5] === 0xffff) {
    const ipv4 = `${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`;
    return isPrivateOrReservedIpv4(ipv4);
  }
  // Only IANA Global Unicast (2000::/3) is public; everything else (::, ::1, fc00::/7, fe80::/10, ff00::/8, 64:ff9b::/96, 100::/64, 0fc0::/16, etc.) is non-public/reserved
  if ((h[0] & 0xe000) !== 0x2000) {
    return true;
  }
  // 2002::/16 6to4 (can embed private IPv4)
  if (h[0] === 0x2002) return true;
  // 2001:db8::/32 documentation & 2001::/32 Teredo
  if (h[0] === 0x2001 && (h[1] === 0x0db8 || h[1] === 0x0000)) return true;
  return false;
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

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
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

function pinnedRequest({ url, method = 'GET', headers = {}, body = null, pinnedRecord, timeoutMs = 4000, maxBytes = MAX_COVER_BYTES }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const mod = isHttps ? https : http;

    const req = mod.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
        servername: isHttps ? parsed.hostname : undefined,
        lookup: (_host, opts, cb) => {
          const callback = typeof opts === 'function' ? opts : cb;
          const all = typeof opts === 'object' && opts && opts.all;
          if (all) {
            callback(null, [{ address: pinnedRecord.address, family: pinnedRecord.family }]);
          } else {
            callback(null, pinnedRecord.address, pinnedRecord.family);
          }
        },
      },
      (res) => {
        const resHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v === undefined) continue;
          if (Array.isArray(v)) {
            for (const item of v) resHeaders.append(k, item);
          } else {
            resHeaders.set(k, String(v));
          }
        }
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, ok: false, headers: resHeaders, buffer: Buffer.alloc(0) });
          return;
        }
        const chunks = [];
        let total = 0;
        let finished = false;
        res.on('data', (chunk) => {
          if (finished) return;
          const buf = Buffer.from(chunk);
          if (total + buf.length > maxBytes) {
            const rem = maxBytes - total;
            if (rem > 0) chunks.push(buf.subarray(0, rem));
            finished = true;
            res.destroy();
            resolve({ status, ok: status >= 200 && status < 300, headers: resHeaders, buffer: Buffer.concat(chunks) });
            return;
          }
          chunks.push(buf);
          total += buf.length;
        });
        res.on('end', () => {
          if (!finished) {
            finished = true;
            resolve({ status, ok: status >= 200 && status < 300, headers: resHeaders, buffer: Buffer.concat(chunks) });
          }
        });
        res.on('error', (err) => {
          if (!finished) {
            finished = true;
            reject(err);
          }
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      const err = new Error(`Request timeout after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      req.destroy(err);
    });
    req.on('error', reject);
    if (body !== null && body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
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
  fs.mkdirSync(coversDir, { recursive: true, mode: 0o755 });
  try {
    fs.chmodSync(coversDir, 0o755);
  } catch {}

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
  if (xfo) {
    if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) {
      return 'new-tab';
    }
    if (xfo.startsWith('ALLOW-FROM')) {
      const allowedTarget = xfo.replace(/^ALLOW-FROM\s+/i, '').trim().replace(/\/+$/, '').toLowerCase();
      if (allowedTarget !== 'https://game.divis.vip') {
        return 'new-tab';
      }
    }
  }

  const csp = String(get('content-security-policy') || '');
  if (csp) {
    const policies = csp.split(',');
    for (const policy of policies) {
      const directives = policy.split(';');
      for (const dir of directives) {
        const trimmed = dir.trim();
        if (!/^frame-ancestors(\s|$)/i.test(trimmed)) continue;
        const tokens = trimmed
          .replace(/^frame-ancestors/i, '')
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => t.replace(/\/+$/, ''));
        const allowsUs =
          tokens.includes('*') ||
          tokens.includes('https:') ||
          tokens.includes('https://game.divis.vip');
        if (!allowsUs) {
          return 'new-tab';
        }
      }
    }
  }
  return 'iframe';
}

function safeFromCodePoint(num) {
  if (!Number.isInteger(num) || num < 0 || num > 0x10ffff) return '';
  try {
    return String.fromCodePoint(num);
  } catch {
    return '';
  }
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => safeFromCodePoint(Number(num)))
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

async function cancelBodyQuietly(res) {
  try {
    if (res?.body && typeof res.body.cancel === 'function') {
      await res.body.cancel();
    }
  } catch {}
}

async function safeFetchPublic(
  url,
  {
    method = 'GET',
    fetchImpl = null,
    dnsLookupImpl = null,
    timeoutMs = 4000,
    headers = {},
    maxBytes = MAX_HTML_BYTES,
  } = {},
) {
  let currentUrl = normalizePublicUrl(url);
  if (!currentUrl) {
    throw new Error('Invalid or non-public URL');
  }

  const reqHeaders = {
    'User-Agent': 'LiGamesArcadeBot/1.0 (+https://game.divis.vip)',
    Accept: 'text/html,application/xhtml+xml,image/*,*/*;q=0.8',
    ...headers,
  };

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = new URL(currentUrl);
    const records = await assertPublicHost(parsed.hostname, dnsLookupImpl);

    let status;
    let ok;
    let resHeaders;
    let buffer;

    if (fetchImpl) {
      const res = await fetchImpl(currentUrl, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: reqHeaders,
      });
      status = res.status;
      ok = res.ok;
      resHeaders = res.headers;
      if (method === 'HEAD' || (status >= 300 && status < 400) || !ok) {
        await cancelBodyQuietly(res);
        buffer = Buffer.alloc(0);
      } else {
        buffer = await readResponseBytesWithLimit(res, maxBytes);
      }
    } else {
      const resp = await pinnedRequest({
        url: currentUrl,
        method,
        headers: reqHeaders,
        pinnedRecord: records[0],
        timeoutMs,
        maxBytes: method === 'HEAD' ? 0 : maxBytes,
      });
      status = resp.status;
      ok = resp.ok;
      resHeaders = resp.headers;
      buffer = resp.buffer;
    }

    if (status >= 300 && status < 400) {
      const loc = resHeaders.get('location');
      if (!loc) throw new Error(`Redirect (${status}) without Location header`);
      if (hop === MAX_REDIRECTS) throw new Error('Too many redirects');
      const nextUrl = resolveMaybeRelativeUrl(loc, currentUrl);
      if (!nextUrl) throw new Error(`Blocked redirect target: ${loc}`);
      currentUrl = nextUrl;
      continue;
    }

    return { status, ok, headers: resHeaders, buffer, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects');
}

async function checkExternalGameHealth({
  url,
  fetchImpl = null,
  dnsLookupImpl = null,
  timeoutMs = 5000,
}) {
  const checkedAt = new Date().toISOString();
  try {
    let res = await safeFetchPublic(url, {
      method: 'HEAD',
      fetchImpl,
      dnsLookupImpl,
      timeoutMs,
      maxBytes: 0,
    });
    // Many static hosts / CDNs reject HEAD with 405/501/403 — retry with lightweight GET
    if (res.status === 405 || res.status === 501 || res.status === 403) {
      res = await safeFetchPublic(url, {
        method: 'GET',
        fetchImpl,
        dnsLookupImpl,
        timeoutMs,
        maxBytes: 4096,
      });
    }
    if (res.ok) {
      return {
        healthStatus: 'ok',
        healthHttpCode: res.status,
        healthError: null,
        healthCheckedAt: checkedAt,
      };
    }
    return {
      healthStatus: 'broken',
      healthHttpCode: res.status,
      healthError: `HTTP ${res.status}`,
      healthCheckedAt: checkedAt,
    };
  } catch (err) {
    const msg = String(err?.cause?.message || err?.message || err).slice(0, 180);
    const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(msg);
    return {
      healthStatus: isTimeout ? 'timeout' : 'broken',
      healthHttpCode: null,
      healthError: msg,
      healthCheckedAt: checkedAt,
    };
  }
}

async function tryDownloadCoverCandidate(imgUrl, { coversDir, fetchImpl, dnsLookupImpl, timeoutMs = 3000 }) {
  const { ok, buffer } = await safeFetchPublic(imgUrl, {
    fetchImpl,
    dnsLookupImpl,
    timeoutMs,
    maxBytes: MAX_COVER_BYTES + 1,
  });
  if (!ok) return null;
  if (buffer.length === 0 || buffer.length > MAX_COVER_BYTES) return null;
  if (!detectImageFormat(buffer)) return null;
  return saveUploadedCover({ buffer, coversDir, prefix: 'sub' });
}

async function tryExternalFallbackCover({
  targetUrl,
  coversDir,
  fallbackUrl,
  fallbackToken,
  fetchImpl = null,
  dnsLookupImpl = null,
  timeoutMs = 6000,
}) {
  const safeFallbackUrl = normalizePublicUrl(fallbackUrl);
  if (!safeFallbackUrl) return null;
  const parsed = new URL(safeFallbackUrl);
  const records = await assertPublicHost(parsed.hostname, dnsLookupImpl);

  const headers = { 'Content-Type': 'application/json' };
  if (fallbackToken) {
    headers.Authorization = `Bearer ${fallbackToken}`;
  }
  const payloadStr = JSON.stringify({ url: targetUrl, width: 960, height: 720 });

  let ok;
  let resHeaders;
  let buf;

  if (fetchImpl) {
    const res = await fetchImpl(safeFallbackUrl, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers,
      body: payloadStr,
    });
    ok = res.ok;
    resHeaders = res.headers;
    if (!ok) {
      await cancelBodyQuietly(res);
      return null;
    }
    const ct = String(resHeaders.get('content-type') || '').toLowerCase();
    const limit = ct.includes('application/json') ? MAX_JSON_FALLBACK_BYTES : MAX_COVER_BYTES + 1;
    buf = await readResponseBytesWithLimit(res, limit);
  } else {
    const resp = await pinnedRequest({
      url: safeFallbackUrl,
      method: 'POST',
      headers,
      body: payloadStr,
      pinnedRecord: records[0],
      timeoutMs,
      maxBytes: MAX_COVER_BYTES + 1,
    });
    ok = resp.ok;
    resHeaders = resp.headers;
    buf = resp.buffer;
    if (!ok) return null;
  }

  const contentType = String(resHeaders.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    if (buf.length > MAX_JSON_FALLBACK_BYTES) return null;
    let body;
    try {
      body = JSON.parse(buf.toString('utf8'));
    } catch {
      return null;
    }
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

  if (buf.length === 0 || buf.length > MAX_COVER_BYTES) return null;
  if (!detectImageFormat(buf)) return null;
  return saveUploadedCover({ buffer: buf, coversDir, prefix: 'sub' });
}

async function fetchSubmissionMetadata({
  url,
  coversDir,
  fallbackUrl = '',
  fallbackToken = '',
  fetchImpl = null,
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
    const { status, ok, headers, buffer, finalUrl } = await safeFetchPublic(url, {
      fetchImpl,
      dnsLookupImpl,
      timeoutMs: targetTimeoutMs,
      maxBytes: MAX_HTML_BYTES,
    });
    detectedLaunchMode = detectLaunchModeFromHeaders(headers);
    if (!ok) {
      fetchStatus = 'error';
      fetchError = `HTTP ${status}`;
    } else {
      const html = buffer.toString('utf8');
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
  pinnedRequest,
  detectImageFormat,
  detectLaunchModeFromHeaders,
  parseHtmlMetadata,
  saveUploadedCover,
  fetchSubmissionMetadata,
  checkExternalGameHealth,
};
