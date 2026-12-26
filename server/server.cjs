'use strict';

const http = require('node:http');
const fs = require('node:fs');
const dbMod = require('./db.cjs');
const authMod = require('./auth.cjs');
const fetcherMod = require('./metadataFetcher.cjs');
const mailerMod = require('./mailer.cjs');

const MAX_JSON_BYTES = 128 * 1024;
const MAX_UPLOAD_BYTES = fetcherMod.MAX_COVER_BYTES;
const MAX_WORKER_CONCURRENCY = 2;
const MAX_WORKER_QUEUE = 20;

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readBodyBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let rejected = false;

    req.on('data', (chunk) => {
      if (rejected) return;
      total += chunk.length;
      if (total > maxBytes) {
        rejected = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!rejected) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!rejected) reject(err);
    });
  });
}

async function readJsonBody(req, maxBytes = MAX_JSON_BYTES) {
  const buf = await readBodyBuffer(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    if (parsed && typeof parsed === 'object') return parsed;
    throw new Error('JSON body must be an object');
  } catch {
    const err = new Error('Invalid JSON payload');
    err.statusCode = 400;
    throw err;
  }
}

function createSubmissionWorker({
  db,
  coversDir,
  reviewUrl,
  fetchImpl,
  dnsLookupImpl,
  smtpImpl,
}) {
  const queue = [];
  const queuedIds = new Set();
  let active = 0;
  let closing = false;
  const idleWaiters = [];

  function notifyIdleIfDone() {
    if (active === 0 && queue.length === 0) {
      while (idleWaiters.length > 0) {
        idleWaiters.shift()();
      }
    }
  }

  async function processOne(item) {
    const { submissionId, sendEmail } = item;
    const sub = dbMod.getSubmissionById(db, submissionId);
    if (!sub || sub.status !== 'pending') return;

    dbMod.updateSubmission(db, submissionId, { fetchStatus: 'fetching', fetchError: null });
    const settings = dbMod.getSettings(db);

    const meta = await fetcherMod.fetchSubmissionMetadata({
      url: sub.normalizedUrl,
      coversDir,
      fallbackUrl: settings.cover_fallback_url || '',
      fallbackToken: settings.cover_fallback_token || '',
      fetchImpl,
      dnsLookupImpl,
    });

    const updated = dbMod.updateSubmission(db, submissionId, {
      fetchedTitle: meta.fetchedTitle,
      fetchedDescription: meta.fetchedDescription,
      fetchedCoverUrl: meta.fetchedCoverUrl,
      detectedLaunchMode: meta.detectedLaunchMode,
      fetchStatus: meta.fetchStatus,
      fetchError: meta.fetchError,
    });

    if (sendEmail && updated && updated.status === 'pending') {
      const mailRes = await mailerMod.notifyNewSubmission({
        settings,
        submission: updated,
        reviewUrl,
        smtpImpl,
        fetchImpl,
      });
      dbMod.updateSubmission(db, submissionId, {
        emailStatus: mailRes.status,
        emailError: mailRes.error,
      });
    }
  }

  function pump() {
    while (!closing && active < MAX_WORKER_CONCURRENCY && queue.length > 0) {
      const item = queue.shift();
      queuedIds.delete(item.submissionId);
      active += 1;
      processOne(item)
        .catch((err) => {
          console.error('[worker] submission job failed:', item.submissionId, err);
          try {
            dbMod.updateSubmission(db, item.submissionId, {
              fetchStatus: 'error',
              fetchError: String(err?.message || err).slice(0, 200),
            });
          } catch {}
        })
        .finally(() => {
          active -= 1;
          pump();
          notifyIdleIfDone();
        });
    }
    notifyIdleIfDone();
  }

  function enqueue(submissionId, { sendEmail = true } = {}) {
    if (closing) return false;
    if (queuedIds.has(submissionId)) return true;
    if (queue.length >= MAX_WORKER_QUEUE) return false;
    queuedIds.add(submissionId);
    queue.push({ submissionId, sendEmail });
    pump();
    return true;
  }

  function recoverPending() {
    const pending = dbMod.listPendingFetchSubmissions(db);
    for (const sub of pending) {
      enqueue(sub.id, { sendEmail: sub.emailStatus === 'pending' });
    }
  }

  function drain() {
    if (active === 0 && queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      idleWaiters.push(resolve);
    });
  }

  function stop() {
    closing = true;
    queue.length = 0;
    queuedIds.clear();
  }

  return { enqueue, recoverPending, drain, stop };
}

function sanitizeSettingsForClient(settings) {
  return {
    notifyEnabled: String(settings.notify_enabled || 'true') !== 'false',
    notifyMode: settings.notify_mode || 'auto',
    smtpHost: settings.smtp_host || 'smtp.qq.com',
    smtpPort: Number(settings.smtp_port || 465),
    smtpUser: settings.smtp_user || '',
    smtpPass: '',
    smtpPassConfigured: Boolean(settings.smtp_pass),
    notifyTo: settings.notify_to || 'd-dai1984@qq.com',
    notifyWebhookUrl: settings.notify_webhook_url || '',
    notifyWebhookToken: '',
    notifyWebhookTokenConfigured: Boolean(settings.notify_webhook_token),
    coverFallbackUrl: settings.cover_fallback_url || '',
    coverFallbackToken: '',
    coverFallbackTokenConfigured: Boolean(settings.cover_fallback_token),
  };
}

function createAppServer({
  dbPath = process.env.GAME_DB || '/site/data/game.sqlite',
  coversDir = process.env.COVERS_DIR || '/site/public/covers',
  bootstrapFilePath = process.env.ADMIN_BOOTSTRAP_FILE || '/site/data/admin-bootstrap.txt',
  reviewUrl = process.env.ADMIN_REVIEW_URL || 'https://game.divis.vip/admin.html',
  secureCookies = process.env.INSECURE_COOKIES !== 'true',
  fetchImpl = globalThis.fetch,
  dnsLookupImpl = null,
  smtpImpl = mailerMod.sendSmtpTlsMail,
} = {}) {
  const db = dbMod.openDatabase(dbPath);
  dbMod.seedInitialGames(db);
  authMod.ensureBootstrapPassword(db, bootstrapFilePath);

  const pingStmt = db.prepare('SELECT 1 AS ok');
  const submitIpLimiter = authMod.createRateLimiter({ windowMs: 60 * 1000, max: 5 });
  const submitGlobalLimiter = authMod.createRateLimiter({ windowMs: 60 * 1000, max: 30 });
  const loginFailLimiter = authMod.createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });

  const worker = createSubmissionWorker({
    db,
    coversDir,
    reviewUrl,
    fetchImpl,
    dnsLookupImpl,
    smtpImpl,
  });
  worker.recoverPending();

  async function handleRequest(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. Health check (GET / HEAD)
    if ((method === 'GET' || method === 'HEAD') && pathname === '/api/health') {
      const ok = pingStmt.get()?.ok === 1;
      return sendJson(res, ok ? 200 : 500, { ok });
    }

    // 2. Public game catalog
    if (method === 'GET' && pathname === '/api/games') {
      const games = dbMod.listGames(db, { includeHidden: false });
      const hero1 = games.find((g) => g.heroSlot === 1)?.id ?? games[0]?.id ?? null;
      const hero2 =
        games.find((g) => g.heroSlot === 2 && g.id !== hero1)?.id ??
        games.find((g) => g.id !== hero1)?.id ??
        null;
      return sendJson(res, 200, {
        games,
        heroSlot1Id: hero1,
        heroSlot2Id: hero2,
      });
    }

    // 3. Public game submission
    if (method === 'POST' && pathname === '/api/submissions') {
      const body = await readJsonBody(req);
      if (typeof body._honey === 'string' && body._honey.trim().length > 0) {
        return sendJson(res, 201, {
          ok: true,
          message: '提交成功！已进入审核队列，审核通过后将自动上架',
        });
      }

      const clientIp = authMod.extractClientIp(req);
      if (!submitIpLimiter.check(clientIp).allowed || !submitGlobalLimiter.check('global').allowed) {
        return sendJson(res, 429, {
          ok: false,
          error: '提交过于频繁，请稍后再试',
        });
      }

      const rawUrl = String(body.url || '').trim();
      if (!rawUrl) {
        return sendJson(res, 400, { ok: false, error: '请先输入小游戏网址' });
      }
      const normalizedUrl = fetcherMod.normalizePublicUrl(rawUrl);
      if (!normalizedUrl) {
        return sendJson(res, 400, {
          ok: false,
          error: '请输入有效的公网小游戏网址（例如 https://example.com）',
        });
      }

      const duplicate = dbMod.findDuplicateByNormalizedUrl(db, normalizedUrl);
      if (duplicate) {
        return sendJson(res, 200, {
          ok: true,
          duplicate: true,
          message:
            duplicate.source === 'game'
              ? '该小游戏已经上架啦，可以直接在大厅开玩'
              : '该网址已经在审核队列中，无需重复提交',
        });
      }

      const created = dbMod.createSubmission(db, { rawUrl, normalizedUrl });
      worker.enqueue(created.id, { sendEmail: true });

      return sendJson(res, 201, {
        ok: true,
        id: created.id,
        duplicate: false,
        message: '提交成功！已进入审核队列，审核通过后将自动上架',
      });
    }

    // 4. Admin routes
    if (pathname.startsWith('/api/admin/')) {
      // Enforce same-origin on all state-changing admin requests
      if (!authMod.verifySameOrigin(req)) {
        return sendJson(res, 403, { ok: false, error: 'Forbidden: cross-origin request rejected' });
      }

      if (method === 'GET' && pathname === '/api/admin/session') {
        const authed = authMod.authenticateRequest(db, req);
        return sendJson(res, 200, {
          authenticated: Boolean(authed),
          bootstrapActive: fs.existsSync(bootstrapFilePath),
        });
      }

      if (method === 'POST' && pathname === '/api/admin/login') {
        const clientIp = authMod.extractClientIp(req);
        if (!loginFailLimiter.peek(clientIp).allowed) {
          return sendJson(res, 429, {
            ok: false,
            error: '登录失败次数过多，请 15 分钟后再试',
          });
        }

        const body = await readJsonBody(req);
        const password = String(body.password || '');
        const settings = dbMod.getSettings(db);
        if (!authMod.verifyPassword(password, settings.admin_password_hash)) {
          loginFailLimiter.hit(clientIp);
          return sendJson(res, 401, { ok: false, error: '管理员口令不正确' });
        }

        loginFailLimiter.reset(clientIp);
        const { token } = authMod.createAuthSession(db);
        return sendJson(
          res,
          200,
          { ok: true, bootstrapActive: fs.existsSync(bootstrapFilePath) },
          { 'Set-Cookie': authMod.buildSessionCookie(token, { secure: secureCookies }) },
        );
      }

      if (method === 'POST' && pathname === '/api/admin/logout') {
        const authed = authMod.authenticateRequest(db, req);
        if (authed) {
          dbMod.deleteSession(db, authed.tokenHash);
        }
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': authMod.buildClearSessionCookie({ secure: secureCookies }) },
        );
      }

      // Require authenticated admin session for everything below
      const authed = authMod.authenticateRequest(db, req);
      if (!authed) {
        return sendJson(res, 401, { ok: false, error: '请先登录管理后台' });
      }

      // Change password
      if (method === 'PUT' && pathname === '/api/admin/password') {
        const body = await readJsonBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (newPassword.length < 8) {
          return sendJson(res, 400, { ok: false, error: '新口令长度至少 8 位' });
        }
        const settings = dbMod.getSettings(db);
        if (!authMod.verifyPassword(currentPassword, settings.admin_password_hash)) {
          return sendJson(res, 401, { ok: false, error: '当前口令不正确' });
        }
        dbMod.setSettings(db, { admin_password_hash: authMod.hashPassword(newPassword) });
        authMod.clearBootstrapFile(bootstrapFilePath);
        return sendJson(res, 200, { ok: true, bootstrapActive: false });
      }

      // Submissions list
      if (method === 'GET' && pathname === '/api/admin/submissions') {
        const status = parsedUrl.searchParams.get('status') || 'all';
        const submissions = dbMod.listSubmissions(db, status);
        const pendingCount = dbMod.listSubmissions(db, 'pending').length;
        return sendJson(res, 200, { submissions, pendingCount });
      }

      // Submission actions: refetch / approve / reject
      const subActionMatch = pathname.match(/^\/api\/admin\/submissions\/(\d+)\/(refetch|approve|reject)$/);
      if (method === 'POST' && subActionMatch) {
        const subId = Number(subActionMatch[1]);
        const action = subActionMatch[2];
        const sub = dbMod.getSubmissionById(db, subId);
        if (!sub) {
          return sendJson(res, 404, { ok: false, error: '投稿记录不存在' });
        }

        if (action === 'refetch') {
          const settings = dbMod.getSettings(db);
          dbMod.updateSubmission(db, subId, { fetchStatus: 'fetching', fetchError: null });
          const meta = await fetcherMod.fetchSubmissionMetadata({
            url: sub.normalizedUrl,
            coversDir,
            fallbackUrl: settings.cover_fallback_url || '',
            fallbackToken: settings.cover_fallback_token || '',
            fetchImpl,
            dnsLookupImpl,
          });
          const updated = dbMod.updateSubmission(db, subId, {
            fetchedTitle: meta.fetchedTitle ?? sub.fetchedTitle,
            fetchedDescription: meta.fetchedDescription ?? sub.fetchedDescription,
            fetchedCoverUrl: meta.fetchedCoverUrl ?? sub.fetchedCoverUrl,
            detectedLaunchMode: meta.detectedLaunchMode,
            fetchStatus: meta.fetchStatus,
            fetchError: meta.fetchError,
          });
          return sendJson(res, 200, { ok: true, submission: updated });
        }

        if (action === 'approve') {
          const overrides = await readJsonBody(req);
          if (overrides.externalUrl) {
            const norm = fetcherMod.normalizePublicUrl(overrides.externalUrl);
            if (!norm) {
              return sendJson(res, 400, { ok: false, error: '游戏链接必须是有效的公网 http/https 地址' });
            }
            overrides.externalUrl = norm;
          }
          try {
            const result = dbMod.approveSubmissionTx(db, subId, overrides);
            return sendJson(res, 200, { ok: true, ...result });
          } catch (err) {
            const code = err.code === 'ALREADY_REVIEWED' ? 409 : err.code === 'NOT_FOUND' ? 404 : 400;
            return sendJson(res, code, { ok: false, error: err.message });
          }
        }

        if (action === 'reject') {
          const rejected = dbMod.rejectSubmission(db, subId);
          return sendJson(res, 200, { ok: true, submission: rejected });
        }
      }

      // Admin games list / create / reorder
      if (method === 'GET' && pathname === '/api/admin/games') {
        const games = dbMod.listGames(db, { includeHidden: true });
        return sendJson(res, 200, { games });
      }

      if (method === 'POST' && pathname === '/api/admin/games') {
        const body = await readJsonBody(req);
        const norm = fetcherMod.normalizePublicUrl(body.externalUrl || '');
        if (!norm) {
          return sendJson(res, 400, { ok: false, error: '请输入有效的公网游戏网址' });
        }
        const game = dbMod.createGame(db, {
          ...body,
          kind: 'external',
          externalUrl: norm,
        });
        return sendJson(res, 201, { ok: true, game });
      }

      if (method === 'PUT' && pathname === '/api/admin/games/reorder') {
        const body = await readJsonBody(req);
        if (!Array.isArray(body.orderedIds)) {
          return sendJson(res, 400, { ok: false, error: 'orderedIds 必须是数组' });
        }
        const games = dbMod.reorderGames(db, body.orderedIds);
        return sendJson(res, 200, { ok: true, games });
      }

      // Admin single game patch / delete
      const gameIdMatch = pathname.match(/^\/api\/admin\/games\/([^/]+)$/);
      if (gameIdMatch) {
        const gameId = decodeURIComponent(gameIdMatch[1]);
        if (method === 'PATCH') {
          const patch = await readJsonBody(req);
          if (patch.externalUrl) {
            const norm = fetcherMod.normalizePublicUrl(patch.externalUrl);
            if (!norm) {
              return sendJson(res, 400, { ok: false, error: '游戏链接必须是有效的公网 http/https 地址' });
            }
            patch.externalUrl = norm;
          }
          const updated = dbMod.updateGame(db, gameId, patch);
          if (!updated) {
            return sendJson(res, 404, { ok: false, error: '游戏不存在' });
          }
          return sendJson(res, 200, { ok: true, game: updated });
        }
        if (method === 'DELETE') {
          try {
            const ok = dbMod.deleteGame(db, gameId);
            if (!ok) return sendJson(res, 404, { ok: false, error: '游戏不存在' });
            return sendJson(res, 200, { ok: true });
          } catch (err) {
            if (err.code === 'BUILTIN_GAME_PROTECTED') {
              return sendJson(res, 400, { ok: false, error: '内置游戏不可删除，可通过下架隐藏' });
            }
            throw err;
          }
        }
      }

      // Cover image upload (raw binary OR JSON dataUrl)
      if (method === 'POST' && pathname === '/api/admin/covers/upload') {
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        let buffer;
        if (contentType.includes('application/json')) {
          const body = await readJsonBody(req, Math.ceil(MAX_UPLOAD_BYTES * 1.45));
          const dataUrl = String(body.dataUrl || '');
          const comma = dataUrl.indexOf(',');
          const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
          buffer = Buffer.from(b64, 'base64');
        } else {
          buffer = await readBodyBuffer(req, MAX_UPLOAD_BYTES + 1);
        }

        try {
          const saved = fetcherMod.saveUploadedCover({
            buffer,
            coversDir,
            prefix: 'cover',
          });
          return sendJson(res, 200, { ok: true, url: saved.url, bytes: saved.bytes, mime: saved.mime });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      // Settings GET / PUT / test-email
      if (method === 'GET' && pathname === '/api/admin/settings') {
        const settings = dbMod.getSettings(db);
        return sendJson(res, 200, {
          ...sanitizeSettingsForClient(settings),
          detectedClientIp: authMod.extractClientIp(req),
          hasXRealIp: Boolean(req.headers['x-real-ip']),
          hasXForwardedFor: Boolean(req.headers['x-forwarded-for']),
        });
      }

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await readJsonBody(req);
        const patch = {};
        if (body.notifyEnabled !== undefined) patch.notify_enabled = body.notifyEnabled ? 'true' : 'false';
        if (body.notifyMode === 'auto' || body.notifyMode === 'smtp' || body.notifyMode === 'webhook') {
          patch.notify_mode = body.notifyMode;
        }
        if (body.smtpHost !== undefined) patch.smtp_host = String(body.smtpHost || '').trim();
        if (body.smtpPort !== undefined) {
          const p = Number(body.smtpPort);
          if (Number.isInteger(p) && p > 0 && p <= 65535) patch.smtp_port = String(p);
        }
        if (body.smtpUser !== undefined) patch.smtp_user = String(body.smtpUser || '').trim();
        if (typeof body.smtpPass === 'string' && body.smtpPass.trim() !== '') {
          patch.smtp_pass = body.smtpPass.trim();
        }
        if (body.notifyTo !== undefined) patch.notify_to = String(body.notifyTo || '').trim();
        if (body.notifyWebhookUrl !== undefined) {
          const wh = String(body.notifyWebhookUrl || '').trim();
          if (wh && !fetcherMod.normalizePublicUrl(wh)) {
            return sendJson(res, 400, { ok: false, error: 'Webhook URL 必须是有效的公网 http/https 地址' });
          }
          patch.notify_webhook_url = wh;
        }
        if (typeof body.notifyWebhookToken === 'string' && body.notifyWebhookToken.trim() !== '') {
          patch.notify_webhook_token = body.notifyWebhookToken.trim();
        }
        if (body.coverFallbackUrl !== undefined) {
          const cf = String(body.coverFallbackUrl || '').trim();
          if (cf && !fetcherMod.normalizePublicUrl(cf)) {
            return sendJson(res, 400, { ok: false, error: '封面兜底服务 URL 必须是有效的公网 http/https 地址' });
          }
          patch.cover_fallback_url = cf;
        }
        if (typeof body.coverFallbackToken === 'string' && body.coverFallbackToken.trim() !== '') {
          patch.cover_fallback_token = body.coverFallbackToken.trim();
        }

        const updated = dbMod.setSettings(db, patch);
        return sendJson(res, 200, { ok: true, ...sanitizeSettingsForClient(updated) });
      }

      if (method === 'POST' && pathname === '/api/admin/settings/test-email') {
        const body = await readJsonBody(req);
        const settings = dbMod.getSettings(db);
        const result = await mailerMod.sendTestNotification({
          settings,
          channel: body.channel || null,
          reviewUrl,
          smtpImpl,
          fetchImpl,
        });
        return sendJson(res, result.ok ? 200 : 502, result);
      }
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const status = Number(err?.statusCode) || 500;
      if (status >= 500) {
        console.error('[server] unhandled error:', err);
      }
      if (!res.headersSent) {
        sendJson(res, status, {
          ok: false,
          error: status >= 500 ? '服务器内部错误' : String(err?.message || 'Bad Request'),
        });
      }
    });
  });

  function close() {
    worker.stop();
    return new Promise((resolve) => {
      server.close(() => {
        try {
          db.close();
        } catch {}
        resolve();
      });
    });
  }

  return { server, db, worker, close };
}

if (require.main === module) {
  const app = createAppServer();
  const port = process.env.PORT ? Number(process.env.PORT) : null;
  const onReady = () => {
    const mode = port ? `127.0.0.1:${port}` : 'fd:3';
    console.log(new Date().toISOString(), `GameHub backend ready on ${mode}`);
  };

  if (port) {
    app.server.listen(port, '127.0.0.1', onReady);
  } else {
    app.server.listen({ fd: 3 }, onReady);
  }

  const shutdown = () => {
    app.close().finally(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

module.exports = {
  createAppServer,
};
