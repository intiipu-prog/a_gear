import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Cog,
  Cpu,
  Database,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderKanban,
  Github,
  Globe,
  Hammer,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Save,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Unlock,
  UserCheck,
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
  NavGroupKey,
  RefSubTab,
  SetSubTab,
  SimSubTab,
} from '../types/gear';
import {
  DOCS_NAV_ITEMS,
  EXPORT_NAV_ITEMS,
  NAV_GROUPS,
  SETTINGS_NAV_ITEMS,
  WORK_NAV_ITEMS,
  getActiveDocsKey,
  getNavGroupForState,
  isExportSetTab,
  normalizePrimarySetTab,
} from '../config/navigation';
import {
  ExportPageFit,
  getExportEnvironmentSettings,
  saveExportEnvironmentSettings,
} from '../utils/screenExport';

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

const GROUP_ICONS: Record<NavGroupKey, React.ComponentType<{ className?: string }>> = {
  WORK: Cog,
  DOCS: BookOpen,
  EXPORT: Share2,
  SETTINGS: Settings,
};

const WORK_ITEM_ICONS: Record<
  Exclude<SimSubTab, 'summary'>,
  React.ComponentType<{ className?: string }>
> = {
  parts: Boxes,
  design: Cpu,
  tool: Hammer,
  heat: Flame,
  comp: SlidersHorizontal,
};

const DOCS_ITEM_ICONS: Record<
  (typeof DOCS_NAV_ITEMS)[number]['key'],
  React.ComponentType<{ className?: string }>
> = {
  basic: BookOpen,
  mfg: Wrench,
  'ref-class': Layers,
  'ref-standard': FileText,
};

const EXPORT_SETTINGS_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'screen-export': FileText,
  export: Settings,
  data: Database,
  github: Github,
  master: FolderKanban,
  display: Palette,
  password: KeyRound,
  account: UserCheck,
};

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
  publicCloudReady = false,
  cloudSaving = false,
  lastCloudSavedAt = null,
  isStandaloneHtml = false,
  onSaveStandaloneHtml,
  onSaveNow,
  authError,
  onDismissAuthError,
  children,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(loadInitialSidebarOpen);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [partFilterMode, setPartFilterMode] = useState<'active' | 'all'>('active');
  const [sidebarGearQuery, setSidebarGearQuery] = useState<string>('');
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [excludedGroupOpen, setExcludedGroupOpen] = useState<boolean>(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [pdfPageFit, setPdfPageFit] = useState<ExportPageFit>(() =>
    getExportEnvironmentSettings().pageFit
  );
  const [isWideSearch, setIsWideSearch] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [justSavedHtml, setJustSavedHtml] = useState(false);
  const [savingNow, setSavingNow] = useState(false);
  const [justSavedNow, setJustSavedNow] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsWideSearch(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (exportOpen) {
      setPdfPageFit(getExportEnvironmentSettings().pageFit);
    }
  }, [exportOpen]);

  const handleQuickPdfPageFit = (nextFit: ExportPageFit) => {
    saveExportEnvironmentSettings({ pageFit: nextFit });
    setPdfPageFit(nextFit);
  };

  const exportRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const activeGroup: NavGroupKey = getNavGroupForState(activeMenu, setTab);
  const activeDocsKey = getActiveDocsKey(activeMenu, refTab);
  const normalizedSetKey = normalizePrimarySetTab(setTab);

  const handleSelectGroup = (group: NavGroupKey) => {
    if (group === 'WORK') {
      onSelectMenu('SIM');
    } else if (group === 'DOCS') {
      if (activeMenu !== 'BASIC' && activeMenu !== 'MFG' && activeMenu !== 'REF') {
        onSelectMenu('BASIC');
      }
    } else if (group === 'EXPORT') {
      onSelectMenu('SET');
      if (!isExportSetTab(setTab)) {
        onChangeSetTab('screen-export');
      }
    } else if (group === 'SETTINGS') {
      onSelectMenu('SET');
      if (isExportSetTab(setTab)) {
        onChangeSetTab('master');
      }
    }
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
        setDrawerOpen(false);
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

  const activeGroupMeta = NAV_GROUPS.find((g) => g.key === activeGroup) ?? NAV_GROUPS[0];
  const ActiveGroupIcon = GROUP_ICONS[activeGroup];

  const syncStatusLabel = authUser
    ? cloudSaving
      ? '동기화 중...'
      : '클라우드 동기화'
    : publicCloudReady
      ? 'Firebase 연동됨'
      : isStandaloneHtml
        ? '오프라인 HTML'
        : '로컬 자동 저장';

  const getDocsItemCount = (key: (typeof DOCS_NAV_ITEMS)[number]['key']): number | null => {
    if (key === 'basic') return basicCount;
    if (key === 'mfg') return mfgProductionCount;
    if (key === 'ref-standard') return refCount;
    return null;
  };

  // Contextual inner sidebar navigation (shared between xl fixed sidebar & <xl overlay drawer)
  const renderSidebarPanelBody = (isDrawer = false) => (
    <div className="flex flex-col h-full bg-[#1A2B49] dark:bg-[#111C31] text-slate-200 select-none">
      {/* Brand Header */}
      <div className="px-3.5 pt-3.5 pb-3 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            handleSelectGroup('WORK');
            if (isDrawer) setDrawerOpen(false);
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
              {activeGroupMeta.label}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => (isDrawer ? setDrawerOpen(false) : toggleSidebar())}
          title={isDrawer ? '메뉴 닫기' : '사이드바 접기'}
          aria-label={isDrawer ? '메뉴 닫기' : '사이드바 접기'}
          className="p-1.5 rounded-lg text-slate-300/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          {isDrawer ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Drawer 4-Group Quick Switcher (shown on <xl drawer so mobile/tablet can jump cleanly) */}
      {isDrawer && (
        <div className="px-3 pb-2.5 shrink-0">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#132038] border border-white/10">
            {NAV_GROUPS.map((g) => {
              const active = activeGroup === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => handleSelectGroup(g.key)}
                  className={`py-1.5 px-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-white text-[#172846] shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {g.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Contextual Active Group Menu (STRICT separation: each group shows only its own menu!) */}
      <div className="px-3 pb-2.5 shrink-0 space-y-1.5">
        {activeGroup === 'WORK' && (
          <>
            <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/12 text-white text-xs font-bold">
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <Layers className="w-4 h-4 shrink-0 text-sky-300" />
                <span className="truncate">작업 워크스페이스</span>
              </span>
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-md bg-white/15 text-white font-bold shrink-0">
                {activeGears.length}
              </span>
            </div>

            <nav aria-label="작업 하위 메뉴" className="space-y-0.5 pt-0.5">
              {WORK_NAV_ITEMS.map((item) => {
                const Icon = WORK_ITEM_ICONS[item.key];
                const active = activeMenu === 'SIM' && simTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectMenu('SIM');
                      onChangeSimTab(item.key);
                      if (isDrawer) setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#172846] font-bold shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1E3A5F]' : 'opacity-80'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        )}

        {activeGroup === 'DOCS' && (
          <>
            <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/12 text-white text-xs font-bold">
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <BookOpen className="w-4 h-4 shrink-0 text-sky-300" />
                <span className="truncate">자료실</span>
              </span>
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-md bg-white/15 text-white font-bold shrink-0">
                {DOCS_NAV_ITEMS.length}
              </span>
            </div>

            <nav aria-label="자료실 하위 메뉴" className="space-y-0.5 pt-0.5">
              {DOCS_NAV_ITEMS.map((item) => {
                const Icon = DOCS_ITEM_ICONS[item.key];
                const active = activeDocsKey === item.key;
                const count = getDocsItemCount(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectMenu(item.menu);
                      if (item.menu === 'MFG') {
                        onChangeMfgTab('production');
                      } else if (item.menu === 'REF' && item.refTab) {
                        onChangeRefTab(item.refTab);
                      }
                      if (isDrawer) setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#172846] font-bold shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1E3A5F]' : 'opacity-80'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count !== null && (
                      <span
                        className={`font-mono-num text-[11px] shrink-0 ${
                          active ? 'text-[#1E3A5F] font-bold' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </>
        )}

        {activeGroup === 'EXPORT' && (
          <>
            <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/12 text-white text-xs font-bold">
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <Share2 className="w-4 h-4 shrink-0 text-sky-300" />
                <span className="truncate">출력 · 공유</span>
              </span>
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-md bg-white/15 text-white font-bold shrink-0">
                {EXPORT_NAV_ITEMS.length}
              </span>
            </div>

            <nav aria-label="출력 및 공유 하위 메뉴" className="space-y-0.5 pt-0.5">
              {EXPORT_NAV_ITEMS.map((item) => {
                const Icon = EXPORT_SETTINGS_ICONS[item.key] ?? FileText;
                const active = activeMenu === 'SET' && normalizedSetKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectMenu('SET');
                      onChangeSetTab(item.key);
                      if (isDrawer) setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#172846] font-bold shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1E3A5F]' : 'opacity-80'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        )}

        {activeGroup === 'SETTINGS' && (
          <>
            <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/12 text-white text-xs font-bold">
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <Settings className="w-4 h-4 shrink-0 text-sky-300" />
                <span className="truncate">설정</span>
              </span>
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-md bg-white/15 text-white font-bold shrink-0">
                {SETTINGS_NAV_ITEMS.length}
              </span>
            </div>

            <nav aria-label="설정 하위 메뉴" className="space-y-0.5 pt-0.5">
              {SETTINGS_NAV_ITEMS.map((item) => {
                const Icon = EXPORT_SETTINGS_ICONS[item.key] ?? Settings;
                const active = activeMenu === 'SET' && normalizedSetKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectMenu('SET');
                      onChangeSetTab(item.key);
                      if (isDrawer) setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#172846] font-bold shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1E3A5F]' : 'opacity-80'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        )}
      </div>

      {/* Divider */}
      <div className="mx-3 border-t border-white/10 shrink-0" />

      {/* Lower Area: Contextual ONLY — Gear Explorer ONLY in WORK, Categories ONLY in DOCS(BASIC/MFG), clean spacer otherwise */}
      {activeGroup === 'WORK' ? (
        <div className="flex-1 min-h-0 flex flex-col px-3 pt-2.5 pb-2 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-300/90">
              <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
              <span>부품 · 기어 탐색</span>
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {activeGears.length}/{gears.length}
            </span>
          </div>

          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#132038] border border-white/8 mb-2 shrink-0">
            <button
              type="button"
              onClick={() => setPartFilterMode('active')}
              className={`py-1 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer ${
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
              className={`py-1 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                partFilterMode === 'all'
                  ? 'bg-white text-[#172846] shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              전체 ({gears.length})
            </button>
          </div>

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

          <div className="flex-1 min-h-0 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-lg p-1.5 space-y-1.5">
            {groupedActiveProjects.length === 0 ? (
              <div className="px-2 py-5 text-xs text-slate-400 text-center">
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
                      className="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-[11.5px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate">{projectName}</span>
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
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
                                if (isDrawer) setDrawerOpen(false);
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

            {partFilterMode === 'all' && filteredExcludedGears.length > 0 && (
              <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
                <button
                  type="button"
                  onClick={() => setExcludedGroupOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded-md text-[11.5px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                  <span className="font-mono-num text-[11px] shrink-0">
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
                          if (isDrawer) setDrawerOpen(false);
                        }}
                        title={`${gear.partNumber ? `[${gear.partNumber}] ` : ''}${gear.gearName}`}
                        className="w-full text-left px-2 py-1 rounded-md text-[11.5px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 truncate cursor-pointer"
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
      ) : activeGroup === 'DOCS' && (activeMenu === 'BASIC' || activeMenu === 'MFG') ? (
        <div className="flex-1 min-h-0 flex flex-col px-3 pt-2.5 pb-2 overflow-hidden">
          {activeMenu === 'MFG' && (
            <div className="mb-2.5 flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeMfgTab('production')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  mfgTab === 'production'
                    ? 'bg-white/18 text-white'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                제작검토 ({mfgProductionCount})
              </button>
              <button
                type="button"
                disabled={mfgDrawingCount === 0}
                onClick={() => {
                  if (mfgDrawingCount > 0) onChangeMfgTab('drawing');
                }}
                title={mfgDrawingCount === 0 ? '도면검토 문서는 준비 중입니다.' : '도면검토 보기'}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11.5px] font-semibold transition-colors ${
                  mfgDrawingCount === 0
                    ? 'text-slate-400/70 bg-white/5 cursor-not-allowed'
                    : mfgTab === 'drawing'
                      ? 'bg-white/18 text-white cursor-pointer'
                      : 'text-slate-300 hover:bg-white/10 cursor-pointer'
                }`}
              >
                {mfgDrawingCount === 0 ? '도면(준비 중)' : `도면검토 (${mfgDrawingCount})`}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 mb-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-300/90">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>분류</span>
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {noteCategories.length}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto agear-dark-scroll space-y-1 pr-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectNoteCategory?.('all');
                if (isDrawer) setDrawerOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                activeNoteCategory === 'all'
                  ? 'bg-white/18 text-white font-semibold shadow-xs'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white font-medium'
              }`}
            >
              <span className="truncate">전체</span>
              <span className="font-mono-num text-[11px] text-slate-300/80 shrink-0">
                {noteTotalCount}
              </span>
            </button>

            {noteCategories.length === 0 ? (
              <div className="px-2 py-4 text-xs text-slate-400 text-center">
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
                      if (isDrawer) setDrawerOpen(false);
                    }}
                    title={`${cat.name} (${cat.count})`}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white/18 text-white font-semibold shadow-xs'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white font-medium'
                    }`}
                  >
                    <span className="truncate">{cat.name}</span>
                    <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                      {cat.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 px-3.5 py-4 text-xs text-slate-300/80 leading-relaxed">
          <p>{activeGroupMeta.description}</p>
        </div>
      )}

      {/* Clean Minimal Footer: Edit Lock Status + Account/Sync shortcut */}
      <div className="px-3 py-2.5 border-t border-white/10 space-y-1 shrink-0 bg-[#15243F] dark:bg-[#0D1628]">
        {settings.requirePasswordOnEdit && (
          <button
            type="button"
            onClick={isUnlocked ? onLock : onRequestUnlock}
            title={
              isUnlocked
                ? '클릭하여 읽기 전용 · 편집 잠금 모드로 전환'
                : '클릭하여 편집 잠금을 해제합니다'
            }
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isUnlocked
                ? 'bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              {isUnlocked ? (
                <Unlock className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate">
                {isUnlocked ? '편집 해제됨' : '읽기 전용 · 편집 잠금'}
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onSelectMenu('SET');
            onChangeSetTab('account');
            if (isDrawer) setDrawerOpen(false);
          }}
          title={
            lastCloudSavedAt
              ? `계정 · 동기화 설정 열기 (최근 저장: ${lastCloudSavedAt})`
              : '계정 · 동기화 설정 열기'
          }
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            activeMenu === 'SET' && normalizedSetKey === 'account'
              ? 'bg-white/16 text-white font-semibold'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Cloud
              className={`w-3.5 h-3.5 shrink-0 ${
                authUser || publicCloudReady ? 'text-emerald-300' : 'text-slate-400'
              }`}
            />
            <span className="truncate">{syncStatusLabel}</span>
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
      {/* 1. Far-Left Slim Dark-Navy Icon Rail (4 Top-Level Groups, Desktop & Tablet >= 768px) */}
      <aside
        aria-label="주 메뉴 아이콘 레일"
        className="no-print hidden md:flex flex-col items-center justify-between w-[64px] shrink-0 bg-[#132038] dark:bg-[#091120] border-r border-white/8 py-3 select-none z-30"
      >
        <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
          {NAV_GROUPS.map((group) => {
            const Icon = GROUP_ICONS[group.key];
            const active = activeGroup === group.key;
            return (
              <button
                key={group.key}
                type="button"
                onClick={() => handleSelectGroup(group.key)}
                aria-current={active ? 'page' : undefined}
                title={
                  group.key === 'WORK'
                    ? `${group.label} (등록 기어 ${activeGears.length}건)`
                    : group.label
                }
                aria-label={
                  group.key === 'WORK'
                    ? `${group.label} (등록 기어 ${activeGears.length}건)`
                    : group.label
                }
                className={`relative w-full py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/16 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white hover:bg-white/8'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[11px] font-semibold tracking-tight leading-none whitespace-nowrap">
                  {group.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Desktop (>=1280px) Fixed Sidebar Toggle / Tablet (768-1279px) Overlay Drawer Toggle */}
        <div className="px-1.5 w-full flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarOpen ? '탐색 패널 접기 (작업 화면 넓게 보기)' : '탐색 패널 열기'}
            aria-label={sidebarOpen ? '탐색 패널 접기' : '탐색 패널 열기'}
            className="hidden xl:flex w-full py-2 rounded-xl items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            title="탐색 메뉴 열기"
            aria-label="탐색 메뉴 열기"
            className="flex xl:hidden w-full py-2 rounded-xl items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* 2. Collapsible Secondary Dark-Navy Sidebar — FIXED ONLY AT xl (>=1280px) so 768-1279px gets full width! */}
      {sidebarOpen && (
        <aside
          aria-label="워크스페이스 탐색 패널"
          className="no-print hidden xl:flex flex-col w-[248px] shrink-0 h-full overflow-hidden border-r border-white/6"
        >
          {renderSidebarPanelBody(false)}
        </aside>
      )}

      {/* Overlay Slide-Over Dark-Navy Drawer for Mobile & Tablet (<1280px) */}
      {drawerOpen && (
        <div className="no-print xl:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-[280px] max-w-[86vw] h-full shadow-2xl z-10 overflow-hidden">
            {renderSidebarPanelBody(true)}
          </div>
        </div>
      )}

      {/* 3. Right Floating Bright Workspace Sheet */}
      <div className="agear-workspace-frame flex-1 min-w-0 min-h-screen md:min-h-0 flex flex-col md:py-2 md:pr-2 md:pl-0">
        <div className="agear-workspace-sheet flex-1 min-h-0 flex flex-col bg-[#F3F6FA] dark:bg-slate-950 md:rounded-2xl md:border md:border-white/15 dark:md:border-slate-800 md:shadow-[0_10px_32px_rgba(9,17,34,0.3)] overflow-hidden">
          {/* Top Unified Workspace Utility Header */}
          <header className="no-print shrink-0 sticky top-0 z-40 md:static bg-white dark:bg-slate-900 border-b border-slate-200/85 dark:border-slate-800 px-2.5 sm:px-5 h-12 flex items-center justify-between gap-1.5 sm:gap-4">
            {/* Left: Drawer Trigger (<xl) / Expand Sidebar (>=xl) + Breadcrumb */}
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="탐색 메뉴 열기"
                title="탐색 메뉴 열기"
                className="xl:hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <Menu className="w-4.5 h-4.5" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  title="탐색 패널 펼치기"
                  aria-label="탐색 패널 펼치기"
                  className="hidden xl:inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}

              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  aria-hidden="true"
                >
                  <ActiveGroupIcon className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
                  {activeGroupMeta.label}
                </span>
                <span className="hidden sm:inline-block text-slate-300 dark:text-slate-700 shrink-0">
                  /
                </span>
                <span className="hidden sm:inline-block text-xs font-medium text-slate-500 dark:text-slate-400 truncate max-w-[160px] lg:max-w-[280px]">
                  {currentBreadcrumb}
                </span>
              </div>
            </div>

            {/* Center: Unified Master Search Input */}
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
                placeholder={
                  isWideSearch ? '부품명, 품번, 규격, 슬라이드 검색…' : '검색…'
                }
                aria-label="부품명, 품번, 규격, 슬라이드 마스터 검색"
                className="w-full h-8 pl-8.5 pr-7 text-[12.5px] bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#1E3A5F] dark:focus:border-sky-400 focus:ring-2 focus:ring-[#1E3A5F]/15"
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
                            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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

            {/* Right: Mobile Search + Auto-Save Status Indicator + Primary 내보내기▾ CTA */}
            <div className="flex items-center gap-1.5 shrink-0">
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

              {isStandaloneHtml && onSaveStandaloneHtml && (
                <button
                  type="button"
                  disabled={exportingHtmlApp}
                  onClick={() => void handleQuickStandaloneHtmlSave()}
                  title="현재 변경 사항을 .HTML 파일에 직접 저장합니다 (Ctrl+S)"
                  className={`inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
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
                  <span className="hidden sm:inline">{justSavedHtml ? '저장됨' : '.HTML 저장'}</span>
                </button>
              )}

              {/* Simplified Auto-Save Status Indicator (clickable to force-save immediately) */}
              {onSaveNow && (
                <button
                  type="button"
                  disabled={savingNow || cloudSaving}
                  onClick={() => void handleQuickSaveNow()}
                  title={
                    lastCloudSavedAt
                      ? `자동 저장 활성 (최근 클라우드 저장: ${lastCloudSavedAt}) · 클릭하여 지금 동기화`
                      : '변경 사항은 자동 저장됩니다 · 클릭하여 지금 저장'
                  }
                  className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    justSavedNow
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {savingNow || cloudSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-blue-600" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span>{savingNow || cloudSaving ? '저장 중...' : '저장됨'}</span>
                </button>
              )}

              {/* Quick Export Dropdown CTA (unified label: 내보내기) */}
              <div className="relative shrink-0" ref={exportRef}>
                <button
                  type="button"
                  disabled={exportingFormat !== null || exportingHtmlApp}
                  onClick={() => setExportOpen((p) => !p)}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center justify-center gap-1 h-8 px-2.5 sm:px-3.5 text-xs font-semibold text-white rounded-lg hover:opacity-92 disabled:opacity-70 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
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
                              : '내보내는 중'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>내보내기</span>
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
                      현재 화면 내보내기
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport('PDF');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-rose-600" />
                        <span>PDF (.pdf)</span>
                      </span>
                      <span className="text-[11px] font-normal text-slate-400">
                        {pdfPageFit === 'single' ? '1장 요약' : '여러 장'}
                      </span>
                    </button>
                    <div className="px-3 pb-1.5 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleQuickPdfPageFit('auto')}
                        className={`flex-1 py-1 px-1.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                          pdfPageFit !== 'single'
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        크게 여러 장
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickPdfPageFit('single')}
                        className={`flex-1 py-1 px-1.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                          pdfPageFit === 'single'
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        1페이지 맞춤
                      </button>
                    </div>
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
                          <span>출력 설정...</span>
                        </button>
                      </>
                    )}

                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <div className="px-3 py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      단일 파일 · 백업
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
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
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
                            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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
              <div className="px-3.5 py-2.5 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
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

      {/* Mobile Fixed Bottom 4-Group Navigation Bar */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="md:hidden no-print fixed bottom-0 left-0 right-0 z-40 bg-[#132038] border-t border-white/10 pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          {NAV_GROUPS.map((group) => {
            const active = activeGroup === group.key;
            const Icon = GROUP_ICONS[group.key];
            return (
              <button
                key={group.key}
                type="button"
                onClick={() => {
                  handleSelectGroup(group.key);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] transition-colors cursor-pointer ${
                  active ? 'text-white font-bold' : 'text-slate-400 font-medium'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-4 right-4 h-0.5 rounded-full bg-sky-400" />
                )}
                <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                <span className="text-[11px] tracking-tight leading-none">
                  {group.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
