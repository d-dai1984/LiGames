import { GameCover, type CoverControls } from '../../components/GameCover';

export interface ZooCoverScreenProps extends CoverControls {
  exiting?: boolean;
  discoveredEggsCount: number;
  totalEggsCount: number;
  phoneCount: number;
  onOpenEggs: () => void;
}

export function ZooCoverScreen({
  discoveredEggsCount, totalEggsCount, onOpenEggs, ...controls
}: ZooCoverScreenProps) {
  return (
    <GameCover
      {...controls}
      game="decibel-zoo"
      title="分贝疯狂动物园"
      hint="喊一喊，戳一戳，看看谁的脖子最长！"
    >
      <button type="button" onClick={onOpenEggs} aria-label="彩蛋收集册">
        🎁 彩蛋 {discoveredEggsCount}/{totalEggsCount}
      </button>
    </GameCover>
  );
}
