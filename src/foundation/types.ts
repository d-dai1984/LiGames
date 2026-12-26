import type { ComponentType } from 'react';

export type CockpitAppKind = 'tool' | 'game';

export type MiniGameCategoryId =
  | 'all'
  | 'sensory'
  | 'arcade'
  | 'visual'
  | 'party';

export type MiniGameAccentTone = 'sky' | 'orange' | 'yellow' | 'green' | 'blue';

export type MiniGamePosterTone =
  | 'indigo'
  | 'emerald'
  | 'purple'
  | 'amber'
  | 'teal'
  | 'sapphire'
  | 'crimson'
  | 'cyan';

export type ExternalGameLaunchMode = 'iframe' | 'new-tab';

export interface MiniGameExternalConfig {
  url: string;
  launchMode: ExternalGameLaunchMode;
}

export interface MiniGameCollectionMeta {
  tagline: string;
  heroSubhead?: string;
  heroDescription?: string;
  summary: string;
  categories: readonly Exclude<MiniGameCategoryId, 'all'>[];
  highlights: readonly string[];
  playersLabel: string;
  controlLabel: string;
  ctaLabel: string;
  coverId:
    | 'tank-battle'
    | 'decibel-zoo'
    | 'voice-jump'
    | 'angry-lizi'
    | 'gesture-christmas-tree'
    | 'galaxy-particles'
    | 'midnight-billiards'
    | 'skywhale'
    | (string & {});
  accentTone: MiniGameAccentTone;
  posterTone: MiniGamePosterTone;
  posterTitle: string;
  posterSubtitle: string;
  badgeLabel: string;
  screenshotUrl: string;
  heroImageUrl?: string;
  external?: MiniGameExternalConfig;
}

export type CockpitAppId =
  | 'game-hub'
  | 'tank-battle'
  | 'decibel-zoo'
  | 'voice-jump'
  | 'mic-verifier'
  | 'hardware-stage'
  | (string & {});

export interface CockpitAppManifest {
  id: CockpitAppId;
  title: string;
  shortTitle: string;
  kind: CockpitAppKind;
  description: string;
  /**
   * When true, CockpitShell attaches the 180Hz multi-touch PointerCapture stage layer
   * (ideal for 3D games). When false, standard scrollable touch UI works natively.
   */
  usesStageMultiTouch: boolean;
  collectionMeta?: MiniGameCollectionMeta;
  Component: ComponentType;
}

export interface PlayableMiniGameManifest extends CockpitAppManifest {
  kind: 'game';
  collectionMeta: MiniGameCollectionMeta;
}
