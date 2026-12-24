import type { CockpitAppId, CockpitAppManifest } from '../foundation/types';
import { HardwareStageApp } from './hardware-stage/HardwareStageApp';
import { MicVerifierApp } from './mic-verifier/MicVerifierApp';

export const COCKPIT_APPS: readonly CockpitAppManifest[] = [
  {
    id: 'mic-verifier',
    title: '理想实车麦克风与座舱权限验证器',
    shortTitle: '🎙️ 麦克风实车验证',
    kind: 'tool',
    description: '一键实测理想车机浏览器录音权限、真实非零声波、分贝档位与音频焦点存活',
    usesStageMultiTouch: false,
    Component: MicVerifierApp,
  },
  {
    id: 'hardware-stage',
    title: '3D 全景视野与多指触控舞台',
    shortTitle: '🧊 3D 全景舞台',
    kind: 'tool',
    description: '验证 Hor+ 32:9 全景视野、60/90Hz 渲染与 180Hz 双区多点触控',
    usesStageMultiTouch: true,
    Component: HardwareStageApp,
  },
] as const;

export function getCockpitApp(id: CockpitAppId): CockpitAppManifest {
  return COCKPIT_APPS.find((app) => app.id === id) ?? COCKPIT_APPS[0];
}
