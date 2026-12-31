import { MainMenuKey, NavGroupKey, RefSubTab, SetSubTab, SimSubTab } from '../types/gear';

export interface NavGroupMeta {
  key: NavGroupKey;
  label: string;
  shortLabel: string;
  description: string;
}

export interface WorkNavItem {
  key: Exclude<SimSubTab, 'summary'>;
  label: string;
  shortLabel: string;
}

export interface DocsNavItem {
  key: 'basic' | 'mfg' | 'ref-class' | 'ref-standard';
  label: string;
  shortLabel: string;
  menu: Extract<MainMenuKey, 'BASIC' | 'MFG' | 'REF'>;
  refTab?: RefSubTab;
}

export interface ExportOrSettingsNavItem {
  key:
    | 'screen-export'
    | 'export'
    | 'data'
    | 'github'
    | 'master'
    | 'display'
    | 'password'
    | 'account';
  label: string;
  description: string;
}

export type MasterInnerTab = 'projects' | 'modules' | 'parts';
export type DisplayInnerTab = 'lines' | 'shapes' | 'color' | 'ci' | 'slides';

export const NAV_GROUPS: NavGroupMeta[] = [
  {
    key: 'WORK',
    label: '작업',
    shortLabel: '작업',
    description: '부품 목록 · 기어 설계 · 공구 설계 · 열처리 변형 · 가공 보정',
  },
  {
    key: 'DOCS',
    label: '자료실',
    shortLabel: '자료실',
    description: '기어 기초 · 제조 공정 · 공차 등급 · 표준 규격',
  },
  {
    key: 'EXPORT',
    label: '출력 · 공유',
    shortLabel: '출력·공유',
    description: '화면 내보내기 · 출력 설정 · 단일 파일/백업 · GitHub 연동',
  },
  {
    key: 'SETTINGS',
    label: '설정',
    shortLabel: '설정',
    description: '마스터 데이터 · 표시 설정 · 편집 잠금 · 계정/동기화',
  },
];

export const WORK_NAV_ITEMS: WorkNavItem[] = [
  { key: 'parts', label: '부품 목록', shortLabel: '부품 목록' },
  { key: 'design', label: '기어 설계', shortLabel: '기어 설계' },
  { key: 'tool', label: '공구 설계', shortLabel: '공구 설계' },
  { key: 'heat', label: '열처리 변형', shortLabel: '열처리 변형' },
  { key: 'comp', label: '가공 보정', shortLabel: '가공 보정' },
];

export const DOCS_NAV_ITEMS: DocsNavItem[] = [
  { key: 'basic', label: '기어 기초', shortLabel: '기어 기초', menu: 'BASIC' },
  { key: 'mfg', label: '제조 공정', shortLabel: '제조 공정', menu: 'MFG' },
  { key: 'ref-class', label: '공차 등급', shortLabel: '공차 등급', menu: 'REF', refTab: 'class' },
  { key: 'ref-standard', label: '표준 규격', shortLabel: '표준 규격', menu: 'REF', refTab: 'standard' },
];

export const EXPORT_NAV_ITEMS: ExportOrSettingsNavItem[] = [
  {
    key: 'screen-export',
    label: '화면 내보내기',
    description: 'PDF · PPT · Excel · HTML 보고서 출력',
  },
  {
    key: 'export',
    label: '출력 설정',
    description: '용지 방향 · 여백 · 표지 · 헤더 옵션',
  },
  {
    key: 'data',
    label: '단일 파일 · 백업',
    description: '오프라인 HTML 프로그램 · JSON 백업/복원 · 초기화',
  },
  {
    key: 'github',
    label: 'GitHub 연동',
    description: '저장소 동기화 및 GitHub Pages 배포',
  },
];

export const SETTINGS_NAV_ITEMS: ExportOrSettingsNavItem[] = [
  {
    key: 'master',
    label: '마스터 데이터',
    description: '사업 · 모듈 · 부품 마스터 관리',
  },
  {
    key: 'display',
    label: '표시 설정',
    description: '치수선 스타일 · 형상 보관함 · 색상 · CI 로고 · 슬라이드 배경',
  },
  {
    key: 'password',
    label: '편집 잠금',
    description: '읽기 전용 보호 및 편집 잠금 암호 설정',
  },
  {
    key: 'account',
    label: '계정 · 동기화',
    description: 'Firebase 계정 로그인 및 클라우드 저장 상태',
  },
];

export const MASTER_INNER_TABS: Array<{ key: MasterInnerTab; label: string }> = [
  { key: 'projects', label: '사업' },
  { key: 'modules', label: '모듈' },
  { key: 'parts', label: '부품' },
];

export const DISPLAY_INNER_TABS: Array<{ key: DisplayInnerTab; label: string }> = [
  { key: 'lines', label: '치수선 스타일' },
  { key: 'shapes', label: '형상 보관함' },
  { key: 'color', label: '색상 · 넘버링' },
  { key: 'ci', label: 'CI 로고' },
  { key: 'slides', label: '슬라이드 배경' },
];

export const EXPORT_SET_KEYS: ReadonlyArray<SetSubTab> = [
  'screen-export',
  'export',
  'data',
  'github',
];

export const MASTER_LEGACY_KEYS: ReadonlyArray<SetSubTab> = ['projects', 'modules', 'parts'];
export const DISPLAY_LEGACY_KEYS: ReadonlyArray<SetSubTab> = [
  'lines',
  'shapes',
  'color',
  'ci',
  'slides',
];

export function isExportSetTab(tab: SetSubTab): boolean {
  return EXPORT_SET_KEYS.includes(tab);
}

/**
 * Normalizes any SetSubTab (including legacy fine-grained keys) to the 4-item EXPORT
 * or 4-item SETTINGS primary key shown in sidebars and top tabs.
 */
export function normalizePrimarySetTab(
  tab: SetSubTab
): ExportOrSettingsNavItem['key'] {
  if (tab === 'screen-export' || tab === 'export' || tab === 'data' || tab === 'github') {
    return tab;
  }
  if (tab === 'master' || MASTER_LEGACY_KEYS.includes(tab)) {
    return 'master';
  }
  if (tab === 'display' || DISPLAY_LEGACY_KEYS.includes(tab)) {
    return 'display';
  }
  if (tab === 'account') {
    return 'account';
  }
  return 'password';
}

export function getNavGroupForState(
  activeMenu: MainMenuKey,
  setTab: SetSubTab
): NavGroupKey {
  if (activeMenu === 'SIM') return 'WORK';
  if (activeMenu === 'BASIC' || activeMenu === 'MFG' || activeMenu === 'REF') {
    return 'DOCS';
  }
  return isExportSetTab(setTab) ? 'EXPORT' : 'SETTINGS';
}

export function getActiveDocsKey(
  activeMenu: MainMenuKey,
  refTab: RefSubTab
): DocsNavItem['key'] | null {
  if (activeMenu === 'BASIC') return 'basic';
  if (activeMenu === 'MFG') return 'mfg';
  if (activeMenu === 'REF') {
    return refTab === 'standard' ? 'ref-standard' : 'ref-class';
  }
  return null;
}

export function getWorkTabLabel(simTab: SimSubTab): string {
  const found = WORK_NAV_ITEMS.find((item) => item.key === simTab);
  return found ? found.label : '부품 목록';
}
