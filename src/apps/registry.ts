import type { CockpitAppId, CockpitAppManifest } from '../foundation/types';
import { DecibelZooApp } from './decibel-zoo/DecibelZooApp';
import { GameHubApp } from './game-hub/GameHubApp';
import { HardwareStageApp } from './hardware-stage/HardwareStageApp';
import { MicVerifierApp } from './mic-verifier/MicVerifierApp';

export const COCKPIT_APPS: readonly CockpitAppManifest[] = [
  {
    id: 'game-hub',
    title: '理想座舱卡通游戏大厅',
    shortTitle: '🏠 卡通大厅',
    kind: 'game',
    description: '轻松解压的车载卡通小游戏大厅，支持 16:9 / 29" 6K 全景 / 理想 ONE 多屏自适应',
    usesStageMultiTouch: false,
    Component: GameHubApp,
  },
  {
    id: 'decibel-zoo',
    title: '分贝疯狂动物园',
    shortTitle: '🦒 分贝动物园',
    kind: 'game',
    description: '对着手机大吼或拖拽动物部位，把长颈鹿、兔子、大象、猴子吼上天解压！',
    usesStageMultiTouch: false,
    Component: DecibelZooApp,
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
