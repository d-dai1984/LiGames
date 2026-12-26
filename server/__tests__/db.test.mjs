import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dbMod = require('../db.cjs');

function withTempDb(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-db-'));
  const dbPath = path.join(dir, 'game.sqlite');
  const db = dbMod.openDatabase(dbPath);
  try {
    return fn(db, dbPath);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('seedInitialGames seeds all 8 games idempotently with expected hero slots and builtin kinds', () => {
  withTempDb((db) => {
    const first = dbMod.seedInitialGames(db);
    assert.equal(first.seeded, true);
    assert.equal(first.count, 8);

    const second = dbMod.seedInitialGames(db);
    assert.equal(second.seeded, false);
    assert.equal(second.count, 8);

    const games = dbMod.listGames(db, { includeHidden: true });
    assert.equal(games.length, 8);
    assert.equal(games[0].id, 'tank-battle');
    assert.equal(games[0].heroSlot, 1);
    assert.equal(games[1].id, 'angry-lizi');
    assert.equal(games[1].heroSlot, 2);

    const builtinIds = games.filter((g) => g.kind === 'builtin').map((g) => g.id).sort();
    assert.deepEqual(builtinIds, ['decibel-zoo', 'voice-jump']);
  });
});

test('deleteGame blocks deleting builtin games and deletes external games', () => {
  withTempDb((db) => {
    dbMod.seedInitialGames(db);
    assert.throws(() => dbMod.deleteGame(db, 'decibel-zoo'), /builtin/i);
    assert.throws(() => dbMod.deleteGame(db, 'voice-jump'), /builtin/i);

    const deleted = dbMod.deleteGame(db, 'skywhale');
    assert.equal(deleted, true);
    assert.equal(dbMod.getGameById(db, 'skywhale'), null);
  });
});

test('heroSlot assignment enforces uniqueness for slots 1 and 2, requires heroImageUrl, and reorderGames updates order', () => {
  withTempDb((db) => {
    dbMod.seedInitialGames(db);
    assert.equal(dbMod.getGameById(db, 'tank-battle').heroImageUrl, './covers/tank-battle.jpg');
    assert.equal(dbMod.getGameById(db, 'angry-lizi').heroImageUrl, './covers/angry-lizi.jpg');
    assert.equal(dbMod.getGameById(db, 'decibel-zoo').heroImageUrl, '');

    // Promoting a game without heroImageUrl must fail
    assert.throws(
      () => dbMod.updateGame(db, 'decibel-zoo', { heroSlot: 1 }),
      /主推图片|heroImageUrl/i,
    );

    // Clearing heroImageUrl on an active hero game must fail
    assert.throws(
      () => dbMod.updateGame(db, 'tank-battle', { heroImageUrl: '' }),
      /主推图片|heroImageUrl/i,
    );

    // Promoting WITH heroImageUrl succeeds and clears previous slot 1
    dbMod.updateGame(db, 'decibel-zoo', {
      heroSlot: 1,
      heroImageUrl: './covers/hero-decibel.jpg',
    });
    assert.equal(dbMod.getGameById(db, 'decibel-zoo').heroSlot, 1);
    assert.equal(dbMod.getGameById(db, 'decibel-zoo').heroImageUrl, './covers/hero-decibel.jpg');
    assert.equal(dbMod.getGameById(db, 'tank-battle').heroSlot, 0);

    // Updating link health status persists on games
    const checked = dbMod.updateGameHealth(db, 'skywhale', {
      healthStatus: 'broken',
      healthHttpCode: 404,
      healthError: 'HTTP 404',
      healthCheckedAt: '2026-12-27T01:30:00.000Z',
    });
    assert.equal(checked.healthStatus, 'broken');
    assert.equal(checked.healthHttpCode, 404);
    assert.equal(checked.healthError, 'HTTP 404');

    dbMod.reorderGames(db, ['voice-jump', 'decibel-zoo', 'tank-battle']);
    const ordered = dbMod.listGames(db, { includeHidden: true });
    assert.equal(ordered[0].id, 'voice-jump');
    assert.equal(ordered[1].id, 'decibel-zoo');
    assert.equal(ordered[2].id, 'tank-battle');
  });
});

test('submissions duplicate check, pending fetch query, reject, and transactional approval', () => {
  withTempDb((db) => {
    dbMod.seedInitialGames(db);

    const existingDup = dbMod.findDuplicateByNormalizedUrl(db, 'https://tank.divis.vip/');
    assert.ok(existingDup);
    assert.equal(existingDup.source, 'game');

    const created = dbMod.createSubmission(db, {
      rawUrl: 'https://example-game.test/play',
      normalizedUrl: 'https://example-game.test/play',
    });
    assert.equal(created.status, 'pending');
    assert.equal(created.fetchStatus, 'pending');
    assert.equal(created.emailStatus, 'pending');

    const pendingDup = dbMod.findDuplicateByNormalizedUrl(db, 'https://example-game.test/play');
    assert.ok(pendingDup);
    assert.equal(pendingDup.source, 'submission');

    const pendingFetches = dbMod.listPendingFetchSubmissions(db);
    assert.equal(pendingFetches.length, 1);
    assert.equal(pendingFetches[0].id, created.id);

    dbMod.updateSubmission(db, created.id, {
      fetchedTitle: '太空射击',
      fetchedDescription: '像素射击小游戏',
      fetchedCoverUrl: './covers/sub-1.jpg',
      detectedLaunchMode: 'iframe',
      fetchStatus: 'ok',
    });

    assert.throws(
      () =>
        dbMod.approveSubmissionTx(db, created.id, {
          title: '太空射击 Pro',
          heroSlot: 2,
        }),
      /主推图片|heroImageUrl/i,
    );

    const approved = dbMod.approveSubmissionTx(db, created.id, {
      title: '太空射击 Pro',
      categories: ['arcade'],
      badgeLabel: '新游',
      posterTone: 'cyan',
      heroSlot: 2,
      heroImageUrl: './covers/hero-space.jpg',
    });
    assert.equal(approved.game.title, '太空射击 Pro');
    assert.equal(approved.game.kind, 'external');
    assert.equal(approved.game.externalUrl, 'https://example-game.test/play');
    assert.equal(approved.game.heroSlot, 2);
    assert.equal(dbMod.getGameById(db, 'angry-lizi').heroSlot, 0);
    assert.equal(approved.submission.status, 'approved');
    assert.equal(approved.submission.approvedGameId, approved.game.id);

    // Double approval must fail cleanly
    assert.throws(() => dbMod.approveSubmissionTx(db, created.id, {}), /already/i);

    const sub2 = dbMod.createSubmission(db, {
      rawUrl: 'https://reject-me.test/',
      normalizedUrl: 'https://reject-me.test/',
    });
    const rejected = dbMod.rejectSubmission(db, sub2.id);
    assert.equal(rejected.status, 'rejected');
    // Rejected URL is no longer blocking future submissions
    assert.equal(dbMod.findDuplicateByNormalizedUrl(db, 'https://reject-me.test/'), null);
  });
});

test('settings and sessions CRUD work with defaults and expiry pruning', () => {
  withTempDb((db) => {
    const defaults = dbMod.getSettings(db);
    assert.equal(defaults.smtp_host, 'smtp.qq.com');
    assert.equal(defaults.smtp_port, '465');
    assert.equal(defaults.notify_to, 'd-dai1984@qq.com');
    assert.equal(defaults.notify_mode, 'auto');

    dbMod.setSettings(db, { notify_to: 'ops@example.com', notify_enabled: 'true' });
    const updated = dbMod.getSettings(db);
    assert.equal(updated.notify_to, 'ops@example.com');
    assert.equal(updated.notify_enabled, 'true');

    const now = Date.now();
    dbMod.createSession(db, 'hash-expired', now - 1000);
    dbMod.createSession(db, 'hash-active', now + 60000);
    dbMod.pruneExpiredSessions(db, now);
    assert.equal(dbMod.getSession(db, 'hash-expired'), null);
    assert.ok(dbMod.getSession(db, 'hash-active'));
    dbMod.deleteSession(db, 'hash-active');
    assert.equal(dbMod.getSession(db, 'hash-active'), null);
  });
});
