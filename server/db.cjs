'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SEED_PATH = path.join(__dirname, 'seed.json');

const DEFAULT_SETTINGS = {
  notify_mode: 'auto',
  notify_enabled: 'true',
  smtp_host: 'smtp.qq.com',
  smtp_port: '465',
  smtp_user: '',
  smtp_pass: '',
  notify_to: 'd-dai1984@qq.com',
  notify_webhook_url: '',
  notify_webhook_token: '',
  cover_fallback_url: '',
  cover_fallback_token: '',
};

const VALID_POSTER_TONES = new Set([
  'indigo',
  'emerald',
  'purple',
  'amber',
  'teal',
  'sapphire',
  'crimson',
  'cyan',
]);

const VALID_ACCENT_TONES = new Set(['sky', 'orange', 'yellow', 'green', 'blue']);
const VALID_CATEGORIES = new Set(['sensory', 'arcade', 'visual', 'party']);

function nowIso() {
  return new Date().toISOString();
}

function normalizeUrlForCompare(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    parsed.hash = '';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? ':' + parsed.port : ''}${pathname}${parsed.search}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

function safeJsonParse(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function slugifyId(text) {
  const ascii = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString('hex');
  return ascii ? `${ascii}-${suffix}` : `game-${suffix}`;
}

function rowToGame(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    shortTitle: row.short_title,
    description: row.description,
    tagline: row.tagline,
    heroSubhead: row.hero_subhead ?? null,
    heroDescription: row.hero_description ?? null,
    summary: row.summary,
    categories: safeJsonParse(row.categories_json, ['arcade']),
    highlights: safeJsonParse(row.highlights_json, []),
    playersLabel: row.players_label,
    controlLabel: row.control_label,
    ctaLabel: row.cta_label,
    accentTone: row.accent_tone,
    posterTone: row.poster_tone,
    posterTitle: row.poster_title,
    posterSubtitle: row.poster_subtitle,
    badgeLabel: row.badge_label,
    screenshotUrl: row.screenshot_url || '',
    heroImageUrl: row.hero_image_url || '',
    externalUrl: row.external_url ?? null,
    launchMode: row.launch_mode ?? null,
    status: row.status,
    heroSlot: Number(row.hero_slot || 0),
    sortOrder: Number(row.sort_order || 0),
    healthStatus: row.health_status || 'unchecked',
    healthHttpCode: row.health_http_code !== null && row.health_http_code !== undefined ? Number(row.health_http_code) : null,
    healthError: row.health_error ?? null,
    healthCheckedAt: row.health_checked_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToSubmission(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    rawUrl: row.raw_url,
    normalizedUrl: row.normalized_url,
    status: row.status,
    fetchedTitle: row.fetched_title ?? null,
    fetchedDescription: row.fetched_description ?? null,
    fetchedCoverUrl: row.fetched_cover_url ?? null,
    detectedLaunchMode: row.detected_launch_mode || 'new-tab',
    fetchStatus: row.fetch_status,
    fetchError: row.fetch_error ?? null,
    emailStatus: row.email_status,
    emailError: row.email_error ?? null,
    approvedGameId: row.approved_game_id ?? null,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at ?? null,
  };
}

function sanitizeCategories(categories) {
  if (!Array.isArray(categories)) return ['arcade'];
  const clean = categories.filter((c) => VALID_CATEGORIES.has(c));
  return clean.length > 0 ? Array.from(new Set(clean)) : ['arcade'];
}

function sanitizeHighlights(highlights) {
  if (!Array.isArray(highlights)) return [];
  return highlights
    .map((h) => String(h || '').trim())
    .filter(Boolean)
    .slice(0, 5);
}

function sanitizeHeroSlot(slot) {
  const n = Number(slot);
  if (n === 1 || n === 2) return n;
  return 0;
}

function runTx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

function openDatabase(dbPath) {
  const resolved = dbPath || process.env.GAME_DB || '/site/data/game.sqlite';
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const db = new DatabaseSync(resolved);
  db.exec(`
    PRAGMA busy_timeout = 4000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('builtin', 'external')),
      title TEXT NOT NULL,
      short_title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tagline TEXT NOT NULL DEFAULT '',
      hero_subhead TEXT,
      hero_description TEXT,
      summary TEXT NOT NULL DEFAULT '',
      categories_json TEXT NOT NULL DEFAULT '["arcade"]',
      highlights_json TEXT NOT NULL DEFAULT '[]',
      players_label TEXT NOT NULL DEFAULT '单人 / 多人',
      control_label TEXT NOT NULL DEFAULT '触屏 / 键鼠',
      cta_label TEXT NOT NULL DEFAULT '开始游戏',
      accent_tone TEXT NOT NULL DEFAULT 'sky',
      poster_tone TEXT NOT NULL DEFAULT 'indigo',
      poster_title TEXT NOT NULL,
      poster_subtitle TEXT NOT NULL DEFAULT '',
      badge_label TEXT NOT NULL DEFAULT '新游',
      screenshot_url TEXT NOT NULL DEFAULT '',
      hero_image_url TEXT NOT NULL DEFAULT '',
      external_url TEXT,
      launch_mode TEXT CHECK(launch_mode IS NULL OR launch_mode IN ('iframe', 'new-tab')),
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published', 'hidden')),
      hero_slot INTEGER NOT NULL DEFAULT 0 CHECK(hero_slot IN (0, 1, 2)),
      sort_order INTEGER NOT NULL DEFAULT 100,
      health_status TEXT NOT NULL DEFAULT 'unchecked' CHECK(health_status IN ('unchecked', 'ok', 'broken', 'timeout')),
      health_http_code INTEGER,
      health_error TEXT,
      health_checked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_url TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      fetched_title TEXT,
      fetched_description TEXT,
      fetched_cover_url TEXT,
      detected_launch_mode TEXT NOT NULL DEFAULT 'new-tab' CHECK(detected_launch_mode IN ('iframe', 'new-tab')),
      fetch_status TEXT NOT NULL DEFAULT 'pending' CHECK(fetch_status IN ('pending', 'fetching', 'ok', 'timeout', 'error')),
      fetch_error TEXT,
      email_status TEXT NOT NULL DEFAULT 'pending' CHECK(email_status IN ('pending', 'sent', 'failed', 'skipped')),
      email_error TEXT,
      approved_game_id TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_games_status_sort ON games(status, sort_order, created_at);
    CREATE INDEX IF NOT EXISTS idx_submissions_status_created ON submissions(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_submissions_fetch_status ON submissions(fetch_status);
  `);

  // Idempotent column migrations for existing live databases
  const cols = new Set(db.prepare('PRAGMA table_info(games)').all().map((r) => r.name));
  if (!cols.has('hero_image_url')) {
    db.exec("ALTER TABLE games ADD COLUMN hero_image_url TEXT NOT NULL DEFAULT ''");
    db.exec(
      "UPDATE games SET hero_image_url = screenshot_url WHERE hero_slot IN (1, 2) AND hero_image_url = '' AND screenshot_url != ''",
    );
  }
  if (!cols.has('health_status')) {
    db.exec("ALTER TABLE games ADD COLUMN health_status TEXT NOT NULL DEFAULT 'unchecked'");
  }
  if (!cols.has('health_http_code')) {
    db.exec('ALTER TABLE games ADD COLUMN health_http_code INTEGER');
  }
  if (!cols.has('health_error')) {
    db.exec('ALTER TABLE games ADD COLUMN health_error TEXT');
  }
  if (!cols.has('health_checked_at')) {
    db.exec('ALTER TABLE games ADD COLUMN health_checked_at TEXT');
  }

  return db;
}

function seedInitialGames(db) {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM games').get();
  if (existing && Number(existing.cnt) > 0) {
    return { seeded: false, count: Number(existing.cnt) };
  }

  const seedItems = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
  const ts = nowIso();
  const insert = db.prepare(`
    INSERT INTO games (
      id, kind, title, short_title, description, tagline,
      hero_subhead, hero_description, summary,
      categories_json, highlights_json, players_label, control_label, cta_label,
      accent_tone, poster_tone, poster_title, poster_subtitle, badge_label,
      screenshot_url, hero_image_url, external_url, launch_mode, status, hero_slot, sort_order,
      created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?
    )
  `);

  runTx(db, () => {
    for (const g of seedItems) {
      const heroSlot = sanitizeHeroSlot(g.heroSlot);
      const heroImageUrl =
        g.heroImageUrl !== undefined
          ? String(g.heroImageUrl || '')
          : heroSlot > 0
            ? String(g.screenshotUrl || '')
            : '';
      insert.run(
        g.id,
        g.kind,
        g.title,
        g.shortTitle,
        g.description,
        g.tagline,
        g.heroSubhead ?? null,
        g.heroDescription ?? null,
        g.summary,
        JSON.stringify(g.categories),
        JSON.stringify(g.highlights),
        g.playersLabel,
        g.controlLabel,
        g.ctaLabel,
        g.accentTone,
        g.posterTone,
        g.posterTitle,
        g.posterSubtitle,
        g.badgeLabel,
        g.screenshotUrl || '',
        heroImageUrl,
        g.externalUrl ?? null,
        g.launchMode ?? null,
        g.status || 'published',
        heroSlot,
        Number(g.sortOrder || 100),
        ts,
        ts,
      );
    }
  });

  return { seeded: true, count: seedItems.length };
}

function listGames(db, { includeHidden = false } = {}) {
  const sql = includeHidden
    ? 'SELECT * FROM games ORDER BY sort_order ASC, created_at DESC, id ASC'
    : "SELECT * FROM games WHERE status = 'published' ORDER BY sort_order ASC, created_at DESC, id ASC";
  return db.prepare(sql).all().map(rowToGame);
}

function getGameById(db, id) {
  const row = db.prepare('SELECT * FROM games WHERE id = ?').get(String(id));
  return rowToGame(row);
}

function clearHeroSlotIfUsed(db, heroSlot, excludeId = null) {
  if (heroSlot !== 1 && heroSlot !== 2) return;
  if (excludeId) {
    db.prepare('UPDATE games SET hero_slot = 0, updated_at = ? WHERE hero_slot = ? AND id != ?').run(
      nowIso(),
      heroSlot,
      excludeId,
    );
  } else {
    db.prepare('UPDATE games SET hero_slot = 0, updated_at = ? WHERE hero_slot = ?').run(
      nowIso(),
      heroSlot,
    );
  }
}

function nextSortOrder(db) {
  const row = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM games').get();
  return Number(row.max_order || 0) + 10;
}

function buildGameRecord(input, existing = null) {
  const trimmedTitle = input.title !== undefined ? String(input.title || '').trim() : '';
  const title = (trimmedTitle || existing?.title || '未命名小游戏').slice(0, 80);
  const trimmedPosterTitle = input.posterTitle !== undefined ? String(input.posterTitle || '').trim() : '';
  const posterTitle = (trimmedPosterTitle || existing?.posterTitle || title).slice(0, 32);
  const launchMode =
    input.kind === 'builtin' || existing?.kind === 'builtin'
      ? null
      : input.launchMode === 'iframe' || input.launchMode === 'new-tab'
        ? input.launchMode
        : existing?.launchMode || 'new-tab';
  const posterTone = VALID_POSTER_TONES.has(input.posterTone)
    ? input.posterTone
    : existing?.posterTone || 'indigo';
  const accentTone = VALID_ACCENT_TONES.has(input.accentTone)
    ? input.accentTone
    : existing?.accentTone || 'sky';
  const categories =
    input.categories !== undefined
      ? sanitizeCategories(input.categories)
      : existing?.categories || ['arcade'];
  const highlights =
    input.highlights !== undefined
      ? sanitizeHighlights(input.highlights)
      : existing?.highlights || [];
  const tagline = String(
    input.tagline !== undefined ? input.tagline : existing?.tagline || input.description || title,
  )
    .trim()
    .slice(0, 200);
  const description = String(
    input.description !== undefined ? input.description : existing?.description || tagline,
  )
    .trim()
    .slice(0, 300);
  const summary = String(
    input.summary !== undefined ? input.summary : existing?.summary || description || tagline,
  )
    .trim()
    .slice(0, 400);
  const posterSubtitle = String(
    input.posterSubtitle !== undefined
      ? input.posterSubtitle
      : existing?.posterSubtitle || (launchMode === 'new-tab' ? '外链畅玩 ↗' : '点击开玩'),
  )
    .trim()
    .slice(0, 40);
  const badgeLabel = String(
    input.badgeLabel !== undefined ? input.badgeLabel : existing?.badgeLabel || '新游',
  )
    .trim()
    .slice(0, 16);
  const ctaLabel = String(
    input.ctaLabel !== undefined
      ? input.ctaLabel
      : existing?.ctaLabel || (launchMode === 'new-tab' ? '新窗口打开 ↗' : '开始游戏'),
  )
    .trim()
    .slice(0, 24);

  return {
    id: existing?.id || (input.id ? String(input.id).trim() : slugifyId(title)),
    kind: existing?.kind || (input.kind === 'builtin' ? 'builtin' : 'external'),
    title,
    shortTitle: String(input.shortTitle || existing?.shortTitle || `🎮 ${posterTitle}`).trim().slice(0, 40),
    description,
    tagline,
    heroSubhead:
      input.heroSubhead !== undefined
        ? input.heroSubhead ? String(input.heroSubhead).trim().slice(0, 40) : null
        : existing?.heroSubhead ?? null,
    heroDescription:
      input.heroDescription !== undefined
        ? input.heroDescription ? String(input.heroDescription).trim().slice(0, 200) : null
        : existing?.heroDescription ?? null,
    summary,
    categories,
    highlights,
    playersLabel: String(input.playersLabel || existing?.playersLabel || '单人 / 同乐').trim().slice(0, 30),
    controlLabel: String(input.controlLabel || existing?.controlLabel || '触屏 / 键鼠').trim().slice(0, 30),
    ctaLabel,
    accentTone,
    posterTone,
    posterTitle,
    posterSubtitle,
    badgeLabel,
    screenshotUrl:
      input.screenshotUrl !== undefined
        ? String(input.screenshotUrl || '').trim().slice(0, 500)
        : existing?.screenshotUrl || '',
    heroImageUrl:
      input.heroImageUrl !== undefined
        ? String(input.heroImageUrl || '').trim().slice(0, 500)
        : existing?.heroImageUrl || '',
    externalUrl:
      (existing?.kind || input.kind) === 'builtin'
        ? null
        : input.externalUrl !== undefined
          ? String(input.externalUrl || '').trim().slice(0, 1000) || null
          : existing?.externalUrl ?? null,
    launchMode,
    status: input.status === 'hidden' ? 'hidden' : input.status === 'published' ? 'published' : existing?.status || 'published',
    heroSlot:
      (input.status === 'hidden' || (input.status === undefined && existing?.status === 'hidden'))
        ? 0
        : input.heroSlot !== undefined
          ? sanitizeHeroSlot(input.heroSlot)
          : existing?.heroSlot ?? 0,
    sortOrder:
      input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))
        ? Math.round(Number(input.sortOrder))
        : existing?.sortOrder ?? null,
  };
}

function assertHeroImageRequirement(rec) {
  if ((rec.heroSlot === 1 || rec.heroSlot === 2) && !String(rec.heroImageUrl || '').trim()) {
    const err = new Error('设置主推位前必须先上传主推图片');
    err.code = 'HERO_IMAGE_REQUIRED';
    throw err;
  }
}

function createGame(db, data) {
  const rec = buildGameRecord(data);
  if (rec.kind === 'external' && !rec.externalUrl) {
    const err = new Error('External game requires externalUrl');
    err.code = 'INVALID_EXTERNAL_URL';
    throw err;
  }
  assertHeroImageRequirement(rec);
  const ts = nowIso();
  const sortOrder = rec.sortOrder !== null ? rec.sortOrder : nextSortOrder(db);

  runTx(db, () => {
    clearHeroSlotIfUsed(db, rec.heroSlot);
    db.prepare(`
      INSERT INTO games (
        id, kind, title, short_title, description, tagline,
        hero_subhead, hero_description, summary,
        categories_json, highlights_json, players_label, control_label, cta_label,
        accent_tone, poster_tone, poster_title, poster_subtitle, badge_label,
        screenshot_url, hero_image_url, external_url, launch_mode, status, hero_slot, sort_order,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?
      )
    `).run(
      rec.id,
      rec.kind,
      rec.title,
      rec.shortTitle,
      rec.description,
      rec.tagline,
      rec.heroSubhead,
      rec.heroDescription,
      rec.summary,
      JSON.stringify(rec.categories),
      JSON.stringify(rec.highlights),
      rec.playersLabel,
      rec.controlLabel,
      rec.ctaLabel,
      rec.accentTone,
      rec.posterTone,
      rec.posterTitle,
      rec.posterSubtitle,
      rec.badgeLabel,
      rec.screenshotUrl,
      rec.heroImageUrl,
      rec.externalUrl,
      rec.launchMode,
      rec.status,
      rec.heroSlot,
      sortOrder,
      ts,
      ts,
    );
  });

  return getGameById(db, rec.id);
}

function updateGame(db, id, patch) {
  const existing = getGameById(db, id);
  if (!existing) return null;
  const rec = buildGameRecord(patch, existing);
  if (rec.kind === 'external' && !rec.externalUrl) {
    const err = new Error('External game requires externalUrl');
    err.code = 'INVALID_EXTERNAL_URL';
    throw err;
  }
  assertHeroImageRequirement(rec);
  const ts = nowIso();

  runTx(db, () => {
    clearHeroSlotIfUsed(db, rec.heroSlot, existing.id);
    db.prepare(`
      UPDATE games SET
        title = ?, short_title = ?, description = ?, tagline = ?,
        hero_subhead = ?, hero_description = ?, summary = ?,
        categories_json = ?, highlights_json = ?, players_label = ?, control_label = ?, cta_label = ?,
        accent_tone = ?, poster_tone = ?, poster_title = ?, poster_subtitle = ?, badge_label = ?,
        screenshot_url = ?, hero_image_url = ?, external_url = ?, launch_mode = ?, status = ?, hero_slot = ?, sort_order = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      rec.title,
      rec.shortTitle,
      rec.description,
      rec.tagline,
      rec.heroSubhead,
      rec.heroDescription,
      rec.summary,
      JSON.stringify(rec.categories),
      JSON.stringify(rec.highlights),
      rec.playersLabel,
      rec.controlLabel,
      rec.ctaLabel,
      rec.accentTone,
      rec.posterTone,
      rec.posterTitle,
      rec.posterSubtitle,
      rec.badgeLabel,
      rec.screenshotUrl,
      rec.heroImageUrl,
      rec.externalUrl,
      rec.launchMode,
      rec.status,
      rec.heroSlot,
      rec.sortOrder,
      ts,
      existing.id,
    );
  });

  return getGameById(db, existing.id);
}

function updateGameHealth(db, id, { healthStatus, healthHttpCode = null, healthError = null, healthCheckedAt = nowIso() }) {
  const existing = getGameById(db, id);
  if (!existing) return null;
  const status =
    healthStatus === 'ok' || healthStatus === 'broken' || healthStatus === 'timeout'
      ? healthStatus
      : 'unchecked';
  db.prepare(`
    UPDATE games
    SET health_status = ?, health_http_code = ?, health_error = ?, health_checked_at = ?
    WHERE id = ?
  `).run(
    status,
    healthHttpCode !== null && healthHttpCode !== undefined ? Number(healthHttpCode) : null,
    healthError ? String(healthError).slice(0, 200) : null,
    String(healthCheckedAt),
    existing.id,
  );
  return getGameById(db, existing.id);
}

function reorderGames(db, orderedIds) {
  if (!Array.isArray(orderedIds)) {
    throw new Error('orderedIds must be an array');
  }
  const ts = nowIso();
  const stmt = db.prepare('UPDATE games SET sort_order = ?, updated_at = ? WHERE id = ?');
  runTx(db, () => {
    let order = 10;
    const seen = new Set();
    for (const id of orderedIds) {
      const key = String(id);
      if (seen.has(key)) continue;
      seen.add(key);
      stmt.run(order, ts, key);
      order += 10;
    }
    const rest = db.prepare('SELECT id FROM games ORDER BY sort_order ASC, id ASC').all();
    for (const row of rest) {
      if (seen.has(row.id)) continue;
      stmt.run(order, ts, row.id);
      order += 10;
    }
  });
  return listGames(db, { includeHidden: true });
}

function deleteGame(db, id) {
  const existing = getGameById(db, id);
  if (!existing) return false;
  if (existing.kind === 'builtin') {
    const err = new Error('Builtin games cannot be deleted; hide them instead');
    err.code = 'BUILTIN_GAME_PROTECTED';
    throw err;
  }
  const res = db.prepare('DELETE FROM games WHERE id = ?').run(existing.id);
  return Number(res.changes) > 0;
}

function findDuplicateByNormalizedUrl(db, normalizedUrl) {
  const target = normalizeUrlForCompare(normalizedUrl);
  if (!target) return null;

  const games = db
    .prepare("SELECT id, title, external_url FROM games WHERE external_url IS NOT NULL AND status = 'published'")
    .all();
  for (const g of games) {
    if (normalizeUrlForCompare(g.external_url) === target) {
      return { source: 'game', id: g.id, title: g.title };
    }
  }

  const subs = db
    .prepare("SELECT id, normalized_url FROM submissions WHERE status = 'pending'")
    .all();
  for (const s of subs) {
    if (normalizeUrlForCompare(s.normalized_url) === target) {
      return { source: 'submission', id: Number(s.id) };
    }
  }

  return null;
}

function createSubmission(db, { rawUrl, normalizedUrl }) {
  const ts = nowIso();
  const info = db
    .prepare(`
      INSERT INTO submissions (
        raw_url, normalized_url, status, detected_launch_mode,
        fetch_status, email_status, created_at
      ) VALUES (?, ?, 'pending', 'new-tab', 'pending', 'pending', ?)
    `)
    .run(String(rawUrl), String(normalizedUrl), ts);
  return getSubmissionById(db, Number(info.lastInsertRowid));
}

function getSubmissionById(db, id) {
  const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(Number(id));
  return rowToSubmission(row);
}

function listSubmissions(db, status = 'all') {
  if (status === 'pending' || status === 'approved' || status === 'rejected') {
    return db
      .prepare('SELECT * FROM submissions WHERE status = ? ORDER BY created_at DESC, id DESC')
      .all(status)
      .map(rowToSubmission);
  }
  return db
    .prepare('SELECT * FROM submissions ORDER BY created_at DESC, id DESC')
    .all()
    .map(rowToSubmission);
}

function listPendingFetchSubmissions(db) {
  return db
    .prepare("SELECT * FROM submissions WHERE status = 'pending' AND fetch_status IN ('pending', 'fetching') ORDER BY id ASC")
    .all()
    .map(rowToSubmission);
}

function updateSubmission(db, id, patch) {
  const existing = getSubmissionById(db, id);
  if (!existing) return null;
  const next = {
    fetchedTitle: patch.fetchedTitle !== undefined ? patch.fetchedTitle : existing.fetchedTitle,
    fetchedDescription:
      patch.fetchedDescription !== undefined ? patch.fetchedDescription : existing.fetchedDescription,
    fetchedCoverUrl:
      patch.fetchedCoverUrl !== undefined ? patch.fetchedCoverUrl : existing.fetchedCoverUrl,
    detectedLaunchMode:
      patch.detectedLaunchMode === 'iframe' || patch.detectedLaunchMode === 'new-tab'
        ? patch.detectedLaunchMode
        : existing.detectedLaunchMode,
    fetchStatus: patch.fetchStatus !== undefined ? patch.fetchStatus : existing.fetchStatus,
    fetchError: patch.fetchError !== undefined ? patch.fetchError : existing.fetchError,
    emailStatus: patch.emailStatus !== undefined ? patch.emailStatus : existing.emailStatus,
    emailError: patch.emailError !== undefined ? patch.emailError : existing.emailError,
  };
  db.prepare(`
    UPDATE submissions SET
      fetched_title = ?, fetched_description = ?, fetched_cover_url = ?,
      detected_launch_mode = ?, fetch_status = ?, fetch_error = ?,
      email_status = ?, email_error = ?
    WHERE id = ?
  `).run(
    next.fetchedTitle,
    next.fetchedDescription,
    next.fetchedCoverUrl,
    next.detectedLaunchMode,
    next.fetchStatus,
    next.fetchError,
    next.emailStatus,
    next.emailError,
    existing.id,
  );
  return getSubmissionById(db, existing.id);
}

function approveSubmissionTx(db, id, overrides = {}) {
  return runTx(db, () => {
    const sub = getSubmissionById(db, id);
    if (!sub) {
      const err = new Error('Submission not found');
      err.code = 'NOT_FOUND';
      throw err;
    }
    if (sub.status !== 'pending') {
      const err = new Error(`Submission is already ${sub.status}`);
      err.code = 'ALREADY_REVIEWED';
      throw err;
    }

    let fallbackHost = '新小游戏';
    try {
      fallbackHost = new URL(sub.normalizedUrl).hostname;
    } catch {}

    const defaultTitle = sub.fetchedTitle || fallbackHost;
    const defaultDesc = sub.fetchedDescription || `来自 ${fallbackHost} 的网页小游戏`;
    const launchMode =
      overrides.launchMode === 'iframe' || overrides.launchMode === 'new-tab'
        ? overrides.launchMode
        : sub.detectedLaunchMode || 'new-tab';

    const rec = buildGameRecord({
      ...overrides,
      kind: 'external',
      title: overrides.title || defaultTitle,
      posterTitle: overrides.posterTitle || overrides.title || defaultTitle,
      tagline: overrides.tagline || defaultDesc,
      description: overrides.description || defaultDesc,
      summary: overrides.summary || defaultDesc,
      externalUrl: overrides.externalUrl || sub.normalizedUrl,
      launchMode,
      screenshotUrl:
        overrides.screenshotUrl !== undefined
          ? overrides.screenshotUrl
          : sub.fetchedCoverUrl || '',
      heroImageUrl: overrides.heroImageUrl !== undefined ? overrides.heroImageUrl : '',
      status: 'published',
    });

    assertHeroImageRequirement(rec);

    const ts = nowIso();
    const sortOrder = rec.sortOrder !== null ? rec.sortOrder : nextSortOrder(db);
    clearHeroSlotIfUsed(db, rec.heroSlot);

    db.prepare(`
      INSERT INTO games (
        id, kind, title, short_title, description, tagline,
        hero_subhead, hero_description, summary,
        categories_json, highlights_json, players_label, control_label, cta_label,
        accent_tone, poster_tone, poster_title, poster_subtitle, badge_label,
        screenshot_url, hero_image_url, external_url, launch_mode, status, hero_slot, sort_order,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?
      )
    `).run(
      rec.id,
      rec.kind,
      rec.title,
      rec.shortTitle,
      rec.description,
      rec.tagline,
      rec.heroSubhead,
      rec.heroDescription,
      rec.summary,
      JSON.stringify(rec.categories),
      JSON.stringify(rec.highlights),
      rec.playersLabel,
      rec.controlLabel,
      rec.ctaLabel,
      rec.accentTone,
      rec.posterTone,
      rec.posterTitle,
      rec.posterSubtitle,
      rec.badgeLabel,
      rec.screenshotUrl,
      rec.heroImageUrl,
      rec.externalUrl,
      rec.launchMode,
      rec.status,
      rec.heroSlot,
      sortOrder,
      ts,
      ts,
    );

    db.prepare(`
      UPDATE submissions
      SET status = 'approved', approved_game_id = ?, reviewed_at = ?
      WHERE id = ?
    `).run(rec.id, ts, sub.id);

    return {
      game: getGameById(db, rec.id),
      submission: getSubmissionById(db, sub.id),
    };
  });
}

function rejectSubmission(db, id) {
  return runTx(db, () => {
    const sub = getSubmissionById(db, id);
    if (!sub) return null;
    if (sub.status !== 'pending') {
      const err = new Error(`Submission is already ${sub.status}`);
      err.code = 'ALREADY_REVIEWED';
      throw err;
    }
    db.prepare(`
      UPDATE submissions
      SET status = 'rejected', reviewed_at = ?
      WHERE id = ?
    `).run(nowIso(), sub.id);
    return getSubmissionById(db, sub.id);
  });
}

function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.key] = row.value;
  }
  return merged;
}

function setSettings(db, patch) {
  const ts = nowIso();
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);
  runTx(db, () => {
    for (const [key, value] of Object.entries(patch || {})) {
      if (value === undefined) continue;
      upsert.run(String(key), String(value), ts);
    }
  });
  return getSettings(db);
}

function createSession(db, tokenHash, expiresAt) {
  db.prepare(`
    INSERT INTO sessions (token_hash, expires_at, created_at)
    VALUES (?, ?, ?)
  `).run(String(tokenHash), Number(expiresAt), Date.now());
}

function getSession(db, tokenHash, now = Date.now()) {
  const row = db
    .prepare('SELECT token_hash, expires_at, created_at FROM sessions WHERE token_hash = ?')
    .get(String(tokenHash));
  if (!row) return null;
  if (Number(row.expires_at) <= now) {
    deleteSession(db, tokenHash);
    return null;
  }
  return {
    tokenHash: row.token_hash,
    expiresAt: Number(row.expires_at),
    createdAt: Number(row.created_at),
  };
}

function deleteSession(db, tokenHash) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(String(tokenHash));
}

function deleteOtherSessions(db, keepTokenHash) {
  db.prepare('DELETE FROM sessions WHERE token_hash != ?').run(String(keepTokenHash));
}

function pruneExpiredSessions(db, now = Date.now()) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Number(now));
}

module.exports = {
  DEFAULT_SETTINGS,
  openDatabase,
  seedInitialGames,
  listGames,
  getGameById,
  createGame,
  updateGame,
  updateGameHealth,
  reorderGames,
  deleteGame,
  findDuplicateByNormalizedUrl,
  createSubmission,
  getSubmissionById,
  listSubmissions,
  listPendingFetchSubmissions,
  updateSubmission,
  approveSubmissionTx,
  rejectSubmission,
  getSettings,
  setSettings,
  createSession,
  getSession,
  deleteSession,
  deleteOtherSessions,
  pruneExpiredSessions,
  normalizeUrlForCompare,
};
