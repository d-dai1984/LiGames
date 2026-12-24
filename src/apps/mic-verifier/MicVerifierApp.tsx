import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  classifyDecibelTier,
  DECIBEL_TIERS,
  formatBrokerShortName,
  getOrCreateRoomId,
  microphoneEngine,
  rotateRoomId,
  transientAudio,
  useCockpitStore,
  type CarReceiverSnapshot,
  type MicCaptureMode,
  type MicDiagnosticsSnapshot,
} from '../../foundation';

interface LiveMeterUi {
  displayDb: number;
  dbfs: number;
  rms: number;
  pitchHz: number | null;
  source: string;
}

const WAVEFORM_POINTS = 256;

function formatBoolFlag(val: boolean | undefined): string {
  if (val === undefined) return '未返回';
  return val ? '开启' : '关闭';
}

export function MicVerifierApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveformBufRef = useRef<Float32Array>(new Float32Array(WAVEFORM_POINTS));

  const micMode = useCockpitStore((s) => s.micMode);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const viewportWidth = useCockpitStore((s) => s.viewportWidth);
  const viewportHeight = useCockpitStore((s) => s.viewportHeight);
  const fps = useCockpitStore((s) => s.fps);
  const estimatedHz = useCockpitStore((s) => s.estimatedHz);

  const setMicMode = useCockpitStore((s) => s.setMicMode);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);

  const [roomId, setRoomId] = useState<string>(() => getOrCreateRoomId());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [receiverSnap, setReceiverSnap] = useState<CarReceiverSnapshot>({
    roomId,
    brokerStatus: 'connecting',
    activeBroker: null,
    lines: [],
    connectedPhones: 0,
    packetCount: 0,
    lastPhoneId: null,
    lastLineLabel: null,
    lastPacketAtMs: null,
    isReceivingLive: false,
  });

  const [diag, setDiag] = useState<MicDiagnosticsSnapshot>(() =>
    microphoneEngine.getDiagnostics(),
  );
  const [meter, setMeter] = useState<LiveMeterUi>({
    displayDb: 30,
    dbfs: -100,
    rms: 0,
    pitchHz: null,
    source: 'idle',
  });
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [localDiagExpanded, setLocalDiagExpanded] = useState(false);

  const phoneJoinUrl = buildPhoneJoinUrl(roomId);

  // Generate offline QR code data URL whenever roomId changes
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(phoneJoinUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#061221', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [phoneJoinUrl]);

  // Start CarMicReceiver for QR phone-as-wireless-mic bridge (stays live while on verifier)
  useEffect(() => {
    const receiver = new CarMicReceiver(
      roomId,
      (pkt) => {
        microphoneEngine.ingestRemotePacket(pkt);
      },
      (snap) => {
        setReceiverSnap(snap);
      },
    );
    receiver.start();
    const pollTimer = window.setInterval(() => {
      setReceiverSnap(receiver.getSnapshot());
    }, 500);

    return () => {
      window.clearInterval(pollTimer);
      receiver.close();
      // Keep last remote stream reference cleared only on room reset
    };
  }, [roomId]);

  useEffect(() => {
    void microphoneEngine.queryPermissionState().then(() => {
      setDiag(microphoneEngine.getDiagnostics());
    });
  }, []);

  // High-frequency rAF loop: samples mic/phone/mock, paints oscilloscope, measures screen Hz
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

      const midY = cssH / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(cssW, midY);
      ctx.stroke();

      const buf = waveformBufRef.current;
      ctx.strokeStyle = active ? tierColor : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = active ? 2.8 : 1.5;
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

      if (now - lastUiSync >= 66) {
        lastUiSync = now;
        setMeter({
          displayDb: sample.displayDb,
          dbfs: sample.dbfs,
          rms: sample.volume,
          pitchHz: sample.pitchHz ? Math.round(sample.pitchHz) : null,
          source: sample.source,
        });
        setDiag(microphoneEngine.getDiagnostics());
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleRotateRoom = () => {
    microphoneEngine.clearRemoteInput();
    setRoomId(rotateRoomId());
  };

  const handleToggleLocalMic = async () => {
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

  const handleResetPeak = () => {
    microphoneEngine.resetPeakDb();
    setDiag(microphoneEngine.getDiagnostics());
  };

  const handleCopyReport = async () => {
    const report = {
      capturedAt: new Date().toISOString(),
      roomId,
      phoneBridge: receiverSnap,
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
      localMicDiagnostics: microphoneEngine.getDiagnostics(),
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setCopyFeedback('已复制诊断 JSON');
    } catch {
      setCopyFeedback('剪贴板受限：直接拍屏即可');
    }
    window.setTimeout(() => setCopyFeedback(null), 2600);
  };

  const activeTier = classifyDecibelTier(meter.displayDb);
  const meterPct = Math.max(
    0,
    Math.min(100, ((meter.displayDb - 30) / 80) * 100),
  );
  const dprVal =
    typeof window !== 'undefined'
      ? Number(window.devicePixelRatio || 1).toFixed(2)
      : '1.00';
  const screenRes =
    typeof window !== 'undefined'
      ? `${window.screen.width}×${window.screen.height}`
      : '—';
  const sourceLabel =
    meter.source === 'remote-phone'
      ? '手机无线麦'
      : meter.source === 'mic'
        ? '车机本机麦'
        : meter.source === 'mock'
          ? '模拟推子'
          : '待输入';

  return (
    <div className="mic-verifier-root">
      <div className="mv-grid">
        {/* Column 1: QR Phone-as-Wireless-Mic Pairing (Primary Recommended Path) */}
        <section
          className={`mv-card ${receiverSnap.isReceivingLive ? 'mv-card-live' : ''}`}
        >
          <div className="mv-card-header">
            <h2>① 手机扫码当无线麦克风</h2>
            <span
              className={`mv-status-badge ${
                receiverSnap.isReceivingLive
                  ? 'status-active'
                  : receiverSnap.connectedPhones > 0
                    ? 'status-paired'
                    : receiverSnap.brokerStatus === 'connected'
                      ? 'status-ready'
                      : 'status-idle'
              }`}
            >
              {receiverSnap.isReceivingLive
                ? '实时收音中!'
                : receiverSnap.connectedPhones > 0
                  ? `已连 ${receiverSnap.connectedPhones} 台手机`
                  : receiverSnap.brokerStatus === 'connected'
                    ? '等待扫码配对'
                    : '连接云通道...'}
            </span>
          </div>

          <div className="mv-qr-stage">
            <div className="mv-qr-box">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="手机扫码无线麦克风二维码" />
              ) : (
                <span>生成二维码...</span>
              )}
            </div>
            <div className="mv-qr-info">
              <div className="mv-room-row">
                <span className="mv-room-label">房间号</span>
                <strong className="mv-room-code">#{roomId}</strong>
              </div>
              <p className="mv-qr-steps">
                1. 用手机<strong>系统相机 / 浏览器</strong>扫左侧二维码
                <br />
                2. 点手机上绿色大按钮开启麦克风
                <br />
                3. 对着手机吼或按测试键，右侧实时飙分贝！
              </p>
              <div className="mv-bridge-stats">
                <span>
                  手机：{receiverSnap.connectedPhones} 台 · 已收{' '}
                  {receiverSnap.packetCount} 包
                  {receiverSnap.lastLineLabel
                    ? ` · 经由 ${receiverSnap.lastLineLabel}`
                    : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="pm-lines-strip">
            {receiverSnap.lines.map((line) => (
              <span
                key={line.id}
                className={`line-pill ${line.status === 'connected' ? 'on' : ''}`}
              >
                <i />
                {line.label}
              </span>
            ))}
          </div>

          <div className="mv-mode-row">
            <button
              type="button"
              className="mv-secondary-btn"
              onClick={handleRotateRoom}
            >
              🔄 刷新房间码
            </button>
            <button
              type="button"
              className="mv-secondary-btn"
              onClick={() => setLocalDiagExpanded((v) => !v)}
            >
              {localDiagExpanded ? '收起车机本机麦测试' : '展开车机本机麦测试'}
            </button>
          </div>

          {localDiagExpanded && (
            <div className="mv-local-panel">
              <button
                type="button"
                className={`mv-primary-btn ${diag.status === 'active' ? 'stop' : 'start'}`}
                onClick={() => void handleToggleLocalMic()}
              >
                {diag.status === 'active'
                  ? '⏹ 停止本机麦'
                  : '测试车机自带浏览器本机麦'}
              </button>
              <div className="mv-mode-row">
                <button
                  type="button"
                  className={`mv-mode-btn ${micMode === 'raw-breath' ? 'active' : ''}`}
                  onClick={() => void handleSwitchMode('raw-breath')}
                >
                  <span>吹气直通 (关降噪)</span>
                </button>
                <button
                  type="button"
                  className={`mv-mode-btn ${micMode === 'voice-clean' ? 'active' : ''}`}
                  onClick={() => void handleSwitchMode('voice-clean')}
                >
                  <span>人声模式 (开降噪)</span>
                </button>
              </div>
              {diag.errorMessage && (
                <div className="mv-alert fail">
                  <strong>
                    [{diag.errorName ?? diag.status}]
                    {diag.requestLatencyMs !== null
                      ? ` · ${diag.requestLatencyMs}ms`
                      : ''}
                  </strong>
                  <p>{diag.errorMessage}</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Column 2: Real-Time Decibel Meter, Oscilloscope & 4-Tier Game Feel */}
        <section className="mv-card">
          <div className="mv-card-header">
            <h2>② 车机实时分贝仪 & 声波</h2>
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
                <span>当前信号源</span>
                <strong
                  style={{
                    color:
                      meter.source === 'remote-phone' ? '#34d399' : '#e2e8f0',
                  }}
                >
                  {sourceLabel}
                </strong>
              </div>
              <div>
                <span>最高峰值</span>
                <strong>{diag.maxDisplayDb.toFixed(1)} dB</strong>
              </div>
              <div>
                <span>原始 dBFS / RMS</span>
                <strong>
                  {meter.dbfs.toFixed(1)} / {meter.rms.toFixed(3)}
                </strong>
              </div>
              <div>
                <span>基频音高</span>
                <strong>{meter.pitchHz ? `${meter.pitchHz} Hz` : '—'}</strong>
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
            验证通过后，点左上角 <strong>「🧊 3D 全景舞台」</strong>，可以直接拿手机对着吼来驱动车机 3D 核心变大变色！
          </p>
        </section>

        {/* Column 3: Car Hardware Snapshot & Diagnostics */}
        <section className="mv-card">
          <div className="mv-card-header">
            <h2>③ 实车屏幕与环境参数</h2>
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
              <span>实车浏览器视口 / Screen</span>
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
              <span>无线通道状态</span>
              <strong>
                {receiverSnap.brokerStatus} ·{' '}
                {formatBrokerShortName(receiverSnap.activeBroker)}
              </strong>
            </div>
            <div className="mv-kv-row">
              <span>手机配对链接（也可手动发给手机打开）</span>
              <code className="mv-link-code">{phoneJoinUrl}</code>
            </div>
            <div className="mv-kv-row">
              <span>本机麦设置 (NS/EC/AGC)</span>
              <strong>
                {diag.appliedSettings
                  ? `NS:${formatBoolFlag(diag.appliedSettings.noiseSuppression)} · EC:${formatBoolFlag(diag.appliedSettings.echoCancellation)} · AGC:${formatBoolFlag(diag.appliedSettings.autoGainControl)}`
                  : `状态：${diag.status}`}
              </strong>
            </div>
          </div>

          <div className="mv-ua-box">
            <span>车机浏览器 User-Agent</span>
            <code>
              {typeof navigator !== 'undefined' ? navigator.userAgent : '—'}
            </code>
          </div>
        </section>
      </div>
    </div>
  );
}
