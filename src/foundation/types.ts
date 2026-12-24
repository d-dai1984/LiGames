import type { ComponentType } from 'react';

export type CockpitAppKind = 'tool' | 'game';

export type CockpitAppId =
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
  Component: ComponentType;
}
