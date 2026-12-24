export type AnimalId =
  | 'marmot'
  | 'giraffe'
  | 'rabbit'
  | 'elephant'
  | 'monkey';

export type ExpressionTier = 'calm' | 'talk' | 'shout' | 'burst';

export interface AnimalMeta {
  id: AnimalId;
  name: string;
  title: string;
  featureLabel: string;
  emoji: string;
  accentColor: string;
  cardBg: string;
}

export const ANIMAL_LIST: readonly AnimalMeta[] = [
  {
    id: 'marmot',
    name: '土拨鼠',
    title: '土拨鼠 · 仰天咆哮',
    featureLabel: '仰天咆哮',
    emoji: '🦫',
    accentColor: '#C68B59',
    cardBg: '#F9EBD9',
  },
  {
    id: 'giraffe',
    name: '长颈鹿',
    title: '长颈鹿 · 弹簧长脖',
    featureLabel: '弹簧长脖',
    emoji: '🦒',
    accentColor: '#F7C331',
    cardBg: '#FFF4C7',
  },
  {
    id: 'rabbit',
    name: '兔子',
    title: '兔子 · 冲天长耳',
    featureLabel: '冲天长耳',
    emoji: '🐰',
    accentColor: '#FF9EB5',
    cardBg: '#FFE8EE',
  },
  {
    id: 'elephant',
    name: '大象',
    title: '大象 · 吹哨长鼻',
    featureLabel: '吹哨长鼻',
    emoji: '🐘',
    accentColor: '#94A3B8',
    cardBg: '#E9F2FA',
  },
  {
    id: 'monkey',
    name: '猴子',
    title: '猴子 · 巨耳雷达',
    featureLabel: '巨耳雷达',
    emoji: '🐵',
    accentColor: '#D97736',
    cardBg: '#FDECD8',
  },
] as const;

export type EasterEggId =
  | 'dodge-poke'
  | 'tickle-laugh'
  | 'pinch-squash'
  | 'dizzy-spin'
  | 'sneeze-blast'
  | 'boop-boing'
  | 'three-finger-disco'
  | 'pat-sleep-bubble';

export interface EasterEggMeta {
  id: EasterEggId;
  title: string;
  emoji: string;
  comicText: string;
}

export const EASTER_EGG_CATALOG: readonly EasterEggMeta[] = [
  {
    id: 'dodge-poke',
    title: '凌波微步躲戳戳',
    emoji: '😜',
    comicText: '略略略 戳不到~',
  },
  {
    id: 'tickle-laugh',
    title: '挠痒痒笑到打滚',
    emoji: '🤣',
    comicText: '哈哈哈别挠啦!',
  },
  {
    id: 'pinch-squash',
    title: '糯米团子大拉扯',
    emoji: '🍡',
    comicText: 'duang~ 脸拉长啦!',
  },
  {
    id: 'dizzy-spin',
    title: '转圈圈晕头转向',
    emoji: '😵‍💫',
    comicText: '好多小星星 @.@',
  },
  {
    id: 'sneeze-blast',
    title: '鼻尖发痒超级喷嚏',
    emoji: '🤧',
    comicText: '阿嚏!!',
  },
  {
    id: 'boop-boing',
    title: '大饼蓄力火箭弹射',
    emoji: '🚀',
    comicText: '咻——弹飞啦!',
  },
  {
    id: 'three-finger-disco',
    title: '三指墨镜迪斯科',
    emoji: '🕶️',
    comicText: '动次打次 Disco!',
  },
  {
    id: 'pat-sleep-bubble',
    title: '摸头杀秒睡鼻涕泡',
    emoji: '💤',
    comicText: '呼噜噜… Zzz',
  },
] as const;

export interface AnimalEasterEggFrame {
  activeEgg: EasterEggId | null;
  eggProgress: number;
  eggPhase: 'idle' | 'windup' | 'active';
  dodgeX: number;
  dodgeY: number;
  dodgeTilt: number;
  squashX: number;
  squashY: number;
  comicBubbleText: string | null;
}

export interface ZooSpringFrame {
  db: number;
  peakDb: number;
  stretch: number;
  velocity: number;
  jitter: number;
  burstCharge: number;
  isBursting: boolean;
  burstRemainingSec: number;
  tier: ExpressionTier;
  touchBoost: number;
  egg?: AnimalEasterEggFrame;
}
