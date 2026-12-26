import type {
  CockpitAppId,
  CockpitAppManifest,
  MiniGameCategoryId,
  PlayableMiniGameManifest,
} from '../foundation/types';
import { DecibelZooApp } from './decibel-zoo/DecibelZooApp';
import { ExternalGameStage } from './external-game/ExternalGameStage';
import { GameHubApp } from './game-hub/GameHubApp';
import { HardwareStageApp } from './hardware-stage/HardwareStageApp';
import { MicVerifierApp } from './mic-verifier/MicVerifierApp';
import { VoiceJumpApp } from './voice-jump/VoiceJumpApp';

export interface MiniGameCategoryOption {
  id: MiniGameCategoryId;
  label: string;
}

export const MINI_GAME_CATEGORIES: readonly MiniGameCategoryOption[] = [
  { id: 'all', label: '全部小游戏' },
  { id: 'sensory', label: '声控与手势' },
  { id: 'arcade', label: '休闲闯关' },
  { id: 'visual', label: '奇幻与节日' },
  { id: 'party', label: '多人同乐' },
] as const;

export const COCKPIT_APPS: readonly CockpitAppManifest[] = [
  {
    id: 'game-hub',
    title: '小游戏游乐场',
    shortTitle: '🏠 游戏大厅',
    kind: 'game',
    description: '轻松解压的互动小游戏集合页，随时开玩',
    usesStageMultiTouch: false,
    Component: GameHubApp,
  },
  {
    id: 'tank-battle',
    title: '梦想坦克世界',
    shortTitle: '🛡️ 坦克大战',
    kind: 'game',
    description: '筑垒瞄准高抛轰击，畅玩单人闯关挑战与双人同屏坦克对战',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '筑垒瞄准高抛轰击，畅玩单人挑战与双人同屏对战',
      heroSubhead: '单双人火炮激战',
      heroDescription:
        '建造护罩与反击堡，巧用高抛弹道引爆油桶，支持单人挑战与双人对战。',
      summary:
        '回合制火炮策略坦克对决，自由建造护罩与反击堡，巧用穿甲弹、高抛弹和地形击败对手。',
      categories: ['arcade', 'party'],
      highlights: ['单人十关挑战', '双人同屏对战', '筑垒高抛弹道'],
      playersLabel: '1–2 人对战',
      controlLabel: '触屏瞄准开火',
      ctaLabel: '新窗口打开 ↗',
      coverId: 'tank-battle',
      accentTone: 'sky',
      posterTone: 'indigo',
      posterTitle: '坦克大战',
      posterSubtitle: '双人火炮对战 ↗',
      badgeLabel: '对战',
      screenshotUrl: './covers/tank-battle.jpg',
      external: {
        url: 'https://tank.divis.vip',
        launchMode: 'new-tab',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'angry-lizi',
    title: '愤怒的理子',
    shortTitle: '🏹 愤怒的理子',
    kind: 'game',
    description: '拉动弹弓发射棕帽理子，砸碎五十座堡垒解救伙伴',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '拉弓弹射棕帽理子，砸碎堡垒解救五位伙伴',
      heroSubhead: '十境五十关救援',
      heroDescription:
        '拉弓弹射棕帽理子，砸碎堡垒解救五位伙伴，挑战五十座木石堡垒。',
      summary:
        '经典物理弹射闯关玩法，瞄准抛物线击碎木石堡垒与牢笼，穿越十个主题世界挑战五十座关卡。',
      categories: ['arcade'],
      highlights: ['十境五十关', '物理弹射拆堡垒', '独立页面畅玩'],
      playersLabel: '单人闯关',
      controlLabel: '触屏拉弓弹射',
      ctaLabel: '新窗口打开 ↗',
      coverId: 'angry-lizi',
      accentTone: 'orange',
      posterTone: 'purple',
      posterTitle: '愤怒的理子',
      posterSubtitle: '物理弹射闯关 ↗',
      badgeLabel: '50关',
      screenshotUrl: './covers/angry-lizi.jpg',
      external: {
        url: 'https://lizi.sparkstation.cn',
        launchMode: 'new-tab',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'decibel-zoo',
    title: '分贝疯狂动物园',
    shortTitle: '🦒 分贝动物园',
    kind: 'game',
    description: '对着麦克风大喊或戳戳动物部位，把土拨鼠和长颈鹿吼出爆笑表情！',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '对着麦克风放声大喊，看动物们上演爆笑表情包',
      heroSubhead: '声控解压派对',
      heroDescription:
        '对着麦克风放声大喊，看动物们上演爆笑表情包，解锁 8 个隐藏触控彩蛋。',
      summary:
        '吼声越大动物越疯狂，声音太小还会被它们得意挑衅；支持多指戳戳捏捏解锁 8 个隐藏彩蛋。',
      categories: ['sensory', 'party'],
      highlights: ['本机开麦即玩', '手机扫码连麦', '8 个隐藏彩蛋'],
      playersLabel: '1–4 人同乐',
      controlLabel: '声控 + 触屏',
      ctaLabel: '开始游戏',
      coverId: 'decibel-zoo',
      accentTone: 'sky',
      posterTone: 'emerald',
      posterTitle: '分贝动物园',
      posterSubtitle: '声控解压互动',
      badgeLabel: '1-4人',
      screenshotUrl: './covers/decibel-zoo.jpg',
    },
    Component: DecibelZooApp,
  },
  {
    id: 'voice-jump',
    title: '声浪跳跳乐',
    shortTitle: '🏃 声浪跳跳乐',
    kind: 'game',
    description: '用喊声长短控制萌宠跳远距离，触发风火轮喷火与爆笑落地封号！',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '拉长音控跳远距离，冲刺风火轮连击与爆笑死法',
      heroSubhead: '声控时长跑酷',
      heroDescription:
        '拉长音控跳远距离，冲刺风火轮连击与爆笑死法，多麦同屏冲刺本机远距榜。',
      summary:
        '对着麦克风喊多久就跳多远，连续落台解锁屁股着火与风火轮护盾；支持多手机扫码同屏竞速与本机远距排行榜。',
      categories: ['sensory', 'arcade', 'party'],
      highlights: ['喊声长短控距离', '1–4 人多麦竞速', '本机远距排行榜'],
      playersLabel: '1–4 人同乐',
      controlLabel: '声控 + 触屏',
      ctaLabel: '开始游戏',
      coverId: 'voice-jump',
      accentTone: 'orange',
      posterTone: 'cyan',
      posterTitle: '声浪跳跳乐',
      posterSubtitle: '声控时长跑酷',
      badgeLabel: '1-4人',
      screenshotUrl: './covers/voice-jump.jpg',
    },
    Component: VoiceJumpApp,
  },
  {
    id: 'gesture-christmas-tree',
    title: '手势圣诞树',
    shortTitle: '🎄 手势圣诞树',
    kind: 'game',
    description: '隔空手势操控 3D 圣诞树与礼盒，还能把喜欢的照片挂上树',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '隔空手势点亮圣诞树，把照片与礼物挂上枝头',
      summary:
        '对着摄像头张手散开圣诞树、比耶拆礼盒、比心点亮爱心，还支持手机扫码把照片挂上树。',
      categories: ['sensory', 'visual', 'party'],
      highlights: ['摄像头手势识别', '扫码挂照片上树', '独立页面畅玩'],
      playersLabel: '1–2 人同乐',
      controlLabel: '手势 + 触屏',
      ctaLabel: '新窗口打开 ↗',
      coverId: 'gesture-christmas-tree',
      accentTone: 'green',
      posterTone: 'amber',
      posterTitle: '手势圣诞树',
      posterSubtitle: '隔空手势互动 ↗',
      badgeLabel: '手势',
      screenshotUrl: './covers/gesture-christmas-tree.jpg',
      external: {
        url: 'https://jys-ai.cn/christmas',
        launchMode: 'new-tab',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'galaxy-particles',
    title: '星河粒子',
    shortTitle: '✨ 星河粒子',
    kind: 'game',
    description: '3D 星河粒子圣诞树与星云散开交互，绽放绚丽烟花秀',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '璀璨星云粒子幻化圣诞树，绽放指尖烟花秀',
      summary:
        '在 3D 星河粒子圣诞树与星云散开形态间自由切换，支持粒子烟花秀、多主题配色、祝福语定制与手势互动。',
      categories: ['sensory', 'visual'],
      highlights: ['3D 星云粒子', '粒子烟花秀', '多主题与手势'],
      playersLabel: '单人 / 观赏互动',
      controlLabel: '触屏 + 手势',
      ctaLabel: '开始游戏',
      coverId: 'galaxy-particles',
      accentTone: 'blue',
      posterTone: 'teal',
      posterTitle: '星河粒子',
      posterSubtitle: '星云粒子烟花',
      badgeLabel: '3D',
      screenshotUrl: './covers/galaxy-particles.jpg',
      external: {
        url: 'https://zwxll.github.io/galaxy-christmas-tree',
        launchMode: 'iframe',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'midnight-billiards',
    title: '台球',
    shortTitle: '🎱 台球',
    kind: 'game',
    description: '经典黑八与斯诺克桌球对战，拉杆瞄准体验丝滑击球手感',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '沉浸式经典黑八与斯诺克，拉杆瞄准一杆清台',
      summary:
        '顺滑的俯视桌球物理碰撞手感，涵盖经典黑八与斯诺克规则，滑动瞄准蓄力出杆，随时来一局桌球对决。',
      categories: ['arcade', 'party'],
      highlights: ['黑八 + 斯诺克', '触屏拉杆瞄准', '1–2 人同屏对局'],
      playersLabel: '1–2 人同屏',
      controlLabel: '触屏拖拽击球',
      ctaLabel: '开始游戏',
      coverId: 'midnight-billiards',
      accentTone: 'yellow',
      posterTone: 'sapphire',
      posterTitle: '午夜台球',
      posterSubtitle: '经典黑八斯诺克',
      badgeLabel: '双人',
      screenshotUrl: './covers/midnight-billiards.jpg',
      external: {
        url: 'https://dafeilaoshi666.github.io/midnight-billiards/',
        launchMode: 'iframe',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'skywhale',
    title: '云端鲸落',
    shortTitle: '🐋 云端鲸落',
    kind: 'game',
    description: '化身赤狐在巨鲸背上奔跑跳跃，穿越极光与雷暴云海',
    usesStageMultiTouch: false,
    collectionMeta: {
      tagline: '化身赤狐在巨鲸背上奔跑，穿越极光与雷暴云海',
      summary:
        '全景 3D 奇幻跑酷体验，伴随空灵鲸鸣在翻涌云海与极光闪电间跳跃闪避，向破晓天际飞跃。',
      categories: ['arcade', 'visual'],
      highlights: ['全景 3D 跑酷', '极光雷暴云海', '触屏 / 键盘操控'],
      playersLabel: '单人闯关',
      controlLabel: '触屏 / 键盘',
      ctaLabel: '开始游戏',
      coverId: 'skywhale',
      accentTone: 'orange',
      posterTone: 'crimson',
      posterTitle: '云端鲸落',
      posterSubtitle: '极光云海跑酷',
      badgeLabel: '全景',
      screenshotUrl: './covers/skywhale.jpg',
      external: {
        url: 'https://dafeilaoshi666.github.io/skywhale/',
        launchMode: 'iframe',
      },
    },
    Component: ExternalGameStage,
  },
  {
    id: 'mic-verifier',
    title: '理想实车麦克风与座舱权限验证器',
    shortTitle: '🎙️ 无线麦诊断',
    kind: 'tool',
    description: '一键实测理想车机浏览器录音权限、三线无线麦连通、真实非零声波与分贝档位',
    usesStageMultiTouch: false,
    Component: MicVerifierApp,
  },
  {
    id: 'hardware-stage',
    title: '3D 全景视野与多指触控舞台',
    shortTitle: '🧊 3D 舞台',
    kind: 'tool',
    description: '验证 Hor+ 32:9 全景视野、60/90Hz 渲染与 180Hz 双区多点触控',
    usesStageMultiTouch: true,
    Component: HardwareStageApp,
  },
] as const;

export function getCockpitApp(id: CockpitAppId): CockpitAppManifest {
  return COCKPIT_APPS.find((app) => app.id === id) ?? COCKPIT_APPS[0];
}

export function getPlayableMiniGames(): PlayableMiniGameManifest[] {
  return COCKPIT_APPS.filter(
    (app): app is PlayableMiniGameManifest =>
      app.kind === 'game' &&
      app.id !== 'game-hub' &&
      app.collectionMeta !== undefined,
  );
}

export function filterMiniGamesByCategory(
  games: readonly PlayableMiniGameManifest[],
  categoryId: MiniGameCategoryId,
): PlayableMiniGameManifest[] {
  if (categoryId === 'all') {
    return [...games];
  }
  return games.filter((game) =>
    game.collectionMeta.categories.includes(categoryId),
  );
}
