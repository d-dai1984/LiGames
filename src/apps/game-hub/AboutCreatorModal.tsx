import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CREATOR_PROFILE,
  getCreatorSocialLinks,
  type CreatorSocialPlatformId,
} from '../../config/creatorProfile';

interface AboutCreatorModalProps {
  open: boolean;
  fullscreenScale?: number;
  onClose: () => void;
}

function CreatorAvatarBadgeSvg() {
  return (
    <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#3CCBE0" />
      <circle cx="32" cy="56" r="22" fill="#FF6B35" />
      <circle cx="32" cy="28" r="14" fill="#FFE0BD" />
      <path
        d="M18 27 C18 16 26 11 35 12 C43 13 46 19 46 26 C42 22 36 21 29 21 C24 21 20 23 18 27 Z"
        fill="#3A2313"
      />
      <circle cx="27" cy="29" r="2.2" fill="#3A2313" />
      <circle cx="37" cy="29" r="2.2" fill="#3A2313" />
      <circle cx="23.5" cy="33" r="2.4" fill="#FF8DA1" opacity="0.7" />
      <circle cx="40.5" cy="33" r="2.4" fill="#FF8DA1" opacity="0.7" />
      <path
        d="M28 34.5 Q32 38 36 34.5"
        fill="none"
        stroke="#3A2313"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SocialPlatformIcon({ id }: { id: CreatorSocialPlatformId }) {
  if (id === 'xiaohongshu') {
    return (
      <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="#FF2442" />
        {/* Stylized notebook / bookmark vector mark */}
        <rect x="10" y="9" width="20" height="22" rx="4" fill="#FFFFFF" />
        <rect x="14" y="14" width="12" height="3" rx="1.5" fill="#FF2442" />
        <rect x="14" y="20" width="9" height="3" rx="1.5" fill="#FF2442" />
        <circle cx="25.5" cy="21.5" r="2" fill="#FF8DA1" />
      </svg>
    );
  }

  if (id === 'weibo') {
    return (
      <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="#FF8200" />
        {/* Stylized broadcast wave + smiling bubble */}
        <ellipse cx="18.5" cy="23.5" rx="10.5" ry="7.5" fill="#FFFFFF" />
        <circle cx="15.5" cy="23.5" r="2.2" fill="#3A2313" />
        <circle cx="21.5" cy="23.5" r="2.2" fill="#3A2313" />
        <path
          d="M23 11.5 A7 7 0 0 1 30 18.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M23 15 A3.8 3.8 0 0 1 26.8 18.8"
          fill="none"
          stroke="#FFF3C8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#1689FC" />
      <circle cx="20" cy="20" r="8" fill="#FFFFFF" />
    </svg>
  );
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below for HTTP / restricted WebViews
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function AboutCreatorModal({
  open,
  fullscreenScale = 1,
  onClose,
}: AboutCreatorModalProps) {
  const socials = getCreatorSocialLinks();
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const missing = socials.filter((item) => !qrMap[item.id]);
    if (missing.length === 0) return;

    void Promise.all(
      missing.map(async (item) => {
        try {
          const dataUrl = await QRCode.toDataURL(item.url, {
            width: 192,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: {
              dark: '#0F172A',
              light: '#FFFFFF',
            },
          });
          return [item.id, dataUrl] as const;
        } catch {
          return [item.id, ''] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setQrMap((prev) => {
        const next = { ...prev };
        for (const [id, dataUrl] of entries) {
          if (dataUrl) {
            next[id] = dataUrl;
          }
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [open, socials, qrMap]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const handleCopyLink = async (id: string, url: string) => {
    await copyTextWithFallback(url);
    setCopiedId(id);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
    }, 2000);
  };

  return (
    <div
      className="hub-about-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-creator-title"
      onClick={onClose}
    >
      <div
        className="hub-about-card"
        style={fullscreenScale > 1 ? { zoom: fullscreenScale } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="hub-about-header">
          <div className="hub-about-identity">
            <div className="hub-about-avatar">
              {!avatarFailed && CREATOR_PROFILE.avatarUrl ? (
                <img
                  className="hub-about-avatar-img"
                  src={CREATOR_PROFILE.avatarUrl}
                  alt={CREATOR_PROFILE.displayName}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <CreatorAvatarBadgeSvg />
              )}
            </div>
            <div className="hub-about-heading">
              <div className="hub-about-title-row">
                <h2 id="about-creator-title" className="hub-about-title">
                  {CREATOR_PROFILE.displayName}
                </h2>
                <span className="hub-about-badge">
                  {CREATOR_PROFILE.roleBadge}
                </span>
              </div>
              <p className="hub-about-name">{CREATOR_PROFILE.accountMeta}</p>
            </div>
          </div>

          <button
            type="button"
            className="hub-about-close"
            onClick={onClose}
            aria-label="关闭关于我弹窗"
          >
            ✕
          </button>
        </div>

        <div className="hub-about-bio">
          <ul className="hub-about-bio-list">
            {CREATOR_PROFILE.bioLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>

        <div className="hub-social-grid">
          {socials.map((item) => {
            const qrSrc = qrMap[item.id];
            const isCopied = copiedId === item.id;
            return (
              <article key={item.id} className="hub-social-card">
                <div className="hub-social-qr-col">
                  <div className="hub-social-qr-frame">
                    {qrSrc ? (
                      <img
                        className="hub-social-qr-img"
                        src={qrSrc}
                        alt={`${item.platform}主页二维码`}
                      />
                    ) : (
                      <span className="hub-social-qr-loading">生成中</span>
                    )}
                  </div>
                  <span className="hub-social-qr-tip">手机扫码关注</span>
                </div>

                <div className="hub-social-info-col">
                  <div className="hub-social-platform-row">
                    <SocialPlatformIcon id={item.id} />
                    <div className="hub-social-platform-text">
                      <h3 className="hub-social-platform-name">
                        {item.platform}
                      </h3>
                      <p className="hub-social-platform-desc">
                        {item.description}
                      </p>
                    </div>
                  </div>

        <div className="hub-social-actions">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="arcade-social-open-btn"
            style={{
              background: item.accentColor,
              color: '#FFFFFF',
            }}
          >
            打开主页
          </a>

          <button
            type="button"
            className="arcade-social-copy-btn"
            onClick={() => void handleCopyLink(item.id, item.url)}
          >
            {isCopied ? '已复制' : '复制链接'}
          </button>
        </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
