export type AnimalId = 'giraffe' | 'rabbit' | 'elephant' | 'monkey';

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
}
