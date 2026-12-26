import type { DeathReason } from '../types';

export interface CarChargeChimeContext {
  localMicActive: boolean;
  connectedPhones: number;
}

/**
 * Prevents speaker-to-microphone acoustic feedback loops:
 * Car speaker charge glissando plays ONLY when car local mic is OFF and <= 1 phone is connected.
 */
export function shouldPlayCarChargeChime(ctx: CarChargeChimeContext): boolean {
  return !ctx.localMicActive && ctx.connectedPhones <= 1;
}

export class MarimbaVoiceSynth {
  private ctx: AudioContext | null = null;
  private chargeOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private isChargingToneOn = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  updateChargeTone(
    active: boolean,
    chargeNormalized: number,
    allowAudio: boolean,
  ): void {
    if (!active || !allowAudio) {
      this.stopChargeTone();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = 220 + Math.max(0, Math.min(1, chargeNormalized)) * 440;

    if (!this.isChargingToneOn || !this.chargeOsc || !this.chargeGain) {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.09, now + 0.04);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        this.chargeOsc = osc;
        this.chargeGain = gain;
        this.isChargingToneOn = true;
      } catch {
        this.stopChargeTone();
      }
    } else {
      this.chargeOsc.frequency.setTargetAtTime(freq, now, 0.03);
    }
  }

  stopChargeTone(): void {
    if (!this.isChargingToneOn) return;
    this.isChargingToneOn = false;
    const osc = this.chargeOsc;
    const gain = this.chargeGain;
    this.chargeOsc = null;
    this.chargeGain = null;
    if (gain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.02);
      } catch {
        // Ignore teardown audio errors
      }
    }
    if (osc) {
      try {
        osc.stop((this.ctx?.currentTime ?? 0) + 0.06);
      } catch {
        // Already stopped
      }
    }
  }

  playJumpBoing(): void {
    this.stopChargeTone();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Optional audio feedback
    }
  }

  playLanding(isBullseye: boolean, comboTier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isBullseye
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392 + comboTier * 44, 523.25 + comboTier * 55];

    notes.forEach((freq, i) => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isBullseye ? 'triangle' : 'sine';
        const start = now + i * 0.045;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.09, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.17);
      } catch {
        // Ignore
      }
    });
  }

  playFireRescue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.28);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    } catch {
      // Ignore
    }
  }

  playDeathGag(reason?: DeathReason): void {
    this.stopChargeTone();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = reason === 'overcharge-glass' ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(reason === 'overcharge-glass' ? 760 : 540, now);
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.42);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    } catch {
      // Ignore
    }
  }

  dispose(): void {
    this.stopChargeTone();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
