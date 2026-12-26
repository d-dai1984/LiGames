import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const mailer = require('../mailer.cjs');

function createMockSmtpSocket() {
  const sock = new EventEmitter();
  const sent = [];
  let inData = false;
  let dataBuf = '';

  sock.setTimeout = () => {};
  sock.destroy = () => {
    sock.destroyed = true;
  };
  sock.end = () => {
    sock.emit('end');
  };
  sock.write = (chunk) => {
    const str = String(chunk);
    sent.push(str);
    setImmediate(() => {
      if (inData) {
        dataBuf += str;
        if (dataBuf.includes('\r\n.\r\n')) {
          inData = false;
          sock.emit('data', Buffer.from('250 OK: queued\r\n'));
        }
        return;
      }
      const upper = str.trim().toUpperCase();
      if (upper.startsWith('EHLO')) {
        sock.emit('data', Buffer.from('250-smtp.qq.com\r\n250 AUTH LOGIN PLAIN\r\n'));
      } else if (upper === 'AUTH LOGIN') {
        sock.emit('data', Buffer.from('334 VXNlcm5hbWU6\r\n'));
      } else if (upper.startsWith('MAIL FROM:')) {
        sock.emit('data', Buffer.from('250 OK\r\n'));
      } else if (upper.startsWith('RCPT TO:')) {
        sock.emit('data', Buffer.from('250 OK\r\n'));
      } else if (upper === 'DATA') {
        inData = true;
        sock.emit('data', Buffer.from('354 End data with <CR><LF>.<CR><LF>\r\n'));
      } else if (upper === 'QUIT') {
        sock.emit('data', Buffer.from('221 Bye\r\n'));
      } else if (sent.filter((s) => !s.includes(' ') && !s.startsWith('AUTH') && !s.startsWith('DATA') && !s.startsWith('QUIT')).length === 1) {
        sock.emit('data', Buffer.from('334 UGFzc3dvcmQ6\r\n'));
      } else {
        sock.emit('data', Buffer.from('235 Authentication successful\r\n'));
      }
    });
  };

  setImmediate(() => {
    sock.emit('data', Buffer.from('220 newxmesmtplogicsvrszb12.qq.com Esmtp QQ Mail Server\r\n'));
  });
  return { sock, sent };
}

test('encodeMimeHeader and buildRfc2822Email encode UTF-8 subject and body cleanly', () => {
  const encoded = mailer.encodeMimeHeader('【小游戏游乐场】新游戏投稿待审核');
  assert.match(encoded, /^=\?UTF-8\?B\?.*\?=$/);
  const msg = mailer.buildRfc2822Email({
    from: 'sender@qq.com',
    to: 'd-dai1984@qq.com',
    subject: '【小游戏游乐场】新投稿',
    textBody: '链接：https://example.com\n.dot-line',
  });
  assert.ok(msg.includes('From: <sender@qq.com>'));
  assert.ok(msg.includes('To: <d-dai1984@qq.com>'));
  assert.ok(msg.includes('Content-Type: text/plain; charset=UTF-8'));
  // Dot-stuffing for RFC 5321
  assert.ok(msg.includes('\r\n..dot-line'));
});

test('sendSmtpTlsMail completes TLS AUTH LOGIN dialogue and sends message', async () => {
  const { sock, sent } = createMockSmtpSocket();
  const res = await mailer.sendSmtpTlsMail({
    host: 'smtp.qq.com',
    port: 465,
    user: 'bot@qq.com',
    pass: 'auth-code-123',
    to: 'd-dai1984@qq.com',
    subject: '测试主题',
    textBody: '测试正文',
    tlsConnectImpl: () => sock,
    timeoutMs: 3000,
  });
  assert.equal(res.ok, true);
  assert.ok(sent.some((s) => s.startsWith('AUTH LOGIN')));
  assert.ok(sent.some((s) => s.includes(Buffer.from('bot@qq.com').toString('base64'))));
  assert.ok(sent.some((s) => s.includes(Buffer.from('auth-code-123').toString('base64'))));
  assert.ok(sent.some((s) => s.startsWith('QUIT')));
});

test('notifyNewSubmission falls back to HTTPS Webhook in auto mode when SMTP fails', async () => {
  let receivedWebhook = null;
  let receivedAuth = null;

  const result = await mailer.notifyNewSubmission({
    settings: {
      notify_enabled: 'true',
      notify_mode: 'auto',
      smtp_host: 'smtp.qq.com',
      smtp_port: '465',
      smtp_user: 'bot@qq.com',
      smtp_pass: 'secret',
      notify_to: 'd-dai1984@qq.com',
      notify_webhook_url: 'https://hooks.example.com/notify',
      notify_webhook_token: 'wh-tok-99',
    },
    submission: {
      id: 7,
      normalizedUrl: 'https://demo-game.test/',
      fetchedTitle: '像素飞船',
      fetchedDescription: '躲避陨石',
      fetchStatus: 'ok',
      createdAt: '2026-12-27T00:00:00.000Z',
    },
    reviewUrl: 'https://game.divis.vip/admin.html',
    smtpImpl: async () => {
      throw new Error('ECONNREFUSED port 465');
    },
    dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async (_url, init) => {
      receivedAuth = init.headers.Authorization;
      receivedWebhook = JSON.parse(init.body);
      return new Response('{"ok":true}', { status: 200 });
    },
  });

  assert.equal(result.status, 'sent');
  assert.equal(result.channel, 'webhook');
  assert.equal(receivedAuth, 'Bearer wh-tok-99');
  assert.equal(receivedWebhook.event, 'submission.created');
  assert.equal(receivedWebhook.submissionId, 7);
  assert.equal(receivedWebhook.title, '像素飞船');
  assert.equal(receivedWebhook.reviewUrl, 'https://game.divis.vip/admin.html');
});

test('notifyNewSubmission skips cleanly when disabled or unconfigured', async () => {
  const disabled = await mailer.notifyNewSubmission({
    settings: { notify_enabled: 'false' },
    submission: { id: 1, normalizedUrl: 'https://x.test/' },
    reviewUrl: 'https://game.divis.vip/admin.html',
  });
  assert.equal(disabled.status, 'skipped');

  const unconfigured = await mailer.notifyNewSubmission({
    settings: { notify_enabled: 'true', notify_mode: 'auto', smtp_user: '', smtp_pass: '', notify_webhook_url: '' },
    submission: { id: 1, normalizedUrl: 'https://x.test/' },
    reviewUrl: 'https://game.divis.vip/admin.html',
  });
  assert.equal(unconfigured.status, 'skipped');
});

test('sendWebhookNotification enforces HTTPS, blocks private DNS/IPs, and rejects 3xx redirects', async () => {
  await assert.rejects(
    () =>
      mailer.sendWebhookNotification({
        webhookUrl: 'http://hooks.example.com/notify',
        webhookToken: 'tok',
        payload: { ok: true },
        dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
        fetchImpl: async () => new Response('ok', { status: 200 }),
      }),
    /https/i,
  );

  await assert.rejects(
    () =>
      mailer.sendWebhookNotification({
        webhookUrl: 'https://internal.example.com/notify',
        webhookToken: 'tok',
        payload: { ok: true },
        dnsLookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
        fetchImpl: async () => new Response('ok', { status: 200 }),
      }),
    /private|blocked/i,
  );

  let seenRedirectMode = null;
  await assert.rejects(
    () =>
      mailer.sendWebhookNotification({
        webhookUrl: 'https://redir.example.com/notify',
        webhookToken: 'tok',
        payload: { ok: true },
        dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
        fetchImpl: async (_u, init) => {
          seenRedirectMode = init.redirect;
          return new Response(null, { status: 307, headers: { location: 'https://evil.example/' } });
        },
      }),
    /307|redirect/i,
  );
  assert.equal(seenRedirectMode, 'manual');
});
