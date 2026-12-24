import { GameCanvas } from '../../scene/GameCanvas';

export function HardwareStageApp() {
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <GameCanvas />
      <div className="cockpit-ready-banner">
        3D 全景基础底座 · 滑动/多指触控测试 3D 射线交互 · 声波驱动核心 · 可随时接入多款小游戏
      </div>
    </div>
  );
}
