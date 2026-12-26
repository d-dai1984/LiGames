'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const dbMod = require('./db.cjs');
const fetcherMod = require('./metadataFetcher.cjs');

const SESSION_COOKIE_NAME = 'game_admin_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BOOTSTRAP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function hashPassword(password) {
  const pw = String(password || '');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const expected = Buffer.from(hex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function generateBootstrapPassword(length = 16) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += BOOTSTRAP_ALPHABET[bytes[i] % BOOTSTRAP_ALPHABET.length];
  }
  return out;
}

function ensureBootstrapPassword(db, bootstrapFilePath = '/site/data/admin-bootstrap.txt') {
  const settings = dbMod.getSettings(db);
  if (settings.admin_password_hash) {
    return {
      created: false,
      bootstrapActive: fs.existsSync(bootstrapFilePath),
    };
  }

  const password = generateBootstrapPassword(16);
  const hash = hashPassword(password);
  dbMod.setSettings(db, { admin_password_hash: hash });

  fs.mkdirSync(path.dirname(bootstrapFilePath), { recursive: true });
  const content = [
    '# game.divis.vip Admin Initial Password (auto-deleted after password change)',
    `ADMIN_PASSWORD=${password}`,
    `CREATED_AT=${new Date().toISOString()}`,
    '',
  ].join('\n');
  fs.writeFileSync(bootstrapFilePath, content, { mode: 0o600 });
  fs.chmodSync(bootstrapFilePath, 0o600);

  return {
    created: true,
    password,
    bootstrapActive: true,
  };
}

function clearBootstrapFile(bootstrapFilePath = '/site/data/admin-bootstrap.txt') {
  try {
    if (fs.existsSync(bootstrapFilePath)) {
      fs.unlinkSync(bootstrapFilePath);
    }
  } catch {}
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function createAuthSession(db, ttlMs = SESSION_TTL_MS) {
  dbMod.pruneExpiredSessions(db);
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const expiresAt = Date.now() + ttlMs;
  dbMod.createSession(db, tokenHash, expiresAt);
  return { token, tokenHash, expiresAt };
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function buildSessionCookie(token, { secure = true, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000) } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function buildClearSessionCookie({ secure = true } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function authenticateRequest(db, req) {
  const cookies = parseCookies(req?.headers?.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const session = dbMod.getSession(db, tokenHash);
  if (!session) return null;
  return { tokenHash, session };
}

function verifySameOrigin(req, { requireHttps = false } = {}) {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const host = String(req?.headers?.host || '').trim().toLowerCase();
  if (!host) return false;

  const xfProto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const mustBeHttps = requireHttps || xfProto === 'https';

  const checkUrl = (raw) => {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      if (mustBeHttps && parsed.protocol !== 'https:') return false;
      return parsed.host.toLowerCase() === host;
    } catch {
      return false;
    }
  };

  const origin = req?.headers?.origin;
  if (origin) return checkUrl(origin);

  const referer = req?.headers?.referer;
  if (referer) return checkUrl(referer);

  return false;
}

function normalizeIp(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (net.isIP(trimmed)) return trimmed;
  return null;
}

function extractClientIp(req) {
  const headers = req?.headers || {};
  const xRealIp = normalizeIp(headers['x-real-ip']);
  if (xRealIp) return xRealIp;

  const xff = headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const candidates = xff
      .split(',')
      .map((s) => normalizeIp(s))
      .filter(Boolean);
    for (let i = candidates.length - 1; i >= 0; i -= 1) {
      if (!fetcherMod.isPrivateOrReservedIp(candidates[i])) {
        return candidates[i];
      }
    }
    if (candidates.length > 0) return candidates[candidates.length - 1];
  }

  const sockIp = normalizeIp(req?.socket?.remoteAddress);
  return sockIp || 'unknown';
}

function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();

  function cleanup(now) {
    if (buckets.size < 256) return;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }

  function peek(key, now = Date.now()) {
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, list);
    }
    return {
      allowed: list.length < max,
      remaining: Math.max(0, max - list.length),
      count: list.length,
    };
  }

  function hit(key, now = Date.now()) {
    cleanup(now);
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    list.push(now);
    buckets.set(key, list);
    return {
      allowed: list.length <= max,
      remaining: Math.max(0, max - list.length),
      count: list.length,
    };
  }

  function check(key, now = Date.now()) {
    cleanup(now);
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      buckets.set(key, list);
      return { allowed: false, remaining: 0, count: list.length };
    }
    list.push(now);
    buckets.set(key, list);
    return { allowed: true, remaining: Math.max(0, max - list.length), count: list.length };
  }

  function reset(key) {
    buckets.delete(key);
  }

  return { check, peek, hit, reset };
}

module.exports = {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  ensureBootstrapPassword,
  clearBootstrapFile,
  hashSessionToken,
  createAuthSession,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie,
  authenticateRequest,
  verifySameOrigin,
  extractClientIp,
  createRateLimiter,
};
