import type { ReactNode } from 'react';
import { FullscreenToggleIcon } from './FullscreenToggleIcon';
import type { AnimalId } from '../apps/decibel-zoo/types';
import { CoverScene } from './cover/CoverScene';
import '../styles/game-cover.css';

export interface CoverControls {
  isFullscreen: boolean;
  modalOpen?: boolean;
  onStartGame: () => void;
  onOpenQrModal: () => void;
  onBackToHub: () => void;
  onToggleFullscreen: () => void;
}

export function getCoverQrEntryLabel(phoneCount: number) {
  return {
    mainLabel: '扫码开麦',
    badgeText: phoneCount > 0 ? `已连 ${phoneCount} 台` : null,
  };
}

interface GameCoverProps extends CoverControls {
  game: 'decibel-zoo' | 'voice-jump';
  title: string;
  animal?: AnimalId;
  hint: ReactNode;
  children: ReactNode;
  phoneCount: number;
  exiting?: boolean;
}

export function GameCover({
  game, title, animal, hint, children, phoneCount, exiting,
  isFullscreen, modalOpen, onStartGame, onOpenQrModal, onBackToHub, onToggleFullscreen,
}: GameCoverProps) {
  const { mainLabel, badgeText } = getCoverQrEntryLabel(phoneCount);

  return (
    <section
      className={`game-cover${exiting ? ' is-exiting' : ''}`}
      aria-label={`${title}游戏封面`}
      inert={exiting || modalOpen}
    >
      <h1 className="cover-title">{title}</h1>
      <CoverScene isZoo={game === 'decibel-zoo'} animal={animal} />
      <header className="cover-toolbar">
        <button type="button" onClick={onBackToHub} aria-label="返回大厅">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m10 5-7 7 7 7M3 12h17" />
          </svg>
          大厅
        </button>
        {children}
        <button type="button" onClick={onToggleFullscreen} aria-pressed={isFullscreen}
          aria-label={isFullscreen ? '退出全屏' : '全屏'}>
          <FullscreenToggleIcon active={isFullscreen} />
        </button>
      </header>

      <div className="cover-dock">
        <div className="cover-actions">
          <button className="cover-play" type="button" onClick={onStartGame}>
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path fill="currentColor" d="M5 6Q5 0 11 3L28 13Q32 16 28 19L11 29Q5 32 5 26Z" />
            </svg>
            开始游戏
          </button>
          <button className="cover-scan" type="button" onClick={onOpenQrModal} aria-haspopup="dialog">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 9V3h6m16 0h6v6M2 23v6h6m16 0h6v-6" />
              <rect x="12" y="6" width="8" height="13" rx="4" fill="currentColor" stroke="none" />
              <path d="M9 15a7 7 0 0 0 14 0m-7 7v4m-3 0h6" />
            </svg>
            {mainLabel}
            {badgeText && <span className="cover-connected">{badgeText}</span>}
          </button>
        </div>
        <div className="cover-hint">{hint}</div>
      </div>
    </section>
  );
}
