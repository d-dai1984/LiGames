import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import {
  adminLogin,
  adminLogout,
  approveAdminSubmission,
  checkAllExternalGamesHealth,
  checkSingleExternalGameHealth,
  createAdminGame,
  deleteAdminGame,
  extractImageFileFromClipboard,
  fetchAdminGames,
  fetchAdminSession,
  fetchAdminSettings,
  fetchAdminSubmissions,
  patchAdminGame,
  refetchAdminSubmission,
  rejectAdminSubmission,
  reorderAdminGames,
  saveAdminSettings,
  testAdminNotification,
  updateAdminPassword,
  uploadCoverBinary,
  type AdminGame,
  type AdminSettings,
  type AdminSubmission,
} from './api';

type AdminTab = 'submissions' | 'games' | 'settings';

const CATEGORY_OPTIONS = [
  { id: 'arcade', label: '休闲闯关' },
  { id: 'sensory', label: '声控与手势' },
  { id: 'visual', label: '奇幻与节日' },
  { id: 'party', label: '多人同乐' },
];

const POSTER_TONES = [
  { id: 'indigo', label: '靛蓝' },
  { id: 'emerald', label: '翠绿' },
  { id: 'purple', label: '紫韵' },
  { id: 'amber', label: '琥珀' },
  { id: 'teal', label: '青碧' },
  { id: 'sapphire', label: '宝蓝' },
  { id: 'crimson', label: '绯红' },
  { id: 'cyan', label: '天青' },
];

interface CoverUploaderProps {
  value: string;
  onChange: (url: string) => void;
  onNotify: (tone: 'ok' | 'err', text: string) => void;
  emptyLabel?: string;
  uploadButtonLabel?: string;
}

function CoverUploader({
  value,
  onChange,
  onNotify,
  emptyLabel = '暂无封面（自动海报兜底）',
  uploadButtonLabel = '上传封面',
}: CoverUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: Blob | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadCoverBinary(file);
      onChange(res.url);
      onNotify('ok', '图片上传成功');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : '图片上传失败');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = extractImageFileFromClipboard(event.clipboardData?.items);
    if (file) {
      event.preventDefault();
      void handleFile(file);
    }
  };

  return (
    <div>
      <div
        className="admin-cover-box"
        tabIndex={0}
        onPaste={handlePaste}
        title="点击聚焦此处后按 Cmd+V / Ctrl+V 粘贴截图，或点下方按钮上传"
      >
        {value ? (
          <img src={value} alt="图片预览" />
        ) : (
          <>
            <span>{emptyLabel}</span>
            <span>点此聚焦后按 Cmd+V 贴图</span>
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          e.target.value = '';
          void handleFile(file);
        }}
      />
      <div className="admin-cover-actions">
        <button
          type="button"
          className="admin-btn admin-btn-sm"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? '上传中...' : uploadButtonLabel}
        </button>
        {value && (
          <button
            type="button"
            className="admin-btn admin-btn-sm"
            onClick={() => onChange('')}
          >
            清空图片
          </button>
        )}
      </div>
    </div>
  );
}

function renderHealthChip(game: AdminGame) {
  if (game.kind !== 'external') return null;
  if (game.healthStatus === 'ok') {
    return (
      <span
        className="admin-chip admin-health-ok"
        title={game.healthCheckedAt ? `上次探测：${new Date(game.healthCheckedAt).toLocaleString()}` : undefined}
      >
        可访问{game.healthHttpCode ? ` (${game.healthHttpCode})` : ''}
      </span>
    );
  }
  if (game.healthStatus === 'broken') {
    return (
      <span
        className="admin-chip admin-health-broken"
        title={game.healthError || '外链无法访问'}
      >
        链接失效{game.healthHttpCode ? ` (${game.healthHttpCode})` : ''}
      </span>
    );
  }
  if (game.healthStatus === 'timeout') {
    return (
      <span
        className="admin-chip admin-health-timeout"
        title="服务器探测超时（注：部署在同一主机的域名如 tank.divis.vip 可能受回环限制显示超时，请结合实际打开情况判断）"
      >
        探测超时
      </span>
    );
  }
  return <span className="admin-chip admin-health-unchecked">未探测</span>;
}

interface SubmissionDraft {
  title: string;
  posterSubtitle: string;
  tagline: string;
  categories: string[];
  launchMode: 'iframe' | 'new-tab';
  badgeLabel: string;
  posterTone: string;
  screenshotUrl: string;
  heroImageUrl: string;
  heroSlot: number;
}

function buildSubmissionDraft(sub: AdminSubmission): SubmissionDraft {
  let host = '新小游戏';
  try {
    host = new URL(sub.normalizedUrl).hostname;
  } catch {}
  return {
    title: sub.fetchedTitle || host,
    posterSubtitle: sub.detectedLaunchMode === 'new-tab' ? '外链畅玩 ↗' : '点击开玩',
    tagline: sub.fetchedDescription || `来自 ${host} 的网页小游戏`,
    categories: ['arcade'],
    launchMode: sub.detectedLaunchMode || 'new-tab',
    badgeLabel: '新游',
    posterTone: 'indigo',
    screenshotUrl: sub.fetchedCoverUrl || '',
    heroImageUrl: '',
    heroSlot: 0,
  };
}

export function AdminApp() {
  const [checkedSession, setCheckedSession] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [bootstrapActive, setBootstrapActive] = useState(false);
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('submissions');
  const [subFilter, setSubFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, SubmissionDraft>>({});
  const [dirtyDraftIds, setDirtyDraftIds] = useState<Record<number, boolean>>({});
  const [busySubId, setBusySubId] = useState<number | null>(null);

  const [games, setGames] = useState<AdminGame[]>([]);
  const [gamesFilter, setGamesFilter] = useState<'all' | 'unhealthy'>('all');
  const [checkingAllHealth, setCheckingAllHealth] = useState(false);
  const [checkingGameId, setCheckingGameId] = useState<string | null>(null);
  const [editingGame, setEditingGame] = useState<AdminGame | null>(null);
  const [editingHeroHint, setEditingHeroHint] = useState<string | null>(null);
  const [addingGame, setAddingGame] = useState(false);
  const [newGameForm, setNewGameForm] = useState({
    title: '',
    externalUrl: '',
    posterSubtitle: '外链畅玩 ↗',
    tagline: '',
    categories: ['arcade'],
    launchMode: 'new-tab' as 'iframe' | 'new-tab',
    badgeLabel: '新游',
    posterTone: 'indigo',
    screenshotUrl: '',
    heroImageUrl: '',
    heroSlot: 0,
  });

  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [changingPw, setChangingPw] = useState(false);

  const [toast, setToast] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((tone: 'ok' | 'err', text: string) => {
    setToast({ tone, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const loadSubmissions = useCallback(
    async (status = subFilter) => {
      try {
        const res = await fetchAdminSubmissions(status);
        setSubmissions(res.submissions);
        setPendingCount(res.pendingCount);
        setDrafts((prev) => {
          const next = { ...prev };
          for (const sub of res.submissions) {
            if (!next[sub.id] || !dirtyDraftIds[sub.id]) {
              next[sub.id] = buildSubmissionDraft(sub);
            }
          }
          return next;
        });
      } catch (err) {
        notify('err', err instanceof Error ? err.message : '读取投稿列表失败');
      }
    },
    [dirtyDraftIds, notify, subFilter],
  );

  const loadGames = useCallback(async () => {
    try {
      const res = await fetchAdminGames();
      setGames(res.games);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '读取游戏列表失败');
    }
  }, [notify]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetchAdminSettings();
      setSettings(res);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '读取系统设置失败');
    }
  }, [notify]);

  useEffect(() => {
    fetchAdminSession()
      .then((res) => {
        setAuthenticated(res.authenticated);
        setBootstrapActive(res.bootstrapActive);
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setCheckedSession(true));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void loadSubmissions(subFilter);
    void loadGames();
    void loadSettings();
  }, [authenticated, loadGames, loadSettings, loadSubmissions, subFilter]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginPassword.trim()) return;
    setLoggingIn(true);
    try {
      const res = await adminLogin(loginPassword);
      setAuthenticated(true);
      setBootstrapActive(res.bootstrapActive);
      setLoginPassword('');
      notify('ok', '登录成功');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await adminLogout();
    } finally {
      setAuthenticated(false);
    }
  };

  const updateDraft = (id: number, patch: Partial<SubmissionDraft>) => {
    setDirtyDraftIds((prev) => ({ ...prev, [id]: true }));
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || ({} as SubmissionDraft)), ...patch },
    }));
  };

  const toggleCategory = (list: string[], cat: string) => {
    const has = list.includes(cat);
    const next = has ? list.filter((c) => c !== cat) : [...list, cat];
    return next.length > 0 ? next : [cat];
  };

  const handleRefetch = async (id: number) => {
    setBusySubId(id);
    try {
      const res = await refetchAdminSubmission(id);
      setDirtyDraftIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setDrafts((prev) => ({ ...prev, [id]: buildSubmissionDraft(res.submission) }));
      await loadSubmissions(subFilter);
      notify('ok', '已完成重新抓取');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '重新抓取失败');
    } finally {
      setBusySubId(null);
    }
  };

  const handleApprove = async (sub: AdminSubmission) => {
    const draft = drafts[sub.id] || buildSubmissionDraft(sub);
    if ((draft.heroSlot === 1 || draft.heroSlot === 2) && !draft.heroImageUrl.trim()) {
      notify('err', '设置主推位前必须先上传主推图片');
      return;
    }
    setBusySubId(sub.id);
    try {
      await approveAdminSubmission(sub.id, {
        title: draft.title,
        posterTitle: draft.title,
        posterSubtitle: draft.posterSubtitle,
        tagline: draft.tagline,
        description: draft.tagline,
        summary: draft.tagline,
        categories: draft.categories,
        launchMode: draft.launchMode,
        badgeLabel: draft.badgeLabel,
        posterTone: draft.posterTone,
        screenshotUrl: draft.screenshotUrl,
        heroImageUrl: draft.heroImageUrl,
        heroSlot: draft.heroSlot,
      });
      notify('ok', `《${draft.title}》已审核通过并上架`);
      await Promise.all([loadSubmissions(subFilter), loadGames()]);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '上架失败');
    } finally {
      setBusySubId(null);
    }
  };

  const handleReject = async (id: number) => {
    setBusySubId(id);
    try {
      await rejectAdminSubmission(id);
      notify('ok', '已驳回该投稿');
      await loadSubmissions(subFilter);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusySubId(null);
    }
  };

  const handleMoveGame = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= games.length) return;
    const next = [...games];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setGames(next);
    try {
      const res = await reorderAdminGames(next.map((g) => g.id));
      setGames(res.games);
      notify('ok', '排序已保存');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存排序失败');
      void loadGames();
    }
  };

  const handleQuickPatchGame = async (game: AdminGame, patch: Record<string, unknown>, msg: string) => {
    try {
      const res = await patchAdminGame(game.id, patch);
      setEditingGame((cur) => (cur && cur.id === game.id ? res.game : cur));
      await loadGames();
      notify('ok', msg);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '更新失败');
    }
  };

  const handleToggleHeroQuick = (game: AdminGame, targetSlot: 1 | 2) => {
    if (game.heroSlot === targetSlot) {
      void handleQuickPatchGame(
        game,
        { heroSlot: 0 },
        targetSlot === 1 ? '已取消左主推' : '已取消右主推',
      );
      return;
    }
    if (!game.heroImageUrl.trim()) {
      setEditingGame({ ...game, heroSlot: targetSlot });
      setEditingHeroHint(
        `要将《${game.title}》设为${targetSlot === 1 ? '左蓝主推' : '右橙主推'}，请先上传「主推图片」（必填）再点保存修改。`,
      );
      notify('err', '请先上传主推图片（必填）后再设置主推');
      return;
    }
    void handleQuickPatchGame(
      game,
      { heroSlot: targetSlot },
      targetSlot === 1 ? `已设《${game.title}》为左蓝主推` : `已设《${game.title}》为右橙主推`,
    );
  };

  const handleCheckAllHealth = async () => {
    setCheckingAllHealth(true);
    try {
      const res = await checkAllExternalGamesHealth();
      setGames(res.games);
      notify(
        res.brokenCount > 0 ? 'err' : 'ok',
        `已探测 ${res.checkedCount} 款外链游戏：失效 ${res.brokenCount} 款，超时 ${res.timeoutCount} 款`,
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '批量探测失败');
    } finally {
      setCheckingAllHealth(false);
    }
  };

  const handleCheckOneHealth = async (game: AdminGame) => {
    setCheckingGameId(game.id);
    try {
      const res = await checkSingleExternalGameHealth(game.id);
      setGames((prev) => prev.map((g) => (g.id === game.id ? res.game : g)));
      const label =
        res.game.healthStatus === 'ok'
          ? '可正常访问'
          : res.game.healthStatus === 'timeout'
            ? '探测超时'
            : `链接失效 (${res.game.healthError || '无法访问'})`;
      notify(res.game.healthStatus === 'broken' ? 'err' : 'ok', `《${game.title}》${label}`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '探测失败');
    } finally {
      setCheckingGameId(null);
    }
  };

  const handleDeleteGame = async (game: AdminGame) => {
    if (!window.confirm(`确定删除外链游戏《${game.title}》吗？`)) return;
    try {
      await deleteAdminGame(game.id);
      await loadGames();
      notify('ok', `已删除《${game.title}》`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleSaveEditedGame = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingGame) return;
    if ((editingGame.heroSlot === 1 || editingGame.heroSlot === 2) && !editingGame.heroImageUrl.trim()) {
      notify('err', '设置主推位前必须先上传主推图片');
      return;
    }
    try {
      await patchAdminGame(editingGame.id, {
        title: editingGame.title,
        posterTitle: editingGame.posterTitle,
        posterSubtitle: editingGame.posterSubtitle,
        tagline: editingGame.tagline,
        description: editingGame.description,
        heroSubhead: editingGame.heroSubhead,
        heroDescription: editingGame.heroDescription,
        categories: editingGame.categories,
        badgeLabel: editingGame.badgeLabel,
        posterTone: editingGame.posterTone,
        screenshotUrl: editingGame.screenshotUrl,
        heroImageUrl: editingGame.heroImageUrl,
        heroSlot: editingGame.heroSlot,
        externalUrl: editingGame.kind === 'external' ? editingGame.externalUrl : undefined,
        launchMode: editingGame.kind === 'external' ? editingGame.launchMode : undefined,
      });
      setEditingGame(null);
      setEditingHeroHint(null);
      await loadGames();
      notify('ok', '游戏信息已更新');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleCreateGame = async (e: FormEvent) => {
    e.preventDefault();
    if ((newGameForm.heroSlot === 1 || newGameForm.heroSlot === 2) && !newGameForm.heroImageUrl.trim()) {
      notify('err', '设置主推位前必须先上传主推图片');
      return;
    }
    try {
      await createAdminGame({
        ...newGameForm,
        posterTitle: newGameForm.title,
        description: newGameForm.tagline || newGameForm.title,
        summary: newGameForm.tagline || newGameForm.title,
      });
      setAddingGame(false);
      setNewGameForm({
        title: '',
        externalUrl: '',
        posterSubtitle: '外链畅玩 ↗',
        tagline: '',
        categories: ['arcade'],
        launchMode: 'new-tab',
        badgeLabel: '新游',
        posterTone: 'indigo',
        screenshotUrl: '',
        heroImageUrl: '',
        heroSlot: 0,
      });
      await loadGames();
      notify('ok', '新游戏已添加并上架');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '添加失败');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await saveAdminSettings(settings);
      setSettings(updated);
      notify('ok', '系统设置已保存');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestNotify = async (channel?: 'smtp' | 'webhook') => {
    setTestingEmail(true);
    try {
      if (settings) {
        const saved = await saveAdminSettings(settings);
        setSettings(saved);
      }
      const res = await testAdminNotification(channel);
      notify('ok', `已自动保存并发送测试通知成功（通道：${res.channel || 'auto'}）`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '测试发送失败');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      const res = await updateAdminPassword(pwForm.currentPassword, pwForm.newPassword);
      setBootstrapActive(res.bootstrapActive);
      setPwForm({ currentPassword: '', newPassword: '' });
      notify('ok', '管理员口令已更新，初始口令文件已清理');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '修改口令失败');
    } finally {
      setChangingPw(false);
    }
  };

  if (!checkedSession) {
    return (
      <div className="admin-login-shell">
        <div className="admin-login-card">正在检查登录状态...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="admin-login-shell">
        <form className="admin-login-card" onSubmit={(e) => void handleLogin(e)}>
          <h1>小游戏游乐场 · 管理后台</h1>
          <p className="admin-login-sub">
            请输入管理员口令。首次启动的随机初始口令位于服务器 SFTP 的{' '}
            <code>/data/admin-bootstrap.txt</code>。
          </p>
          <div className="admin-field">
            <label htmlFor="admin-password-input">管理员口令</label>
            <input
              id="admin-password-input"
              type="password"
              className="admin-input"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="输入管理员口令"
              autoFocus
            />
          </div>
          <button
            type="submit"
            className="admin-btn admin-btn-primary"
            style={{ width: '100%' }}
            disabled={loggingIn}
          >
            {loggingIn ? '登录中...' : '登录后台'}
          </button>
          <p className="admin-muted" style={{ marginTop: 14, textAlign: 'center' }}>
            <a href="./">← 返回游戏大厅首页</a>
          </p>
        </form>
        {toast && (
          <div className={`admin-toast admin-toast-${toast.tone}`}>{toast.text}</div>
        )}
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-topbar">
        <div className="admin-brand">
          <h1>小游戏游乐场 · 管理后台</h1>
          <span className="admin-brand-pill">game.divis.vip</span>
        </div>
        <div className="admin-topbar-actions">
          <a href="./" className="admin-btn">
            查看前台大厅 ↗
          </a>
          <button type="button" className="admin-btn" onClick={() => void handleLogout()}>
            退出登录
          </button>
        </div>
      </header>

      {bootstrapActive && (
        <div className="admin-alert admin-alert-warn">
          <span>
            当前仍在使用首次启动生成的初始口令（<code>/data/admin-bootstrap.txt</code>），建议尽快前往「系统设置」修改为你的专属口令。
          </span>
          <button
            type="button"
            className="admin-btn admin-btn-sm admin-btn-orange"
            onClick={() => setTab('settings')}
          >
            立即修改
          </button>
        </div>
      )}

      <nav className="admin-tabs">
        <button
          type="button"
          className={`admin-tab ${tab === 'submissions' ? 'is-active' : ''}`}
          onClick={() => setTab('submissions')}
        >
          <span>待审核投稿</span>
          {pendingCount > 0 && <span className="admin-badge">{pendingCount}</span>}
        </button>
        <button
          type="button"
          className={`admin-tab ${tab === 'games' ? 'is-active' : ''}`}
          onClick={() => setTab('games')}
        >
          <span>游戏库管理（{games.length}）</span>
        </button>
        <button
          type="button"
          className={`admin-tab ${tab === 'settings' ? 'is-active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <span>系统设置</span>
        </button>
      </nav>

      {/* TAB 1: SUBMISSIONS */}
      {tab === 'submissions' && (
        <section>
          <div className="admin-card-head">
            <div className="admin-chips">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`admin-btn admin-btn-sm ${subFilter === st ? 'admin-btn-primary' : ''}`}
                  onClick={() => setSubFilter(st)}
                >
                  {st === 'pending'
                    ? '待审核'
                    : st === 'approved'
                      ? '已通过'
                      : st === 'rejected'
                        ? '已驳回'
                        : '全部'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="admin-btn admin-btn-sm"
              onClick={() => void loadSubmissions(subFilter)}
            >
              刷新列表
            </button>
          </div>

          {submissions.length === 0 ? (
            <div className="admin-card">
              <p className="admin-muted" style={{ margin: 0 }}>
                当前筛选下暂无投稿记录。
              </p>
            </div>
          ) : (
            submissions.map((sub) => {
              const draft = drafts[sub.id] || buildSubmissionDraft(sub);
              const isBusy = busySubId === sub.id;
              return (
                <article key={sub.id} className="admin-card">
                  <div className="admin-card-head">
                    <div className="admin-chips">
                      <strong>#{sub.id}</strong>
                      <a href={sub.normalizedUrl} target="_blank" rel="noopener noreferrer">
                        {sub.normalizedUrl} ↗
                      </a>
                      <span
                        className={`admin-chip ${
                          sub.fetchStatus === 'ok'
                            ? 'admin-chip-ok'
                            : sub.fetchStatus === 'pending' || sub.fetchStatus === 'fetching'
                              ? 'admin-chip-warn'
                              : 'admin-chip-err'
                        }`}
                      >
                        抓取：{sub.fetchStatus}
                      </span>
                      <span
                        className={`admin-chip ${
                          sub.emailStatus === 'sent'
                            ? 'admin-chip-ok'
                            : sub.emailStatus === 'failed'
                              ? 'admin-chip-err'
                              : ''
                        }`}
                      >
                        提醒：{sub.emailStatus}
                      </span>
                    </div>
                    <span className="admin-muted">{new Date(sub.createdAt).toLocaleString()}</span>
                  </div>

                  {(sub.fetchError || sub.emailError) && (
                    <p className="admin-muted" style={{ marginTop: 0 }}>
                      {sub.fetchError ? `抓取备注：${sub.fetchError} ` : ''}
                      {sub.emailError ? `提醒备注：${sub.emailError}` : ''}
                    </p>
                  )}

                  {sub.status === 'pending' ? (
                    <div className="admin-sub-layout">
                      <CoverUploader
                        value={draft.screenshotUrl}
                        onChange={(url) => updateDraft(sub.id, { screenshotUrl: url })}
                        onNotify={notify}
                      />
                      <div>
                        <div className="admin-grid-2">
                          <div className="admin-field">
                            <label>游戏标题</label>
                            <input
                              className="admin-input"
                              value={draft.title}
                              onChange={(e) => updateDraft(sub.id, { title: e.target.value })}
                            />
                          </div>
                          <div className="admin-field">
                            <label>卡片副标题</label>
                            <input
                              className="admin-input"
                              value={draft.posterSubtitle}
                              onChange={(e) =>
                                updateDraft(sub.id, { posterSubtitle: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <div className="admin-field">
                          <label>一句话简介</label>
                          <input
                            className="admin-input"
                            value={draft.tagline}
                            onChange={(e) => updateDraft(sub.id, { tagline: e.target.value })}
                          />
                        </div>

                        <div className="admin-grid-3">
                          <div className="admin-field">
                            <label>打开方式</label>
                            <select
                              className="admin-select"
                              value={draft.launchMode}
                              onChange={(e) =>
                                updateDraft(sub.id, {
                                  launchMode: e.target.value as 'iframe' | 'new-tab',
                                })
                              }
                            >
                              <option value="iframe">站内 iframe 打开</option>
                              <option value="new-tab">新窗口打开</option>
                            </select>
                          </div>
                          <div className="admin-field">
                            <label>角标与海报色调</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                className="admin-input"
                                style={{ width: '48%' }}
                                value={draft.badgeLabel}
                                onChange={(e) =>
                                  updateDraft(sub.id, { badgeLabel: e.target.value })
                                }
                              />
                              <select
                                className="admin-select"
                                style={{ width: '52%' }}
                                value={draft.posterTone}
                                onChange={(e) =>
                                  updateDraft(sub.id, { posterTone: e.target.value })
                                }
                              >
                                {POSTER_TONES.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="admin-field">
                            <label>顶部主推位</label>
                            <select
                              className="admin-select"
                              value={draft.heroSlot}
                              onChange={(e) =>
                                updateDraft(sub.id, { heroSlot: Number(e.target.value) })
                              }
                            >
                              <option value={0}>常规列表</option>
                              <option value={1}>左蓝主推位（需上传主推图）</option>
                              <option value={2}>右橙主推位（需上传主推图）</option>
                            </select>
                          </div>
                        </div>

                        {(draft.heroSlot === 1 || draft.heroSlot === 2) && (
                          <div
                            className={`admin-hero-upload-panel ${draft.heroImageUrl ? 'is-filled' : ''}`}
                          >
                            <div className="admin-hero-upload-grid">
                              <CoverUploader
                                value={draft.heroImageUrl}
                                onChange={(url) => updateDraft(sub.id, { heroImageUrl: url })}
                                onNotify={notify}
                                emptyLabel="主推图片未上传（必填）"
                                uploadButtonLabel="上传主推图片"
                              />
                              <div>
                                <strong>
                                  主推图片<span className="admin-required-mark">*</span>
                                </strong>
                                <p className="admin-muted" style={{ margin: '6px 0 0' }}>
                                  已选择将此游戏设为顶部{draft.heroSlot === 1 ? '左蓝' : '右橙'}主推位，必须上传专用主推图片（建议 16:9 / 4:3 横图，支持点击上传或聚焦左侧虚线框按 Cmd+V 粘贴）。
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="admin-field">
                          <label>所属分类</label>
                          <div className="admin-cat-checks">
                            {CATEGORY_OPTIONS.map((c) => (
                              <label key={c.id} className="admin-cat-check">
                                <input
                                  type="checkbox"
                                  checked={draft.categories.includes(c.id)}
                                  onChange={() =>
                                    updateDraft(sub.id, {
                                      categories: toggleCategory(draft.categories, c.id),
                                    })
                                  }
                                />
                                {c.label}
                              </label>
                            ))}
                          </div>
                        </div>

                        <div className="admin-chips">
                          <button
                            type="button"
                            className="admin-btn admin-btn-primary"
                            disabled={isBusy}
                            onClick={() => void handleApprove(sub)}
                          >
                            一键通过并上架
                          </button>
                          <button
                            type="button"
                            className="admin-btn"
                            disabled={isBusy}
                            onClick={() => void handleRefetch(sub.id)}
                          >
                            重新抓取元信息
                          </button>
                          <button
                            type="button"
                            className="admin-btn admin-btn-danger"
                            disabled={isBusy}
                            onClick={() => void handleReject(sub.id)}
                          >
                            驳回
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="admin-muted" style={{ margin: 0 }}>
                      状态：{sub.status === 'approved' ? `已通过（游戏 ID：${sub.approvedGameId}）` : '已驳回'}
                    </p>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* TAB 2: GAMES */}
      {tab === 'games' && (() => {
        const brokenCount = games.filter((g) => g.kind === 'external' && g.healthStatus === 'broken').length;
        const timeoutCount = games.filter((g) => g.kind === 'external' && g.healthStatus === 'timeout').length;
        const unhealthyCount = brokenCount + timeoutCount;
        const visibleGames =
          gamesFilter === 'unhealthy'
            ? games.filter(
                (g) => g.kind === 'external' && (g.healthStatus === 'broken' || g.healthStatus === 'timeout'),
              )
            : games;

        return (
        <section>
          <div className="admin-card-head">
            <div className="admin-chips">
              <h2 className="admin-card-title">全部游戏（按前台展示顺序排列）</h2>
              <button
                type="button"
                className={`admin-btn admin-btn-sm ${gamesFilter === 'all' ? 'admin-btn-primary' : ''}`}
                onClick={() => setGamesFilter('all')}
              >
                全部 ({games.length})
              </button>
              <button
                type="button"
                className={`admin-btn admin-btn-sm ${gamesFilter === 'unhealthy' ? 'admin-btn-danger' : ''}`}
                onClick={() => setGamesFilter('unhealthy')}
              >
                异常链接 ({unhealthyCount})
              </button>
            </div>
            <div className="admin-chips">
              <button
                type="button"
                className="admin-btn"
                disabled={checkingAllHealth}
                onClick={() => void handleCheckAllHealth()}
              >
                {checkingAllHealth ? '正在探测外链...' : '检测全部外链可访问性'}
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-primary"
                onClick={() => setAddingGame((v) => !v)}
              >
                {addingGame ? '取消新增' : '+ 手动新增外链游戏'}
              </button>
            </div>
          </div>

          {brokenCount > 0 && (
            <div className="admin-alert admin-alert-warn">
              <span>
                检测到 <strong>{brokenCount}</strong> 款外链游戏打不开（链接失效）
                {timeoutCount > 0 ? `，另有 ${timeoutCount} 款探测超时` : ''}，建议及时核对或一键下架。
              </span>
              <button
                type="button"
                className="admin-btn admin-btn-sm admin-btn-danger"
                onClick={() => setGamesFilter('unhealthy')}
              >
                只看异常游戏
              </button>
            </div>
          )}

          {addingGame && (
            <form className="admin-card" onSubmit={(e) => void handleCreateGame(e)}>
              <h3 className="admin-card-title" style={{ marginBottom: 12 }}>
                手动新增外链游戏
              </h3>
              <div className="admin-sub-layout">
                <CoverUploader
                  value={newGameForm.screenshotUrl}
                  onChange={(url) => setNewGameForm((f) => ({ ...f, screenshotUrl: url }))}
                  onNotify={notify}
                />
                <div>
                  <div className="admin-grid-2">
                    <div className="admin-field">
                      <label>游戏名称 *</label>
                      <input
                        className="admin-input"
                        required
                        value={newGameForm.title}
                        onChange={(e) => setNewGameForm((f) => ({ ...f, title: e.target.value }))}
                      />
                    </div>
                    <div className="admin-field">
                      <label>游戏网址 *</label>
                      <input
                        className="admin-input"
                        required
                        placeholder="https://..."
                        value={newGameForm.externalUrl}
                        onChange={(e) =>
                          setNewGameForm((f) => ({ ...f, externalUrl: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="admin-grid-3">
                    <div className="admin-field">
                      <label>副标题</label>
                      <input
                        className="admin-input"
                        value={newGameForm.posterSubtitle}
                        onChange={(e) =>
                          setNewGameForm((f) => ({ ...f, posterSubtitle: e.target.value }))
                        }
                      />
                    </div>
                    <div className="admin-field">
                      <label>打开方式</label>
                      <select
                        className="admin-select"
                        value={newGameForm.launchMode}
                        onChange={(e) =>
                          setNewGameForm((f) => ({
                            ...f,
                            launchMode: e.target.value as 'iframe' | 'new-tab',
                          }))
                        }
                      >
                        <option value="new-tab">新窗口打开</option>
                        <option value="iframe">站内 iframe</option>
                      </select>
                    </div>
                    <div className="admin-field">
                      <label>顶部主推位</label>
                      <select
                        className="admin-select"
                        value={newGameForm.heroSlot}
                        onChange={(e) =>
                          setNewGameForm((f) => ({ ...f, heroSlot: Number(e.target.value) }))
                        }
                      >
                        <option value={0}>常规列表</option>
                        <option value={1}>左蓝主推（必填主推图）</option>
                        <option value={2}>右橙主推（必填主推图）</option>
                      </select>
                    </div>
                  </div>
                  {(newGameForm.heroSlot === 1 || newGameForm.heroSlot === 2) && (
                    <div
                      className={`admin-hero-upload-panel ${newGameForm.heroImageUrl ? 'is-filled' : ''}`}
                    >
                      <div className="admin-hero-upload-grid">
                        <CoverUploader
                          value={newGameForm.heroImageUrl}
                          onChange={(url) => setNewGameForm((f) => ({ ...f, heroImageUrl: url }))}
                          onNotify={notify}
                          emptyLabel="主推图片未上传（必填）"
                          uploadButtonLabel="上传主推图片"
                        />
                        <div>
                          <strong>
                            主推图片<span className="admin-required-mark">*</span>
                          </strong>
                          <p className="admin-muted" style={{ margin: '6px 0 0' }}>
                            设置主推位时必须上传主推图片，否则无法保存为主推。
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="admin-field">
                    <label>一句话简介</label>
                    <input
                      className="admin-input"
                      value={newGameForm.tagline}
                      onChange={(e) => setNewGameForm((f) => ({ ...f, tagline: e.target.value }))}
                    />
                  </div>
                  <button type="submit" className="admin-btn admin-btn-primary">
                    保存并上架
                  </button>
                </div>
              </div>
            </form>
          )}

          {editingGame && (
            <form className="admin-card" onSubmit={(e) => void handleSaveEditedGame(e)}>
              <div className="admin-card-head">
                <h3 className="admin-card-title">编辑游戏：{editingGame.title}</h3>
                <button
                  type="button"
                  className="admin-btn admin-btn-sm"
                  onClick={() => {
                    setEditingGame(null);
                    setEditingHeroHint(null);
                  }}
                >
                  关闭
                </button>
              </div>
              {editingHeroHint && (
                <div className="admin-alert admin-alert-warn" style={{ marginBottom: 12 }}>
                  <span>{editingHeroHint}</span>
                </div>
              )}
              <div className="admin-sub-layout">
                <CoverUploader
                  value={editingGame.screenshotUrl}
                  onChange={(url) =>
                    setEditingGame((g) => (g ? { ...g, screenshotUrl: url } : null))
                  }
                  onNotify={notify}
                />
                <div>
                  <div className="admin-grid-2">
                    <div className="admin-field">
                      <label>游戏名称</label>
                      <input
                        className="admin-input"
                        value={editingGame.title}
                        onChange={(e) =>
                          setEditingGame((g) => (g ? { ...g, title: e.target.value } : null))
                        }
                      />
                    </div>
                    <div className="admin-field">
                      <label>海报短标题</label>
                      <input
                        className="admin-input"
                        value={editingGame.posterTitle}
                        onChange={(e) =>
                          setEditingGame((g) => (g ? { ...g, posterTitle: e.target.value } : null))
                        }
                      />
                    </div>
                  </div>
                  <div className="admin-grid-3">
                    <div className="admin-field">
                      <label>海报副标题</label>
                      <input
                        className="admin-input"
                        value={editingGame.posterSubtitle}
                        onChange={(e) =>
                          setEditingGame((g) =>
                            g ? { ...g, posterSubtitle: e.target.value } : null,
                          )
                        }
                      />
                    </div>
                    <div className="admin-field">
                      <label>角标 &amp; 色调</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          className="admin-input"
                          style={{ width: '48%' }}
                          value={editingGame.badgeLabel}
                          onChange={(e) =>
                            setEditingGame((g) =>
                              g ? { ...g, badgeLabel: e.target.value } : null,
                            )
                          }
                        />
                        <select
                          className="admin-select"
                          style={{ width: '52%' }}
                          value={editingGame.posterTone}
                          onChange={(e) =>
                            setEditingGame((g) =>
                              g ? { ...g, posterTone: e.target.value } : null,
                            )
                          }
                        >
                          {POSTER_TONES.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="admin-field">
                      <label>顶部主推位</label>
                      <select
                        className="admin-select"
                        value={editingGame.heroSlot}
                        onChange={(e) =>
                          setEditingGame((g) =>
                            g ? { ...g, heroSlot: Number(e.target.value) } : null,
                          )
                        }
                      >
                        <option value={0}>常规列表</option>
                        <option value={1}>左蓝主推（必填主推图）</option>
                        <option value={2}>右橙主推（必填主推图）</option>
                      </select>
                    </div>
                  </div>
                  <div
                    className={`admin-hero-upload-panel ${editingGame.heroImageUrl ? 'is-filled' : ''}`}
                  >
                    <div className="admin-hero-upload-grid">
                      <CoverUploader
                        value={editingGame.heroImageUrl}
                        onChange={(url) =>
                          setEditingGame((g) => (g ? { ...g, heroImageUrl: url } : null))
                        }
                        onNotify={notify}
                        emptyLabel={
                          editingGame.heroSlot > 0
                            ? '主推图片未上传（必填）'
                            : '未上传主推图（设为主推时必填）'
                        }
                        uploadButtonLabel="上传主推图片"
                      />
                      <div>
                        <strong>
                          主推图片
                          {editingGame.heroSlot > 0 && (
                            <span className="admin-required-mark">* 必填</span>
                          )}
                        </strong>
                        <p className="admin-muted" style={{ margin: '6px 0 0' }}>
                          展示在首页顶部双主推横幅卡片中。只要将游戏设为左蓝或右橙主推，必须先上传主推图片（支持点击上传或聚焦左侧虚线框按 Cmd+V 粘贴截图）。
                        </p>
                      </div>
                    </div>
                  </div>
                  {editingGame.kind === 'external' && (
                    <div className="admin-grid-2">
                      <div className="admin-field">
                        <label>外部游戏网址 *</label>
                        <input
                          className="admin-input"
                          required
                          value={editingGame.externalUrl || ''}
                          onChange={(e) =>
                            setEditingGame((g) =>
                              g ? { ...g, externalUrl: e.target.value } : null,
                            )
                          }
                        />
                      </div>
                      <div className="admin-field">
                        <label>打开方式</label>
                        <select
                          className="admin-select"
                          value={editingGame.launchMode || 'new-tab'}
                          onChange={(e) =>
                            setEditingGame((g) =>
                              g
                                ? { ...g, launchMode: e.target.value as 'iframe' | 'new-tab' }
                                : null,
                            )
                          }
                        >
                          <option value="iframe">站内 iframe</option>
                          <option value="new-tab">新窗口打开</option>
                        </select>
                      </div>
                    </div>
                  )}
                  <div className="admin-field">
                    <label>简介文案</label>
                    <input
                      className="admin-input"
                      value={editingGame.tagline}
                      onChange={(e) =>
                        setEditingGame((g) =>
                          g
                            ? { ...g, tagline: e.target.value, description: e.target.value }
                            : null,
                        )
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>分类</label>
                    <div className="admin-cat-checks">
                      {CATEGORY_OPTIONS.map((c) => (
                        <label key={c.id} className="admin-cat-check">
                          <input
                            type="checkbox"
                            checked={editingGame.categories.includes(c.id)}
                            onChange={() =>
                              setEditingGame((g) =>
                                g
                                  ? { ...g, categories: toggleCategory(g.categories, c.id) }
                                  : null,
                              )
                            }
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <button type="submit" className="admin-btn admin-btn-primary">
                    保存修改
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="admin-card">
            {visibleGames.length === 0 ? (
              <p className="admin-muted" style={{ margin: 0 }}>
                当前筛选下没有异常链接游戏。
              </p>
            ) : (
              visibleGames.map((game) => {
                const realIdx = games.findIndex((g) => g.id === game.id);
                return (
                  <div key={game.id} className="admin-game-row">
                    <div className="admin-game-thumb">
                      {game.screenshotUrl ? (
                        <img src={game.screenshotUrl} alt={game.title} />
                      ) : (
                        <span>{game.posterTitle}</span>
                      )}
                    </div>
                    <div>
                      <div className="admin-chips" style={{ marginBottom: 4 }}>
                        <strong>{game.title}</strong>
                        <span className="admin-chip">
                          {game.kind === 'builtin'
                            ? '内置'
                            : game.launchMode === 'iframe'
                              ? '站内'
                              : '外链'}
                        </span>
                        <span
                          className={`admin-chip ${game.status === 'published' ? 'admin-chip-ok' : 'admin-chip-warn'}`}
                        >
                          {game.status === 'published' ? '已上架' : '已隐藏'}
                        </span>
                        {renderHealthChip(game)}
                        {game.heroSlot === 1 && (
                          <span className="admin-chip admin-chip-hero1">左蓝主推</span>
                        )}
                        {game.heroSlot === 2 && (
                          <span className="admin-chip admin-chip-hero2">右橙主推</span>
                        )}
                      </div>
                      <div className="admin-muted">
                        {game.externalUrl || '内置本地声控游戏组件'} · {game.posterSubtitle}
                        {game.healthCheckedAt
                          ? ` · 探测于 ${new Date(game.healthCheckedAt).toLocaleTimeString()}`
                          : ''}
                        {game.healthError && game.healthStatus !== 'ok'
                          ? ` (${game.healthError})`
                          : ''}
                      </div>
                    </div>
                    <div className="admin-chips">
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm"
                        disabled={realIdx <= 0}
                        onClick={() => void handleMoveGame(realIdx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm"
                        disabled={realIdx < 0 || realIdx === games.length - 1}
                        onClick={() => void handleMoveGame(realIdx, 1)}
                      >
                        ↓
                      </button>
                      {game.kind === 'external' && (
                        <button
                          type="button"
                          className="admin-btn admin-btn-sm"
                          disabled={checkingGameId === game.id}
                          onClick={() => void handleCheckOneHealth(game)}
                        >
                          {checkingGameId === game.id ? '探测中...' : '探测'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm"
                        onClick={() => handleToggleHeroQuick(game, 1)}
                      >
                        {game.heroSlot === 1 ? '取消左推' : '设左主推'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm"
                        onClick={() => handleToggleHeroQuick(game, 2)}
                      >
                        {game.heroSlot === 2 ? '取消右推' : '设右主推'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm"
                        onClick={() =>
                          void handleQuickPatchGame(
                            game,
                            { status: game.status === 'published' ? 'hidden' : 'published' },
                            game.status === 'published' ? '已下架隐藏' : '已重新上架',
                          )
                        }
                      >
                        {game.status === 'published' ? '下架' : '上架'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-sm admin-btn-primary"
                        onClick={() => {
                          setEditingHeroHint(null);
                          setEditingGame({ ...game });
                        }}
                      >
                        编辑
                      </button>
                      {game.kind === 'external' && (
                        <button
                          type="button"
                          className="admin-btn admin-btn-sm admin-btn-danger"
                          onClick={() => void handleDeleteGame(game)}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
        );
      })()}

      {/* TAB 3: SETTINGS */}
      {tab === 'settings' && settings && (
        <section>
          <form className="admin-card" onSubmit={(e) => void handleSaveSettings(e)}>
            <div className="admin-card-head">
              <h2 className="admin-card-title">审核通知（QQ 邮箱 SMTP &amp; 备选 HTTPS Webhook）</h2>
              <div className="admin-chips">
                <button
                  type="button"
                  className="admin-btn admin-btn-sm"
                  disabled={testingEmail}
                  onClick={() => void handleTestNotify('smtp')}
                >
                  {testingEmail ? '测试中...' : '发送测试邮件'}
                </button>
                {settings.notifyWebhookUrl && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-sm"
                    disabled={testingEmail}
                    onClick={() => void handleTestNotify('webhook')}
                  >
                    测试 Webhook
                  </button>
                )}
              </div>
            </div>

            <div className="admin-grid-3">
              <div className="admin-field">
                <label>启用新投稿提醒</label>
                <select
                  className="admin-select"
                  value={settings.notifyEnabled ? 'true' : 'false'}
                  onChange={(e) =>
                    setSettings({ ...settings, notifyEnabled: e.target.value === 'true' })
                  }
                >
                  <option value="true">开启</option>
                  <option value="false">关闭</option>
                </select>
              </div>
              <div className="admin-field">
                <label>通知通道模式</label>
                <select
                  className="admin-select"
                  value={settings.notifyMode}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      notifyMode: e.target.value as 'auto' | 'smtp' | 'webhook',
                    })
                  }
                >
                  <option value="auto">自动（优先 QQ SMTP，失败降级 Webhook）</option>
                  <option value="smtp">仅 QQ SMTP</option>
                  <option value="webhook">仅 HTTPS Webhook</option>
                </select>
              </div>
              <div className="admin-field">
                <label>收件人邮箱</label>
                <input
                  className="admin-input"
                  value={settings.notifyTo}
                  onChange={(e) => setSettings({ ...settings, notifyTo: e.target.value })}
                  placeholder="d-dai1984@qq.com"
                />
              </div>
            </div>

            <div className="admin-grid-3">
              <div className="admin-field">
                <label>SMTP 服务器</label>
                <input
                  className="admin-input"
                  value={settings.smtpHost}
                  onChange={(e) => setSettings({ ...settings, smtpHost: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label>SMTP 端口（TLS）</label>
                <input
                  className="admin-input"
                  type="number"
                  value={settings.smtpPort}
                  onChange={(e) =>
                    setSettings({ ...settings, smtpPort: Number(e.target.value) || 465 })
                  }
                />
              </div>
              <div className="admin-field">
                <label>发件 QQ 邮箱账号</label>
                <input
                  className="admin-input"
                  value={settings.smtpUser}
                  onChange={(e) => setSettings({ ...settings, smtpUser: e.target.value })}
                  placeholder="例如 d-dai1984@qq.com"
                />
              </div>
            </div>

            <div className="admin-field">
              <label>
                QQ 邮箱 SMTP 授权码（{settings.smtpPassConfigured ? '已保存，留空不修改' : '未配置'}）
              </label>
              <input
                className="admin-input"
                type="password"
                value={settings.smtpPass}
                onChange={(e) => setSettings({ ...settings, smtpPass: e.target.value })}
                placeholder={settings.smtpPassConfigured ? '已设置（留空保留原授权码）' : '输入 16 位 QQ 邮箱授权码'}
              />
            </div>

            <div className="admin-grid-2">
              <div className="admin-field">
                <label>备选 HTTPS 通知 Webhook URL（可选）</label>
                <input
                  className="admin-input"
                  value={settings.notifyWebhookUrl}
                  onChange={(e) =>
                    setSettings({ ...settings, notifyWebhookUrl: e.target.value })
                  }
                  placeholder="https://..."
                />
              </div>
              <div className="admin-field">
                <label>
                  Webhook Bearer Token（
                  {settings.notifyWebhookTokenConfigured ? '已保存，留空不修改' : '可选'}）
                </label>
                <input
                  className="admin-input"
                  type="password"
                  value={settings.notifyWebhookToken}
                  onChange={(e) =>
                    setSettings({ ...settings, notifyWebhookToken: e.target.value })
                  }
                  placeholder="可选鉴权 Token"
                />
              </div>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid #e4eefc', margin: '18px 0' }} />

            <h2 className="admin-card-title" style={{ marginBottom: 12 }}>
              可选外部封面兜底截图服务（未填则跳过）
            </h2>
            <div className="admin-grid-2">
              <div className="admin-field">
                <label>兜底截图服务 URL（POST JSON）</label>
                <input
                  className="admin-input"
                  value={settings.coverFallbackUrl}
                  onChange={(e) =>
                    setSettings({ ...settings, coverFallbackUrl: e.target.value })
                  }
                  placeholder="https://..."
                />
              </div>
              <div className="admin-field">
                <label>
                  兜底服务 Bearer Token（
                  {settings.coverFallbackTokenConfigured ? '已保存，留空不修改' : '可选'}）
                </label>
                <input
                  className="admin-input"
                  type="password"
                  value={settings.coverFallbackToken}
                  onChange={(e) =>
                    setSettings({ ...settings, coverFallbackToken: e.target.value })
                  }
                  placeholder="可选鉴权 Token"
                />
              </div>
            </div>

            <button type="submit" className="admin-btn admin-btn-primary" disabled={savingSettings}>
              {savingSettings ? '保存中...' : '保存系统设置'}
            </button>
          </form>

          <form className="admin-card" onSubmit={(e) => void handleChangePassword(e)}>
            <h2 className="admin-card-title" style={{ marginBottom: 12 }}>
              修改管理员口令
            </h2>
            <div className="admin-grid-2">
              <div className="admin-field">
                <label>当前口令</label>
                <input
                  className="admin-input"
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                />
              </div>
              <div className="admin-field">
                <label>新口令（至少 8 位）</label>
                <input
                  className="admin-input"
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                />
              </div>
            </div>
            <button type="submit" className="admin-btn admin-btn-orange" disabled={changingPw}>
              {changingPw ? '更新中...' : '更新管理员口令'}
            </button>
          </form>
        </section>
      )}

      {toast && (
        <div className={`admin-toast admin-toast-${toast.tone}`}>{toast.text}</div>
      )}
    </div>
  );
}
