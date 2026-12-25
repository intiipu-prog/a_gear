import {
  AppData,
  GitHubCommitSummary,
  GitHubPagesDeployResult,
  GitHubPagesStatusResponse,
  GitHubRepoSummary,
  GitHubStatusResponse,
  GitHubTargetConfig,
} from '../types/gear';

export class StaticHostError extends Error {
  constructor() {
    super(
      '정적 웹 호스팅(GitHub Pages 등) 환경에서는 서버 API가 비활성화됩니다. 기어 설계·3D/2D 모델링·슬라이드·내보내기 기능은 모두 정상 동작합니다.'
    );
    this.name = 'StaticHostError';
  }
}

function authHeaders(sessionToken: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    if (res.status === 404 || res.status === 405) {
      throw new StaticHostError();
    }
    throw new Error(`서버 응답 형식 오류 (${res.status})`);
  }
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || `요청 실패 (${res.status})`);
  }
  return json;
}

export async function fetchGitHubStatus(sessionToken: string | null): Promise<GitHubStatusResponse> {
  const res = await fetch('/api/github/status', {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  return parseJsonOrThrow<GitHubStatusResponse>(res);
}

export async function fetchGitHubAuthUrl(): Promise<string> {
  const res = await fetch('/api/github/auth/url');
  const data = await parseJsonOrThrow<{ url: string }>(res);
  return data.url;
}

export async function logoutGitHub(sessionToken: string | null): Promise<void> {
  await fetch('/api/github/auth/logout', {
    method: 'POST',
    headers: authHeaders(sessionToken),
  });
}

export async function listGitHubRepos(sessionToken: string | null): Promise<GitHubRepoSummary[]> {
  const res = await fetch('/api/github/repos', {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  const data = await parseJsonOrThrow<{ repos: GitHubRepoSummary[] }>(res);
  return data.repos;
}

export async function createGitHubRepo(
  sessionToken: string | null,
  payload: { name: string; description: string; isPrivate: boolean }
): Promise<GitHubRepoSummary> {
  const res = await fetch('/api/github/repos', {
    method: 'POST',
    headers: authHeaders(sessionToken),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ repo: GitHubRepoSummary }>(res);
  return data.repo;
}

export async function pullWorkspaceFromGitHub(
  sessionToken: string | null,
  target: GitHubTargetConfig
): Promise<{ exists: boolean; sha: string | null; workspace: Partial<AppData> | null }> {
  const params = new URLSearchParams({
    owner: target.owner,
    repo: target.repo,
    branch: target.branch,
    path: target.path,
  });
  const res = await fetch(`/api/github/workspace?${params.toString()}`, {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  return parseJsonOrThrow(res);
}

export async function pushWorkspaceToGitHub(
  sessionToken: string | null,
  target: GitHubTargetConfig,
  workspace: AppData,
  message: string
): Promise<{ ok: boolean; fileSha: string | null; commitSha: string | null; commitUrl: string | null }> {
  const res = await fetch('/api/github/workspace', {
    method: 'PUT',
    headers: authHeaders(sessionToken),
    body: JSON.stringify({
      ...target,
      message,
      workspace,
    }),
  });
  return parseJsonOrThrow(res);
}

export async function listGitHubCommits(
  sessionToken: string | null,
  target: GitHubTargetConfig
): Promise<GitHubCommitSummary[]> {
  const params = new URLSearchParams({
    owner: target.owner,
    repo: target.repo,
    branch: target.branch,
    path: target.path,
  });
  const res = await fetch(`/api/github/commits?${params.toString()}`, {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  const data = await parseJsonOrThrow<{ commits: GitHubCommitSummary[] }>(res);
  return data.commits;
}

export async function restoreGitHubSnapshot(
  sessionToken: string | null,
  target: GitHubTargetConfig,
  sha: string
): Promise<{ workspace: Partial<AppData> }> {
  const params = new URLSearchParams({
    owner: target.owner,
    repo: target.repo,
    sha,
    path: target.path,
  });
  const res = await fetch(`/api/github/snapshot?${params.toString()}`, {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  return parseJsonOrThrow(res);
}

export async function fetchGitHubPagesStatus(
  sessionToken: string | null,
  owner: string,
  repo: string
): Promise<GitHubPagesStatusResponse> {
  const params = new URLSearchParams({ owner, repo });
  const res = await fetch(`/api/github/pages?${params.toString()}`, {
    headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
  });
  return parseJsonOrThrow<GitHubPagesStatusResponse>(res);
}

export async function deployToGitHubPages(
  sessionToken: string | null,
  payload: {
    owner: string;
    repo: string;
    branch: string;
    includeCurrentWorkspace: boolean;
    workspace?: AppData;
    commitMessage?: string;
  }
): Promise<GitHubPagesDeployResult> {
  const res = await fetch('/api/github/pages/deploy', {
    method: 'POST',
    headers: authHeaders(sessionToken),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<GitHubPagesDeployResult>(res);
}
