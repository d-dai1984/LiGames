'use strict';

const tls = require('node:tls');
const fetcherMod = require('./metadataFetcher.cjs');

function sanitizeHeaderValue(val) {
  return String(val || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeMimeHeader(text) {
  const clean = sanitizeHeaderValue(text);
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function buildRfc2822Email({ from, to, subject, textBody }) {
  const safeFrom = sanitizeHeaderValue(from);
  const safeTo = sanitizeHeaderValue(to);
  const normalizedBody = String(textBody || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');

  const headers = [
    `From: <${safeFrom}>`,
    `To: <${safeTo}>`,
    `Subject: ${encodeMimeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
  ];

  return `${headers.join('\r\n')}\r\n\r\n${normalizedBody}\r\n.`;
}

function createLineResponseReader(socket, timeoutMs) {
  let buffer = '';
  let closed = false;
  let pending = null;
  let lastError = null;

  const timer = setTimeout(() => {
    lastError = new Error(`SMTP timeout after ${timeoutMs}ms`);
    if (pending) {
      const rej = pending.reject;
      pending = null;
      rej(lastError);
    }
    try {
      socket.destroy();
    } catch {}
  }, timeoutMs);

  function tryResolve() {
    if (!pending) return;
    const lines = buffer.split('\r\n');
    // Keep incomplete tail
    const completeLines = lines.slice(0, -1);
    for (let i = 0; i < completeLines.length; i += 1) {
      const line = completeLines[i];
      // Final line of SMTP response has space after 3-digit code (e.g., "250 OK"), not '-'
      if (/^\d{3} /.test(line)) {
        const consumed = completeLines.slice(0, i + 1);
        buffer = lines.slice(i + 1).join('\r\n');
        const code = Number(line.slice(0, 3));
        const res = pending.resolve;
        pending = null;
        res({ code, text: consumed.join('\n') });
        return;
      }
    }
  }

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    tryResolve();
  });

  socket.on('error', (err) => {
    lastError = err;
    closed = true;
    clearTimeout(timer);
    if (pending) {
      const rej = pending.reject;
      pending = null;
      rej(err);
    }
  });

  socket.on('close', () => {
    closed = true;
    clearTimeout(timer);
    if (pending) {
      const rej = pending.reject;
      pending = null;
      rej(lastError || new Error('SMTP connection closed unexpectedly'));
    }
  });

  return {
    nextResponse() {
      if (lastError) return Promise.reject(lastError);
      if (closed) return Promise.reject(new Error('SMTP socket closed'));
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        tryResolve();
      });
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}

async function sendSmtpTlsMail({
  host = 'smtp.qq.com',
  port = 465,
  user,
  pass,
  to,
  subject,
  textBody,
  tlsConnectImpl = null,
  timeoutMs = 10000,
}) {
  const safeHost = sanitizeHeaderValue(host);
  const safePort = Number(port) || 465;
  const safeUser = sanitizeHeaderValue(user);
  const safePass = String(pass || '').replace(/[\r\n]+/g, '');
  const safeTo = sanitizeHeaderValue(to);

  if (!safeHost || !safeUser || !safePass || !safeTo) {
    throw new Error('SMTP configuration incomplete (host, user, pass, to required)');
  }

  const connect =
    tlsConnectImpl ||
    ((opts) =>
      tls.connect({
        host: opts.host,
        port: opts.port,
        servername: opts.host,
        rejectUnauthorized: true,
      }));

  const socket = connect({ host: safeHost, port: safePort });
  const reader = createLineResponseReader(socket, timeoutMs);

  async function expectCode(expectedCodes, command = null) {
    if (command !== null) {
      socket.write(`${command}\r\n`);
    }
    const resp = await reader.nextResponse();
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP error (${resp.code}): ${resp.text.slice(0, 180)}`);
    }
    return resp;
  }

  try {
    await expectCode([220]);
    await expectCode([250], 'EHLO game.divis.vip');
    await expectCode([334], 'AUTH LOGIN');
    await expectCode([334], Buffer.from(safeUser, 'utf8').toString('base64'));
    await expectCode([235], Buffer.from(safePass, 'utf8').toString('base64'));
    await expectCode([250], `MAIL FROM:<${safeUser}>`);
    await expectCode([250, 251], `RCPT TO:<${safeTo}>`);
    await expectCode([354], 'DATA');
    const rfcBody = buildRfc2822Email({
      from: safeUser,
      to: safeTo,
      subject,
      textBody,
    });
    await expectCode([250], rfcBody);
    try {
      await expectCode([221], 'QUIT');
    } catch {}
    return { ok: true };
  } finally {
    reader.dispose();
    try {
      socket.end();
      socket.destroy();
    } catch {}
  }
}

async function sendWebhookNotification({
  webhookUrl,
  webhookToken = '',
  payload,
  fetchImpl = null,
  dnsLookupImpl = null,
  timeoutMs = 8000,
}) {
  const url = String(webhookUrl || '').trim();
  if (!url) throw new Error('Webhook URL is not configured');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must use https');
  }
  const records = await fetcherMod.assertPublicHost(parsed.hostname, dnsLookupImpl);

  const headers = { 'Content-Type': 'application/json' };
  if (webhookToken) {
    headers.Authorization = `Bearer ${webhookToken}`;
  }
  const bodyStr = JSON.stringify(payload);

  if (fetchImpl) {
    const res = await fetchImpl(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers,
      body: bodyStr,
    });
    if (res.status >= 300 && res.status < 400) {
      try {
        await res.body?.cancel?.();
      } catch {}
      throw new Error(`Webhook redirect blocked (HTTP ${res.status})`);
    }
    if (!res.ok) {
      const snippet = (await res.text().catch(() => '')).slice(0, 160);
      throw new Error(`Webhook HTTP ${res.status}${snippet ? `: ${snippet}` : ''}`);
    }
    return { ok: true };
  }

  const resp = await fetcherMod.pinnedRequest({
    url,
    method: 'POST',
    headers,
    body: bodyStr,
    pinnedRecord: records[0],
    timeoutMs,
    maxBytes: 16 * 1024,
  });
  if (resp.status >= 300 && resp.status < 400) {
    throw new Error(`Webhook redirect blocked (HTTP ${resp.status})`);
  }
  if (!resp.ok) {
    const snippet = resp.buffer.toString('utf8').slice(0, 160);
    throw new Error(`Webhook HTTP ${resp.status}${snippet ? `: ${snippet}` : ''}`);
  }
  return { ok: true };
}

function isSmtpConfigured(settings) {
  return Boolean(
    settings?.smtp_host &&
      settings?.smtp_user &&
      settings?.smtp_pass &&
      settings?.notify_to,
  );
}

function isWebhookConfigured(settings) {
  return Boolean(settings?.notify_webhook_url);
}

async function notifyNewSubmission({
  settings,
  submission,
  reviewUrl = 'https://game.divis.vip/admin.html',
  smtpImpl = sendSmtpTlsMail,
  fetchImpl = null,
  dnsLookupImpl = null,
}) {
  if (String(settings?.notify_enabled || 'true') === 'false') {
    return { status: 'skipped', channel: null, error: null };
  }

  const mode = settings?.notify_mode || 'auto';
  const smtpReady = isSmtpConfigured(settings);
  const webhookReady = isWebhookConfigured(settings);

  const title = submission.fetchedTitle || '（未抓到标题，请进后台查看）';
  const subject = `【小游戏游乐场】新游戏投稿待审核：${title}`;
  const textBody = [
    '收到一条新的小游戏投稿，已进入待审核队列：',
    '',
    `投稿编号：#${submission.id}`,
    `游戏网址：${submission.normalizedUrl}`,
    `抓取标题：${title}`,
    `抓取简介：${submission.fetchedDescription || '无'}`,
    `抓取状态：${submission.fetchStatus || 'pending'}`,
    `提交时间：${submission.createdAt || new Date().toISOString()}`,
    '',
    `前往后台审核上架：${reviewUrl}`,
  ].join('\n');

  const webhookPayload = {
    event: 'submission.created',
    submissionId: submission.id,
    url: submission.normalizedUrl,
    title: submission.fetchedTitle || null,
    description: submission.fetchedDescription || null,
    fetchStatus: submission.fetchStatus || 'pending',
    reviewUrl,
    createdAt: submission.createdAt || new Date().toISOString(),
  };

  const trySmtp = async () => {
    await smtpImpl({
      host: settings.smtp_host || 'smtp.qq.com',
      port: Number(settings.smtp_port || 465),
      user: settings.smtp_user,
      pass: settings.smtp_pass,
      to: settings.notify_to,
      subject,
      textBody,
    });
    return { status: 'sent', channel: 'smtp', error: null };
  };

  const tryWebhook = async () => {
    await sendWebhookNotification({
      webhookUrl: settings.notify_webhook_url,
      webhookToken: settings.notify_webhook_token || '',
      payload: webhookPayload,
      fetchImpl,
      dnsLookupImpl,
    });
    return { status: 'sent', channel: 'webhook', error: null };
  };

  if (mode === 'smtp') {
    if (!smtpReady) return { status: 'skipped', channel: null, error: 'SMTP 未配置完整' };
    try {
      return await trySmtp();
    } catch (err) {
      return { status: 'failed', channel: 'smtp', error: String(err.message || err).slice(0, 240) };
    }
  }

  if (mode === 'webhook') {
    if (!webhookReady) return { status: 'skipped', channel: null, error: 'Webhook 未配置' };
    try {
      return await tryWebhook();
    } catch (err) {
      return { status: 'failed', channel: 'webhook', error: String(err.message || err).slice(0, 240) };
    }
  }

  // auto mode: prefer SMTP, fall back to Webhook
  if (!smtpReady && !webhookReady) {
    return { status: 'skipped', channel: null, error: null };
  }

  let smtpErr = null;
  if (smtpReady) {
    try {
      return await trySmtp();
    } catch (err) {
      smtpErr = String(err.message || err).slice(0, 180);
    }
  }

  if (webhookReady) {
    try {
      return await tryWebhook();
    } catch (err) {
      const whErr = String(err.message || err).slice(0, 180);
      return {
        status: 'failed',
        channel: 'webhook',
        error: smtpErr ? `SMTP: ${smtpErr}; Webhook: ${whErr}` : whErr,
      };
    }
  }

  return { status: 'failed', channel: 'smtp', error: smtpErr || 'SMTP failed' };
}

async function sendTestNotification({
  settings,
  channel = null,
  reviewUrl = 'https://game.divis.vip/admin.html',
  smtpImpl = sendSmtpTlsMail,
  fetchImpl = null,
  dnsLookupImpl = null,
}) {
  const effectiveSettings = {
    ...settings,
    notify_enabled: 'true',
    notify_mode: channel === 'smtp' || channel === 'webhook' ? channel : settings?.notify_mode || 'auto',
  };
  const res = await notifyNewSubmission({
    settings: effectiveSettings,
    submission: {
      id: 0,
      normalizedUrl: 'https://game.divis.vip/',
      fetchedTitle: '测试审核提醒邮件',
      fetchedDescription: '这是一封来自 game.divis.vip 后台设置的连通性测试通知。',
      fetchStatus: 'ok',
      createdAt: new Date().toISOString(),
    },
    reviewUrl,
    smtpImpl,
    fetchImpl,
    dnsLookupImpl,
  });
  return {
    ok: res.status === 'sent',
    channel: res.channel,
    status: res.status,
    error: res.error,
  };
}

module.exports = {
  encodeMimeHeader,
  buildRfc2822Email,
  sendSmtpTlsMail,
  sendWebhookNotification,
  notifyNewSubmission,
  sendTestNotification,
};
