export type AnimalId =
  | 'marmot'
  | 'giraffe'
  | 'rabbit'
  | 'elephant'
  | 'monkey';

export type ExpressionTier = 'calm' | 'taunt' | 'talk' | 'shout' | 'burst';

export type EscalationLevel = 0 | 1 | 2 | 3 | 4;

export interface AnimalVocalProfile {
  wakeDb: number;
  burstDb: number;
  exponent: number;
  stiffness: number;
  damping: number;
  sensitivityTag: string;
  tauntPhrases: readonly string[];
}

export const ANIMAL_VOCAL_PROFILES: Record<AnimalId, AnimalVocalProfile> = {
  rabbit: {
    wakeDb: 55,
    burstDb: 78,
    exponent: 1.25,
    stiffness: 175,
    damping: 6.8,
    sensitivityTag: '敏感受惊',
    tauntPhrases: [
      '没吃饭吗？耳朵尖都吹不动~',
      '再大声点嘛，人家没听见~',
      '蚊子哼哼？耳朵懒得竖~',
    ],
  },
  monkey: {
    wakeDb: 58,
    burstDb: 80,
    exponent: 1.35,
    stiffness: 155,
    damping: 7.0,
    sensitivityTag: '皮猴招欠',
    tauntPhrases: [
      '大点声！我大耳朵都听不见~',
      '就这音量？略略略~',
      '再加把劲，我都没感觉呢~',
    ],
  },
  giraffe: {
    wakeDb: 61,
    burstDb: 82,
    exponent: 1.45,
    stiffness: 135,
    damping: 7.2,
    sensitivityTag: '慢热傲娇',
    tauntPhrases: [
      '我站太高啦，听不见蚊子叫~',
      '用力喊呀，脖子纹丝不动~',
      '这么小声，先嚼口草等你~',
    ],
  },
  marmot: {
    wakeDb: 63,
    burstDb: 83,
    exponent: 1.6,
    stiffness: 148,
    damping: 6.9,
    sensitivityTag: '蓄力反差',
    tauntPhrases: [
      '就这？蚊子哼哼呢？掏掏耳朵~',
      '才这点分贝？根本不想张嘴~',
      '吼大点声呀，本鼠还没睡醒~',
    ],
  },
  elephant: {
    wakeDb: 66,
    burstDb: 86,
    exponent: 1.7,
    stiffness: 112,
    damping: 8.0,
    sensitivityTag: '吨位定力王',
    tauntPhrases: [
      '太小声啦！挠痒痒都不够格~',
      '不行不行，再用力吼一嗓子!',
      '吨位在这里，风都吹不动~',
    ],
  },
};

export interface AnimalMeta {
  id: AnimalId;
  name: string;
  title: string;
  featureLabel: string;
  emoji: string;
  accentColor: string;
  cardBg: string;
  sensitivityTag: string;
  wakeDb: number;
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
    sensitivityTag: ANIMAL_VOCAL_PROFILES.marmot.sensitivityTag,
    wakeDb: ANIMAL_VOCAL_PROFILES.marmot.wakeDb,
  },
  {
    id: 'giraffe',
    name: '长颈鹿',
    title: '长颈鹿 · 弹簧长脖',
    featureLabel: '弹簧长脖',
    emoji: '🦒',
    accentColor: '#F7C331',
    cardBg: '#FFF4C7',
    sensitivityTag: ANIMAL_VOCAL_PROFILES.giraffe.sensitivityTag,
    wakeDb: ANIMAL_VOCAL_PROFILES.giraffe.wakeDb,
  },
  {
    id: 'rabbit',
    name: '兔子',
    title: '兔子 · 冲天长耳',
    featureLabel: '冲天长耳',
    emoji: '🐰',
    accentColor: '#FF9EB5',
    cardBg: '#FFE8EE',
    sensitivityTag: ANIMAL_VOCAL_PROFILES.rabbit.sensitivityTag,
    wakeDb: ANIMAL_VOCAL_PROFILES.rabbit.wakeDb,
  },
  {
    id: 'elephant',
    name: '大象',
    title: '大象 · 吹哨长鼻',
    featureLabel: '吹哨长鼻',
    emoji: '🐘',
    accentColor: '#94A3B8',
    cardBg: '#E9F2FA',
    sensitivityTag: ANIMAL_VOCAL_PROFILES.elephant.sensitivityTag,
    wakeDb: ANIMAL_VOCAL_PROFILES.elephant.wakeDb,
  },
  {
    id: 'monkey',
    name: '猴子',
    title: '猴子 · 巨耳雷达',
    featureLabel: '巨耳雷达',
    emoji: '🐵',
    accentColor: '#D97736',
    cardBg: '#FDECD8',
    sensitivityTag: ANIMAL_VOCAL_PROFILES.monkey.sensitivityTag,
    wakeDb: ANIMAL_VOCAL_PROFILES.monkey.wakeDb,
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
  tauntIntensity: number;
  escalationLevel: EscalationLevel;
  tauntBubbleText: string | null;
  egg?: AnimalEasterEggFrame;
}
