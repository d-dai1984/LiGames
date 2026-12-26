import type { JumperAnimalId } from './types';

export const VOICE_JUMP_LEADERBOARD_KEY = 'li-voice-jump-leaderboard-v1';
export const MAX_LEADERBOARD_ENTRIES = 20;

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  animal: JumperAnimalId;
  distanceM: number;
  blocksCleared: number;
  maxStreak: number;
  epitaph: string;
  sourceLabel: string;
  playedAtIso: string;
}

export interface NewLeaderboardEntryInput {
  nickname: string;
  animal: JumperAnimalId;
  distanceM: number;
  blocksCleared: number;
  maxStreak: number;
  epitaph: string;
  sourceLabel: string;
}

function resolveStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeDistance(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 10) / 10;
}

function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.distanceM !== a.distanceM) return b.distanceM - a.distanceM;
  if (b.blocksCleared !== a.blocksCleared) return b.blocksCleared - a.blocksCleared;
  if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
  return b.playedAtIso.localeCompare(a.playedAtIso);
}

function isValidEntry(value: unknown): value is LeaderboardEntry {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<LeaderboardEntry>;
  return (
    typeof v.id === 'string' &&
    typeof v.nickname === 'string' &&
    typeof v.animal === 'string' &&
    typeof v.distanceM === 'number' &&
    Number.isFinite(v.distanceM) &&
    typeof v.blocksCleared === 'number' &&
    typeof v.maxStreak === 'number' &&
    typeof v.epitaph === 'string'
  );
}

function saveEntries(entries: readonly LeaderboardEntry[], storage?: Storage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(VOICE_JUMP_LEADERBOARD_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota / private browsing errors
  }
}

export function loadLeaderboard(storage?: Storage): LeaderboardEntry[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(VOICE_JUMP_LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidEntry)
      .sort(compareEntries)
      .slice(0, MAX_LEADERBOARD_ENTRIES);
  } catch {
    return [];
  }
}

let idCounter = 0;

function createEntryId(): string {
  idCounter += 1;
  return `vj-${Date.now()}-${idCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

export function recordRoundEntries(
  inputs: readonly NewLeaderboardEntryInput[],
  storage?: Storage,
): LeaderboardEntry[] {
  const nowIso = new Date().toISOString();
  const created: LeaderboardEntry[] = inputs.map((item) => ({
    id: createEntryId(),
    nickname: Array.from(item.nickname.trim() || '座舱玩家').slice(0, 16).join(''),
    animal: item.animal,
    distanceM: sanitizeDistance(item.distanceM),
    blocksCleared: Math.max(0, Math.floor(item.blocksCleared)),
    maxStreak: Math.max(0, Math.floor(item.maxStreak)),
    epitaph: item.epitaph,
    sourceLabel: item.sourceLabel,
    playedAtIso: nowIso,
  }));

  const existing = loadLeaderboard(storage);
  const merged = [...existing, ...created]
    .sort(compareEntries)
    .slice(0, MAX_LEADERBOARD_ENTRIES);

  saveEntries(merged, storage);
  return created;
}

export function updateLeaderboardEntryName(
  entryId: string,
  newNickname: string,
  storage?: Storage,
): LeaderboardEntry[] {
  const trimmed = Array.from(newNickname.trim()).slice(0, 16).join('');
  if (!trimmed) return loadLeaderboard(storage);

  const existing = loadLeaderboard(storage);
  const updated = existing.map((entry) =>
    entry.id === entryId ? { ...entry, nickname: trimmed } : entry,
  );
  saveEntries(updated, storage);
  return updated;
}

export function clearLeaderboard(storage?: Storage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(VOICE_JUMP_LEADERBOARD_KEY);
  } catch {
    // Ignore storage restrictions
  }
}
