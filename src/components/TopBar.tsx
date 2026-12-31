import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  CloudUpload,
  Cog,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Presentation,
  Save,
  Search,
  Settings,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import { AppSettings, ExportFormat, MainMenuKey, MasterSearchResult } from '../types/gear';

interface TopBarProps {
  activeMenu: MainMenuKey;
  onSelectMenu: (menu: MainMenuKey) => void;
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
  authUser: { uid: string; email: string | null; displayName: string | null; photoURL: string | null } | null;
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
}

const NAV_ITEMS: Array<{ key: MainMenuKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'BASIC', label: 'BASIC', icon: BookOpen },
  { key: 'MFG', label: 'MFG', icon: Wrench },
  { key: 'SIM', label: 'MODEL', icon: Cog },
  { key: 'REF', label: 'REF', icon: FileText },
  { key: 'SET', label: 'SET', icon: Settings },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeMenu,
  onSelectMenu,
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
}) => {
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
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [searchQuery]);

  useEffect(() => {
    if (mobileSearchOpen) {
      window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
    }
  }, [mobileSearchOpen]);

  return (
    <>
      <div className="no-print sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <header className="max-w-[1580px] mx-auto px-3 sm:px-6 h-12 md:h-14 flex items-center justify-between gap-2 md:gap-4">
          {/* Left: Banner Mark + A.GEAR + Current View Label */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => onSelectMenu('BASIC')}
              className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 rounded cursor-pointer"
            >
              {settings.showCiInHeader && settings.ciLogoDataUrl ? (
                <img
                  src={settings.ciLogoDataUrl}
                  alt="CI 배너"
                  referrerPolicy="no-referrer"
                  className="h-7 md:h-8 w-auto max-w-[84px] md:max-w-[96px] object-contain rounded"
                />
              ) : (
                <span
                  className="w-7 h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4 md:w-4.5 md:h-4.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="3.2" />
                    <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" strokeLinecap="round" />
                    <circle cx="12" cy="12" r="7.2" strokeDasharray="3.2 2.1" />
                  </svg>
                </span>
              )}
              <span className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                A.GEAR
              </span>
            </button>

            <span className="hidden lg:inline-block h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
            <span className="hidden lg:inline-block text-xs font-medium text-slate-500 dark:text-slate-400 truncate max-w-[140px] xl:max-w-[190px]">
              {currentBreadcrumb}
            </span>
          </div>

          {/* Center: 5 Main Nav Links (Desktop & Tablet) */}
          <nav aria-label="주 메뉴" className="hidden md:flex items-center gap-3 lg:gap-6 overflow-x-auto shrink-0">
            {NAV_ITEMS.map((item) => {
              const active = activeMenu === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectMenu(item.key)}
                  className={`relative py-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--agear-accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Master Search + Lock Toggle + Google DB Sync + Export Dropdown */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop Master Search */}
            <div className="hidden sm:block relative w-36 lg:w-52 xl:w-64" ref={searchRef}>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="마스터 검색..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#F4F7FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-slate-400 dark:focus:border-slate-500 focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-sky-400/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="검색어 지우기"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 w-72 sm:w-80 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl max-h-80 overflow-y-auto z-50">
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
                            <span className="text-[11px] font-mono text-slate-400 shrink-0">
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

            {/* Mobile Search Toggle Button */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="마스터 검색 열기"
              className={`sm:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-colors cursor-pointer ${
                mobileSearchOpen || searchQuery.trim().length > 0
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {/* Password Lock / Unlock Toggle */}
            {settings.requirePasswordOnEdit && (
              <button
                type="button"
                onClick={isUnlocked ? onLock : onRequestUnlock}
                className={`inline-flex items-center justify-center gap-1.5 h-9 md:h-auto px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isUnlocked
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title={isUnlocked ? '클릭하여 읽기 전용 · 편집 잠금 모드로 전환' : '클릭하여 편집 잠금을 해제합니다'}
              >
                {isUnlocked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">편집 해제됨</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">읽기 전용 · 편집 잠금</span>
                  </>
                )}
              </button>
            )}

            {/* Standalone HTML Direct Save Button */}
            {isStandaloneHtml && onSaveStandaloneHtml && (
              <button
                type="button"
                disabled={exportingHtmlApp}
                onClick={() => void handleQuickStandaloneHtmlSave()}
                title="현재 변경 사항을 .HTML 파일에 직접 저장합니다 (Ctrl+S)"
                className={`inline-flex items-center justify-center gap-1 h-9 md:h-auto px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  justSavedHtml
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400'
                }`}
              >
                {exportingHtmlApp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : justSavedHtml ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{justSavedHtml ? '저장됨' : '.HTML 저장'}</span>
              </button>
            )}

            {/* Google Cloud Sync Auth & Firebase DB Quick Save */}
            {!isStandaloneHtml && !authLoading && (
              authUser ? (
                <div className="flex items-center gap-1.5 shrink-0">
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
                      className={`inline-flex items-center justify-center gap-1 h-9 md:h-auto px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        justSavedDb
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {justSavedDb ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <CloudUpload className={`w-3.5 h-3.5 ${cloudSaving ? 'animate-pulse' : ''}`} />
                      )}
                      <span className="hidden lg:inline">
                        {cloudSaving ? '저장 중...' : justSavedDb ? 'DB 저장됨' : 'DB 저장'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    title={`Firebase 클라우드 동기화 중 (${authUser.email || authUser.displayName || ''}) · 클릭하여 로그아웃`}
                    className="inline-flex items-center justify-center gap-1.5 h-9 md:h-auto px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span className="hidden xl:inline max-w-[90px] truncate">
                      {authUser.displayName || authUser.email?.split('@')[0] || '동기화'}
                    </span>
                    <LogOut className="w-3 h-3 text-slate-400" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  title={
                    publicCloudReady
                      ? 'Google DB 자동 연동 중 (뷰어) · 클릭하여 Google 계정 로그인 및 편집 동기화'
                      : 'Google 로그인으로 Firebase DB 저장 및 실시간 동기화'
                  }
                  className={`inline-flex items-center justify-center gap-1.5 h-9 md:h-auto px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    publicCloudReady
                      ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {publicCloudReady ? (
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden md:inline">
                    {publicCloudReady ? 'DB 연동됨 · 로그인' : 'Firebase 로그인'}
                  </span>
                </button>
              )
            )}

            {/* Export Dropdown */}
            <div className="relative shrink-0" ref={exportRef}>
              <button
                type="button"
                disabled={exportingFormat !== null || exportingHtmlApp}
                onClick={() => setExportOpen((p) => !p)}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center justify-center gap-1 h-9 md:h-auto px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-70 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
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
                    <span>내보내기</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>

              {exportOpen && (
                <div
                  data-export-ignore="true"
                  className="absolute right-0 mt-1.5 w-60 max-w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 z-50"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                    className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 disabled:opacity-50 cursor-pointer"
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

            {/* Global Quick Save Button (no OS folder dialog) */}
            {onSaveNow && (
              <button
                type="button"
                disabled={savingNow}
                onClick={() => void handleQuickSaveNow()}
                title="현재 작업 내용을 즉시 저장합니다 (폴더 창 없이 저장)"
                className={`inline-flex items-center justify-center gap-1 h-9 md:h-auto px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  justSavedNow
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-100 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-500'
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
          </div>
        </header>

        {/* Mobile Expandable Search Drawer */}
        {mobileSearchOpen && (
          <div
            ref={mobileSearchRef}
            className="sm:hidden px-3 pb-2.5 pt-1 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950"
          >
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="부품명, 품번, 슬라이드, 규격 마스터 검색..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-[#F4F7FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-500 focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-sky-400/20"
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
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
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
      </div>

      {/* Mobile Fixed Bottom 5-Tab Navigation Bar */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="md:hidden no-print fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {NAV_ITEMS.map((item) => {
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
                  active
                    ? 'text-slate-900 dark:text-white font-bold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 left-3 right-3 h-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                  />
                )}
                <Icon
                  className="w-4.5 h-4.5"
                  aria-hidden="true"
                />
                <span
                  className="text-[10px] tracking-tight leading-none"
                  style={active ? { color: 'var(--agear-accent)' } : undefined}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
