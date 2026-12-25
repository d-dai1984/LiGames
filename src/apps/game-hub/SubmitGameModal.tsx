import { useEffect, useState, type FormEvent } from 'react';
import {
  buildFormSubmitPayload,
  buildSubmissionMailtoUrl,
  GAME_SUBMISSION_CONFIG,
  interpretFormSubmitResponse,
  loadRecentSubmittedGames,
  saveRecentSubmittedGame,
  validateGameSubmissionDraft,
  type NormalizedGameSubmission,
  type SubmittedGameRecord,
} from '../../config/gameSubmission';

interface SubmitGameModalProps {
  open: boolean;
  initialUrl?: string;
  onClose: () => void;
  onSubmitted?: (record: SubmittedGameRecord) => void;
}

function SubmitGameIconSvg() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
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
  );
}

export function SubmitGameModal({
  open,
  initialUrl = '',
  onClose,
  onSubmitted,
}: SubmitGameModalProps) {
  const [gameUrl, setGameUrl] = useState(initialUrl);
  const [gameTitle, setGameTitle] = useState('');
  const [gameplaySummary, setGameplaySummary] = useState('');
  const [authorContact, setAuthorContact] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showMailtoFallback, setShowMailtoFallback] = useState(false);
  const [submittedRecord, setSubmittedRecord] =
    useState<NormalizedGameSubmission | null>(null);
  const [recentRecords, setRecentRecords] = useState<SubmittedGameRecord[]>(
    () => loadRecentSubmittedGames(),
  );

  useEffect(() => {
    if (!open) return;

    setErrorMessage(null);
    setShowMailtoFallback(false);
    setRecentRecords(loadRecentSubmittedGames());
    if (initialUrl.trim()) {
      setGameUrl(initialUrl.trim());
      setSubmittedRecord(null);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, initialUrl, submitting, onClose]);

  if (!open) return null;

  const resetForAnother = () => {
    setGameTitle('');
    setGameUrl('');
    setGameplaySummary('');
    setAuthorContact('');
    setHoneypot('');
    setErrorMessage(null);
    setShowMailtoFallback(false);
    setSubmittedRecord(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const validation = validateGameSubmissionDraft({
      gameTitle,
      gameUrl,
      gameplaySummary,
      authorContact,
    });

    if (!validation.valid) {
      setErrorMessage(validation.errorMessage);
      setShowMailtoFallback(false);
      return;
    }

    const normalized = validation.normalized;
    setErrorMessage(null);
    setShowMailtoFallback(false);

    // Silently accept if honeypot was filled by an automated bot
    if (honeypot.trim().length > 0) {
      setSubmittedRecord(normalized);
      return;
    }

    setSubmitting(true);
    try {
      const payload = buildFormSubmitPayload(normalized);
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
        setErrorMessage(interpreted.errorMessage);
        setShowMailtoFallback(true);
        return;
      }

      const updatedHistory = saveRecentSubmittedGame(normalized);
      setRecentRecords(updatedHistory);
      setSubmittedRecord(normalized);
      if (updatedHistory[0]) {
        onSubmitted?.(updatedHistory[0]);
      }
    } catch {
      setErrorMessage(
        '网络连接异常，暂时无法直连提交服务。你可以重试，或点击下方「用邮件直接发送」一键投递。',
      );
      setShowMailtoFallback(true);
    } finally {
      setSubmitting(false);
    }
  };

  const mailtoFallbackHref = buildSubmissionMailtoUrl({
    gameTitle,
    gameUrl,
    gameplaySummary,
    authorContact,
  });

  return (
    <div
      className="hub-about-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-game-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="hub-about-card hub-submit-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="hub-about-header">
          <div className="hub-about-identity">
            <div className="hub-submit-icon-badge" aria-hidden="true">
              <SubmitGameIconSvg />
            </div>
            <div className="hub-about-heading">
              <div className="hub-about-title-row">
                <h2 id="submit-game-title" className="hub-about-title">
                  {GAME_SUBMISSION_CONFIG.title}
                </h2>
                <span className="hub-about-badge">
                  {GAME_SUBMISSION_CONFIG.badge}
                </span>
              </div>
              <p className="hub-about-name">
                填上你的网页小游戏链接，我们收集整理后更新进大厅列表
              </p>
            </div>
          </div>

          <button
            type="button"
            className="hub-about-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="关闭登记我的小游戏弹窗"
          >
            ✕
          </button>
        </div>

        {submittedRecord ? (
          <div className="hub-submit-success" role="status" aria-live="polite">
            <div className="hub-submit-success-mark" aria-hidden="true">
              ✓
            </div>
            <h3 className="hub-submit-success-title">已收到你的小游戏登记！</h3>
            <p className="hub-submit-success-desc">
              投稿信息已发送至游乐场收录信箱，我们整理体验后会尽快更新到首页合集。
            </p>
            <div className="hub-submit-receipt">
              <div className="hub-submit-receipt-row">
                <span className="hub-submit-receipt-key">游戏名称</span>
                <strong className="hub-submit-receipt-val">
                  {submittedRecord.gameTitle}
                </strong>
              </div>
              <div className="hub-submit-receipt-row">
                <span className="hub-submit-receipt-key">游戏链接</span>
                <a
                  href={submittedRecord.gameUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hub-submit-receipt-link"
                >
                  {submittedRecord.gameUrl}
                </a>
              </div>
            </div>
            <div className="hub-submit-actions">
              <button
                type="button"
                className="arcade-btn arcade-btn-outline"
                onClick={resetForAnother}
              >
                继续登记另一款
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn-primary"
                onClick={onClose}
              >
                完成关闭
              </button>
            </div>
          </div>
        ) : (
          <form className="hub-submit-form" onSubmit={handleSubmit} noValidate>
            {/* Anti-spam honeypot field */}
            <input
              type="text"
              name="_honey"
              value={honeypot}
              onChange={(event) => setHoneypot(event.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hub-submit-honeypot"
              aria-hidden="true"
            />

            <label className="hub-submit-field">
              <span className="hub-submit-label">
                游戏链接 <em className="hub-submit-req">*</em>
              </span>
              <input
                type="text"
                inputMode="url"
                name="gameUrl"
                className="hub-submit-input"
                value={gameUrl}
                onChange={(event) => {
                  setGameUrl(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="https:// 粘贴你的网页小游戏链接"
                autoComplete="url"
                required
              />
            </label>

            <label className="hub-submit-field">
              <span className="hub-submit-label">
                游戏名称 <em className="hub-submit-req">*</em>
              </span>
              <input
                type="text"
                name="gameTitle"
                className="hub-submit-input"
                value={gameTitle}
                onChange={(event) => {
                  setGameTitle(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="例如：星河粒子 / 午夜台球"
                maxLength={60}
                required
              />
            </label>

            <label className="hub-submit-field">
              <span className="hub-submit-label">玩法简介（选填）</span>
              <textarea
                name="gameplaySummary"
                className="hub-submit-textarea"
                rows={3}
                value={gameplaySummary}
                onChange={(event) => setGameplaySummary(event.target.value)}
                placeholder="一句话介绍玩法或操作方式（如触控、声控、手势等）"
                maxLength={240}
              />
            </label>

            <label className="hub-submit-field">
              <span className="hub-submit-label">
                作者称呼 / 联系方式（选填）
              </span>
              <input
                type="text"
                name="authorContact"
                className="hub-submit-input"
                value={authorContact}
                onChange={(event) => setAuthorContact(event.target.value)}
                placeholder="你的昵称、小红书或邮箱，收录时方便署名或联系"
                maxLength={80}
              />
            </label>

            {errorMessage && (
              <div className="hub-submit-error" role="alert">
                <span>{errorMessage}</span>
                {showMailtoFallback && (
                  <a
                    href={mailtoFallbackHref}
                    className="hub-submit-mailto-btn"
                  >
                    用邮件直接发送 ↗
                  </a>
                )}
              </div>
            )}

            <div className="hub-submit-actions">
              <button
                type="button"
                className="arcade-btn arcade-btn-outline"
                onClick={onClose}
                disabled={submitting}
              >
                取消
              </button>
              <button
                type="submit"
                className="arcade-btn arcade-btn-primary hub-submit-send-btn"
                disabled={submitting}
              >
                {submitting ? '正在提交...' : '提交登记'}
              </button>
            </div>

            {recentRecords.length > 0 && (
              <div className="hub-submit-history">
                <span className="hub-submit-history-title">
                  本设备最近已登记：
                </span>
                <div className="hub-submit-history-list">
                  {recentRecords.slice(0, 3).map((item) => (
                    <span
                      key={`${item.gameUrl}-${item.submittedAt}`}
                      className="hub-submit-history-chip"
                    >
                      {item.gameTitle}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
