import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  DownloadCloud,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  History,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { DEFAULT_APP_DATA } from '../data/defaultData';
import {
  createGitHubRepo,
  deployToGitHubPages,
  fetchGitHubAuthUrl,
  fetchGitHubPagesStatus,
  fetchGitHubStatus,
  listGitHubCommits,
  listGitHubRepos,
  logoutGitHub,
  pullWorkspaceFromGitHub,
  pushWorkspaceToGitHub,
  restoreGitHubSnapshot,
  StaticHostError,
} from '../services/githubBackend';
import {
  AppData,
  GitHubCommitSummary,
  GitHubPagesStatusResponse,
  GitHubRepoSummary,
  GitHubStatusResponse,
  GitHubTargetConfig,
} from '../types/gear';

const TARGET_STORAGE_KEY = 'agear_github_target_v1';

function detectStaticHostingEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  const proto = window.location.protocol || '';
  const isStandalone = Boolean(
    (window as Window & { __AGEAR_STANDALONE__?: boolean }).__AGEAR_STANDALONE__
  );
  return isStandalone || proto === 'file:' || /\.github\.io$/i.test(host);
}

function getDynamicCallbackUrl(): string {
  if (typeof window === 'undefined' || !window.location?.origin || window.location.origin === 'null') {
    return '/auth/callback';
  }
  return `${window.location.origin}/auth/callback`;
}

function loadSavedTarget(): GitHubTargetConfig {
  try {
    const raw = localStorage.getItem(TARGET_STORAGE_KEY);
    if (!raw) {
      return {
        owner: '',
        repo: '',
        branch: 'main',
        path: 'data/agear-workspace.json',
      };
    }
    const parsed = JSON.parse(raw) as Partial<GitHubTargetConfig>;
    return {
      owner: parsed.owner || '',
      repo: parsed.repo || '',
      branch: parsed.branch || 'main',
      path: parsed.path || 'data/agear-workspace.json',
    };
  } catch {
    return {
      owner: '',
      repo: '',
      branch: 'main',
      path: 'data/agear-workspace.json',
    };
  }
}

interface GitHubSettingsPanelProps {
  data: AppData;
  githubSessionToken: string | null;
  onSetGithubSessionToken: (token: string | null) => void;
  onReplaceWorkspace: (next: AppData) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

export const GitHubSettingsPanel: React.FC<GitHubSettingsPanelProps> = ({
  data,
  githubSessionToken,
  onSetGithubSessionToken,
  onReplaceWorkspace,
  requireUnlock,
}) => {
  const [status, setStatus] = useState<GitHubStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);

  const [target, setTarget] = useState<GitHubTargetConfig>(loadSavedTarget);
  const [commitMessage, setCommitMessage] = useState('');
  const [commits, setCommits] = useState<GitHubCommitSummary[]>([]);
  const [commitsLoading, setCommitsLoading] = useState(false);

  const [newRepoOpen, setNewRepoOpen] = useState(false);
  const [newRepoName, setNewRepoName] = useState('agear-workspace-data');
  const [newRepoDesc, setNewRepoDesc] = useState('A.GEAR 기어 설계 및 가공 데이터 저장소');
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [creatingRepo, setCreatingRepo] = useState(false);

  const [syncBusy, setSyncBusy] = useState<'push' | 'pull' | 'restore' | null>(null);
  const [staticHostMode, setStaticHostMode] = useState<boolean>(() =>
    detectStaticHostingEnvironment()
  );
  const dynamicCallbackUrl = status?.callbackUrl || getDynamicCallbackUrl();

  // GitHub Pages (github.io) Publish State
  const [pagesBranch, setPagesBranch] = useState('gh-pages');
  const [includeWorkspaceInPages, setIncludeWorkspaceInPages] = useState(true);
  const [pagesStatus, setPagesStatus] = useState<GitHubPagesStatusResponse | null>(null);
  const [pagesStatusLoading, setPagesStatusLoading] = useState(false);
  const [pagesDeploying, setPagesDeploying] = useState(false);
  const [creatingPagesRepo, setCreatingPagesRepo] = useState(false);
  const [pagesNotice, setPagesNotice] = useState<{
    type: 'ok' | 'err' | 'info';
    text: string;
    pagesUrl?: string;
    commitUrl?: string;
  } | null>(null);

  const [notice, setNotice] = useState<{
    type: 'ok' | 'err' | 'info';
    text: string;
    linkUrl?: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(target));
    } catch {
      // ignore storage errors
    }
  }, [target]);

  const loadCommits = useCallback(
    async (cfg: GitHubTargetConfig) => {
      if (!cfg.owner || !cfg.repo) {
        setCommits([]);
        return;
      }
      setCommitsLoading(true);
      try {
        const list = await listGitHubCommits(githubSessionToken, cfg);
        setCommits(list);
      } catch {
        setCommits([]);
      } finally {
        setCommitsLoading(false);
      }
    },
    [githubSessionToken]
  );

  const loadReposAndStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const st = await fetchGitHubStatus(githubSessionToken);
      setStatus(st);
      if (st.connected) {
        setReposLoading(true);
        try {
          const list = await listGitHubRepos(githubSessionToken);
          setRepos(list);
          if (!target.owner && !target.repo && list.length > 0) {
            const first = list[0];
            setTarget((prev) => ({
              ...prev,
              owner: first.owner,
              repo: first.name,
              branch: first.defaultBranch || 'main',
            }));
          }
        } catch (err) {
          setNotice({
            type: 'err',
            text: err instanceof Error ? err.message : '저장소 목록을 불러오지 못했습니다.',
          });
        } finally {
          setReposLoading(false);
        }
      } else {
        setRepos([]);
        setCommits([]);
      }
    } catch (err) {
      if (err instanceof StaticHostError) {
        setStaticHostMode(true);
        setNotice(null);
      } else {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'GitHub 백엔드 상태 조회 실패',
        });
      }
    } finally {
      setStatusLoading(false);
    }
  }, [githubSessionToken, target.owner, target.repo]);

  const loadPagesStatus = useCallback(
    async (owner: string, repo: string) => {
      if (!owner || !repo) {
        setPagesStatus(null);
        return;
      }
      setPagesStatusLoading(true);
      try {
        const res = await fetchGitHubPagesStatus(githubSessionToken, owner, repo);
        setPagesStatus(res);
      } catch {
        setPagesStatus(null);
      } finally {
        setPagesStatusLoading(false);
      }
    },
    [githubSessionToken]
  );

  useEffect(() => {
    void loadReposAndStatus();
  }, [loadReposAndStatus]);

  useEffect(() => {
    if (status?.connected && target.owner && target.repo) {
      void loadCommits(target);
      void loadPagesStatus(target.owner, target.repo);
      const isUserSite =
        target.repo.toLowerCase() === `${target.owner.toLowerCase()}.github.io`;
      setPagesBranch(isUserSite ? 'main' : 'gh-pages');
    } else {
      setPagesStatus(null);
    }
  }, [status?.connected, target, loadCommits, loadPagesStatus]);

  const handleConnectOAuth = async () => {
    setNotice(null);
    try {
      const authUrl = await fetchGitHubAuthUrl();
      const popup = window.open(
        authUrl,
        'agear_github_oauth',
        'width=620,height=740,menubar=no,toolbar=no,location=no,status=no'
      );
      if (!popup) {
        setNotice({
          type: 'err',
          text: '브라우저 팝업이 차단되었습니다. 팝업 차단을 해제한 뒤 다시 시도하세요.',
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'GitHub OAuth URL을 가져올 수 없습니다.',
      });
    }
  };

  const handleDisconnect = async () => {
    await logoutGitHub(githubSessionToken);
    onSetGithubSessionToken(null);
    setCommits([]);
    setNotice({ type: 'info', text: 'GitHub OAuth 세션 연결이 해제되었습니다.' });
  };

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setCreatingRepo(true);
    setNotice(null);
    try {
      const created = await createGitHubRepo(githubSessionToken, {
        name: newRepoName.trim(),
        description: newRepoDesc.trim(),
        isPrivate: newRepoPrivate,
      });
      setRepos((prev) => [created, ...prev]);
      setTarget((prev) => ({
        ...prev,
        owner: created.owner,
        repo: created.name,
        branch: created.defaultBranch || 'main',
      }));
      setNewRepoOpen(false);
      setNotice({
        type: 'ok',
        text: `새 저장소 '${created.fullName}'가 생성되었습니다.`,
        linkUrl: created.htmlUrl,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '저장소 생성 실패',
      });
    } finally {
      setCreatingRepo(false);
    }
  };

  const handlePush = async () => {
    if (!target.owner || !target.repo) {
      setNotice({ type: 'err', text: '먼저 대상 GitHub 저장소를 선택하거나 입력하세요.' });
      return;
    }
    setSyncBusy('push');
    setNotice(null);
    try {
      const msg =
        commitMessage.trim() ||
        `chore(agear): sync workspace (${data.gears.length} gears)`;
      const res = await pushWorkspaceToGitHub(githubSessionToken, target, data, msg);
      setCommitMessage('');
      setNotice({
        type: 'ok',
        text: `GitHub에 커밋 완료 (${res.commitSha ? res.commitSha.slice(0, 7) : 'saved'})`,
        linkUrl: res.commitUrl || undefined,
      });
      await loadCommits(target);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'GitHub 커밋 저장 중 오류가 발생했습니다.',
      });
    } finally {
      setSyncBusy(null);
    }
  };

  const normalizeWorkspace = (parsed: Partial<AppData>): AppData => ({
    ...DEFAULT_APP_DATA,
    ...parsed,
    settings: {
      ...DEFAULT_APP_DATA.settings,
      ...data.settings,
      ...(parsed.settings || {}),
    },
  });

  const handlePull = () => {
    if (!target.owner || !target.repo) {
      setNotice({ type: 'err', text: '먼저 대상 GitHub 저장소를 선택하거나 입력하세요.' });
      return;
    }
    requireUnlock(async () => {
      setSyncBusy('pull');
      setNotice(null);
      try {
        const res = await pullWorkspaceFromGitHub(githubSessionToken, target);
        if (!res.exists || !res.workspace) {
          setNotice({
            type: 'info',
            text: `저장소 경로(${target.path})에 아직 저장된 워크스페이스 파일이 없습니다.`,
          });
          return;
        }
        if (!Array.isArray(res.workspace.gears) || !res.workspace.settings) {
          setNotice({ type: 'err', text: 'GitHub 파일 형식이 유효한 A.GEAR 데이터가 아닙니다.' });
          return;
        }
        onReplaceWorkspace(normalizeWorkspace(res.workspace));
        setNotice({
          type: 'ok',
          text: `GitHub(${target.owner}/${target.repo})에서 워크스페이스를 불러왔습니다.`,
        });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'GitHub 불러오기 실패',
        });
      } finally {
        setSyncBusy(null);
      }
    }, 'GitHub 데이터로 현재 작업 공간을 덮어쓰려면 비밀번호를 입력하세요.');
  };

  const handleRestoreCommit = (commit: GitHubCommitSummary) => {
    requireUnlock(async () => {
      setSyncBusy('restore');
      setNotice(null);
      try {
        const res = await restoreGitHubSnapshot(githubSessionToken, target, commit.sha);
        if (!res.workspace || !Array.isArray(res.workspace.gears) || !res.workspace.settings) {
          setNotice({ type: 'err', text: '해당 커밋 스냅샷 데이터가 유효하지 않습니다.' });
          return;
        }
        onReplaceWorkspace(normalizeWorkspace(res.workspace));
        setNotice({
          type: 'ok',
          text: `커밋 ${commit.shortSha} 시점의 워크스페이스를 복원했습니다.`,
          linkUrl: commit.htmlUrl,
        });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : '스냅샷 복원 실패',
        });
      } finally {
        setSyncBusy(null);
      }
    }, `커밋(${commit.shortSha}) 버전으로 복원하려면 비밀번호를 입력하세요.`);
  };

  const handleCreateUserPagesRepo = async () => {
    const login = status?.user?.login;
    if (!login) return;
    const repoName = `${login}.github.io`;
    setCreatingPagesRepo(true);
    setPagesNotice(null);
    try {
      const created = await createGitHubRepo(githubSessionToken, {
        name: repoName,
        description: 'A.GEAR 기어 가공 종합 엔지니어링 웹페이지 (GitHub Pages)',
        isPrivate: false,
      });
      setRepos((prev) => [created, ...prev]);
      setTarget((prev) => ({
        ...prev,
        owner: created.owner,
        repo: created.name,
        branch: created.defaultBranch || 'main',
      }));
      setPagesBranch(created.defaultBranch || 'main');
      setPagesNotice({
        type: 'ok',
        text: `공개 저장소 '${created.fullName}'가 생성되었습니다. 이제 아래 버튼으로 github.io에 바로 포스팅할 수 있습니다.`,
      });
    } catch (err) {
      setPagesNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'github.io 저장소 생성 실패',
      });
    } finally {
      setCreatingPagesRepo(false);
    }
  };

  const handleDeployPages = async () => {
    if (!target.owner || !target.repo) {
      setPagesNotice({ type: 'err', text: '먼저 배포할 대상 GitHub 저장소를 선택하거나 생성하세요.' });
      return;
    }
    setPagesDeploying(true);
    setPagesNotice({
      type: 'info',
      text: '정적 웹페이지 빌드(Vite) 및 GitHub Pages 파일 업로드를 진행하고 있습니다... (약 15~30초 소요)',
    });
    try {
      const res = await deployToGitHubPages(githubSessionToken, {
        owner: target.owner,
        repo: target.repo,
        branch: pagesBranch.trim() || 'gh-pages',
        includeCurrentWorkspace: includeWorkspaceInPages,
        workspace: includeWorkspaceInPages ? data : undefined,
      });
      setPagesNotice({
        type: res.pagesNotice ? 'info' : 'ok',
        text:
          res.pagesNotice ||
          `GitHub Pages 배포 완료 (${res.filesCount}개 파일 · ${res.branch} 브랜치). GitHub 반영까지 약 1~2분 소요될 수 있습니다.`,
        pagesUrl: res.pagesUrl,
        commitUrl: res.commitUrl || undefined,
      });
      await loadPagesStatus(target.owner, target.repo);
    } catch (err) {
      setPagesNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'GitHub Pages 배포 중 오류가 발생했습니다.',
      });
    } finally {
      setPagesDeploying(false);
    }
  };

  const copyText = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedUrl(val);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const selectedRepoKey =
    target.owner && target.repo ? `${target.owner}/${target.repo}` : '';
  const selectedRepoObj = repos.find((r) => r.fullName === selectedRepoKey) || null;
  const userLogin = status?.user?.login || '';
  const hasUserPagesRepo = Boolean(
    userLogin &&
      repos.some(
        (r) =>
          r.owner.toLowerCase() === userLogin.toLowerCase() &&
          r.name.toLowerCase() === `${userLogin.toLowerCase()}.github.io`
      )
  );
  const computedPagesUrl =
    pagesStatus?.url ||
    (target.owner && target.repo
      ? target.repo.toLowerCase() === `${target.owner.toLowerCase()}.github.io`
        ? `https://${target.owner.toLowerCase()}.github.io/`
        : `https://${target.owner.toLowerCase()}.github.io/${target.repo}/`
      : '');
  const isSelectedPrivate = pagesStatus?.isPrivateRepo ?? selectedRepoObj?.isPrivate ?? false;

  return (
    <div className="space-y-5">
      {/* 1. Connection & OAuth Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {status?.user?.avatar_url ? (
              <img
                src={status.user.avatar_url}
                alt={status.user.login}
                className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <FolderGit2 className="w-5 h-5 text-slate-600 dark:text-slate-300" />
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  GitHub 백엔드 저장소 연동
                </h3>
                {staticHostMode ? (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                    정적 호스팅 · 서버 연동 미지원
                  </span>
                ) : (
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      status?.connected
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {status?.connected
                      ? status.mode === 'oauth'
                        ? 'OAuth 연결됨'
                        : '서버 토큰 활성'
                      : '미연결'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {status?.connected && status.user
                  ? `@${status.user.login}${status.user.name ? ` (${status.user.name})` : ''} 계정으로 GitHub 저장소에 JSON 데이터를 버전 관리합니다.`
                  : 'GitHub OAuth 로그인 또는 서버 환경변수(GITHUB_TOKEN)를 통해 기어 설계 데이터를 저장소에 커밋·백업합니다.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadReposAndStatus()}
              disabled={statusLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>

            {status?.mode === 'oauth' ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>연결 해제</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectOAuth}
                disabled={status !== null && !status.oauthConfigured}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FolderGit2 className="w-3.5 h-3.5" />
                <span>GitHub OAuth 연결</span>
              </button>
            )}
          </div>
        </div>

        {staticHostMode && (
          <div className="p-3.5 rounded-lg border text-xs bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-1.5">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>정적 호스팅(GitHub Pages)에서는 서버 연동이 지원되지 않습니다.</span>
            </div>
            <p className="text-xs leading-relaxed opacity-90">
              GitHub OAuth·저장소 커밋 API는 백엔드 서버가 실행 중인 환경에서만 동작합니다. 데이터 저장과 동기화는 <strong>설정 &gt; 계정 · 동기화(Firebase)</strong> 또는 <strong>출력 · 공유 &gt; 단일 파일 · 백업(.json/.html)</strong>을 이용해 주세요.
            </p>
          </div>
        )}

        {/* OAuth Callback URL & Environment Guide (Derived dynamically from current origin) */}
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              GitHub OAuth App 등록용 Callback URL 및 서버 환경 변수
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {status?.oauthConfigured
                ? 'GITHUB_CLIENT_ID / SECRET 설정됨'
                : '서버 Secrets에 GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET (또는 GITHUB_TOKEN) 필요'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-slate-500 mr-1.5">현재 도메인 Callback URL:</span>
              <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                {dynamicCallbackUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyText(dynamicCallbackUrl)}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
              title="콜백 URL 복사"
            >
              {copiedUrl === dynamicCallbackUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {(status?.authError || status?.oauthHint) && (
          <div className="p-3 rounded-lg border text-xs font-medium bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 space-y-1">
            {status.authError && <div>• {status.authError}</div>}
            {status.oauthHint && <div>• {status.oauthHint}</div>}
          </div>
        )}

        {notice && (
          <div
            className={`p-3 rounded-lg border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : notice.type === 'err'
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
            }`}
          >
            <span>{notice.text}</span>
            {notice.linkUrl && (
              <a
                href={notice.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline font-semibold shrink-0"
              >
                <span>GitHub에서 보기</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* 1.5 GitHub Pages (github.io) One-Click Static Website Publishing */}
      {status?.connected && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
                <Globe className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    GitHub Pages (github.io) 웹페이지 포스팅
                  </h4>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                      pagesStatus?.enabled
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {pagesStatusLoading
                      ? '확인 중...'
                      : pagesStatus?.enabled
                      ? `게시 활성 (${pagesStatus.branch || pagesBranch})`
                      : '미게시'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  현재 A.GEAR 웹앱을 정적 빌드하여 선택한 GitHub 저장소의 github.io 주소로 원클릭 배포합니다.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {userLogin && !hasUserPagesRepo && (
                <button
                  type="button"
                  onClick={() => void handleCreateUserPagesRepo()}
                  disabled={creatingPagesRepo || pagesDeploying}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {creatingPagesRepo ? '생성 중...' : `${userLogin}.github.io 생성`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadPagesStatus(target.owner, target.repo)}
                disabled={pagesStatusLoading || !target.owner || !target.repo}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pagesStatusLoading ? 'animate-spin' : ''}`} />
                <span>상태 확인</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                배포 대상 저장소 (아래 저장소 선택과 연동)
              </label>
              <select
                value={selectedRepoKey}
                onChange={(e) => {
                  const found = repos.find((r) => r.fullName === e.target.value);
                  if (found) {
                    setTarget((prev) => ({
                      ...prev,
                      owner: found.owner,
                      repo: found.name,
                      branch: found.defaultBranch || 'main',
                    }));
                  }
                }}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">-- 저장소를 선택하세요 --</option>
                {repos.map((r) => (
                  <option key={r.id} value={r.fullName}>
                    {r.fullName} {r.isPrivate ? '(Private)' : '(Public)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Pages 브랜치
              </label>
              <input
                type="text"
                value={pagesBranch}
                onChange={(e) => setPagesBranch(e.target.value.trim())}
                placeholder="gh-pages"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="lg:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                게시 URL (github.io)
              </label>
              <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg">
                <span className="text-xs font-mono text-blue-700 dark:text-blue-400 truncate flex-1">
                  {computedPagesUrl || '저장소를 선택하면 URL이 표시됩니다'}
                </span>
                {computedPagesUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyText(computedPagesUrl)}
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      title="URL 복사"
                    >
                      {copiedUrl === computedPagesUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <a
                      href={computedPagesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                      title="새 탭에서 열기"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          {isSelectedPrivate && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                현재 선택된 저장소(<strong>{selectedRepoKey}</strong>)는 <strong>비공개(Private)</strong>입니다. GitHub 무료 플랜에서는 <strong>Public(공개)</strong> 저장소에서만 <span className="font-mono">github.io</span> 페이지가 게시됩니다. 공개 저장소를 선택하거나 새 공개 저장소(예: <span className="font-mono">{userLogin ? `${userLogin}.github.io` : 'username.github.io'}</span>)를 생성해 주세요.
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWorkspaceInPages}
                onChange={(e) => setIncludeWorkspaceInPages(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                현재 작업 데이터(기어 {data.gears.length}건 · 슬라이드 · 설정)를 페이지에 함께 포함
                <span className="text-[11px] text-slate-400 ml-1">(잠금 비밀번호는 자동 제외)</span>
              </span>
            </label>

            <button
              type="button"
              onClick={() => void handleDeployPages()}
              disabled={pagesDeploying || !target.owner || !target.repo}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Rocket className={`w-4 h-4 ${pagesDeploying ? 'animate-bounce' : ''}`} />
              <span>
                {pagesDeploying ? '빌드 및 github.io 배포 중...' : 'github.io에 지금 포스팅 (빌드 & 배포)'}
              </span>
            </button>
          </div>

          {pagesNotice && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
                pagesNotice.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : pagesNotice.type === 'err'
                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
              }`}
            >
              <span className="flex-1 min-w-[200px]">{pagesNotice.text}</span>
              <div className="flex items-center gap-3 shrink-0">
                {pagesNotice.pagesUrl && pagesNotice.pagesUrl.startsWith('https://') && (
                  <a
                    href={pagesNotice.pagesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline font-bold"
                  >
                    <span>페이지 열기</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {pagesNotice.commitUrl && pagesNotice.commitUrl.startsWith('https://') && (
                  <a
                    href={pagesNotice.commitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline font-semibold opacity-85"
                  >
                    <span>커밋 보기</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Target Repository & Sync Controls */}
      {status?.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Repo Config & Push/Pull */}
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-blue-600" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  대상 저장소 및 데이터 경로
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setNewRepoOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-200 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>새 저장소 생성</span>
              </button>
            </div>

            {newRepoOpen && (
              <form
                onSubmit={handleCreateRepo}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 space-y-2.5"
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  새 GitHub 저장소 만들기
                </div>
                <input
                  type="text"
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                  placeholder="저장소 이름 (영문/숫자/-/_)"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  value={newRepoDesc}
                  onChange={(e) => setNewRepoDesc(e.target.value)}
                  placeholder="설명"
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRepoPrivate}
                      onChange={(e) => setNewRepoPrivate(e.target.checked)}
                    />
                    <Lock className="w-3 h-3" />
                    <span>비공개(Private) 저장소</span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setNewRepoOpen(false)}
                      className="px-3 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      disabled={creatingRepo}
                      style={{ backgroundColor: 'var(--agear-accent)' }}
                      className="px-3 py-1 text-xs font-semibold text-white rounded cursor-pointer disabled:opacity-50"
                    >
                      {creatingRepo ? '생성 중...' : '생성'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  내 GitHub 저장소 선택 ({reposLoading ? '불러오는 중...' : `${repos.length}개`})
                </label>
                <select
                  value={selectedRepoKey}
                  onChange={(e) => {
                    const found = repos.find((r) => r.fullName === e.target.value);
                    if (found) {
                      setTarget((prev) => ({
                        ...prev,
                        owner: found.owner,
                        repo: found.name,
                        branch: found.defaultBranch || 'main',
                      }));
                    }
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">-- 저장소를 선택하세요 --</option>
                  {repos.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {r.fullName} {r.isPrivate ? '(Private)' : '(Public)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Owner
                  </label>
                  <input
                    type="text"
                    value={target.owner}
                    onChange={(e) => setTarget((p) => ({ ...p, owner: e.target.value.trim() }))}
                    placeholder="owner"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Repository
                  </label>
                  <input
                    type="text"
                    value={target.repo}
                    onChange={(e) => setTarget((p) => ({ ...p, repo: e.target.value.trim() }))}
                    placeholder="repo-name"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Branch
                  </label>
                  <input
                    type="text"
                    value={target.branch}
                    onChange={(e) => setTarget((p) => ({ ...p, branch: e.target.value.trim() }))}
                    placeholder="main"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    JSON 파일 경로
                  </label>
                  <input
                    type="text"
                    value={target.path}
                    onChange={(e) => setTarget((p) => ({ ...p, path: e.target.value.trim() }))}
                    placeholder="data/agear-workspace.json"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  커밋 메시지 (Push)
                </label>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder={`chore(agear): sync workspace (${data.gears.length} gears)`}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handlePush()}
                  disabled={syncBusy !== null || !target.owner || !target.repo}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{syncBusy === 'push' ? '커밋 중...' : 'GitHub에 저장 (Push)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePull}
                  disabled={syncBusy !== null || !target.owner || !target.repo}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <DownloadCloud className="w-4 h-4" />
                  <span>{syncBusy === 'pull' ? '불러오는 중...' : 'GitHub에서 불러오기 (Pull)'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Commit History & Snapshot Restore */}
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-blue-600" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  커밋 히스토리 및 스냅샷 복원
                </h4>
              </div>
              <button
                type="button"
                onClick={() => void loadCommits(target)}
                disabled={commitsLoading || !target.owner || !target.repo}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${commitsLoading ? 'animate-spin' : ''}`} />
                <span>조회</span>
              </button>
            </div>

            <div className="flex-1 mt-3 space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {!target.owner || !target.repo ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  저장소를 선택하면 파일의 커밋 이력이 표시됩니다.
                </div>
              ) : commitsLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  커밋 히스토리를 불러오는 중...
                </div>
              ) : commits.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  아직 해당 경로({target.path})에 커밋 기록이 없습니다.
                </div>
              ) : (
                commits.map((c) => (
                  <div
                    key={c.sha}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <GitCommitHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <a
                          href={c.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {c.shortSha}
                        </a>
                        <span className="text-[11px] text-slate-500 truncate">
                          {c.author} · {new Date(c.date).toLocaleString('ko-KR')}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 break-words">
                        {c.message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreCommit(c)}
                      disabled={syncBusy !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>복원</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
