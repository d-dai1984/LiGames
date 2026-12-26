import { useState } from 'react';
import { GameCover, type CoverControls } from '../../components/GameCover';
import type { CarPlayerStanding } from '../../foundation';
import { ANIMAL_LIST } from '../decibel-zoo/types';
import { ANIMAL_EMOJI_MAP, type JumperAnimalId } from './types';

export { getCoverQrEntryLabel } from '../../components/GameCover';

export interface VoiceJumpCoverScreenProps extends CoverControls {
  localAnimal: JumperAnimalId;
  localRunnerInRound: boolean;
  standings: readonly CarPlayerStanding[];
  phoneCount: number;
  leaderboardCount: number;
  onSelectLocalAnimal: (animal: JumperAnimalId) => void;
  onOpenLeaderboard: () => void;
}

export function VoiceJumpCoverScreen({
  localAnimal, localRunnerInRound, standings, phoneCount, leaderboardCount,
  onSelectLocalAnimal, onOpenLeaderboard, ...controls
}: VoiceJumpCoverScreenProps) {
  const [choosing, setChoosing] = useState(false);
  return (
    <GameCover
      {...controls}
      game="voice-jump"
      animal={localAnimal}
      title="声浪跳跳乐"
      phoneCount={phoneCount}
      hint={phoneCount > 0
        ? standings.map((p) => (
          <span key={p.phoneId}>{ANIMAL_EMOJI_MAP[p.animal]} {p.nickname}</span>
        ))
        : '喊得越久，跳得越远！也能按住蓄力哦'}
    >
      {localRunnerInRound && phoneCount === 0 && (
        <div className="cover-picker" onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setChoosing(false);
        }} onKeyDown={(e) => {
          if (e.key === 'Escape') setChoosing(false);
        }}>
          <button type="button" onClick={() => setChoosing(!choosing)} aria-expanded={choosing}>
            {ANIMAL_EMOJI_MAP[localAnimal]} 换萌宠
          </button>
          {choosing && (
            <div className="cover-animals" role="group" aria-label="选择出战萌宠">
              {ANIMAL_LIST.map((a) => (
                <button type="button" key={a.id} aria-label={a.name} aria-pressed={localAnimal === a.id}
                  onClick={() => { onSelectLocalAnimal(a.id); setChoosing(false); }}>
                  {a.emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <button type="button" onClick={onOpenLeaderboard} aria-label={`远距榜，${leaderboardCount} 条记录`}>
        🏆 远距榜
      </button>
    </GameCover>
  );
}
