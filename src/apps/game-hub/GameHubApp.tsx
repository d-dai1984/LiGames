import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  CockpitAppId,
  MiniGameCategoryId,
  PlayableMiniGameManifest,
} from '../../foundation/types';
import { useCockpitStore } from '../../store/useCockpitStore';
import {
  buildUrlOnlyFormSubmitPayload,
  GAME_SUBMISSION_CONFIG,
  interpretFormSubmitResponse,
  validateSubmittedGameUrl,
} from '../../config/gameSubmission';
import {
  filterMiniGamesByCategory,
  getPlayableMiniGames,
  MINI_GAME_CATEGORIES,
} from '../registry';
import {
  computeFullscreenScaleMetrics,
  exitDocumentFullscreen,
  getNativeFullscreenElement,
  requestElementFullscreen,
  subscribeFullscreenChange,
} from '../../utils/fullscreen';
import { AboutCreatorModal } from './AboutCreatorModal';

/* ==========================================================================
   Glossy 3D-Shaded Mini Category Icons
   ========================================================================== */

function CategoryMiniIcon({ id }: { id: MiniGameCategoryId }) {
  switch (id) {
    case 'all':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <defs>
            <linearGradient id="catCrown" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFE15A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <path
            d="M3 17L5 7L9.5 11.5L12 5L14.5 11.5L19 7L21 17H3Z"
            fill="url(#catCrown)"
            stroke="#D97706"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="4" y="17.5" width="16" height="2.6" rx="1.3" fill="#F59E0B" />
        </svg>
      );
    case 'sensory':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <defs>
            <linearGradient id="catMic" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5EC7FF" />
              <stop offset="100%" stopColor="#1D6FF2" />
            </linearGradient>
          </defs>
          <rect x="8.5" y="3" width="7" height="11" rx="3.5" fill="url(#catMic)" />
          <path
            d="M6 11.5A6 6 0 0 0 18 11.5"
            fill="none"
            stroke="#2183F6"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="12"
            y1="17.5"
            x2="12"
            y2="21"
            stroke="#2183F6"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'arcade':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <defs>
            <linearGradient id="catTrophy" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFD94A" />
              <stop offset="100%" stopColor="#FF8A00" />
            </linearGradient>
          </defs>
          <path d="M7 4H17V10A5 5 0 0 1 7 10V4Z" fill="url(#catTrophy)" />
          <path
            d="M7 6H4.5A2 2 0 0 0 6.5 10H7M17 6H19.5A2 2 0 0 1 17.5 10H17"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect x="10.5" y="14.5" width="3" height="3.5" fill="#EA7B00" />
          <rect x="7.5" y="18" width="9" height="2.6" rx="1.3" fill="#F59E0B" />
        </svg>
      );
    case 'visual':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <defs>
            <linearGradient id="catGem" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67E8F9" />
              <stop offset="55%" stopColor="#2183F6" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <polygon points="6,4 18,4 22,10 12,21 2,10" fill="url(#catGem)" />
          <polygon points="6,4 12,10 18,4" fill="#FFFFFF" opacity="0.35" />
        </svg>
      );
    case 'party':
    default:
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <defs>
            <linearGradient id="catFlame" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFE15A" />
              <stop offset="55%" stopColor="#FF6B2C" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          <path
            d="M12.5 2.5C15.8 6 18 8.7 18 13A6 6 0 1 1 6 13C6 10.2 7.5 8 9.2 6.5C9.2 8.4 10.3 9.4 11.4 9.4C10.8 7.2 11.4 4.8 12.5 2.5Z"
            fill="url(#catFlame)"
          />
        </svg>
      );
  }
}

/* ==========================================================================
   Coming-Soon Rocket Artwork (for the 7th teaser slot only)
   ========================================================================== */

function UpcomingRocketArtwork() {
  return (
    <svg className="arcade-poster-svg" viewBox="0 0 180 156" aria-hidden="true">
      <defs>
        <radialGradient id="prGlow" cx="50%" cy="50%" r="48%">
          <stop offset="0%" stopColor="#A5F3FC" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#0E7490" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="prBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
      </defs>
      <circle cx="90" cy="78" r="68" fill="url(#prGlow)" />
      <g transform="translate(90, 82) rotate(36)">
        <path d="M-12 32 Q0 62 12 32 Z" fill="#FF6B35" />
        <path d="M-6 32 Q0 50 6 32 Z" fill="#FFE15A" />
        <path d="M-18 14 L-34 34 L-14 28 Z" fill="#FF4D6D" />
        <path d="M18 14 L34 34 L14 28 Z" fill="#FF4D6D" />
        <path
          d="M0 -44 C22 -24 24 8 16 32 H-16 C-24 8 -22 -24 0 -44 Z"
          fill="url(#prBody)"
          stroke="#FFFFFF"
          strokeWidth="2.5"
        />
        <path
          d="M0 -44 C10 -34 15 -22 17 -12 H-17 C-15 -22 -10 -34 0 -44 Z"
          fill="#FF4D6D"
        />
        <circle
          cx="0"
          cy="4"
          r="10"
          fill="#2183F6"
          stroke="#FFFFFF"
          strokeWidth="3"
        />
      </g>
    </svg>
  );
}

function FullscreenToggleIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg
        viewBox="0 0 20 20"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 3v4H3M13 3v4h4M3 13h4v4M17 13h-4v4" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
    </svg>
  );
}

/* ==========================================================================
   Main GameHubApp — Electric Ice-White Arcade Portal with Real Game Captures
   ========================================================================== */

export function GameHubApp() {
  const [selectedCategory, setSelectedCategory] =
    useState<MiniGameCategoryId>('all');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    Boolean(getNativeFullscreenElement()),
  );
  const [quickGameUrl, setQuickGameUrl] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submittingUrl, setSubmittingUrl] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const fallbackExpandedRef = useRef(false);

  useEffect(() => {
    const syncFullscreen = () => {
      const nativeActive = Boolean(getNativeFullscreenElement());
      if (nativeActive) {
        fallbackExpandedRef.current = false;
        setIsFullscreen(true);
      } else if (!fallbackExpandedRef.current) {
        setIsFullscreen(false);
      }
    };
    return subscribeFullscreenChange(syncFullscreen);
  }, []);

  const handleToggleFullscreen = async () => {
    if (isFullscreen) {
      if (getNativeFullscreenElement()) {
        await exitDocumentFullscreen();
      }
      fallbackExpandedRef.current = false;
      setIsFullscreen(false);
      return;
    }

    const enteredNative = await requestElementFullscreen(
      typeof document !== 'undefined' ? document.documentElement : undefined,
    );
    if (enteredNative) {
      fallbackExpandedRef.current = false;
      setIsFullscreen(true);
      return;
    }

    fallbackExpandedRef.current = true;
    setIsFullscreen(true);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (tone: 'success' | 'error', message: string) => {
    toastSeqRef.current += 1;
    setToast({ id: toastSeqRef.current, tone, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  };

  const handleQuickSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingUrl) return;

    const validation = validateSubmittedGameUrl(quickGameUrl);
    if (!validation.valid) {
      showToast('error', validation.errorMessage);
      quickInputRef.current?.focus();
      return;
    }

    if (honeypot.trim().length > 0) {
      setQuickGameUrl('');
      showToast('success', GAME_SUBMISSION_CONFIG.successToastMessage);
      return;
    }

    setSubmittingUrl(true);
    try {
      const payload = buildUrlOnlyFormSubmitPayload(validation.normalizedUrl);
      const response = await fetch(GAME_SUBMISSION_CONFIG.ajaxEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      let responseData: unknown = null;
      try {
        responseData = await response.json();
      } catch {
        responseData = null;
      }

      const interpreted = interpretFormSubmitResponse(
        response.status,
        responseData,
      );

      if (!interpreted.ok) {
        showToast('error', interpreted.errorMessage);
        return;
      }

      setQuickGameUrl('');
      showToast('success', GAME_SUBMISSION_CONFIG.successToastMessage);
    } catch {
      showToast('error', '提交暂时失败，请检查网络后重试');
    } finally {
      setSubmittingUrl(false);
    }
  };

  const allGames = useMemo<PlayableMiniGameManifest[]>(
    () => getPlayableMiniGames(),
    [],
  );

  const filteredGames = useMemo(
    () => filterMiniGamesByCategory(allGames, selectedCategory),
    [allGames, selectedCategory],
  );

  const heroBlueGame =
    allGames.find((g) => g.id === 'decibel-zoo') ?? allGames[0];
  const heroAmberGame =
    allGames.find((g) => g.id === 'voice-jump') ?? allGames[1];

  const openGame = (appId: CockpitAppId) => {
    useCockpitStore.getState().setActiveAppId(appId);
  };

  const handleRandomPlay = () => {
    if (allGames.length === 0) return;
    const pick = allGames[Math.floor(Math.random() * allGames.length)];
    if (pick.collectionMeta.external?.launchMode === 'new-tab') {
      window.open(
        pick.collectionMeta.external.url,
        '_blank',
        'noopener,noreferrer',
      );
      return;
    }
    openGame(pick.id);
  };

  const handleScrollShelf = (direction: -1 | 1) => {
    const el = shelfRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(240, el.clientWidth * 0.6),
      behavior: 'smooth',
    });
  };

  const viewportWidth = useCockpitStore((s) => s.viewportWidth);
  const viewportHeight = useCockpitStore((s) => s.viewportHeight);
  const fullscreenMetrics = useMemo(
    () => computeFullscreenScaleMetrics(viewportWidth, viewportHeight),
    [viewportWidth, viewportHeight],
  );
  const activeFullscreenScale = isFullscreen ? fullscreenMetrics.scale : 1;

  const activeCategoryLabel =
    MINI_GAME_CATEGORIES.find((c) => c.id === selectedCategory)?.label ??
    '全部小游戏';

  return (
    <div className="game-hub-viewport">
      <div
        className="game-hub-root"
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        aria-label="小游戏游乐场首页"
      >
        <div
          className="hub-shell-card"
          style={
            isFullscreen && fullscreenMetrics.scale > 1
              ? {
                  zoom: fullscreenMetrics.scale,
                  width: `${fullscreenMetrics.virtualWidth}px`,
                  minHeight: `${fullscreenMetrics.virtualHeight}px`,
                }
              : undefined
          }
        >
          {/* 1. Minimal Crisp White Top Navigation Bar */}
          <header className="arcade-navbar">
            <div className="arcade-brand">
              <button
                type="button"
                className="arcade-menu-badge"
                onClick={() => setSelectedCategory('all')}
                aria-label="重置查看全部小游戏"
              >
                <svg
                  viewBox="0 0 20 20"
                  width="18"
                  height="18"
                  aria-hidden="true"
                >
                  <rect
                    x="2.5"
                    y="4"
                    width="15"
                    height="2.2"
                    rx="1.1"
                    fill="currentColor"
                  />
                  <rect
                    x="2.5"
                    y="9"
                    width="15"
                    height="2.2"
                    rx="1.1"
                    fill="currentColor"
                  />
                  <rect
                    x="2.5"
                    y="14"
                    width="10"
                    height="2.2"
                    rx="1.1"
                    fill="currentColor"
                  />
                </svg>
              </button>

              <div className="arcade-brand-mark">
                <div className="arcade-brand-title-row">
                  <h1 className="arcade-brand-title">小游戏游乐场</h1>
                  <span className="arcade-count-chip">
                    已收录 {allGames.length} 款
                  </span>
                </div>
                <span className="arcade-brand-sub">
                  <i className="arcade-brand-rule" aria-hidden="true" />
                  ARCADE HUB
                </span>
              </div>
            </div>

            <div className="arcade-nav-actions">
              <button
                type="button"
                className={`arcade-btn arcade-btn-outline arcade-fullscreen-btn ${isFullscreen ? 'is-active' : ''}`}
                onClick={() => void handleToggleFullscreen()}
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? '退出全屏显示' : '全屏显示撑满窗口'}
                title={isFullscreen ? '退出全屏 (Esc)' : '全屏撑满窗口'}
              >
                <FullscreenToggleIcon active={isFullscreen} />
                <span className="arcade-fullscreen-label">
                  {isFullscreen ? '退出全屏' : '全屏'}
                </span>
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-outline"
                onClick={handleRandomPlay}
              >
                随机开玩
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-primary"
                onClick={() => setAboutOpen(true)}
              >
                关于我
              </button>
            </div>
          </header>

          <div className="hub-shell-body">
            {/* 2. Dual Glossy Featured Hero Banners with Real Game Screenshots */}
            <section className="arcade-hero-grid" aria-label="热门主推小游戏">
              {heroBlueGame && (
                <article className="arcade-hero-card arcade-hero-blue">
                  <div className="arcade-hero-copy">
                    <h2 className="arcade-hero-title">
                      {heroBlueGame.collectionMeta.posterTitle}
                    </h2>
                    <p className="arcade-hero-subhead">声控解压派对</p>
                    <p className="arcade-hero-desc">
                      {heroBlueGame.collectionMeta.tagline}，解锁 8 个隐藏触控彩蛋。
                    </p>
                    <button
                      type="button"
                      className="arcade-hero-cta"
                      onClick={() => openGame(heroBlueGame.id)}
                    >
                      立即开玩!
                    </button>
                  </div>
                  <div className="arcade-hero-shot-wrap">
                    <img
                      className="arcade-hero-shot"
                      src={heroBlueGame.collectionMeta.screenshotUrl}
                      alt={`${heroBlueGame.title} 实机游戏画面`}
                      loading="eager"
                    />
                  </div>
                </article>
              )}

              {heroAmberGame && (
                <article className="arcade-hero-card arcade-hero-amber">
                  <div className="arcade-hero-copy">
                    <h2 className="arcade-hero-title">
                      {heroAmberGame.collectionMeta.posterTitle}
                    </h2>
                    <p className="arcade-hero-subhead">声控时长跑酷</p>
                    <p className="arcade-hero-desc">
                      {heroAmberGame.collectionMeta.tagline}，多麦同屏冲刺本机远距榜。
                    </p>
                    {heroAmberGame.collectionMeta.external?.launchMode ===
                    'new-tab' ? (
                      <a
                        href={heroAmberGame.collectionMeta.external.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="arcade-hero-cta"
                      >
                        立即开玩! ↗
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="arcade-hero-cta"
                        onClick={() => openGame(heroAmberGame.id)}
                      >
                        立即开玩!
                      </button>
                    )}
                  </div>
                  <div className="arcade-hero-shot-wrap">
                    <img
                      className="arcade-hero-shot"
                      src={heroAmberGame.collectionMeta.screenshotUrl}
                      alt={`${heroAmberGame.title} 实机游戏画面`}
                      loading="eager"
                    />
                  </div>
                </article>
              )}
            </section>

            {/* 3. Horizontal Colorful-Icon Category Pill Strip */}
            <nav
              className="arcade-cat-strip"
              role="tablist"
              aria-label="小游戏分类筛选"
            >
              {MINI_GAME_CATEGORIES.map((category) => {
                const count = filterMiniGamesByCategory(
                  allGames,
                  category.id,
                ).length;
                const isActive = selectedCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`arcade-cat-pill ${isActive ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(category.id)}
                  >
                    <CategoryMiniIcon id={category.id} />
                    <span>{category.label}</span>
                    <span className="arcade-cat-count">{count}</span>
                  </button>
                );
              })}
            </nav>

            {/* 4. Vertical Real-Screenshot Game Poster Cards Shelf */}
            <section
              className="arcade-shelf-section"
              aria-label="小游戏合集列表"
            >
              <div className="arcade-shelf-header">
                <div className="arcade-shelf-title-wrap">
                  <h2 className="arcade-shelf-title">精选小游戏合集</h2>
                  {selectedCategory !== 'all' && (
                    <span className="arcade-shelf-filter-tag">
                      {activeCategoryLabel} · {filteredGames.length} 款
                    </span>
                  )}
                </div>

                <div className="arcade-shelf-controls">
                  <button
                    type="button"
                    className="arcade-see-all-btn"
                    onClick={() => setSelectedCategory('all')}
                  >
                    查看全部
                  </button>
                  <button
                    type="button"
                    className="arcade-arrow-btn"
                    aria-label="向左滚动游戏架"
                    onClick={() => handleScrollShelf(-1)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="arcade-arrow-btn is-primary"
                    aria-label="向右滚动游戏架"
                    onClick={() => handleScrollShelf(1)}
                  >
                    ›
                  </button>
                </div>
              </div>

              <div ref={shelfRef} className="arcade-poster-grid">
                {filteredGames.map((game) => {
                  const meta = game.collectionMeta;
                  const isNewTab = meta.external?.launchMode === 'new-tab';

                  const inner = (
                    <>
                      <img
                        className="arcade-poster-img"
                        src={meta.screenshotUrl}
                        alt={`${game.title} 游戏画面`}
                        loading="lazy"
                      />
                      <div
                        className={`arcade-poster-scrim scrim-${meta.posterTone}`}
                        aria-hidden="true"
                      />
                      <span className="arcade-poster-badge">
                        {meta.badgeLabel}
                      </span>
                      <div className="arcade-poster-footer">
                        <h3 className="arcade-poster-title">
                          {meta.posterTitle}
                        </h3>
                        <p className="arcade-poster-sub">
                          {meta.posterSubtitle}
                        </p>
                      </div>
                    </>
                  );

                  if (isNewTab && meta.external) {
                    return (
                      <a
                        key={game.id}
                        href={meta.external.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`arcade-poster-card is-photo-card tone-${meta.posterTone}`}
                        data-game-id={game.id}
                        aria-label={`${game.title}（新窗口打开）`}
                      >
                        {inner}
                      </a>
                    );
                  }

                  return (
                    <button
                      key={game.id}
                      type="button"
                      className={`arcade-poster-card is-photo-card tone-${meta.posterTone}`}
                      data-game-id={game.id}
                      onClick={() => openGame(game.id)}
                      aria-label={`进入 ${game.title}`}
                    >
                      {inner}
                    </button>
                  );
                })}

                {/* 7th Teaser Tile: Coming Soon Rocket -> Opens About Me */}
                <button
                  type="button"
                  className="arcade-poster-card tone-cyan"
                  onClick={() => setAboutOpen(true)}
                  aria-label="更多小游戏筹备中，点击查看关于我与社媒更新"
                >
                  <span className="arcade-poster-badge">NEW</span>
                  <div className="arcade-poster-art-wrap">
                    <UpcomingRocketArtwork />
                  </div>
                  <div className="arcade-poster-footer">
                    <h3 className="arcade-poster-title">敬请期待</h3>
                    <p className="arcade-poster-sub">关注动态 · 关于我</p>
                  </div>
                </button>
              </div>
            </section>

            {/* 5. Bottom "登记我的小游戏" Public Submission Section */}
            <section
              className="arcade-submit-banner"
              aria-label={GAME_SUBMISSION_CONFIG.title}
            >
              <div className="arcade-submit-info">
                <div className="arcade-submit-icon" aria-hidden="true">
                  <svg viewBox="0 0 28 28" width="24" height="24">
                    <rect
                      x="3"
                      y="7.5"
                      width="22"
                      height="13.5"
                      rx="6.75"
                      fill="#FFFFFF"
                      fillOpacity="0.96"
                    />
                    <path
                      d="M10 11.5V17M7.25 14.25H12.75"
                      stroke="#1870EB"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <circle cx="18.2" cy="12.7" r="1.45" fill="#2183F6" />
                    <circle cx="20.7" cy="15.4" r="1.45" fill="#FF8A00" />
                  </svg>
                </div>

                <div className="arcade-submit-copy">
                  <div className="arcade-submit-title-row">
                    <h2 className="arcade-submit-title">
                      {GAME_SUBMISSION_CONFIG.title}
                    </h2>
                    <span className="arcade-submit-badge">
                      {GAME_SUBMISSION_CONFIG.badge}
                    </span>
                  </div>
                  <p className="arcade-submit-desc">
                    {GAME_SUBMISSION_CONFIG.subtitle}
                  </p>
                </div>
              </div>

              <form
                className="arcade-submit-quickform"
                onSubmit={(event) => void handleQuickSubmit(event)}
                noValidate
              >
                <input
                  type="text"
                  name="_honey"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  className="arcade-submit-honeypot"
                  aria-hidden="true"
                />
                <input
                  ref={quickInputRef}
                  type="text"
                  inputMode="url"
                  className="arcade-submit-quickinput"
                  value={quickGameUrl}
                  onChange={(event) => setQuickGameUrl(event.target.value)}
                  placeholder={GAME_SUBMISSION_CONFIG.placeholder}
                  aria-label="小游戏网址"
                  disabled={submittingUrl}
                />
                <button
                  type="submit"
                  className="arcade-btn arcade-btn-primary arcade-submit-cta"
                  disabled={submittingUrl}
                >
                  {submittingUrl
                    ? GAME_SUBMISSION_CONFIG.submittingLabel
                    : GAME_SUBMISSION_CONFIG.ctaLabel}
                </button>
              </form>
            </section>
          </div>
        </div>

        <AboutCreatorModal
          open={aboutOpen}
          fullscreenScale={activeFullscreenScale}
          onClose={() => setAboutOpen(false)}
        />
      </div>

      {toast && (
        <div
          key={toast.id}
          className={`arcade-toast arcade-toast-${toast.tone}`}
          style={
            activeFullscreenScale > 1
              ? { zoom: activeFullscreenScale }
              : undefined
          }
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span className="arcade-toast-icon" aria-hidden="true">
            {toast.tone === 'success' ? '✓' : '!'}
          </span>
          <span className="arcade-toast-text">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
