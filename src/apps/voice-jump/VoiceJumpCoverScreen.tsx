import { FullscreenToggleIcon } from '../../components/FullscreenToggleIcon';
import type { CarPlayerStanding, MicStatus } from '../../foundation';
import { ANIMAL_LIST } from '../decibel-zoo/types';
import { ANIMAL_EMOJI_MAP, type JumperAnimalId } from './types';

export interface VoiceJumpCoverScreenProps {
  localAnimal: JumperAnimalId;
  localRunnerInRound: boolean;
  standings: readonly CarPlayerStanding[];
  phoneCount: number;
  leaderboardCount: number;
  micStatus: MicStatus;
  micError: string | null;
  isFullscreen: boolean;
  onStartGame: () => void;
  onSelectLocalAnimal: (animal: JumperAnimalId) => void;
  onToggleLocalMic: () => void;
  onOpenQrModal: () => void;
  onOpenLeaderboard: () => void;
  onToggleFullscreen: () => void;
  onBackToHub: () => void;
}

export function VoiceJumpCoverScreen({
  localAnimal,
  localRunnerInRound,
  standings,
  phoneCount,
  leaderboardCount,
  micStatus,
  micError,
  isFullscreen,
  onStartGame,
  onSelectLocalAnimal,
  onToggleLocalMic,
  onOpenQrModal,
  onOpenLeaderboard,
  onToggleFullscreen,
  onBackToHub,
}: VoiceJumpCoverScreenProps) {
  return (
    <div className="vj-cover-overlay" role="region" aria-label="声浪跳跳乐游戏封面">
      <img
        className="vj-cover-bg-img"
        src="./covers/voice-jump-bg.jpg"
        alt=""
        aria-hidden="true"
      />
      <div className="vj-cover-scrim" aria-hidden="true" />

      {/* Top Cover Utility Bar */}
      <header className="vj-cover-top">
        <button type="button" className="zoo-pill" onClick={onBackToHub}>
          ← 大厅
        </button>

        <div className="vj-cover-top-right">
          <button
            type="button"
            className="zoo-pill zoo-pill-cream"
            onClick={onOpenLeaderboard}
          >
            🏆 远距榜 ({leaderboardCount})
          </button>
          <button
            type="button"
            className={`zoo-pill ${phoneCount > 0 ? 'zoo-pill-green' : 'zoo-pill-blue'}`}
            onClick={onOpenQrModal}
          >
            📱 {phoneCount > 0 ? `已连 ${phoneCount} 台手机` : '扫码多麦'}
          </button>
          <button
            type="button"
            className="zoo-pill zoo-pill-cream"
            onClick={onToggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '全屏游玩'}
          >
            <FullscreenToggleIcon active={isFullscreen} />
            <span>{isFullscreen ? '退出全屏' : '全屏'}</span>
          </button>
        </div>
      </header>

      {/* Upper-Sky Hero Title Emblem + Bottom Click-to-Start Dock (keeps leaping marmot center unobstructed!) */}
      <main className="vj-cover-center">
        <div className="vj-cover-title-block">
          <div className="vj-cover-badge">
            🔊 纯时长声控 · 1–4 人同屏爆笑跑酷
          </div>

          <div className="vj-cover-logo-wrap">
            <svg
              className="vj-cover-wave-icon"
              viewBox="0 0 42 42"
              width="38"
              height="38"
              aria-hidden="true"
            >
              <rect x="4" y="15" width="6" height="12" rx="3" fill="#FFF3B0" />
              <rect x="14" y="8" width="6" height="26" rx="3" fill="#FFD426" />
              <rect x="24" y="4" width="6" height="34" rx="3" fill="#FF7E36" />
              <rect x="34" y="13" width="6" height="16" rx="3" fill="#FFF3B0" />
            </svg>
            <h1 className="vj-cover-logo" data-text="声浪跳跳乐">
              声浪跳跳乐
            </h1>
            <svg
              className="vj-cover-wave-icon"
              viewBox="0 0 42 42"
              width="38"
              height="38"
              aria-hidden="true"
            >
              <rect x="2" y="13" width="6" height="16" rx="3" fill="#FFF3B0" />
              <rect x="12" y="4" width="6" height="34" rx="3" fill="#FF7E36" />
              <rect x="22" y="8" width="6" height="26" rx="3" fill="#FFD426" />
              <rect x="32" y="15" width="6" height="12" rx="3" fill="#FFF3B0" />
            </svg>
          </div>

          <div className="vj-cover-chips" aria-label="核心玩法亮点">
            <span className="vj-cover-chip">🎙️ 喊多久跳多远（闭嘴即跳）</span>
            <span className="vj-cover-chip">🛞 连跳解锁风火轮护盾</span>
            <span className="vj-cover-chip">💥 6 种搞笑落地封号</span>
          </div>
        </div>

        <div className="vj-cover-dock">
          {phoneCount > 0 ? (
            <div className="vj-cover-lobby-roster" aria-label="已接入手机玩家">
              <span className="vj-cover-roster-label">
                🟢 手机麦就绪（{phoneCount} 台）：
              </span>
              {standings.map((p) => (
                <span
                  key={p.phoneId}
                  className="vj-cover-roster-pill"
                  style={{ borderColor: p.accentColor }}
                >
                  {ANIMAL_EMOJI_MAP[p.animal]} P{p.slot} {p.nickname}
                </span>
              ))}
            </div>
          ) : (
            localRunnerInRound && (
              <div
                className="vj-cover-animal-row"
                role="tablist"
                aria-label="选择你的出战萌宠"
              >
                {ANIMAL_LIST.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={localAnimal === a.id}
                    className={`vj-animal-chip ${localAnimal === a.id ? 'active' : ''}`}
                    onClick={() => onSelectLocalAnimal(a.id)}
                  >
                    <span>{a.emoji}</span>
                    <span>{a.name}</span>
                  </button>
                ))}
              </div>
            )
          )}

          <div className="vj-cover-actions">
            <button
              type="button"
              className="vj-cover-start-btn"
              onClick={onStartGame}
            >
              🚀 点击开始游戏
            </button>

            <button
              type="button"
              className={`toon-btn vj-cover-mic-btn ${
                micStatus === 'active' ? 'toon-btn-green' : 'toon-btn-white'
              }`}
              onClick={onToggleLocalMic}
            >
              {micStatus === 'active'
                ? '🟢 本机麦已就绪'
                : micStatus === 'starting'
                  ? '⏳ 开启麦克风...'
                  : '🎙️ 开启本机麦'}
            </button>
          </div>

          {micError ? (
            <p className="vj-cover-hint is-warn">{micError}</p>
          ) : (
            <p className="vj-cover-hint">
              ✨ 开局前 2 跳自带抛物虚线引导 · 不方便出声也可按住按钮或空格键蓄力起跳
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
