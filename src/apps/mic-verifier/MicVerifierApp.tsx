import { useEffect, useRef, useState } from 'react';
import {
  classifyDecibelTier,
  DECIBEL_TIERS,
  microphoneEngine,
  transientAudio,
  useCockpitStore,
  type MicCaptureMode,
  type MicDiagnosticsSnapshot,
} from '../../foundation';

interface LiveMeterUi {
  displayDb: number;
  dbfs: number;
  rms: number;
  pitchHz: number | null;
  lowBand: number;
  midBand: number;
  highBand: number;
  source: string;
}

const WAVEFORM_POINTS = 256;

function formatBoolFlag(val: boolean | undefined): string {
  if (val === undefined) return '未返回';
  return val ? '开启 (true)' : '关闭 (false)';
}

export function MicVerifierApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveformBufRef = useRef<Float32Array>(new Float32Array(WAVEFORM_POINTS));

  const micMode = useCockpitStore((s) => s.micMode);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const noiseFloor = useCockpitStore((s) => s.noiseFloor);
  const calibratingNoise = useCockpitStore((s) => s.calibratingNoise);
  const viewportWidth = useCockpitStore((s) => s.viewportWidth);
  const viewportHeight = useCockpitStore((s) => s.viewportHeight);
  const fps = useCockpitStore((s) => s.fps);
  const estimatedHz = useCockpitStore((s) => s.estimatedHz);

  const setMicMode = useCockpitStore((s) => s.setMicMode);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);
  const setNoiseFloor = useCockpitStore((s) => s.setNoiseFloor);
  const setCalibratingNoise = useCockpitStore((s) => s.setCalibratingNoise);

  const [diag, setDiag] = useState<MicDiagnosticsSnapshot>(() =>
    microphoneEngine.getDiagnostics(),
  );
  const [meter, setMeter] = useState<LiveMeterUi>({
    displayDb: 30,
    dbfs: -100,
    rms: 0,
    pitchHz: null,
    lowBand: 0,
    midBand: 0,
    highBand: 0,
    source: 'idle',
  });
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  // Query initial permission state once on mount
  useEffect(() => {
    void microphoneEngine.queryPermissionState().then(() => {
      setDiag(microphoneEngine.getDiagnostics());
    });
  }, []);

  // High-frequency rAF loop: samples mic, paints oscilloscope canvas, and measures true screen Hz (60/90/120Hz)
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = 0;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();

    const drawWaveform = (active: boolean, tierColor: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.clientWidth || 320;
      const cssH = canvas.clientHeight || 110;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Subtle centerline & guide rails
      const midY = cssH / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(cssW, midY);
      ctx.stroke();

      const buf = waveformBufRef.current;
      ctx.strokeStyle = active ? tierColor : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = active ? 2.6 : 1.5;
      ctx.beginPath();
      for (let i = 0; i < buf.length; i += 1) {
        const x = (i / (buf.length - 1)) * cssW;
        const y = midY - buf[i] * (cssH * 0.44);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    const tick = (now: number) => {
      const sample = microphoneEngine.sample();
      transientAudio.volume = sample.volume;
      transientAudio.normalizedVolume = sample.normalizedVolume;
      transientAudio.peak = sample.peak;
      transientAudio.dbfs = sample.dbfs;
      transientAudio.displayDb = sample.displayDb;
      transientAudio.isTriggering = sample.isTriggering;
      transientAudio.pitchHz = sample.pitchHz;
      transientAudio.lowBand = sample.lowBand;
      transientAudio.midBand = sample.midBand;
      transientAudio.highBand = sample.highBand;
      transientAudio.source = sample.source;
      transientAudio.noiseFloor = sample.noiseFloor;

      const hasWave = microphoneEngine.copyWaveform(waveformBufRef.current);
      const tierInfo = classifyDecibelTier(sample.displayDb);
      drawWaveform(hasWave, tierInfo.color);

      // Measure real refresh rate in 2D verifier mode
      fpsFrames += 1;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 500) {
        const measuredFps = Math.round((fpsFrames * 1000) / fpsElapsed);
        const hz: 60 | 90 | 120 =
          measuredFps >= 105 ? 120 : measuredFps >= 75 ? 90 : 60;
        useCockpitStore.getState().setPerfTelemetry(measuredFps, hz);
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      // Sync React readout at ~15Hz
      if (now - lastUiSync >= 66) {
        lastUiSync = now;
        setMeter({
          displayDb: sample.displayDb,
          dbfs: sample.dbfs,
          rms: sample.volume,
          pitchHz: sample.pitchHz ? Math.round(sample.pitchHz) : null,
          lowBand: sample.lowBand,
          midBand: sample.midBand,
          highBand: sample.highBand,
          source: sample.source,
        });
        setDiag(microphoneEngine.getDiagnostics());
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleToggleMic = async () => {
    if (micStatus === 'active') {
      microphoneEngine.stop();
      setMicStatus('idle', null);
      setDiag(microphoneEngine.getDiagnostics());
      return;
    }
    setMicStatus('starting', null);
    const nextStatus = await microphoneEngine.start(micMode);
    setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
    setDiag(microphoneEngine.getDiagnostics());
  };

  const handleSwitchMode = async (mode: MicCaptureMode) => {
    setMicMode(mode);
    if (micStatus === 'active') {
      setMicStatus('starting', null);
      const nextStatus = await microphoneEngine.start(mode);
      setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
      setDiag(microphoneEngine.getDiagnostics());
    }
  };

  const handleCalibrate = async () => {
    if (micStatus !== 'active' || calibratingNoise) return;
    setCalibratingNoise(true);
    const floor = await microphoneEngine.calibrateNoiseFloor(800);
    setNoiseFloor(floor);
    setCalibratingNoise(false);
    setDiag(microphoneEngine.getDiagnostics());
  };

  const handleResetPeak = () => {
    microphoneEngine.resetPeakDb();
    setDiag(microphoneEngine.getDiagnostics());
  };

  const handleCopyReport = async () => {
    const report = {
      capturedAt: new Date().toISOString(),
      viewport: {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        stageWidth: viewportWidth,
        stageHeight: viewportHeight,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
        devicePixelRatio: window.devicePixelRatio,
        measuredFps: fps,
        estimatedHz,
      },
      userAgent: navigator.userAgent,
      micDiagnostics: microphoneEngine.getDiagnostics(),
    };
    const json = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setCopyFeedback('已复制完整诊断 JSON');
    } catch {
      setCopyFeedback('剪贴板受限：请直接手机拍屏幕保存');
    }
    window.setTimeout(() => setCopyFeedback(null), 2800);
  };

  const activeTier = classifyDecibelTier(meter.displayDb);
  const meterPct = Math.max(
    0,
    Math.min(100, ((meter.displayDb - 30) / 80) * 100),
  );
  const silentStreamWarning =
    diag.status === 'active' &&
    diag.activeDurationMs >= 2000 &&
    !diag.hasNonZeroSignal;

  const dprVal =
    typeof window !== 'undefined'
      ? Number(window.devicePixelRatio || 1).toFixed(2)
      : '1.00';
  const screenRes =
    typeof window !== 'undefined'
      ? `${window.screen.width}×${window.screen.height}`
      : '—';
  const userAgentText =
    typeof navigator !== 'undefined' ? navigator.userAgent : '—';

  return (
    <div className="mic-verifier-root">
      <div className="mv-grid">
        {/* Column 1: Environment Checks & Permission Handshake */}
        <section className="mv-card">
          <div className="mv-card-header">
            <h2>① 车机麦克风权限握手测试</h2>
            <span className={`mv-status-badge status-${diag.status}`}>
              {diag.status === 'active'
                ? '收音已激活'
                : diag.status === 'starting'
                  ? '申请中...'
                  : diag.status === 'denied'
                    ? '权限被拒绝'
                    : diag.status === 'insecure-context'
                      ? '非 HTTPS'
                      : diag.status === 'unsupported'
                        ? '接口缺失'
                        : diag.status === 'error'
                          ? '采集报错'
                          : '待测试'}
            </span>
          </div>

          <div className="mv-check-grid">
            <div className={`mv-check-item ${diag.isSecureContext ? 'ok' : 'fail'}`}>
              <span className="mv-check-label">HTTPS 安全上下文</span>
              <strong>{diag.isSecureContext ? 'PASS' : `FAIL (${diag.protocol})`}</strong>
            </div>
            <div className={`mv-check-item ${diag.hasGetUserMedia ? 'ok' : 'fail'}`}>
              <span className="mv-check-label">getUserMedia API</span>
              <strong>{diag.hasGetUserMedia ? 'PASS' : 'FAIL'}</strong>
            </div>
            <div className={`mv-check-item ${diag.hasWebAudio ? 'ok' : 'fail'}`}>
              <span className="mv-check-label">Web Audio 引擎</span>
              <strong>{diag.hasWebAudio ? 'PASS' : 'FAIL'}</strong>
            </div>
            <div
              className={`mv-check-item ${
                diag.hasNonZeroSignal
                  ? 'ok'
                  : silentStreamWarning
                    ? 'warn'
                    : 'neutral'
              }`}
            >
              <span className="mv-check-label">真实非零声波</span>
              <strong>
                {diag.hasNonZeroSignal
                  ? '已确认 PASS'
                  : silentStreamWarning
                    ? '全0静音流!'
                    : '待采集'}
              </strong>
            </div>
          </div>

          <button
            type="button"
            className={`mv-primary-btn ${diag.status === 'active' ? 'stop' : 'start'}`}
            onClick={() => void handleToggleMic()}
          >
            {diag.status === 'active'
              ? '⏹ 停止收音'
              : '🎙️ 点击申请车机麦克风权限并开始验证'}
          </button>

          <div className="mv-mode-row">
            <button
              type="button"
              className={`mv-mode-btn ${micMode === 'raw-breath' ? 'active' : ''}`}
              onClick={() => void handleSwitchMode('raw-breath')}
            >
              <span>吹气/呐喊直通</span>
              <small>请求关闭系统降噪</small>
            </button>
            <button
              type="button"
              className={`mv-mode-btn ${micMode === 'voice-clean' ? 'active' : ''}`}
              onClick={() => void handleSwitchMode('voice-clean')}
            >
              <span>人声增强模式</span>
              <small>请求开启降噪/回声消除</small>
            </button>
          </div>

          <button
            type="button"
            className="mv-secondary-btn"
            disabled={diag.status !== 'active' || calibratingNoise}
            onClick={() => void handleCalibrate()}
          >
            {calibratingNoise
              ? '正在采样车内底噪 (0.8s)...'
              : `校准车内环境底噪（当前门限 RMS ${noiseFloor.toFixed(4)}）`}
          </button>

          {diag.errorMessage && (
            <div className="mv-alert fail">
              <strong>
                诊断结论 [{diag.errorName ?? diag.status}]
                {diag.requestLatencyMs !== null
                  ? ` · 响应耗时 ${diag.requestLatencyMs}ms`
                  : ''}
              </strong>
              <p>{diag.errorMessage}</p>
              {diag.likelySilentWebViewBlock && (
                <p className="mv-alert-tip">
                  ⚡ 判定依据：在未提前拒绝状态下 &lt;80ms 瞬间返回
                  NotAllowedError，说明理想车机自带浏览器的 WebView
                  原生层未放行第三方网页录音权限。后续需采用「手机扫码喊麦手柄」或「原生 WebView 壳」。
                </p>
              )}
            </div>
          )}

          {silentStreamWarning && (
            <div className="mv-alert warn">
              <strong>⚠️ 警告：已获取音频流，但连续 2 秒未收到任何非零声波！</strong>
              <p>
                请对着屏幕/顶棚大喊一声确认；如果依然全为 0，说明车机返回了静音假流或麦克风硬件被「理想同学」占用。
              </p>
            </div>
          )}
        </section>

        {/* Column 2: Real-Time Decibel Meter, Oscilloscope & 4-Tier Game Feel */}
        <section className="mv-card">
          <div className="mv-card-header">
            <h2>② 实时分贝仪 & 声波验证</h2>
            <button
              type="button"
              className="mv-mini-btn"
              onClick={handleResetPeak}
            >
              重置峰值
            </button>
          </div>

          <div className="mv-db-hero">
            <div className="mv-db-main">
              <span
                className="mv-db-number"
                style={{ color: activeTier.color }}
              >
                {meter.displayDb.toFixed(1)}
              </span>
              <span className="mv-db-unit">dB</span>
            </div>
            <div className="mv-db-stats">
              <div>
                <span>最高峰值</span>
                <strong>{diag.maxDisplayDb.toFixed(1)} dB</strong>
              </div>
              <div>
                <span>原始 dBFS</span>
                <strong>{meter.dbfs.toFixed(1)}</strong>
              </div>
              <div>
                <span>原始 RMS</span>
                <strong>{meter.rms.toFixed(4)}</strong>
              </div>
              <div>
                <span>音高 / 来源</span>
                <strong>
                  {meter.pitchHz ? `${meter.pitchHz}Hz` : '—'} ·{' '}
                  {meter.source.toUpperCase()}
                </strong>
              </div>
            </div>
          </div>

          <div className="mv-db-bar-track">
            <div
              className="mv-db-bar-fill"
              style={{
                width: `${meterPct}%`,
                backgroundColor: activeTier.color,
              }}
            />
          </div>

          <canvas ref={canvasRef} className="mv-oscilloscope" />

          <div className="mv-tier-grid">
            {DECIBEL_TIERS.map((tier) => {
              const isCurrent = tier.tier === activeTier.tier;
              return (
                <div
                  key={tier.tier}
                  className={`mv-tier-pill ${isCurrent ? 'active' : ''}`}
                  style={
                    isCurrent
                      ? {
                          borderColor: tier.color,
                          boxShadow: `0 0 18px ${tier.color}40`,
                        }
                      : undefined
                  }
                >
                  <span
                    className="mv-tier-dot"
                    style={{ backgroundColor: tier.color }}
                  />
                  <div>
                    <div className="mv-tier-name">{tier.label}</div>
                    <div className="mv-tier-range">{tier.rangeLabel}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mv-test-guide">
            实车建议测试：① 正常说话 ② 持续吹气（对比开关降噪差异）③ 大吼「啊——」看能否顶到 88+ dB 破音档。
          </p>
        </section>

        {/* Column 3: Car Hardware Snapshot, Track Settings & Audio Focus Survival */}
        <section className="mv-card">
          <div className="mv-card-header">
            <h2>③ 实车硬件参数 & 焦点日志</h2>
            <button
              type="button"
              className="mv-mini-btn"
              onClick={() => void handleCopyReport()}
            >
              {copyFeedback ?? '📋 复制 JSON'}
            </button>
          </div>

          <div className="mv-kv-list">
            <div className="mv-kv-row">
              <span>浏览器视口 / Screen</span>
              <strong>
                {viewportWidth}×{viewportHeight} / {screenRes}
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>DPR / 实测刷新率</span>
              <strong>
                {dprVal}x / {fps} FPS ({estimatedHz}Hz)
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>音轨名称 / 设备数</span>
              <strong>
                {diag.trackLabel ?? '未授权'} (
                {diag.inputDeviceCount ?? '—'} 麦)
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>采样率 / Context</span>
              <strong>
                {diag.sampleRate ? `${diag.sampleRate} Hz` : '—'} /{' '}
                {diag.audioContextState ?? 'idle'}
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>生效降噪 / 回声 / AGC</span>
              <strong>
                {diag.appliedSettings
                  ? `NS:${formatBoolFlag(diag.appliedSettings.noiseSuppression)} · EC:${formatBoolFlag(diag.appliedSettings.echoCancellation)} · AGC:${formatBoolFlag(diag.appliedSettings.autoGainControl)}`
                  : '待授权读取'}
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>音频焦点中断次数</span>
              <strong>
                {diag.interruptionCount} 次
                {diag.trackMuted ? ' (当前被系统静音)' : ''}
              </strong>
            </div>
          </div>

          <div className="mv-ua-box">
            <span>User-Agent</span>
            <code>{userAgentText}</code>
          </div>

          <div className="mv-log-box">
            <div className="mv-log-title">
              焦点抢占与事件日志（收音时可喊“理想同学”测是否被抢麦）
            </div>
            {diag.events.length === 0 ? (
              <div className="mv-log-empty">点击左侧「申请麦克风权限」开始记录…</div>
            ) : (
              <ul className="mv-log-list">
                {diag.events.map((ev, idx) => (
                  <li key={`${ev.time}-${idx}`}>
                    <span className="mv-log-time">{ev.time}</span>
                    <span>{ev.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
