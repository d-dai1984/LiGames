import { useEffect, useState } from 'react';
import { FullscreenToggleIcon } from '../../components/FullscreenToggleIcon';
import { useCockpitStore } from '../../store/useCockpitStore';
import { useGameCatalogStore } from '../../store/useGameCatalogStore';
import { useFullscreenMode } from '../../utils/fullscreen';
import { getCockpitApp } from '../registry';

export function ExternalGameStage() {
  const activeAppId = useCockpitStore((s) => s.activeAppId);
  const setActiveAppId = useCockpitStore((s) => s.setActiveAppId);
  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

  const dynamicApp = useGameCatalogStore((s) => s.resolveGameById(activeAppId));
  const app = dynamicApp ?? getCockpitApp(activeAppId);
  const meta = app.collectionMeta;
  const external = meta?.external;

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
  }, [external?.url]);

  if (!external) {
    return (
      <div className="external-game-stage">
        <div className="external-fallback-box">
          <h2>未找到游戏地址</h2>
          <button
            type="button"
            className="toon-btn toon-btn-orange"
            onClick={() => setActiveAppId('game-hub')}
          >
            ← 返回大厅
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="external-game-stage" aria-label={`${app.title} 游戏舞台`}>
      <header className="external-game-topbar">
        <button
          type="button"
          className="arcade-btn arcade-btn-outline external-back-btn"
          onClick={() => setActiveAppId('game-hub')}
        >
          ← 返回大厅
        </button>

        <div className="external-title-group">
          <h1 className="external-game-title">{app.title}</h1>
          {meta?.controlLabel && (
            <span className="external-control-chip">{meta.controlLabel}</span>
          )}
        </div>

        <div className="external-topbar-actions">
          <button
            type="button"
            className={`arcade-btn arcade-btn-outline arcade-fullscreen-btn external-fullscreen-btn ${isFullscreen ? 'is-active' : ''}`}
            onClick={() => void toggleFullscreen()}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? '退出全屏显示' : '全屏显示撑满窗口'}
            title={isFullscreen ? '退出全屏 (Esc)' : '全屏撑满窗口'}
          >
            <FullscreenToggleIcon active={isFullscreen} />
            <span className="arcade-fullscreen-label">
              {isFullscreen ? '退出全屏' : '全屏'}
            </span>
          </button>

          <a
            href={external.url}
            target="_blank"
            rel="noopener noreferrer"
            className="arcade-btn arcade-btn-primary external-open-btn"
          >
            独立窗口打开 ↗
          </a>
        </div>
      </header>

      <div className="external-game-frame-wrap">
        {external.launchMode === 'iframe' ? (
          <>
            {!loaded && (
              <div className="external-loading-overlay" role="status">
                <span className="external-loading-pill">
                  正在载入《{app.title}》...
                </span>
              </div>
            )}
            <iframe
              key={external.url}
              className="external-game-iframe"
              src={external.url}
              title={app.title}
              allow="camera; microphone; fullscreen; autoplay; accelerometer; gyroscope; clipboard-write"
              allowFullScreen
              onLoad={() => setLoaded(true)}
            />
          </>
        ) : (
          <div className="external-fallback-box">
            <h2 className="external-fallback-title">{app.title}</h2>
            <p className="external-fallback-desc">
              该互动游戏需要使用独立浏览器窗口以完整开启摄像头手势与全屏体验。
            </p>
            <div className="external-fallback-actions">
              <a
                href={external.url}
                target="_blank"
                rel="noopener noreferrer"
                className="toon-btn toon-btn-orange"
              >
                在新窗口打开《{app.title}》 ↗
              </a>
              <button
                type="button"
                className="toon-btn toon-btn-white"
                onClick={() => setActiveAppId('game-hub')}
              >
                ← 返回大厅
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
