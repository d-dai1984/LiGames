export type QualityTier = 'high' | 'medium' | 'low';
export type QualityMode = 'auto' | QualityTier;
export type ViewportLayoutClass =
  | 'ultrawide-panoramic'
  | 'standard-wide'
  | 'compact-split';

export type ScreenPresetId =
  | 'native-responsive'
  | 'li-2026-panoramic-full'
  | 'li-2026-panoramic-split'
  | 'li-l-series-157'
  | 'li-rear-214'
  | 'li-one-center-162'
  | 'li-one-passenger-123'
  | 'mobile-portrait'
  | 'mobile-landscape';

export interface ScreenPreset {
  id: ScreenPresetId;
  label: string;
  shortLabel: string;
  models: string;
  physicalWidth: number;
  physicalHeight: number;
  logicalWidth: number;
  logicalHeight: number;
  aspectRatio: number;
  refreshRateHz: number;
  touchSampleRateHz: number;
  defaultTier: QualityTier;
  isPanoramic: boolean;
  chipset: string;
  notes: string;
}

export const SCREEN_PRESETS: readonly ScreenPreset[] = [
  {
    id: 'native-responsive',
    label: '实车自适应全屏（真机默认）',
    shortLabel: '实车全屏',
    models: '自动适配当前车机 / 浏览器视口',
    physicalWidth: 0,
    physicalHeight: 0,
    logicalWidth: 0,
    logicalHeight: 0,
    aspectRatio: 16 / 9,
    refreshRateHz: 90,
    touchSampleRateHz: 180,
    defaultTier: 'high',
    isPanoramic: false,
    chipset: 'Auto',
    notes: '铺满当前视口，动态响应车机分屏与全屏切换',
  },
  {
    id: 'li-2026-panoramic-full',
    label: '最新 29" 6K 全景屏 · 通屏 (32:9 · 90Hz)',
    shortLabel: '29" 6K 通屏',
    models: '2025-2026 新款 MEGA / L9 Livis / i6 / i8 / 新一代 L6',
    physicalWidth: 6144,
    physicalHeight: 1728,
    logicalWidth: 2730,
    logicalHeight: 768,
    aspectRatio: 6144 / 1728,
    refreshRateHz: 90,
    touchSampleRateHz: 180,
    defaultTier: 'high',
    isPanoramic: true,
    chipset: '骁龙 8797 / 8295P',
    notes: '海微 Tandem OLED / 高亮 LCD，约 225 PPI，支持主副驾双区并发触控',
  },
  {
    id: 'li-2026-panoramic-split',
    label: '最新 29" 6K 全景屏 · 分屏 (16:9 · 90Hz)',
    shortLabel: '29" 6K 分屏',
    models: '2025-2026 全景屏主驾或副驾独立分屏',
    physicalWidth: 3072,
    physicalHeight: 1728,
    logicalWidth: 1365,
    logicalHeight: 768,
    aspectRatio: 3072 / 1728,
    refreshRateHz: 90,
    touchSampleRateHz: 180,
    defaultTier: 'high',
    isPanoramic: false,
    chipset: '骁龙 8797 / 8295P',
    notes: '全景屏单侧半屏窗口，回归标准 16:9 安全视野',
  },
  {
    id: 'li-l-series-157',
    label: '理想 L6/L7/L8/L9 · 15.7" 3K 单屏 (16:9 · 60Hz)',
    shortLabel: 'L系 15.7" 3K',
    models: '2022-2024 款 L9 / L8 / L7 / L6 / 早期 MEGA',
    physicalWidth: 2880,
    physicalHeight: 1620,
    logicalWidth: 1440,
    logicalHeight: 810,
    aspectRatio: 2880 / 1620,
    refreshRateHz: 60,
    touchSampleRateHz: 120,
    defaultTier: 'medium',
    isPanoramic: false,
    chipset: '骁龙 8155 / 8295P',
    notes: '存量主力双联屏单侧规格，210 PPI，DPR 约 2.0',
  },
  {
    id: 'li-rear-214',
    label: '理想后排娱乐屏 · 21.4" 3K / 21" 4K (16:9 · 60Hz)',
    shortLabel: '后排 21.4"',
    models: 'L 系列 / MEGA / i6 / i8 后排吸顶屏',
    physicalWidth: 3840,
    physicalHeight: 2160,
    logicalWidth: 1920,
    logicalHeight: 1080,
    aspectRatio: 16 / 9,
    refreshRateHz: 60,
    touchSampleRateHz: 120,
    defaultTier: 'medium',
    isPanoramic: false,
    chipset: '骁龙 8155 / 8295P / 8797',
    notes: '标准 16:9 后排大屏，远距离观看建议放大字号与热区',
  },
  {
    id: 'li-one-center-162',
    label: '老款理想 ONE · 16.2" 中控屏 (2608×720 · 3.62:1)',
    shortLabel: 'ONE 16.2" 中控',
    models: '2020-2021 款理想 ONE 中控屏',
    physicalWidth: 2608,
    physicalHeight: 720,
    logicalWidth: 1304,
    logicalHeight: 360,
    aspectRatio: 2608 / 720,
    refreshRateHz: 60,
    touchSampleRateHz: 60,
    defaultTier: 'low',
    isPanoramic: true,
    chipset: '骁龙 820A',
    notes: '超宽低高特殊比例，需启用低画质档位防止卡顿与 WebView OOM',
  },
  {
    id: 'li-one-passenger-123',
    label: '老款理想 ONE · 12.3" 副驾屏 (1920×720 · 8:3)',
    shortLabel: 'ONE 12.3" 副驾',
    models: '2020-2021 款理想 ONE 副驾娱乐屏',
    physicalWidth: 1920,
    physicalHeight: 720,
    logicalWidth: 1280,
    logicalHeight: 480,
    aspectRatio: 1920 / 720,
    refreshRateHz: 60,
    touchSampleRateHz: 60,
    defaultTier: 'low',
    isPanoramic: true,
    chipset: '骁龙 820A',
    notes: '8:3 (2.67:1) 宽屏，建议与老款低画质档位联动',
  },
  {
    id: 'mobile-portrait',
    label: '手机竖屏 · iPhone 全面屏 (390×844 · 9:19.5 · 60Hz)',
    shortLabel: '📱 手机竖屏',
    models: 'iPhone 14/15/16 及主流全面屏手机竖屏',
    physicalWidth: 1170,
    physicalHeight: 2532,
    logicalWidth: 390,
    logicalHeight: 844,
    aspectRatio: 390 / 844,
    refreshRateHz: 60,
    touchSampleRateHz: 120,
    defaultTier: 'medium',
    isPanoramic: false,
    chipset: 'Apple A-Series / 移动芯片',
    notes: '手机竖屏单手拇指操作布局 + 贴脸竖屏 3D 视野',
  },
  {
    id: 'mobile-landscape',
    label: '手机横屏 · iPhone 全屏 (844×390 · 19.5:9 · 60Hz)',
    shortLabel: '📱 手机横屏',
    models: 'iPhone 及主流手机横屏全屏模式',
    physicalWidth: 2532,
    physicalHeight: 1170,
    logicalWidth: 844,
    logicalHeight: 390,
    aspectRatio: 844 / 390,
    refreshRateHz: 60,
    touchSampleRateHz: 120,
    defaultTier: 'medium',
    isPanoramic: false,
    chipset: 'Apple A-Series / 移动芯片',
    notes: '手机横屏超薄单行 HUD + 完整大脸视野',
  },
] as const;

export const SCREEN_PRESET_MAP: Record<ScreenPresetId, ScreenPreset> =
  SCREEN_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<ScreenPresetId, ScreenPreset>,
  );

export function getScreenPreset(id: ScreenPresetId): ScreenPreset {
  return SCREEN_PRESET_MAP[id] ?? SCREEN_PRESETS[0];
}

export function classifyViewportLayout(
  width: number,
  height: number,
): ViewportLayoutClass {
  if (width <= 0 || height <= 0) {
    return 'standard-wide';
  }
  const aspect = width / height;
  if (aspect >= 2.4) {
    return 'ultrawide-panoramic';
  }
  if (aspect >= 1.5) {
    return 'standard-wide';
  }
  return 'compact-split';
}
