import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudUpload,
  Cog,
  Cpu,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderKanban,
  Globe,
  Hammer,
  Layers,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Save,
  Search,
  Settings,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ExportFormat,
  GearPart,
  MainMenuKey,
  MasterSearchResult,
  MfgSubTab,
  RefSubTab,
  SetSubTab,
  SimSubTab,
} from '../types/gear';

interface PlatformShellProps {
  activeMenu: MainMenuKey;
  onSelectMenu: (menu: MainMenuKey) => void;
  simTab: SimSubTab;
  onChangeSimTab: (tab: SimSubTab) => void;
  mfgTab: MfgSubTab;
  onChangeMfgTab: (tab: MfgSubTab) => void;
  mfgDrawingCount: number;
  mfgProductionCount: number;
  refTab: RefSubTab;
  onChangeRefTab: (tab: RefSubTab) => void;
  setTab: SetSubTab;
  onChangeSetTab: (tab: SetSubTab) => void;
  basicCount: number;
  refCount: number;
  noteCategories?: Array<{ name: string; count: number }>;
  noteTotalCount?: number;
  activeNoteCategory?: string;
  onSelectNoteCategory?: (category: string) => void;
  gears: GearPart[];
  selectedGearId: string;
  onSelectGearInSidebar: (gearId: string) => void;
  settings: AppSettings;
  isUnlocked: boolean;
  onRequestUnlock: () => void;
  onLock: () => void;
  onExport: (format: ExportFormat) => void;
  exportingFormat?: ExportFormat | null;
  exportingHtmlApp?: boolean;
  onOpenExportSettings?: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchResults: MasterSearchResult[];
  onSelectSearchResult: (res: MasterSearchResult) => void;
  currentBreadcrumb: string;
  authUser: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
  } | null;
  authLoading: boolean;
  publicCloudReady?: boolean;
  cloudSaving?: boolean;
  lastCloudSavedAt?: string | null;
  onSaveToFirebase?: () => Promise<{ ok: boolean; message: string }>;
  onSignIn: () => void;
  onSignOut: () => void;
  isStandaloneHtml?: boolean;
  onSaveStandaloneHtml?: () => Promise<{ ok: boolean; message: string }>;
  onSaveNow?: () => Promise<{ ok: boolean; mode?: 'cloud' | 'local'; message: string }>;
  authError?: string;
  onDismissAuthError?: () => void;
  children: React.ReactNode;
}

const RAIL_ITEMS: Array<{
  key: MainMenuKey;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'SIM', label: '모델링', shortLabel: 'MODEL', icon: Cog },
  { key: 'BASIC', label: '기어 기초', shortLabel: 'BASIC', icon: BookOpen },
  { key: 'MFG', label: '제조 검토', shortLabel: 'MFG', icon: Wrench },
  { key: 'REF', label: '참고 기준', shortLabel: 'REF', icon: FileText },
  { key: 'SET', label: '환경 설정', shortLabel: 'SET', icon: Settings },
];

const SIM_SIDEBAR_TABS: Array<{
  key: SimSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'parts', label: '부품 · 기어 리스트', icon: Boxes },
  { key: 'design', label: '기어설계', icon: Cpu },
  { key: 'tool', label: '공구설계', icon: Hammer },
  { key: 'heat', label: '열처리 변화량', icon: Flame },
];

const SET_SIDEBAR_TABS: Array<{ key: SetSubTab; label: string }> = [
  { key: 'data', label: '데이터 · 백업' },
  { key: 'projects', label: '사업명 관리' },
  { key: 'modules', label: '모듈명 관리' },
  { key: 'parts', label: '부품 관리' },
  { key: 'lines', label: '경선 설정' },
  { key: 'shapes', label: '형상 보관함' },
  { key: 'color', label: '색상 · 넘버링' },
  { key: 'ci', label: 'CI 로고' },
  { key: 'slides', label: '슬라이드 배경' },
  { key: 'export', label: '출력 설정' },
  { key: 'password', label: '편집 암호' },
];

const SIDEBAR_STORAGE_KEY = 'agear_platform_sidebar_open_v1';

function loadInitialSidebarOpen(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export const PlatformShell: React.FC<PlatformShellProps> = ({
  activeMenu,
  onSelectMenu,
  simTab,
  onChangeSimTab,
  mfgTab,
  onChangeMfgTab,
  mfgDrawingCount,
  mfgProductionCount,
  refTab,
  onChangeRefTab,
  setTab,
  onChangeSetTab,
  basicCount,
  refCount,
  noteCategories = [],
  noteTotalCount = 0,
  activeNoteCategory = 'all',
  onSelectNoteCategory,
  gears,
  selectedGearId,
  onSelectGearInSidebar,
  settings,
  isUnlocked,
  onRequestUnlock,
  onLock,
  onExport,
  exportingFormat = null,
  exportingHtmlApp = false,
  onOpenExportSettings,
  searchQuery,
  onSearchChange,
  searchResults,
  onSelectSearchResult,
  currentBreadcrumb,
  authUser,
  authLoading,
  publicCloudReady = false,
  cloudSaving = false,
  lastCloudSavedAt = null,
  onSaveToFirebase,
  onSignIn,
  onSignOut,
  isStandaloneHtml = false,
  onSaveStandaloneHtml,
  onSaveNow,
  authError,
  onDismissAuthError,
  children,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(loadInitialSidebarOpen);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [gearSubmenuOpen, setGearSubmenuOpen] = useState<boolean>(activeMenu === 'SIM');
  const [partFilterMode, setPartFilterMode] = useState<'active' | 'all'>('active');
  const [sidebarGearQuery, setSidebarGearQuery] = useState<string>('');
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [excludedGroupOpen, setExcludedGroupOpen] = useState<boolean>(false);

  useEffect(() => {
    setGearSubmenuOpen(activeMenu === 'SIM');
  }, [activeMenu]);

  const [exportOpen, setExportOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [justSavedDb, setJustSavedDb] = useState(false);
  const [justSavedHtml, setJustSavedHtml] = useState(false);
  const [savingNow, setSavingNow] = useState(false);
  const [justSavedNow, setJustSavedNow] = useState(false);

  const exportRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const activeGears = useMemo(() => gears.filter((g) => !g.excludedFromReview), [gears]);
  const excludedGears = useMemo(() => gears.filter((g) => Boolean(g.excludedFromReview)), [gears]);

  const normalizedSidebarGearQuery = sidebarGearQuery.trim().toLowerCase();

  const matchesSidebarGearQuery = (g: GearPart) => {
    if (!normalizedSidebarGearQuery) return true;
    return (
      (g.gearName || '').toLowerCase().includes(normalizedSidebarGearQuery) ||
      (g.partNumber || '').toLowerCase().includes(normalizedSidebarGearQuery) ||
      (g.moduleName || '').toLowerCase().includes(normalizedSidebarGearQuery) ||
      (g.project || '').toLowerCase().includes(normalizedSidebarGearQuery)
    );
  };

  // Group parts by project name (filtered by sidebar search query)
  const groupedActiveProjects = useMemo(() => {
    const map = new Map<string, GearPart[]>();
    for (const g of activeGears) {
      if (!matchesSidebarGearQuery(g)) continue;
      const proj = (g.project || '미분류 사업').trim() || '미분류 사업';
      const arr = map.get(proj) ?? [];
      arr.push(g);
      map.set(proj, arr);
    }
    return Array.from(map.entries());
  }, [activeGears, normalizedSidebarGearQuery]);

  const filteredExcludedGears = useMemo(
    () => excludedGears.filter(matchesSidebarGearQuery),
    [excludedGears, normalizedSidebarGearQuery]
  );

  const handleQuickSaveNow = async () => {
    if (!onSaveNow || savingNow) return;
    setSavingNow(true);
    try {
      const res = await onSaveNow();
      if (res.ok) {
        setJustSavedNow(true);
        window.setTimeout(() => setJustSavedNow(false), 2000);
      }
    } finally {
      setSavingNow(false);
    }
  };

  const handleQuickDbSave = async () => {
    if (!onSaveToFirebase || cloudSaving) return;
    const res = await onSaveToFirebase();
    if (res.ok) {
      setJustSavedDb(true);
      window.setTimeout(() => setJustSavedDb(false), 2200);
    }
  };

  const handleQuickStandaloneHtmlSave = async () => {
    if (!onSaveStandaloneHtml || exportingHtmlApp) return;
    const res = await onSaveStandaloneHtml();
    if (res.ok) {
      setJustSavedHtml(true);
      window.setTimeout(() => setJustSavedHtml(false), 2200);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(e.target as Node)) {
        if (!searchQuery.trim()) {
          setMobileSearchOpen(false);
        }
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
        setSearchFocused(false);
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [searchQuery]);

  useEffect(() => {
    if (mobileSearchOpen) {
      window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
    }
  }, [mobileSearchOpen]);

  const getRailBadgeCount = (key: MainMenuKey): number | null => {
    if (key === 'SIM') return activeGears.length;
    if (key === 'BASIC') return basicCount;
    if (key === 'MFG') return mfgDrawingCount + mfgProductionCount;
    if (key === 'REF') return refCount;
    return null;
  };

  const activeRailMeta = RAIL_ITEMS.find((item) => item.key === activeMenu) ?? RAIL_ITEMS[0];
  const ActiveRailIcon = activeRailMeta.icon;

  const userSubtitle = authUser
    ? authUser.displayName || authUser.email?.split('@')[0] || '클라우드 동기화'
    : publicCloudReady
      ? 'Firebase DB 연동'
      : isStandaloneHtml
        ? '오프라인 HTML 모드'
        : '로컬 워크스페이스';

  // Reusable inner sidebar navigation tree (used for Desktop fixed panel & Mobile slide-over drawer)
  const renderSidebarPanelBody = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#1A2B49] dark:bg-[#111C31] text-slate-200 select-none">
      {/* Brand & Workspace Identity Header (matching Linc's top-left header) */}
      <div className="px-3.5 pt-3.5 pb-3 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectMenu('SIM');
            if (isMobile) setMobileDrawerOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none cursor-pointer group"
        >
          {settings.showCiInHeader && settings.ciLogoDataUrl ? (
            <img
              src={settings.ciLogoDataUrl}
              alt="CI 로고"
              referrerPolicy="no-referrer"
              className="h-7 w-auto max-w-[76px] object-contain rounded bg-white/95 px-1 py-0.5 shrink-0"
            />
          ) : (
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 bg-white/14 border border-white/15 group-hover:bg-white/20 transition-colors"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="3.2" />
                <path
                  d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="12" r="7.2" strokeDasharray="3.2 2.1" />
              </svg>
            </span>
          )}
          <div className="min-w-0">
            <div className="text-[15px] font-bold tracking-tight text-white leading-tight truncate">
              A.GEAR
            </div>
            <div className="text-[11px] text-slate-300/80 leading-tight truncate mt-0.5">
              {userSubtitle}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => (isMobile ? setMobileDrawerOpen(false) : toggleSidebar())}
          title={isMobile ? '메뉴 닫기' : '사이드바 접기'}
          aria-label={isMobile ? '메뉴 닫기' : '사이드바 접기'}
          className="p-1.5 rounded-lg text-slate-300/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          {isMobile ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Workspace Card Shortcut + Collapsible Submenu Tree */}
      <div className="px-3 pb-2.5 shrink-0 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            onSelectMenu('SIM');
            onChangeSimTab('parts');
            if (isMobile) setMobileDrawerOpen(false);
          }}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeMenu === 'SIM'
              ? 'bg-white text-[#172846] shadow-sm'
              : 'bg-white/10 text-white hover:bg-white/15'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <Layers className="w-4 h-4 shrink-0" />
            <span className="truncate">MODEL 워크스페이스</span>
          </span>
          <span
            className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-md font-bold shrink-0 ${
              activeMenu === 'SIM'
                ? 'bg-[#1E3A5F] text-white'
                : 'bg-white/15 text-white'
            }`}
          >
            {activeGears.length}
          </span>
        </button>

        {/* Collapsible 기어설계 Tree Parent -> Indented Submenus (부품, 기어설계, 공구설계, 열처리 변화량, 가공 보정) */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              if (activeMenu !== 'SIM') {
                onSelectMenu('SIM');
                setGearSubmenuOpen(true);
              } else {
                setGearSubmenuOpen((prev) => !prev);
              }
            }}
            className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeMenu === 'SIM'
                ? 'text-white bg-white/10 hover:bg-white/14'
                : 'text-slate-300 hover:text-white hover:bg-white/8'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {gearSubmenuOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-300" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <Cog className="w-3.5 h-3.5 shrink-0 text-sky-300" />
              <span className="truncate">기어설계</span>
            </span>
            <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
              {SIM_SIDEBAR_TABS.length}
            </span>
          </button>

          {gearSubmenuOpen && (
            <div className="ml-3 pl-2.5 border-l border-white/15 space-y-0.5 py-0.5">
              {SIM_SIDEBAR_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeMenu === 'SIM' && simTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      onSelectMenu('SIM');
                      onChangeSimTab(tab.key);
                      if (isMobile) setMobileDrawerOpen(false);
                    }}
                    className={`relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                      active
                        ? 'bg-white/18 text-white font-semibold shadow-2xs'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 opacity-85" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Contextual Active Main Menu Tree for MFG / REF / BASIC / SET */}
        {activeMenu === 'MFG' && (
          <div className="space-y-0.5 pt-0.5">
            <div className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-white bg-white/10">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                <Wrench className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                <span className="truncate">제조 검토</span>
              </span>
              <span className="font-mono-num text-[10px] text-slate-300 shrink-0">
                {mfgDrawingCount + mfgProductionCount}
              </span>
            </div>
            <div className="ml-3 pl-2.5 border-l border-white/15 space-y-0.5 py-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeMfgTab('drawing');
                  if (isMobile) setMobileDrawerOpen(false);
                }}
                className={`relative w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                  mfgTab === 'drawing'
                    ? 'bg-white/18 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="truncate">도면검토</span>
                <span className="font-mono-num text-[11px] opacity-80">{mfgDrawingCount}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeMfgTab('production');
                  if (isMobile) setMobileDrawerOpen(false);
                }}
                className={`relative w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                  mfgTab === 'production'
                    ? 'bg-white/18 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="truncate">제작검토</span>
                <span className="font-mono-num text-[11px] opacity-80">{mfgProductionCount}</span>
              </button>
            </div>
          </div>
        )}

        {activeMenu === 'BASIC' && (
          <div className="pt-0.5">
            <div className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-white bg-white/10">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <BookOpen className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                <span className="truncate">기어 기초 자료</span>
              </span>
              <span className="font-mono-num text-[10px] text-slate-300 shrink-0">
                {basicCount}
              </span>
            </div>
          </div>
        )}

        {activeMenu === 'REF' && (
          <div className="space-y-0.5 pt-0.5">
            <div className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-white bg-white/10">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                <FileText className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                <span className="truncate">참고 기준</span>
              </span>
              <span className="font-mono-num text-[10px] text-slate-300 shrink-0">
                {refCount}
              </span>
            </div>
            <div className="ml-3 pl-2.5 border-l border-white/15 space-y-0.5 py-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeRefTab('class');
                  if (isMobile) setMobileDrawerOpen(false);
                }}
                className={`relative w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                  refTab === 'class'
                    ? 'bg-white/18 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="truncate">등급·공차 자료</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeRefTab('standard');
                  if (isMobile) setMobileDrawerOpen(false);
                }}
                className={`relative w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                  refTab === 'standard'
                    ? 'bg-white/18 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="truncate">규격·기준표</span>
              </button>
            </div>
          </div>
        )}

        {activeMenu === 'SET' && (
          <div className="space-y-0.5 pt-0.5">
            <div className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-white bg-white/10">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                <Settings className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                <span className="truncate">환경 설정</span>
              </span>
              <span className="font-mono-num text-[10px] text-slate-300 shrink-0">
                {SET_SIDEBAR_TABS.length}
              </span>
            </div>
            <div className="ml-3 pl-2.5 border-l border-white/15 space-y-0.5 max-h-44 overflow-y-auto agear-dark-scroll pr-0.5 py-0.5">
              {SET_SIDEBAR_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    onChangeSetTab(t.key);
                    if (isMobile) setMobileDrawerOpen(false);
                  }}
                  className={`relative w-full flex items-center px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer before:content-[''] before:absolute before:-left-2.5 before:top-1/2 before:w-2 before:h-px before:bg-white/15 ${
                    setTab === t.key
                      ? 'bg-white/18 text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="truncate">{t.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="mx-3 border-t border-white/10 shrink-0" />

      {/* Scrollable Lower Explorer: Categories for BASIC/MFG, Project -> Part Tree otherwise */}
      {activeMenu === 'BASIC' || activeMenu === 'MFG' ? (
        <div className="flex-1 min-h-0 flex flex-col px-3 pt-2.5 pb-2 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300/85">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>분류</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-slate-400">
              {noteCategories.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto agear-dark-scroll space-y-1 pr-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectNoteCategory?.('all');
                if (isMobile) setMobileDrawerOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                activeNoteCategory === 'all'
                  ? 'bg-white/18 text-white font-semibold shadow-xs'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white font-medium'
              }`}
            >
              <span className="truncate">전체</span>
              <span className="font-mono-num text-[10.5px] text-slate-300/80 shrink-0">
                {noteTotalCount}
              </span>
            </button>

            {noteCategories.length === 0 ? (
              <div className="px-2 py-4 text-[11px] text-slate-400 text-center">
                등록된 분류가 없습니다.
              </div>
            ) : (
              noteCategories.map((cat) => {
                const isSelected = activeNoteCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => {
                      onSelectNoteCategory?.(cat.name);
                      if (isMobile) setMobileDrawerOpen(false);
                    }}
                    title={`${cat.name} (${cat.count})`}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white/18 text-white font-semibold shadow-xs'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white font-medium'
                    }`}
                  >
                    <span className="truncate">{cat.name}</span>
                    <span className="font-mono-num text-[10.5px] text-slate-400 shrink-0">
                      {cat.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
      <div className="flex-1 min-h-0 flex flex-col px-3 pt-2.5 pb-2 overflow-hidden">
        <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300/85">
            <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
            <span>부품 · 기어 탐색</span>
          </span>
          <span className="font-mono-num text-[10.5px] text-slate-400">
            {activeGears.length}/{gears.length}
          </span>
        </div>

        {/* Clean Segmented Filter matching Linc's bottom toggle style */}
        <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#132038] border border-white/8 mb-2 shrink-0">
          <button
            type="button"
            onClick={() => setPartFilterMode('active')}
            className={`py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              partFilterMode === 'active'
                ? 'bg-white text-[#172846] shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            검토중 ({activeGears.length})
          </button>
          <button
            type="button"
            onClick={() => setPartFilterMode('all')}
            className={`py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              partFilterMode === 'all'
                ? 'bg-white text-[#172846] shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            전체 ({gears.length})
          </button>
        </div>

        {/* Gear Explorer Search Box */}
        <div className="relative mb-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={sidebarGearQuery}
            onChange={(e) => setSidebarGearQuery(e.target.value)}
            placeholder="기어명 검색..."
            aria-label="부품 · 기어 탐색 검색"
            className="w-full h-8 pl-8 pr-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          {sidebarGearQuery && (
            <button
              type="button"
              onClick={() => setSidebarGearQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* White-Background Tree List (Gear Name Only) */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-lg p-1.5 space-y-1.5">
          {groupedActiveProjects.length === 0 ? (
            <div className="px-2 py-5 text-[11px] text-slate-400 text-center">
              {normalizedSidebarGearQuery
                ? '검색된 기어가 없습니다.'
                : '등록된 검토 부품이 없습니다.'}
            </div>
          ) : (
            groupedActiveProjects.map(([projectName, projectGears]) => {
              const isCollapsed =
                !normalizedSidebarGearQuery && Boolean(collapsedProjects[projectName]);
              return (
                <div key={projectName} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedProjects((prev) => ({
                        ...prev,
                        [projectName]: !prev[projectName],
                      }))
                    }
                    className="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate">{projectName}</span>
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                      {projectGears.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="pl-2 space-y-0.5">
                      {projectGears.map((gear) => {
                        const isSelected = activeMenu === 'SIM' && gear.id === selectedGearId;
                        return (
                          <button
                            key={gear.id}
                            type="button"
                            onClick={() => {
                              onSelectGearInSidebar(gear.id);
                              if (isMobile) setMobileDrawerOpen(false);
                            }}
                            title={`${gear.partNumber ? `[${gear.partNumber}] ` : ''}${gear.gearName}`}
                            className={`w-full text-left px-2 py-1.5 rounded-md text-xs truncate transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#172846] dark:bg-blue-600 text-white font-semibold shadow-xs'
                                : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                            }`}
                          >
                            {gear.gearName}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Excluded parts folder when showing All */}
          {partFilterMode === 'all' && filteredExcludedGears.length > 0 && (
            <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
              <button
                type="button"
                onClick={() => setExcludedGroupOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  {excludedGroupOpen || Boolean(normalizedSidebarGearQuery) ? (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  )}
                  <EyeOff className="w-3 h-3 shrink-0" />
                  <span className="truncate">검토 제외</span>
                </span>
                <span className="font-mono-num text-[10px] shrink-0">
                  {filteredExcludedGears.length}
                </span>
              </button>
              {(excludedGroupOpen || Boolean(normalizedSidebarGearQuery)) && (
                <div className="pl-2 space-y-0.5">
                  {filteredExcludedGears.map((gear) => (
                    <button
                      key={gear.id}
                      type="button"
                      onClick={() => {
                        onSelectMenu('SIM');
                        onChangeSimTab('parts');
                        onSelectGearInSidebar(gear.id);
                        if (isMobile) setMobileDrawerOpen(false);
                      }}
                      title={`${gear.partNumber ? `[${gear.partNumber}] ` : ''}${gear.gearName}`}
                      className="w-full text-left px-2 py-1 rounded-md text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 truncate cursor-pointer"
                    >
                      {gear.gearName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Bottom Utility Footer (mirroring Linc's bottom 현황/자주사용/설정 list) */}
      <div className="px-3 py-2.5 border-t border-white/10 space-y-1 shrink-0 bg-[#15243F] dark:bg-[#0D1628]">
        {/* Password Lock / Unlock Toggle */}
        {settings.requirePasswordOnEdit && (
          <button
            type="button"
            onClick={isUnlocked ? onLock : onRequestUnlock}
            title={
              isUnlocked
                ? '클릭하여 뷰어 모드로 전환 (편집 잠금)'
                : '클릭하여 편집 해제 (초기 비밀번호: 0000)'
            }
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isUnlocked
                ? 'bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              {isUnlocked ? (
                <Unlock className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate">{isUnlocked ? '편집 해제됨' : '뷰어 모드 (잠금)'}</span>
            </span>
          </button>
        )}

        {/* Firebase Auth & Cloud DB Sync */}
        {!isStandaloneHtml && !authLoading && (
          authUser ? (
            <div className="flex items-center gap-1">
              {onSaveToFirebase && (
                <button
                  type="button"
                  onClick={() => void handleQuickDbSave()}
                  disabled={cloudSaving}
                  title={
                    lastCloudSavedAt
                      ? `Firebase DB에 전체 저장 (최근 저장: ${lastCloudSavedAt})`
                      : '현재 작업 내용을 Firebase DB에 지금 저장'
                  }
                  className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50 min-w-0"
                >
                  {justSavedDb ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  ) : cloudSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300 shrink-0" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  )}
                  <span className="truncate">
                    {cloudSaving ? 'DB 저장 중...' : justSavedDb ? 'DB 저장 완료' : 'DB 저장'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                title={`로그아웃 (${authUser.email || authUser.displayName || ''})`}
                aria-label="로그아웃"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              title={
                publicCloudReady
                  ? 'Google DB 자동 연동 중 · 클릭하여 로그인 및 편집 동기화'
                  : 'Google 로그인으로 Firebase DB 저장 및 실시간 동기화'
              }
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                {publicCloudReady ? (
                  <Cloud className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <LogIn className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
                <span className="truncate">
                  {publicCloudReady ? 'DB 연동됨 · 로그인' : 'Firebase 로그인'}
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )
        )}

        {/* Settings Shortcut */}
        <button
          type="button"
          onClick={() => {
            onSelectMenu('SET');
            if (isMobile) setMobileDrawerOpen(false);
          }}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            activeMenu === 'SET'
              ? 'bg-white/16 text-white font-semibold'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Settings className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className="truncate">환경 설정</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-sidebar-open={sidebarOpen ? 'true' : 'false'}
      className="agear-platform-root min-h-screen md:h-screen md:overflow-hidden bg-[#1A2B49] dark:bg-[#0D1628] text-slate-900 dark:text-slate-100 flex flex-col md:flex-row"
    >
      {/* 1. Far-Left Slim Dark-Navy Icon Rail (Desktop & Tablet) */}
      <aside
        aria-label="주 메뉴 아이콘 레일"
        className="no-print hidden md:flex flex-col items-center justify-between w-[60px] shrink-0 bg-[#132038] dark:bg-[#091120] border-r border-white/8 py-3 select-none z-30"
      >
        <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
          {RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.key;
            const badgeCount = getRailBadgeCount(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectMenu(item.key);
                  scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={active ? 'page' : undefined}
                title={item.label}
                className={`relative w-full py-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/16 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white hover:bg-white/8'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[9.5px] font-semibold tracking-tight leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
                {badgeCount !== null && badgeCount > 0 && item.key === 'SIM' && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#2B59C3] text-white font-mono-num text-[9px] font-bold flex items-center justify-center leading-none">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom Sidebar Expand/Collapse Trigger */}
        <div className="px-1.5 w-full flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarOpen ? '탐색 패널 접기 (작업 화면 넓게 보기)' : '탐색 패널 열기'}
            aria-label={sidebarOpen ? '탐색 패널 접기' : '탐색 패널 열기'}
            className="w-full py-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </aside>

      {/* 2. Collapsible Secondary Dark-Navy Workspace Sidebar (Desktop & Tablet) */}
      {sidebarOpen && (
        <aside
          aria-label="워크스페이스 탐색 패널"
          className="no-print hidden md:flex flex-col w-[236px] lg:w-[248px] shrink-0 h-full overflow-hidden border-r border-white/6"
        >
          {renderSidebarPanelBody(false)}
        </aside>
      )}

      {/* Mobile Slide-Over Dark-Navy Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-[272px] max-w-[84vw] h-full shadow-2xl z-10 overflow-hidden">
            {renderSidebarPanelBody(true)}
          </div>
        </div>
      )}

      {/* 3. Right Floating Bright Workspace Sheet (matching Linc's rounded bright board) */}
      <div className="agear-workspace-frame flex-1 min-w-0 min-h-screen md:min-h-0 flex flex-col md:py-2 md:pr-2 md:pl-0">
        <div className="agear-workspace-sheet flex-1 min-h-0 flex flex-col bg-[#F3F6FA] dark:bg-slate-950 md:rounded-2xl md:border md:border-white/15 dark:md:border-slate-800 md:shadow-[0_10px_32px_rgba(9,17,34,0.3)] overflow-hidden">
          {/* Top Unified Workspace Utility Header (1-row clean bar) */}
          <header className="no-print shrink-0 sticky top-0 z-40 md:static bg-white dark:bg-slate-900 border-b border-slate-200/85 dark:border-slate-800 px-2.5 sm:px-5 h-12 flex items-center justify-between gap-1.5 sm:gap-4">
            {/* Left: Sidebar Trigger + Current Workspace Title / Breadcrumb */}
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="탐색 메뉴 열기"
                className="md:hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <Menu className="w-4.5 h-4.5" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  title="탐색 패널 펼치기"
                  aria-label="탐색 패널 펼치기"
                  className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}

              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span
                  className="w-5.5 h-5.5 sm:w-6 sm:h-6 rounded-md flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  aria-hidden="true"
                >
                  <ActiveRailIcon className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
                  {activeRailMeta.shortLabel}
                </span>
                <span className="hidden sm:inline-block text-slate-300 dark:text-slate-700 shrink-0">
                  /
                </span>
                <span className="hidden sm:inline-block text-xs font-medium text-slate-500 dark:text-slate-400 truncate max-w-[160px] lg:max-w-[280px]">
                  {currentBreadcrumb}
                </span>
              </div>
            </div>

            {/* Center: Unified Master Search Input (mirroring Linc's top bar input) */}
            <div className="hidden sm:block relative flex-1 max-w-[380px]" ref={searchRef}>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="부품명, 품번, 규격, 슬라이드 마스터 검색..."
                className="w-full pl-8.5 pr-7 py-1.5 text-xs bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#1E3A5F] dark:focus:border-sky-400 focus:ring-2 focus:ring-[#1E3A5F]/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="검색어 지우기"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-80 overflow-y-auto z-50">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                      일치하는 검색 결과가 없습니다.
                    </div>
                  ) : (
                    <div className="py-1 divide-y divide-slate-100 dark:divide-slate-800">
                      {searchResults.map((res) => (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => {
                            onSelectSearchResult(res);
                            setSearchFocused(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {res.title}
                            </span>
                            <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                              {res.subtitle}
                            </span>
                          </div>
                          {res.snippet && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {res.snippet}
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Compact Action Controls (Search mobile + Save + Export CTA) */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {/* Mobile Search Toggle */}
              <button
                type="button"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="마스터 검색 열기"
                className={`sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
                  mobileSearchOpen || searchQuery.trim().length > 0
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>

              {/* Standalone HTML Direct Save */}
              {isStandaloneHtml && onSaveStandaloneHtml && (
                <button
                  type="button"
                  disabled={exportingHtmlApp}
                  onClick={() => void handleQuickStandaloneHtmlSave()}
                  title="현재 변경 사항을 .HTML 파일에 직접 저장합니다 (Ctrl+S)"
                  className={`inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-2.5 text-[11.5px] sm:text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    justSavedHtml
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {exportingHtmlApp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : justSavedHtml ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span className="sm:hidden">{justSavedHtml ? '저장됨' : 'HTML'}</span>
                  <span className="hidden sm:inline">{justSavedHtml ? '저장됨' : '.HTML 저장'}</span>
                </button>
              )}

              {/* Global Quick Save */}
              {onSaveNow && (
                <button
                  type="button"
                  disabled={savingNow}
                  onClick={() => void handleQuickSaveNow()}
                  title="현재 작업 내용을 즉시 저장합니다 (폴더 창 없이 저장)"
                  className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 h-8 px-2 sm:px-3 text-[11.5px] sm:text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    justSavedNow
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300'
                  }`}
                >
                  {savingNow ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : justSavedNow ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Save className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{savingNow ? '저장중' : justSavedNow ? '저장됨' : '저장'}</span>
                </button>
              )}

              {/* Primary Export Dropdown CTA */}
              <div className="relative shrink-0" ref={exportRef}>
                <button
                  type="button"
                  disabled={exportingFormat !== null || exportingHtmlApp}
                  onClick={() => setExportOpen((p) => !p)}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center justify-center gap-1 h-8 px-2.5 sm:px-3.5 text-[11.5px] sm:text-xs font-semibold text-white rounded-lg hover:opacity-92 disabled:opacity-70 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {exportingHtmlApp || exportingFormat !== null ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        {exportingHtmlApp || exportingFormat === 'HTML_APP'
                          ? 'HTML 생성중'
                          : exportingFormat === 'PDF'
                            ? 'PDF 생성중'
                            : exportingFormat === 'PPT'
                              ? 'PPT 생성중'
                              : '출력 생성중'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>출력</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>

                {exportOpen && (
                  <div
                    data-export-ignore="true"
                    className="absolute right-0 mt-1.5 w-60 max-w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 z-50"
                  >
                    <div className="px-3 py-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                      현재 화면 포맷 그대로 출력
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('PDF');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-rose-600" />
                      <span>PDF (.pdf)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('PPT');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Presentation className="w-4 h-4 text-amber-600" />
                      <span>PPT (.pptx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('EXCEL');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>EXCEL (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('HTML_REPORT');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileCode2 className="w-4 h-4 text-sky-600" />
                      <span>HTML 보고서 (.html)</span>
                    </button>

                    {onOpenExportSettings && (
                      <>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            setExportOpen(false);
                            onOpenExportSettings();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5 text-slate-400" />
                          <span>출력 환경 설정...</span>
                        </button>
                      </>
                    )}

                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <div className="px-3 py-1 text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
                      전체 프로그램 단일 파일
                    </div>
                    <button
                      type="button"
                      disabled={exportingHtmlApp}
                      onClick={() => {
                        setExportOpen(false);
                        onExport('HTML_APP');
                      }}
                      className="w-full flex items-start gap-2.5 px-3 py-2 text-left text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 disabled:opacity-50 cursor-pointer"
                    >
                      {exportingHtmlApp ? (
                        <Loader2 className="w-4 h-4 mt-0.5 text-blue-600 animate-spin shrink-0" />
                      ) : (
                        <Globe className="w-4 h-4 mt-0.5 text-blue-600 shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block">HTML 프로그램 (.html)</span>
                        <span className="block text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          데이터 포함 오프라인 단일 실행파일
                        </span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Mobile Expandable Search Drawer */}
          {mobileSearchOpen && (
            <div
              ref={mobileSearchRef}
              className="no-print sm:hidden px-3 pb-2.5 pt-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="부품명, 품번, 슬라이드, 규격 마스터 검색..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A5F]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="검색어 지우기"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {searchQuery.trim().length > 0 && (
                <div className="mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                      일치하는 검색 결과가 없습니다.
                    </div>
                  ) : (
                    <div className="py-1 divide-y divide-slate-100 dark:divide-slate-800">
                      {searchResults.map((res) => (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => {
                            onSelectSearchResult(res);
                            setMobileSearchOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {res.title}
                            </span>
                            <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                              {res.subtitle}
                            </span>
                          </div>
                          {res.snippet && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {res.snippet}
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Optional Auth / Sync Error Banner */}
          {authError && (
            <div className="no-print px-3 sm:px-5 pt-3 shrink-0">
              <div className="px-3.5 py-2 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                <span>{authError}</span>
                {onDismissAuthError && (
                  <button
                    type="button"
                    onClick={onDismissAuthError}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    닫기
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Scrollable Main Engineering Workspace */}
          <div
            ref={scrollContainerRef}
            className="agear-workspace-scroll flex-1 min-h-0 md:overflow-y-auto"
          >
            <main
              id="agear-export-root"
              className="w-full max-w-[1640px] mx-auto px-3 sm:px-5 py-4 sm:py-5 pb-24 md:pb-8"
            >
              {children}
            </main>
          </div>
        </div>
      </div>

      {/* Mobile Fixed Bottom 5-Tab Navigation Bar */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="md:hidden no-print fixed bottom-0 left-0 right-0 z-40 bg-[#132038] border-t border-white/10 pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {RAIL_ITEMS.map((item) => {
            const active = activeMenu === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectMenu(item.key);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] transition-colors cursor-pointer ${
                  active ? 'text-white font-bold' : 'text-slate-400 font-medium'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-sky-400" />
                )}
                <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                <span className="text-[10px] tracking-tight leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
