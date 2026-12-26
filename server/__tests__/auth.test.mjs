import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dbMod = require('../db.cjs');
const authMod = require('../auth.cjs');

function withTempEnv(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-auth-'));
  const dbPath = path.join(dir, 'game.sqlite');
  const bootstrapPath = path.join(dir, 'admin-bootstrap.txt');
  const db = dbMod.openDatabase(dbPath);
  try {
    return fn({ db, dir, bootstrapPath });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('hashPassword and verifyPassword validate matching passwords and reject wrong ones', () => {
  const hash = authMod.hashPassword('Sup3r-Secret-Pass!');
  assert.ok(hash.includes(':'));
  assert.equal(authMod.verifyPassword('Sup3r-Secret-Pass!', hash), true);
  assert.equal(authMod.verifyPassword('wrong-pass', hash), false);
  assert.equal(authMod.verifyPassword('', hash), false);
});

test('ensureBootstrapPassword creates 0600 file once and clearBootstrapFile removes it', () => {
  withTempEnv(({ db, bootstrapPath }) => {
    const first = authMod.ensureBootstrapPassword(db, bootstrapPath);
    assert.equal(first.created, true);
    assert.ok(first.password.length >= 16);
    assert.equal(fs.existsSync(bootstrapPath), true);

    const mode = fs.statSync(bootstrapPath).mode & 0o777;
    assert.equal(mode, 0o600);
    const content = fs.readFileSync(bootstrapPath, 'utf8');
    assert.ok(content.includes(first.password));

    const settings = dbMod.getSettings(db);
    assert.equal(authMod.verifyPassword(first.password, settings.admin_password_hash), true);

    const second = authMod.ensureBootstrapPassword(db, bootstrapPath);
    assert.equal(second.created, false);

    authMod.clearBootstrapFile(bootstrapPath);
    assert.equal(fs.existsSync(bootstrapPath), false);
  });
});

test('createAuthSession, buildSessionCookie, parseCookies, and authenticateRequest work end-to-end', () => {
  withTempEnv(({ db }) => {
    const { token } = authMod.createAuthSession(db);
    const cookieHeader = authMod.buildSessionCookie(token, { secure: true });
    assert.match(cookieHeader, /HttpOnly/);
    assert.match(cookieHeader, /Secure/);
    assert.match(cookieHeader, /SameSite=Lax/);
    assert.match(cookieHeader, /Path=\/api/);

    const parsed = authMod.parseCookies(`foo=bar; game_admin_sid=${token}; baz=1`);
    assert.equal(parsed.game_admin_sid, token);

    const authed = authMod.authenticateRequest(db, {
      headers: { cookie: `game_admin_sid=${token}` },
    });
    assert.ok(authed);
    assert.ok(authed.tokenHash);

    const bad = authMod.authenticateRequest(db, {
      headers: { cookie: 'game_admin_sid=invalid-token' },
    });
    assert.equal(bad, null);
  });
});

test('verifySameOrigin accepts same-origin requests and rejects cross-origin state changes', () => {
  assert.equal(
    authMod.verifySameOrigin({
      method: 'GET',
      headers: { host: 'game.divis.vip', origin: 'https://evil.example' },
    }),
    true,
  );
  assert.equal(
    authMod.verifySameOrigin({
      method: 'POST',
      headers: { host: 'game.divis.vip', origin: 'https://game.divis.vip' },
    }),
    true,
  );
  assert.equal(
    authMod.verifySameOrigin({
      method: 'POST',
      headers: { host: 'game.divis.vip', referer: 'https://game.divis.vip/admin.html' },
    }),
    true,
  );
  assert.equal(
    authMod.verifySameOrigin({
      method: 'POST',
      headers: { host: 'game.divis.vip', origin: 'https://evil.example' },
    }),
    false,
  );
  assert.equal(
    authMod.verifySameOrigin({
      method: 'DELETE',
      headers: { host: 'game.divis.vip' },
    }),
    false,
  );
  assert.equal(
    authMod.verifySameOrigin(
      {
        method: 'POST',
        headers: { host: 'game.divis.vip', origin: 'http://game.divis.vip' },
      },
      { requireHttps: true },
    ),
    false,
  );
});

test('extractClientIp skips CGNAT and hex IPv4-mapped IPv6 in X-Forwarded-For', () => {
  assert.equal(
    authMod.extractClientIp({
      headers: { 'x-forwarded-for': '203.0.113.5, 100.64.0.1, ::ffff:7f00:1' },
      socket: { remoteAddress: '127.0.0.1' },
    }),
    '203.0.113.5',
  );
});

test('extractClientIp prefers X-Real-IP and falls back safely; rateLimiter enforces window', () => {
  assert.equal(
    authMod.extractClientIp({
      headers: { 'x-real-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.1, 10.0.0.1' },
      socket: { remoteAddress: '127.0.0.1' },
    }),
    '203.0.113.10',
  );
  assert.equal(
    authMod.extractClientIp({
      headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.9, 10.0.0.2' },
      socket: { remoteAddress: '127.0.0.1' },
    }),
    '203.0.113.9',
  );

  const limiter = authMod.createRateLimiter({ windowMs: 1000, max: 2 });
  let now = 10000;
  assert.equal(limiter.check('1.2.3.4', now).allowed, true);
  assert.equal(limiter.check('1.2.3.4', now + 100).allowed, true);
  assert.equal(limiter.check('1.2.3.4', now + 200).allowed, false);
  assert.equal(limiter.check('1.2.3.4', now + 1200).allowed, true);
});
