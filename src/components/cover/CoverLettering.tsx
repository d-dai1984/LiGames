import zooTitle from './zoo-title.svg';
import jumpTitle from './jump-title.svg';

export function CoverLettering({ isZoo }: { isZoo: boolean }) {
  // The accessible game title is already rendered by GameCover.
  return <img className="cover-lettering" src={isZoo ? zooTitle : jumpTitle} alt="" draggable={false} />;
}
