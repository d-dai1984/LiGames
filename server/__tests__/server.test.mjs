import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const serverMod = require('../server.cjs');

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

async function withServer(opts, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-srv-'));
  const dbPath = path.join(dir, 'game.sqlite');
  const coversDir = path.join(dir, 'covers');
  const bootstrapFilePath = path.join(dir, 'admin-bootstrap.txt');

  const app = serverMod.createAppServer({
    dbPath,
    coversDir,
    bootstrapFilePath,
    secureCookies: false,
    dnsLookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    ...opts,
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    return await fn({ app, baseUrl, dir, coversDir, bootstrapFilePath });
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function readBootstrapPassword(bootstrapFilePath) {
  const txt = fs.readFileSync(bootstrapFilePath, 'utf8');
  const m = txt.match(/ADMIN_PASSWORD=(\S+)/);
  assert.ok(m, 'bootstrap file should contain ADMIN_PASSWORD');
  return m[1];
}

test('full lifecycle: health, games, async submission + email, admin login/CSRF, approve, games CRUD, cover upload, settings masking', async () => {
  const sentEmails = [];
  const mockFetch = async (url) => {
    if (url === 'https://cool-arcade.example/game') {
      return new Response(
        '<html><head><title>霓虹方块</title><meta name="description" content="快节奏方块消除"><meta property="og:image" content="/cover.png"></head></html>',
        { status: 200, headers: { 'content-type': 'text/html' } },
      );
    }
    if (url === 'https://cool-arcade.example/cover.png') {
      return new Response(VALID_PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    }
    return new Response('not found', { status: 404 });
  };

  await withServer(
    {
      fetchImpl: mockFetch,
      smtpImpl: async (mail) => {
        sentEmails.push(mail);
        return { ok: true };
      },
    },
    async ({ app, baseUrl, coversDir, bootstrapFilePath }) => {
      // 1. Health check
      const health = await fetch(`${baseUrl}/api/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { ok: true });

      // 2. Public games seeded
      const gamesRes = await fetch(`${baseUrl}/api/games`);
      assert.equal(gamesRes.status, 200);
      const gamesBody = await gamesRes.json();
      assert.equal(gamesBody.games.length, 8);
      assert.equal(gamesBody.heroSlot1Id, 'tank-battle');
      assert.equal(gamesBody.heroSlot2Id, 'angry-lizi');

      // 3. Unauthenticated admin call rejected
      const unauth = await fetch(`${baseUrl}/api/admin/submissions`);
      assert.equal(unauth.status, 401);

      // 4. Login with bootstrap password & CSRF check
      const bootPw = readBootstrapPassword(bootstrapFilePath);
      const badCsrf = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
        body: JSON.stringify({ password: bootPw }),
      });
      assert.equal(badCsrf.status, 403);

      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({ password: bootPw }),
      });
      assert.equal(loginRes.status, 200);
      const setCookie = loginRes.headers.get('set-cookie');
      assert.ok(setCookie && setCookie.includes('game_admin_sid='));
      const cookie = setCookie.split(';')[0];
      const adminHeaders = {
        Cookie: cookie,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      };

      // 5. Configure SMTP settings and verify masking on GET
      const putSettings = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          notifyEnabled: true,
          notifyMode: 'auto',
          smtpHost: 'smtp.qq.com',
          smtpPort: 465,
          smtpUser: 'bot@qq.com',
          smtpPass: 'my-qq-auth-code',
          notifyTo: 'd-dai1984@qq.com',
          coverFallbackToken: 'fb-secret-token',
        }),
      });
      assert.equal(putSettings.status, 200);

      const getSettings = await fetch(`${baseUrl}/api/admin/settings`, { headers: { Cookie: cookie } });
      const sJson = await getSettings.json();
      assert.equal(sJson.smtpPassConfigured, true);
      assert.equal(sJson.smtpPass, '');
      assert.equal(sJson.coverFallbackTokenConfigured, true);
      assert.equal(sJson.coverFallbackToken, '');

      // 6. Test email endpoint
      const testMailRes = await fetch(`${baseUrl}/api/admin/settings/test-email`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ channel: 'smtp' }),
      });
      assert.equal(testMailRes.status, 200);
      const testMailJson = await testMailRes.json();
      assert.equal(testMailJson.ok, true);
      assert.equal(sentEmails.length, 1);

      // 7. Public submission -> immediate 201 + async fetch + email
      const subRes = await fetch(`${baseUrl}/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://cool-arcade.example/game' }),
      });
      assert.equal(subRes.status, 201);
      const subJson = await subRes.json();
      assert.equal(subJson.ok, true);
      assert.ok(subJson.id);

      // Duplicate submission suppressed without second email
      const dupRes = await fetch(`${baseUrl}/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://cool-arcade.example/game/' }),
      });
      assert.equal(dupRes.status, 200);
      const dupJson = await dupRes.json();
      assert.equal(dupJson.duplicate, true);

      await app.worker.drain();
      assert.equal(sentEmails.length, 2);
      assert.match(sentEmails[1].subject, /霓虹方块/);

      // 8. Admin sees fetched metadata and approves submission
      const subsListRes = await fetch(`${baseUrl}/api/admin/submissions?status=pending`, {
        headers: { Cookie: cookie },
      });
      const subsList = await subsListRes.json();
      assert.equal(subsList.submissions.length, 1);
      assert.equal(subsList.submissions[0].fetchedTitle, '霓虹方块');
      assert.equal(subsList.submissions[0].emailStatus, 'sent');
      assert.match(subsList.submissions[0].fetchedCoverUrl, /^\.\/covers\/sub-.*\.png$/);

      const approveRes = await fetch(`${baseUrl}/api/admin/submissions/${subJson.id}/approve`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ categories: ['arcade'], badgeLabel: '精选', posterTone: 'cyan' }),
      });
      assert.equal(approveRes.status, 200);
      const approved = await approveRes.json();
      assert.equal(approved.game.title, '霓虹方块');

      const gamesAfter = await (await fetch(`${baseUrl}/api/games`)).json();
      assert.equal(gamesAfter.games.length, 9);

      // 9. Cover upload endpoint (binary) validates PNG and chmod 0644
      const uploadRes = await fetch(`${baseUrl}/api/admin/covers/upload`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: baseUrl, 'Content-Type': 'image/png' },
        body: VALID_PNG,
      });
      assert.equal(uploadRes.status, 200);
      const uploadJson = await uploadRes.json();
      assert.match(uploadJson.url, /^\.\/covers\/cover-.*\.png$/);
      const uploadedPath = path.join(coversDir, path.basename(uploadJson.url));
      assert.equal(fs.statSync(uploadedPath).mode & 0o777, 0o644);

      // 10. Builtin delete protection
      const delBuiltin = await fetch(`${baseUrl}/api/admin/games/decibel-zoo`, {
        method: 'DELETE',
        headers: { Cookie: cookie, Origin: baseUrl },
      });
      assert.equal(delBuiltin.status, 400);

      // 11. Change password deletes bootstrap file AND revokes other sessions
      const secondLogin = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({ password: bootPw }),
      });
      const secondCookie = secondLogin.headers.get('set-cookie').split(';')[0];

      const pwRes = await fetch(`${baseUrl}/api/admin/password`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ currentPassword: bootPw, newPassword: 'NewStrongPassword#2026' }),
      });
      assert.equal(pwRes.status, 200);
      assert.equal(fs.existsSync(bootstrapFilePath), false);

      const secondSessionAfterPw = await fetch(`${baseUrl}/api/admin/submissions`, {
        headers: { Cookie: secondCookie },
      });
      assert.equal(secondSessionAfterPw.status, 401);

      // 12. Rejecting an already-approved submission returns 409
      const rejectApproved = await fetch(`${baseUrl}/api/admin/submissions/${subJson.id}/reject`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(rejectApproved.status, 409);

      // 13. PATCH with blank externalUrl on external game returns 400; malformed URI returns 400
      const blankUrlPatch = await fetch(`${baseUrl}/api/admin/games/tank-battle`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ externalUrl: '' }),
      });
      assert.equal(blankUrlPatch.status, 400);

      const malformedId = await fetch(`${baseUrl}/api/admin/games/%E0%A4%A`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ title: 'x' }),
      });
      assert.equal(malformedId.status, 400);

      // 14. Hiding a hero game clears heroSlot; whitespace title does not blank out title
      const hideHero = await fetch(`${baseUrl}/api/admin/games/tank-battle`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ status: 'hidden', title: '   ' }),
      });
      assert.equal(hideHero.status, 200);
      const hiddenJson = await hideHero.json();
      assert.equal(hiddenJson.game.heroSlot, 0);
      assert.equal(hiddenJson.game.title, '梦想坦克世界');

      // 15. Setting heroSlot without heroImageUrl returns 400; with heroImageUrl returns 200
      const noHeroImg = await fetch(`${baseUrl}/api/admin/games/decibel-zoo`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ heroSlot: 1 }),
      });
      assert.equal(noHeroImg.status, 400);
      const noHeroErr = await noHeroImg.json();
      assert.match(noHeroErr.error, /主推图片/);

      const withHeroImg = await fetch(`${baseUrl}/api/admin/games/decibel-zoo`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ heroSlot: 1, heroImageUrl: uploadJson.url }),
      });
      assert.equal(withHeroImg.status, 200);
      const withHeroBody = await withHeroImg.json();
      assert.equal(withHeroBody.game.heroSlot, 1);
      assert.equal(withHeroBody.game.heroImageUrl, uploadJson.url);

      // 16. External game link health probe (single + batch)
      const checkOne = await fetch(`${baseUrl}/api/admin/games/skywhale/check-health`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(checkOne.status, 200);
      const checkOneJson = await checkOne.json();
      assert.equal(checkOneJson.game.healthStatus, 'broken');
      assert.equal(checkOneJson.game.healthHttpCode, 404);

      const checkAll = await fetch(`${baseUrl}/api/admin/games/check-health`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(checkAll.status, 200);
      const checkAllJson = await checkAll.json();
      assert.ok(checkAllJson.checkedCount >= 5);
      const approvedChecked = checkAllJson.games.find((g) => g.id === approved.game.id);
      assert.equal(approvedChecked.healthStatus, 'ok');
    },
  );
});

test('deploy.sh sets executable chmod 700 on start.sh and vite proxy does not rewrite Host via changeOrigin', () => {
  const deploySrc = fs.readFileSync(path.resolve('scripts/deploy.sh'), 'utf8');
  assert.match(deploySrc, /start\.sh[\s\S]{0,120}chmod 700|mode="700"/);
  const viteSrc = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  assert.doesNotMatch(viteSrc, /changeOrigin\s*:\s*true/);
});

test('worker drains >22 queued submissions from SQLite without stranding and close() awaits in-flight jobs', async () => {
  const dbMod = require('../db.cjs');
  await withServer(
    {
      fetchImpl: async (url) => {
        await new Promise((r) => setTimeout(r, 5));
        return new Response(`<html><head><title>Game ${url}</title></head></html>`, {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    },
    async ({ app }) => {
      for (let i = 1; i <= 25; i += 1) {
        const sub = dbMod.createSubmission(app.db, {
          rawUrl: `https://burst-${i}.example.com/`,
          normalizedUrl: `https://burst-${i}.example.com/`,
        });
        app.worker.enqueue(sub.id, { sendEmail: false });
      }
      await app.worker.drain();
      const remaining = dbMod.listPendingFetchSubmissions(app.db);
      assert.equal(remaining.length, 0);
    },
  );
});
