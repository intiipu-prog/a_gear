import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Palette,
  Plus,
  Presentation,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppData,
  AppSettings,
  ExportFormat,
  NamedOption,
  NoteSlideSize,
  SetSubTab,
  ShapeAsset,
  SlideBackgroundPattern,
  SlideThemeSettings,
} from '../types/gear';
import {
  DISPLAY_INNER_TABS,
  DISPLAY_LEGACY_KEYS,
  DisplayInnerTab,
  EXPORT_NAV_ITEMS,
  MASTER_INNER_TABS,
  MASTER_LEGACY_KEYS,
  MasterInnerTab,
  SETTINGS_NAV_ITEMS,
  isExportSetTab,
  normalizePrimarySetTab,
} from '../config/navigation';
import {
  DEFAULT_SLIDE_THEME,
  getSlideSurfaceStyle,
  resolveSlideTheme,
  SLIDE_THEME_PRESETS,
} from '../utils/slideTheme';
import { DiameterLineSettingsContent } from './DiameterLineSettingsModal';
import { GitHubSettingsPanel } from './GitHubSettingsPanel';
import { PartsSettingsPanel } from './PartsSettingsPanel';
import { PinNumberingSettingsPanel } from './PinNumberingSettingsPanel';
import {
  DEFAULT_EXPORT_ENV_SETTINGS,
  ExportBackgroundMode,
  ExportEnvironmentSettings,
  ExportOrientation,
  ExportPageFit,
  getExportEnvironmentSettings,
  saveExportEnvironmentSettings,
} from '../utils/screenExport';

interface SetSectionProps {
  data: AppData;
  setTab: SetSubTab;
  onChangeSetTab: (tab: SetSubTab) => void;
  colorSubTab?: 'theme' | 'numbering';
  onChangeColorSubTab?: (subTab: 'theme' | 'numbering') => void;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onReplaceWorkspace: (next: AppData) => void;
  onResetData: () => void;
  onOpenShapeUploadModal: () => void;
  onOpenCiLogoModal: () => void;
  onOpenSlideBgModal: () => void;
  onLockNow: () => void;
  requireUnlock: (action: () => void, desc?: string) => void;
  authUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignIn: () => void;
  onSignOut: () => void;
  cloudReady?: boolean;
  publicCloudReady?: boolean;
  cloudBusy?: 'save' | 'load' | null;
  lastCloudSavedAt?: string | null;
  onSaveToFirebase?: () => Promise<{ ok: boolean; message: string }>;
  onReloadFromFirebase?: () => Promise<{ ok: boolean; message: string }>;
  onReloadPublicFromFirebase?: () => Promise<{ ok: boolean; message: string }>;
  onExportStandaloneHtml?: () => Promise<{ ok: boolean; message: string }>;
  exportingHtmlApp?: boolean;
  onExport?: (format: ExportFormat) => void;
  exportingFormat?: ExportFormat | null;
  githubSessionToken: string | null;
  onSetGithubSessionToken: (token: string | null) => void;
  onGenerateSampleParts: () => number;
  onDeleteAllSampleParts: () => number;
  onDeleteGear: (id: string) => void;
  onOpenGearInModeling?: (gearId: string, tab?: 'design' | 'tool' | 'heat' | 'comp') => void;
}

const ACCENT_PRESETS = [
  { name: 'Inspection Navy', hex: '#1e3a5f' },
  { name: 'Blueprint Cobalt', hex: '#2563eb' },
  { name: 'Precision Steel', hex: '#0f172a' },
  { name: 'CNC Emerald', hex: '#059669' },
  { name: 'Heat Amber', hex: '#d97706' },
  { name: 'Laser Crimson', hex: '#dc2626' },
  { name: 'Cyan Metrology', hex: '#0891b2' },
];

export const SetSection: React.FC<SetSectionProps> = ({
  data,
  setTab,
  onChangeSetTab,
  colorSubTab: controlledColorSubTab,
  onChangeColorSubTab,
  onUpdateData,
  onReplaceWorkspace,
  onResetData,
  onOpenShapeUploadModal,
  onOpenCiLogoModal,
  onOpenSlideBgModal,
  onLockNow,
  requireUnlock,
  authUser,
  onSignIn,
  onSignOut,
  cloudReady = false,
  publicCloudReady = false,
  cloudBusy = null,
  lastCloudSavedAt = null,
  onSaveToFirebase,
  onReloadFromFirebase,
  onReloadPublicFromFirebase,
  onExportStandaloneHtml,
  exportingHtmlApp = false,
  onExport,
  exportingFormat = null,
  githubSessionToken,
  onSetGithubSessionToken,
  onGenerateSampleParts,
  onDeleteAllSampleParts,
  onDeleteGear,
  onOpenGearInModeling,
}) => {
  const [localColorSubTab, setLocalColorSubTab] = useState<'theme' | 'numbering'>('theme');
  const activeColorSubTab = controlledColorSubTab ?? localColorSubTab;
  const setActiveColorSubTab = (sub: 'theme' | 'numbering') => {
    setLocalColorSubTab(sub);
    onChangeColorSubTab?.(sub);
  };

  const isExportGroup = isExportSetTab(setTab);
  const primaryTab = normalizePrimarySetTab(setTab);
  const currentGroupTabs = isExportGroup ? EXPORT_NAV_ITEMS : SETTINGS_NAV_ITEMS;

  const [masterInnerTab, setMasterInnerTab] = useState<MasterInnerTab>('projects');
  const [displayInnerTab, setDisplayInnerTab] = useState<DisplayInnerTab>('lines');

  useEffect(() => {
    if (MASTER_LEGACY_KEYS.includes(setTab)) {
      setMasterInnerTab(setTab as MasterInnerTab);
    } else if (DISPLAY_LEGACY_KEYS.includes(setTab)) {
      setDisplayInnerTab(setTab as DisplayInnerTab);
    }
  }, [setTab]);

  const effectiveTab: SetSubTab =
    primaryTab === 'master'
      ? MASTER_LEGACY_KEYS.includes(setTab)
        ? setTab
        : masterInnerTab
      : primaryTab === 'display'
        ? DISPLAY_LEGACY_KEYS.includes(setTab)
          ? setTab
          : displayInnerTab
        : primaryTab;

  const [newOptionName, setNewOptionName] = useState('');
  const [newOptionDesc, setNewOptionDesc] = useState('');
  const [previewShape, setPreviewShape] = useState<ShapeAsset | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Data import & Firebase DB notice state
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const jsonDropDepthRef = useRef(0);
  const [isJsonDropOver, setIsJsonDropOver] = useState(false);
  const [dataNotice, setDataNotice] = useState('');
  const [firebaseNotice, setFirebaseNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Password change form
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Screen-identical export environment settings (persisted in localStorage)
  const [exportEnv, setExportEnv] = useState<ExportEnvironmentSettings>(() =>
    getExportEnvironmentSettings()
  );
  const [exportSavedNotice, setExportSavedNotice] = useState(false);

  const updateExportEnv = (patch: Partial<ExportEnvironmentSettings>) => {
    const next = saveExportEnvironmentSettings(patch);
    setExportEnv(next);
    setExportSavedNotice(true);
    window.setTimeout(() => setExportSavedNotice(false), 1800);
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    onUpdateData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const resolvedSlideTheme = resolveSlideTheme(data.settings);

  const updateSlideSettings = (patch: Partial<SlideThemeSettings>) => {
    onUpdateData((prev) => {
      const current = resolveSlideTheme(prev.settings);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          slideSettings: {
            backgroundColor: current.backgroundColor,
            backgroundPattern: current.backgroundPattern,
            backgroundImageDataUrl: current.backgroundImageDataUrl,
            backgroundImageOpacity: current.backgroundImageOpacity,
            headerBgColor: current.headerBgColor,
            headerTextColor: current.headerTextColor,
            showHeaderBar: current.showHeaderBar,
            showAccentBar: current.showAccentBar,
            showFooter: current.showFooter,
            footerText: prev.settings.slideSettings?.footerText || '',
            defaultSlideSize: current.defaultSlideSize,
            ...patch,
          },
        },
      };
    });
  };

  const handleExportJson = () => {
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `A.GEAR_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDataNotice('JSON 데이터 백업 파일이 다운로드되었습니다.');
  };

  const importJsonFile = (file: File) => {
    const isJsonCandidate =
      file.name.toLowerCase().endsWith('.json') ||
      file.type === 'application/json' ||
      file.type === 'text/plain' ||
      file.type === '';
    if (!isJsonCandidate) {
      setDataNotice('JSON (.json) 파일만 가져올 수 있습니다.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppData>;
        if (!parsed || !Array.isArray(parsed.gears) || !parsed.settings) {
          setDataNotice('유효하지 않은 A.GEAR JSON 백업 파일입니다.');
          return;
        }
        requireUnlock(() => {
          onReplaceWorkspace({
            ...data,
            ...parsed,
            settings: { ...data.settings, ...parsed.settings },
          });
          setDataNotice(`"${file.name}" JSON 데이터를 성공적으로 불러왔습니다.`);
        }, 'JSON 데이터를 덮어쓰려면 비밀번호를 입력하세요.');
      } catch {
        setDataNotice('JSON 파일 파싱 중 오류가 발생했습니다.');
      }
    };
    reader.onerror = () => {
      setDataNotice('선택한 .json 파일을 읽는 중 오류가 발생했습니다.');
    };
    reader.readAsText(file);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    importJsonFile(file);
  };

  const handleJsonDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    jsonDropDepthRef.current += 1;
    setIsJsonDropOver(true);
  };

  const handleJsonDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleJsonDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    jsonDropDepthRef.current = Math.max(0, jsonDropDepthRef.current - 1);
    if (jsonDropDepthRef.current === 0) {
      setIsJsonDropOver(false);
    }
  };

  const handleJsonDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    jsonDropDepthRef.current = 0;
    setIsJsonDropOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    const jsonFile =
      files.find((f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json') ||
      files[0];
    if (!jsonFile) return;
    importJsonFile(jsonFile);
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (curPw !== data.settings.password) {
      setPwMsg({ type: 'err', text: '현재 비밀번호가 일치하지 않습니다.' });
      return;
    }
    if (!newPw.trim() || newPw.length < 2) {
      setPwMsg({ type: 'err', text: '새 비밀번호를 2자 이상 입력하세요.' });
      return;
    }
    if (newPw !== confirmPw) {
      setPwMsg({ type: 'err', text: '새 비밀번호 확인이 일치하지 않습니다.' });
      return;
    }
    updateSettings({ password: newPw });
    setCurPw('');
    setNewPw('');
    setConfirmPw('');
    setPwMsg({ type: 'ok', text: '비밀번호가 성공적으로 변경되었습니다.' });
  };

  const renderNamedListEditor = (
    listKey: 'projects' | 'modules',
    titleLabel: string,
    placeholder: string
  ) => {
    const list = data[listKey];
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{titleLabel}</h3>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newOptionName.trim()) return;
            requireUnlock(() => {
              const item: NamedOption = {
                id: `${listKey}-${Date.now()}`,
                name: newOptionName.trim(),
                description: newOptionDesc.trim(),
              };
              onUpdateData((prev) => ({
                ...prev,
                [listKey]: [...prev[listKey], item],
              }));
              setNewOptionName('');
              setNewOptionDesc('');
            }, '항목을 추가하려면 비밀번호를 입력하세요.');
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={newOptionName}
            onChange={(e) => setNewOptionName(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={newOptionDesc}
            onChange={(e) => setNewOptionDesc(e.target.value)}
            placeholder="설명 (선택)"
            className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>추가</span>
          </button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
          {list.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">등록된 항목이 없습니다.</div>
          ) : (
            list.map((item, idx) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx !== null && dragIdx !== idx) {
                    requireUnlock(() => {
                      onUpdateData((prev) => {
                        const copy = [...prev[listKey]];
                        const [moved] = copy.splice(dragIdx, 1);
                        copy.splice(idx, 0, moved);
                        return { ...prev, [listKey]: copy };
                      });
                    }, '순서를 변경하려면 비밀번호를 입력하세요.');
                  }
                  setDragIdx(null);
                }}
                className="flex items-center gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900"
              >
                <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      requireUnlock(() => {
                        onUpdateData((prev) => ({
                          ...prev,
                          [listKey]: prev[listKey].map((x) =>
                            x.id === item.id ? { ...x, name: val } : x
                          ),
                        }));
                      }, '항목을 수정하려면 비밀번호를 입력하세요.');
                    }}
                    className="px-2 py-1 text-xs font-semibold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={item.description || ''}
                    placeholder="설명"
                    onChange={(e) => {
                      const val = e.target.value;
                      requireUnlock(() => {
                        onUpdateData((prev) => ({
                          ...prev,
                          [listKey]: prev[listKey].map((x) =>
                            x.id === item.id ? { ...x, description: val } : x
                          ),
                        }));
                      }, '설명을 수정하려면 비밀번호를 입력하세요.');
                    }}
                    className="px-2 py-1 text-xs text-slate-500 dark:text-slate-400 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 rounded"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    requireUnlock(() => {
                      onUpdateData((prev) => ({
                        ...prev,
                        [listKey]: prev[listKey].filter((x) => x.id !== item.id),
                      }));
                    }, '항목을 삭제하려면 비밀번호를 입력하세요.')
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="pb-3 sm:pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {isExportGroup ? '출력 · 공유' : '설정'}
        </h1>
        <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-1">
          {isExportGroup
            ? '화면 내보내기(PDF·PPT·Excel·HTML), 출력 설정, 단일 파일·JSON 백업 및 GitHub 연동'
            : '마스터 데이터(사업·모듈·부품), 표시 설정, 편집 잠금 및 계정·동기화 관리'}
        </p>
      </div>

      {/* Responsive Sub-Navigation: Mobile Dropdown (<md) + Wrapping Tab Bar (>=md), zero hidden items */}
      <div className="space-y-2.5">
        <div className="md:hidden">
          <label className="sr-only" htmlFor="agear-set-mobile-select">
            {isExportGroup ? '출력 · 공유 하위 메뉴 선택' : '설정 하위 메뉴 선택'}
          </label>
          <select
            id="agear-set-mobile-select"
            value={primaryTab}
            onChange={(e) => onChangeSetTab(e.target.value as SetSubTab)}
            className="w-full h-10 px-3 text-[13px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {currentGroupTabs.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden md:inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {currentGroupTabs.map((t) => {
            const active = primaryTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => onChangeSetTab(t.key)}
                style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-3.5 py-2 text-[12.5px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Consolidated Inner Sub-Tabs for 마스터 데이터 */}
        {primaryTab === 'master' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {MASTER_INNER_TABS.map((sub) => {
              const active = effectiveTab === sub.key;
              return (
                <button
                  key={sub.key}
                  type="button"
                  onClick={() => {
                    setMasterInnerTab(sub.key);
                    onChangeSetTab(sub.key);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Consolidated Inner Sub-Tabs for 표시 설정 */}
        {primaryTab === 'display' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {DISPLAY_INNER_TABS.map((sub) => {
              const active = effectiveTab === sub.key;
              return (
                <button
                  key={sub.key}
                  type="button"
                  onClick={() => {
                    setDisplayInnerTab(sub.key);
                    onChangeSetTab(sub.key);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 0. 화면 내보내기 (EXPORT > screen-export) */}
      {effectiveTab === 'screen-export' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                화면 내보내기 (PDF · PPT · Excel · HTML 보고서)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                원하는 형식을 선택해 현재 작업 데이터를 즉시 문서 파일로 저장합니다. 상단 바의 「내보내기 ▾」에서도 어느 화면에서나 바로 실행할 수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeSetTab('export')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>출력 설정 보기</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {(
              [
                {
                  format: 'PDF' as ExportFormat,
                  title: 'PDF 문서 (.pdf)',
                  desc: '인쇄 및 결재 공유용 다중 페이지 PDF',
                  icon: FileText,
                  iconCls: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900',
                },
                {
                  format: 'PPT' as ExportFormat,
                  title: 'PowerPoint (.pptx)',
                  desc: '프레젠테이션·보고 회의용 슬라이드',
                  icon: Presentation,
                  iconCls: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900',
                },
                {
                  format: 'EXCEL' as ExportFormat,
                  title: 'Excel 시트 (.xlsx)',
                  desc: '제원·치수·열처리 데이터 편집용 워크북',
                  icon: FileSpreadsheet,
                  iconCls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900',
                },
                {
                  format: 'HTML_REPORT' as ExportFormat,
                  title: 'HTML 보고서 (.html)',
                  desc: '브라우저에서 바로 열람하는 보고서 파일',
                  icon: FileCode2,
                  iconCls: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900',
                },
              ] as const
            ).map((card) => {
              const Icon = card.icon;
              const busy = exportingFormat === card.format;
              return (
                <div
                  key={card.format}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${card.iconCls}`}>
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                      {card.title}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!onExport || exportingFormat !== null}
                    onClick={() => onExport?.(card.format)}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{busy ? '생성 중...' : '내보내기'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 1. 사업 */}
      {effectiveTab === 'projects' &&
        renderNamedListEditor('projects', '사업 (Project) 마스터 목록', '새 사업명 입력')}

      {/* 2. 모듈 */}
      {effectiveTab === 'modules' &&
        renderNamedListEditor('modules', '모듈 (Module) 마스터 목록', '새 모듈명 입력')}

      {/* 2.2 부품 (임의 샘플 부품 20개 생성 · 일괄 삭제 · 전체 부품 관리) */}
      {effectiveTab === 'parts' && (
        <PartsSettingsPanel
          gears={data.gears}
          onGenerateSamples={onGenerateSampleParts}
          onDeleteAllSamples={onDeleteAllSampleParts}
          onDeleteGear={onDeleteGear}
          onOpenGearInModeling={onOpenGearInModeling}
          requireUnlock={requireUnlock}
        />
      )}

      {/* 2.5 치수선 스타일 */}
      {effectiveTab === 'lines' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <DiameterLineSettingsContent
            diameterLineStyles={data.settings.diameterLineStyles}
            onChangeLineStyles={(nextStyles) => updateSettings({ diameterLineStyles: nextStyles })}
            requireUnlock={requireUnlock}
          />
        </div>
      )}

      {/* 3. 형상 (상단 이미지 / 하단 정보 및 관리) */}
      {effectiveTab === 'shapes' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                형상 이미지 라이브러리 ({data.shapes.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                BASIC, MFG 등 다른 메뉴에서 이미지를 추가·붙여넣기 하면 브라우저 규격에 맞게 리사이징되어 상단 이미지·하단 정보 형태로 자동 저장됩니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                requireUnlock(
                  onOpenShapeUploadModal,
                  '새 형상 이미지를 추가하려면 비밀번호를 입력하세요.'
                )
              }
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>형상 이미지 추가</span>
            </button>
          </div>

          {data.shapes.length === 0 ? (
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl py-14 text-center">
              <ImageIcon className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                저장된 형상 이미지가 없습니다.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                BASIC, MFG에서 이미지를 붙여넣거나 위 버튼으로 이미지를 등록하세요.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {data.shapes.map((shape) => (
                <div
                  key={shape.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/40 dark:bg-slate-950 flex flex-col"
                >
                  {/* 상단 이미지 */}
                  <div
                    onClick={() => setPreviewShape(shape)}
                    className="h-32 bg-white dark:bg-slate-900 p-2 flex items-center justify-center border-b border-slate-200 dark:border-slate-800 cursor-pointer hover:opacity-90"
                  >
                    <img
                      src={shape.dataUrl}
                      alt={shape.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  {/* 하단 정보 */}
                  <div className="p-2 space-y-1">
                    <input
                      type="text"
                      value={shape.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        requireUnlock(() => {
                          onUpdateData((prev) => ({
                            ...prev,
                            shapes: prev.shapes.map((s) =>
                              s.id === shape.id ? { ...s, name: val } : s
                            ),
                          }));
                        }, '형상 이름을 변경하려면 비밀번호를 입력하세요.');
                      }}
                      className="w-full text-[11.5px] font-semibold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 rounded px-1 py-0.5 text-slate-900 dark:text-slate-100 truncate"
                    />
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-400 px-1">
                      <span className="truncate" title={`${shape.width}×${shape.height} · ${shape.sourceMenu}`}>
                        {shape.width}×{shape.height} · {shape.sourceMenu}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          requireUnlock(() => {
                            onUpdateData((prev) => ({
                              ...prev,
                              shapes: prev.shapes.filter((s) => s.id !== shape.id),
                            }));
                          }, '형상 이미지를 삭제하려면 비밀번호를 입력하세요.')
                        }
                        className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        title="삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. 색상 (테마 / 넘버링) */}
      {effectiveTab === 'color' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Header + 테마 / 넘버링 Segmented Toggle */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4" style={{ color: 'var(--agear-accent)' }} />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  색상 설정
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                테마 색상과 이미지 넘버링 스타일을 각각 하위 탭에서 독립적으로 조정할 수 있습니다.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setActiveColorSubTab('theme')}
                style={activeColorSubTab === 'theme' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeColorSubTab === 'theme'
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                테마
              </button>
              <button
                type="button"
                onClick={() => setActiveColorSubTab('numbering')}
                style={activeColorSubTab === 'numbering' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeColorSubTab === 'numbering'
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                넘버링
              </button>
            </div>
          </div>

          {activeColorSubTab === 'theme' ? (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  강조 색상 (Accent Color)
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {ACCENT_PRESETS.map((preset) => {
                    const selected = data.settings.accentColor.toLowerCase() === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() =>
                          requireUnlock(
                            () => updateSettings({ accentColor: preset.hex }),
                            '테마 색상을 변경하려면 비밀번호를 입력하세요.'
                          )
                        }
                        className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                          selected
                            ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/10 flex items-center justify-center text-white"
                          style={{ backgroundColor: preset.hex }}
                        >
                          {selected && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200">{preset.name}</span>
                      </button>
                    );
                  })}

                  <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer bg-white dark:bg-slate-950">
                    <input
                      type="color"
                      value={data.settings.accentColor}
                      onChange={(e) => {
                        const hex = e.target.value;
                        requireUnlock(
                          () => updateSettings({ accentColor: hex }),
                          '사용자 지정 색상을 적용하려면 비밀번호를 입력하세요.'
                        );
                      }}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                    />
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {data.settings.accentColor}
                    </span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    화면 모드 (라이트 / 다크)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    작업 환경 조도에 맞춰 캔버스 배색을 전환합니다.
                  </div>
                </div>
                <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => updateSettings({ darkMode: false })}
                    className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                      !data.settings.darkMode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    라이트
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ darkMode: true })}
                    className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                      data.settings.darkMode
                        ? 'bg-slate-800 text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    다크
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <PinNumberingSettingsPanel
              pinStyleSettings={data.settings.pinStyleSettings}
              accentColor={data.settings.accentColor}
              onChange={(nextPinStyles) => updateSettings({ pinStyleSettings: nextPinStyles })}
              requireUnlock={requireUnlock}
            />
          )}
        </div>
      )}

      {/* 5. CI */}
      {effectiveTab === 'ci' && (
        <div className="space-y-5">
          {/* 5-1. CI 로고 설정 */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              기업 / 팀 CI 로고 설정
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-5 space-y-3">
                <div className="h-36 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
                  {data.settings.ciLogoDataUrl ? (
                    <img
                      src={data.settings.ciLogoDataUrl}
                      alt="CI Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">등록된 CI 로고 없음</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      requireUnlock(
                        onOpenCiLogoModal,
                        'CI 로고를 등록/변경하려면 비밀번호를 입력하세요.'
                      )
                    }
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="flex-1 py-2 px-3 text-xs font-semibold text-white rounded-lg cursor-pointer"
                  >
                    CI 이미지 입력 / 붙여넣기
                  </button>
                  {data.settings.ciLogoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => updateSettings({ ciLogoDataUrl: '' }),
                          'CI 로고를 삭제하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="py-2 px-3 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg cursor-pointer"
                    >
                      제거
                    </button>
                  )}
                </div>
              </div>

              <div className="md:col-span-7 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    소속명 / 부서명 (CI 텍스트)
                  </label>
                  <input
                    type="text"
                    value={data.settings.ciName}
                    onChange={(e) => {
                      const val = e.target.value;
                      requireUnlock(
                        () => updateSettings({ ciName: val }),
                        'CI 명칭을 수정하려면 비밀번호를 입력하세요.'
                      );
                    }}
                    placeholder="예: 정밀기어가공팀 · Precision Gear Lab"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={data.settings.showCiInHeader}
                    onChange={(e) => updateSettings({ showCiInHeader: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>상단 헤더 및 PDF/PPT 출력물에 CI 로고 및 소속명 표시</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5-2. 출력 환경 설정 (모든 출력 화면 동일 포맷) */}
      {effectiveTab === 'export' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
                <Printer className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  출력 환경 설정 (화면 동일 포맷)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  PDF, PPT, HTML 보고서 및 인쇄 출력이 현재 화면에 보이는 레이아웃·도면·표·색상과 동일한 포맷으로 저장되도록 공통 출력 환경을 관리합니다.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {exportSavedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  자동 저장됨
                </span>
              )}
              <button
                type="button"
                onClick={() => updateExportEnv({ ...DEFAULT_EXPORT_ENV_SETTINGS })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>기본값 복원</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. 용지 방향 */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  PDF / 인쇄 용지 방향
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  자동 선택 시 넓은 작업 화면은 A4 가로, 세로형 화면은 A4 세로로 자동 설정됩니다.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'auto', label: '자동 (권장)' },
                    { key: 'landscape', label: 'A4 가로' },
                    { key: 'portrait', label: 'A4 세로' },
                  ] as Array<{ key: ExportOrientation; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => updateExportEnv({ orientation: opt.key })}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      exportEnv.orientation === opt.key
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. 페이지 맞춤 방식 */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  페이지 / 슬라이드 맞춤 방식
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  기본값(크게 여러 장)은 패널·섹션 단위로 분할해 본문 글자를 인쇄 기준 8~9pt 이상으로 유지합니다.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { key: 'auto', label: '크게 여러 장 (권장)' },
                    { key: 'single', label: '1페이지 맞춤 (요약)' },
                    { key: 'multi', label: '원본 강제 분할' },
                  ] as Array<{ key: ExportPageFit; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => updateExportEnv({ pageFit: opt.key })}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      exportEnv.pageFit === opt.key
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. 배경 테마 */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  출력 배경 스타일
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  현재 화면 테마를 그대로 출력하거나, 용지 절약용 밝은 배경으로 강제 전환할 수 있습니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'screen', label: '화면 테마 그대로' },
                    { key: 'white', label: '밝은 배경 강제 (인쇄용)' },
                  ] as Array<{ key: ExportBackgroundMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => updateExportEnv({ backgroundMode: opt.key })}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      exportEnv.backgroundMode === opt.key
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. 해상도 & 헤더 표시 */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  출력 해상도 (선명도)
                </div>
                <div className="grid grid-cols-3 gap-1.5 mt-2">
                  {([1.5, 2, 2.5] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => updateExportEnv({ scale: sc })}
                      className={`py-1.5 px-2 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                        exportEnv.scale === sc
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {sc === 1.5 ? '표준 1.5x' : sc === 2 ? '고화질 2.0x' : '초고화질 2.5x'}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportEnv.includeHeader}
                  onChange={(e) => updateExportEnv({ includeHeader: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>상단 A.GEAR / CI 헤더 바·날짜·페이지 번호 표시</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 6A. 계정 · 동기화 (Firebase 로그인/로그아웃 및 클라우드 저장 상태) */}
      {effectiveTab === 'account' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Firebase Firestore DB Management Panel */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
                  <Database className={`w-4.5 h-4.5 ${authUser ? 'text-blue-600 dark:text-blue-400' : publicCloudReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Firebase Firestore 데이터베이스 저장
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                        authUser && cloudReady
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : authUser
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                          : publicCloudReady
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {authUser
                        ? cloudReady
                          ? '실시간 DB 연결됨'
                          : '연결 준비 중'
                        : publicCloudReady
                        ? 'Google DB 자동 연동됨 (뷰어)'
                        : '미로그인 (로컬 저장)'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {authUser
                      ? `${authUser.email || authUser.displayName} 계정의 Firestore DB에 모든 기어 제원·슬라이드·형상·설정이 자동 저장됩니다.${lastCloudSavedAt ? ` (최근 저장: ${lastCloudSavedAt})` : ''}`
                      : publicCloudReady
                      ? '페이지 오픈 시 Google Firebase DB에서 최신 데이터를 자동으로 불러와 실시간 반영하고 있습니다. 편집 내용을 DB에 저장하려면 Google 계정으로 로그인하세요.'
                      : 'Google 계정으로 로그인하면 Firebase Firestore DB에 모든 작업 데이터가 자동 저장되며 github.io에서도 동일 DB를 공유합니다.'}
                  </div>
                </div>
              </div>

              {authUser ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>로그아웃</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Google 로그인으로 DB 연결</span>
                </button>
              )}
            </div>

            {/* Live Collection Summary */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                { label: '기어 부품', count: data.gears.length },
                { label: 'BASIC', count: data.basicItems.length },
                { label: 'MFG', count: data.mfgItems.length },
                { label: '참조 규격', count: data.refItems.length },
                { label: '형상 이미지', count: data.shapes.length },
                { label: '사업·모듈', count: data.projects.length + data.modules.length },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                  <div className="text-xs font-bold font-mono text-slate-900 dark:text-slate-100">
                    {stat.count}
                  </div>
                </div>
              ))}
            </div>

            {!authUser && onReloadPublicFromFirebase && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={cloudBusy !== null}
                  onClick={async () => {
                    setFirebaseNotice(null);
                    const res = await onReloadPublicFromFirebase();
                    setFirebaseNotice({ type: res.ok ? 'ok' : 'err', text: res.message });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  <span>{cloudBusy === 'load' ? '동기화 중...' : 'Google DB 새로고침'}</span>
                </button>
              </div>
            )}

            {authUser && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {onSaveToFirebase && (
                  <button
                    type="button"
                    disabled={cloudBusy !== null}
                    onClick={async () => {
                      setFirebaseNotice(null);
                      const res = await onSaveToFirebase();
                      setFirebaseNotice({ type: res.ok ? 'ok' : 'err', text: res.message });
                    }}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>{cloudBusy === 'save' ? 'Firebase DB 저장 중...' : 'Firebase DB에 지금 전체 저장'}</span>
                  </button>
                )}

                {onReloadFromFirebase && (
                  <button
                    type="button"
                    disabled={cloudBusy !== null}
                    onClick={() => {
                      requireUnlock(async () => {
                        setFirebaseNotice(null);
                        const res = await onReloadFromFirebase();
                        setFirebaseNotice({ type: res.ok ? 'ok' : 'err', text: res.message });
                      }, 'Firebase DB의 저장 데이터로 현재 화면을 다시 불러오려면 비밀번호를 입력하세요.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>{cloudBusy === 'load' ? '불러오는 중...' : 'Firebase DB에서 다시 불러오기'}</span>
                  </button>
                )}

                <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 ml-auto">
                  <Cloud className="w-3.5 h-3.5 text-blue-500" />
                  <span>편집 시 자동 동기화 활성</span>
                </span>
              </div>
            )}

            {firebaseNotice && (
              <div
                className={`p-2.5 rounded-lg border text-xs font-medium ${
                  firebaseNotice.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}
              >
                {firebaseNotice.text}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                GitHub Pages(<span className="font-mono">*.github.io</span>)에서 Firebase 로그인을 사용하려면 Firebase Console 승인 도메인에 본인 <span className="font-mono">github.io</span> 주소를 1회 추가하세요.
              </span>
              <a
                href="https://console.firebase.google.com/project/effective-ceiling-71ttq/authentication/settings"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
              >
                <span>Firebase 승인 도메인 설정</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 6B. 단일 파일 · 백업 (HTML 프로그램 다운로드, JSON 내보내기/가져오기, 데이터 리셋) */}
      {effectiveTab === 'data' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Standalone Single-File HTML Program Export */}
          {onExportStandaloneHtml && (
            <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
                  <FileCode2 className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    단일 실행형 HTML 프로그램 출력 (.html)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    현재 등록된 모든 기어 제원·슬라이드·공구설계·열처리 데이터를 포함해 인터넷 없이도 바로 열 수 있는 단일 .html 프로그램 파일로 저장합니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={exportingHtmlApp}
                onClick={async () => {
                  setDataNotice('');
                  const res = await onExportStandaloneHtml();
                  setDataNotice(res.message);
                }}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportingHtmlApp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{exportingHtmlApp ? '단일 HTML 생성 중...' : 'HTML 프로그램 다운로드'}</span>
              </button>
            </div>
          )}

          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              데이터 백업 및 복원 (.json)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              전체 기어 설계 데이터, BASIC/MFG 메모, 형상 이미지, 참조 규격 및 설정을 .json 파일로 내보내거나 가져옵니다.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 space-y-3">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                .json 데이터 내보내기
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                현재 브라우저에 저장된 모든 A.GEAR 데이터를 JSON 파일로 저장합니다.
              </p>
              <button
                type="button"
                onClick={handleExportJson}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON 내보내기</span>
              </button>
            </div>

            <div
              onDragEnter={handleJsonDragEnter}
              onDragOver={handleJsonDragOver}
              onDragLeave={handleJsonDragLeave}
              onDrop={handleJsonDrop}
              className={`p-4 rounded-xl border-2 border-dashed transition-colors space-y-3 ${
                isJsonDropOver
                  ? 'border-blue-500 dark:border-sky-400 bg-blue-50/80 dark:bg-sky-950/40 ring-2 ring-blue-500/20'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  .json 데이터 가져오기
                </div>
                <span className="text-[10px] font-semibold text-blue-600 dark:text-sky-400">
                  드래그 앤 드롭 지원
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isJsonDropOver
                  ? '여기에 .json 파일을 놓으면 작업 공간을 복원합니다.'
                  : '백업된 .json 파일을 이 영역으로 끌어다 놓거나 아래 버튼으로 선택하세요.'}
              </p>
              <input
                ref={jsonFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jsonFileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isJsonDropOver ? '여기에 .json 놓기' : 'JSON 가져오기'}</span>
              </button>
            </div>

            <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 space-y-3">
              <div className="text-xs font-bold text-rose-700 dark:text-rose-400">
                데이터 리셋
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                모든 사용자 수정 내역을 초기 기본값으로 되돌립니다.
              </p>
              <button
                type="button"
                onClick={() =>
                  requireUnlock(
                    () => setResetConfirmOpen(true),
                    '데이터를 리셋하려면 비밀번호를 입력하세요.'
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>데이터 리셋</span>
              </button>
            </div>
          </div>

          {dataNotice && (
            <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-medium text-blue-700 dark:text-blue-300">
              {dataNotice}
            </div>
          )}
        </div>
      )}

      {/* 6.5 슬라이드 배경 및 테마 설정 */}
      {effectiveTab === 'slides' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Presentation className="w-4 h-4 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  슬라이드 배경 및 스타일 설정
                </h3>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                  BASIC 및 MFG HTML 슬라이드 편집 화면과 PPT/PDF 출력에 공통 적용되는 배경·헤더·푸터를 설정합니다.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                requireUnlock(
                  () => updateSlideSettings({ ...DEFAULT_SLIDE_THEME }),
                  '슬라이드 설정을 기본값으로 초기화하려면 비밀번호를 입력하세요.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>기본값 복원</span>
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[1.05fr_1fr] gap-6 items-start">
            {/* Left Controls */}
            <div className="space-y-5">
              {/* Theme Presets */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  테마 프리셋
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SLIDE_THEME_PRESETS.map((preset) => {
                    const isActive =
                      resolvedSlideTheme.backgroundColor === preset.settings.backgroundColor &&
                      resolvedSlideTheme.backgroundPattern === preset.settings.backgroundPattern &&
                      resolvedSlideTheme.headerBgColor === preset.settings.headerBgColor;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          requireUnlock(
                            () => updateSlideSettings(preset.settings),
                            '슬라이드 테마 프리셋을 적용하려면 비밀번호를 입력하세요.'
                          )
                        }
                        className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                          isActive
                            ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/40 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-slate-950/40'
                        }`}
                      >
                        <div className="h-7 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 mb-1.5 flex flex-col">
                          <div
                            className="h-2.5 w-full"
                            style={{ backgroundColor: preset.settings.headerBgColor }}
                          />
                          <div
                            className="flex-1 w-full"
                            style={{ backgroundColor: preset.settings.backgroundColor }}
                          />
                        </div>
                        <div className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100">
                          {preset.name}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Background Color & Pattern */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 space-y-3.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  슬라이드 배경색 · 패턴
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <span>배경색</span>
                    <input
                      type="color"
                      value={resolvedSlideTheme.backgroundColor}
                      onChange={(e) =>
                        requireUnlock(
                          () => updateSlideSettings({ backgroundColor: e.target.value }),
                          '슬라이드 배경색을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="w-8 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent"
                    />
                    <span className="font-mono text-[11px] text-slate-500">
                      {resolvedSlideTheme.backgroundColor.toUpperCase()}
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {['#ffffff', '#f8fafc', '#eff6ff', '#fafaf9', '#fefce8', '#0f172a'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          requireUnlock(
                            () => updateSlideSettings({ backgroundColor: hex }),
                            '슬라이드 배경색을 변경하려면 비밀번호를 입력하세요.'
                          )
                        }
                        style={{ backgroundColor: hex }}
                        title={hex}
                        className={`w-6 h-6 rounded-md border cursor-pointer ${
                          resolvedSlideTheme.backgroundColor === hex
                            ? 'border-blue-600 ring-2 ring-blue-500/30'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-700 dark:text-slate-300 mr-1">배경 패턴</span>
                  {(
                    [
                      { key: 'none', label: '없음' },
                      { key: 'grid', label: '모눈 격자' },
                      { key: 'dots', label: '도트' },
                      { key: 'blueprint', label: '블루프린트' },
                    ] as Array<{ key: SlideBackgroundPattern; label: string }>
                  ).map((pat) => (
                    <button
                      key={pat.key}
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => updateSlideSettings({ backgroundPattern: pat.key }),
                          '슬라이드 배경 패턴을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                        resolvedSlideTheme.backgroundPattern === pat.key
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Image */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      배경 이미지 (선택)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      회사 PPT 템플릿 배경이나 워터마크 이미지를 업로드하거나 형상 보관함에서 선택합니다.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => onOpenSlideBgModal(),
                          '슬라이드 배경 이미지를 선택하려면 비밀번호를 입력하세요.'
                        )
                      }
                      style={{ backgroundColor: 'var(--agear-accent)' }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>이미지 선택</span>
                    </button>
                    {resolvedSlideTheme.backgroundImageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          requireUnlock(
                            () => updateSlideSettings({ backgroundImageDataUrl: '' }),
                            '슬라이드 배경 이미지를 제거하려면 비밀번호를 입력하세요.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>제거</span>
                      </button>
                    )}
                  </div>
                </div>

                {resolvedSlideTheme.backgroundImageDataUrl && (
                  <div className="flex items-center gap-3 pt-1">
                    <span className="text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      배경 이미지 투명도
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      step={5}
                      value={Math.round(resolvedSlideTheme.backgroundImageOpacity * 100)}
                      onChange={(e) =>
                        updateSlideSettings({
                          backgroundImageOpacity: Number(e.target.value) / 100,
                        })
                      }
                      className="flex-1 accent-blue-600 cursor-pointer"
                    />
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 w-10 text-right">
                      {Math.round(resolvedSlideTheme.backgroundImageOpacity * 100)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Header, Footer & Default Slide Ratio */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 space-y-3.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  헤더 · 푸터 · 기본 비율
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resolvedSlideTheme.showHeaderBar}
                      onChange={(e) =>
                        requireUnlock(
                          () => updateSlideSettings({ showHeaderBar: e.target.checked }),
                          '슬라이드 헤더 설정을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    <span>상단 헤더 바 표시</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resolvedSlideTheme.showAccentBar}
                      onChange={(e) =>
                        requireUnlock(
                          () => updateSlideSettings({ showAccentBar: e.target.checked }),
                          '슬라이드 강조 라인 설정을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    <span>헤더 하단 강조 라인</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resolvedSlideTheme.showFooter}
                      onChange={(e) =>
                        requireUnlock(
                          () => updateSlideSettings({ showFooter: e.target.checked }),
                          '슬라이드 푸터 설정을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    <span>하단 푸터 표시</span>
                  </label>
                </div>

                {resolvedSlideTheme.showHeaderBar && (
                  <div className="flex flex-wrap items-center gap-5 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <span>헤더 배경</span>
                      <input
                        type="color"
                        value={resolvedSlideTheme.headerBgColor}
                        onChange={(e) =>
                          requireUnlock(
                            () => updateSlideSettings({ headerBgColor: e.target.value }),
                            '헤더 배경색을 변경하려면 비밀번호를 입력하세요.'
                          )
                        }
                        className="w-7 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-[11px] text-slate-500">
                        {resolvedSlideTheme.headerBgColor.toUpperCase()}
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <span>헤더 글자</span>
                      <input
                        type="color"
                        value={resolvedSlideTheme.headerTextColor}
                        onChange={(e) =>
                          requireUnlock(
                            () => updateSlideSettings({ headerTextColor: e.target.value }),
                            '헤더 글자색을 변경하려면 비밀번호를 입력하세요.'
                          )
                        }
                        className="w-7 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-[11px] text-slate-500">
                        {resolvedSlideTheme.headerTextColor.toUpperCase()}
                      </span>
                    </label>
                  </div>
                )}

                {resolvedSlideTheme.showFooter && (
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                      하단 푸터 문구 (비워두면 CI 명칭 또는 기본 문구 표시)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={data.settings.slideSettings?.footerText || ''}
                      onChange={(e) => updateSlideSettings({ footerText: e.target.value })}
                      placeholder={data.settings.ciName || 'A.GEAR Engineering Note'}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-slate-700 dark:text-slate-300 mr-1">
                    신규 항목 기본 비율
                  </span>
                  {(['16:9', '4:3'] as NoteSlideSize[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => updateSlideSettings({ defaultSlideSize: ratio }),
                          '기본 슬라이드 비율을 변경하려면 비밀번호를 입력하세요.'
                        )
                      }
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                        resolvedSlideTheme.defaultSlideSize === ratio
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {ratio === '16:9' ? '16:9 와이드' : '4:3 표준'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Live Slide Preview */}
            <div className="space-y-2.5 xl:sticky xl:top-20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  실시간 슬라이드 미리보기 ({resolvedSlideTheme.defaultSlideSize})
                </span>
                <span className="text-[11px] text-slate-400">
                  BASIC · MFG · PPT/PDF 자동 반영
                </span>
              </div>
              <div
                className="relative w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-sm flex flex-col"
                style={{
                  aspectRatio: resolvedSlideTheme.defaultSlideSize === '4:3' ? '4 / 3' : '16 / 9',
                  ...getSlideSurfaceStyle(resolvedSlideTheme),
                }}
              >
                {resolvedSlideTheme.backgroundImageDataUrl && (
                  <img
                    src={resolvedSlideTheme.backgroundImageDataUrl}
                    alt="슬라이드 배경"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                    style={{ opacity: resolvedSlideTheme.backgroundImageOpacity }}
                  />
                )}

                {resolvedSlideTheme.showHeaderBar && (
                  <div
                    className="relative z-10 shrink-0 px-4 py-2 flex items-center justify-between"
                    style={{
                      backgroundColor: resolvedSlideTheme.headerBgColor,
                      color: resolvedSlideTheme.headerTextColor,
                      borderBottom: resolvedSlideTheme.showAccentBar
                        ? `3px solid ${data.settings.accentColor || '#2563eb'}`
                        : 'none',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-extrabold tracking-tight">A.GEAR</span>
                      <span className="opacity-40">|</span>
                      <span className="text-[11px] font-semibold truncate opacity-90">
                        기어 설계 · 제조 검토 샘플 슬라이드
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {data.settings.showCiInHeader && data.settings.ciLogoDataUrl && (
                        <img
                          src={data.settings.ciLogoDataUrl}
                          alt="CI"
                          className="h-4 w-auto object-contain"
                        />
                      )}
                      <span className="text-[10px] font-mono opacity-80">1 / 3</span>
                    </div>
                  </div>
                )}

                <div className="relative z-10 flex-1 min-h-0 px-5 py-4 flex flex-col gap-2.5 overflow-hidden">
                  <div
                    className="text-sm font-extrabold tracking-tight pb-1 border-b"
                    style={{
                      borderColor: resolvedSlideTheme.isDarkBackground
                        ? 'rgba(148,163,184,0.25)'
                        : 'rgba(203,213,225,0.8)',
                    }}
                  >
                    1. 치형 전위 및 공정 검토 요약
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 flex-1">
                    <div
                      className="rounded-lg p-2.5 border text-[10.5px] space-y-1"
                      style={{
                        backgroundColor: resolvedSlideTheme.isDarkBackground
                          ? 'rgba(15,23,42,0.55)'
                          : 'rgba(255,255,255,0.78)',
                        borderColor: resolvedSlideTheme.isDarkBackground
                          ? 'rgba(148,163,184,0.25)'
                          : 'rgba(203,213,225,0.8)',
                      }}
                    >
                      <div className="font-bold">핵심 기준</div>
                      <ul className="list-disc pl-3.5 space-y-0.5 opacity-85">
                        <li>모듈 m = 2.0 / 압력각 20°</li>
                        <li>전위계수 x = +0.25 적용</li>
                        <li>열처리 변형 보정량 반영</li>
                      </ul>
                    </div>
                    <div
                      className="rounded-lg p-2.5 border text-[10.5px] space-y-1"
                      style={{
                        backgroundColor: resolvedSlideTheme.isDarkBackground
                          ? 'rgba(30,58,138,0.35)'
                          : 'rgba(239,246,255,0.8)',
                        borderColor: resolvedSlideTheme.isDarkBackground
                          ? 'rgba(96,165,250,0.3)'
                          : 'rgba(191,219,254,0.9)',
                      }}
                    >
                      <div className="font-bold">검증 결과</div>
                      <div className="font-mono text-[10px] opacity-85">
                        d = 64.000 mm · MOP = 69.214 mm
                      </div>
                      <div className="opacity-80">물림률 ε = 1.62 (정상)</div>
                    </div>
                  </div>
                </div>

                {resolvedSlideTheme.showFooter && (
                  <div
                    className="relative z-10 shrink-0 px-4 py-1.5 border-t flex items-center justify-between text-[9.5px]"
                    style={{
                      borderColor: resolvedSlideTheme.isDarkBackground
                        ? 'rgba(148,163,184,0.2)'
                        : 'rgba(226,232,240,0.9)',
                      color: resolvedSlideTheme.isDarkBackground ? '#94a3b8' : '#64748b',
                    }}
                  >
                    <span>{resolvedSlideTheme.footerText}</span>
                    <span className="font-mono">
                      {resolvedSlideTheme.defaultSlideSize} · Page 1 / 3
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. GitHub 백엔드 연동 */}
      {effectiveTab === 'github' && (
        <GitHubSettingsPanel
          data={data}
          githubSessionToken={githubSessionToken}
          onSetGithubSessionToken={onSetGithubSessionToken}
          onReplaceWorkspace={onReplaceWorkspace}
          requireUnlock={requireUnlock}
        />
      )}

      {/* 8. 편집 잠금 */}
      {effectiveTab === 'password' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 max-w-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                편집 잠금 설정
              </h3>
            </div>
            <button
              type="button"
              onClick={onLockNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>지금 잠금</span>
            </button>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={data.settings.requirePasswordOnEdit}
              onChange={(e) => {
                const checked = e.target.checked;
                requireUnlock(
                  () => updateSettings({ requirePasswordOnEdit: checked }),
                  '잠금 설정을 변경하려면 비밀번호를 입력하세요.'
                );
              }}
              className="rounded border-slate-300"
            />
            <span>데이터 입력·수정·삭제 시 비밀번호 인증 사용 (초기값: 0000)</span>
          </label>

          <form onSubmit={handleChangePassword} className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              비밀번호 변경
            </div>
            <input
              type="password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              placeholder="현재 비밀번호 (초기: 0000)"
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="새 비밀번호"
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="새 비밀번호 확인"
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />

            {pwMsg && (
              <p
                className={`text-xs font-medium ${
                  pwMsg.type === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {pwMsg.text}
              </p>
            )}

            <button
              type="submit"
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
            >
              비밀번호 변경 저장
            </button>
          </form>
        </div>
      )}

      {/* Shape Enlarge Modal */}
      {previewShape && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setPreviewShape(null)}
        >
          <div
            className="max-w-3xl w-full bg-white dark:bg-slate-900 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {previewShape.name} ({previewShape.width}×{previewShape.height} px)
              </span>
              <button
                type="button"
                onClick={() => setPreviewShape(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-950 flex justify-center">
              <img
                src={previewShape.dataUrl}
                alt={previewShape.name}
                className="max-h-[70vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirm Modal */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              전체 데이터 초기화 확인
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              저장된 모든 기어, 메모, 형상 이미지 및 설정이 초기 상태로 리셋됩니다. 계속하시겠습니까?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-4 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetData();
                  setResetConfirmOpen(false);
                  setDataNotice('모든 데이터가 초기 상태로 리셋되었습니다.');
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
              >
                초기화 실행
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
