import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Moon,
  Presentation,
  Save,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { DEFAULT_APP_DATA } from './data/defaultData';
import {
  AppData,
  ExportFormat,
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  NamedOption,
  PartIOInfo,
  ShapeAsset,
  SimSubTab,
} from './types/gear';
import {
  cleanIOInfo,
  cloneGearSpecs,
  cloneIOInfo,
  createDefaultGearSpecs,
} from './utils/gearPartHelpers';
import {
  buildModelingOnlyPayload,
  exportCurrentView,
  exportStandaloneModelingHtml,
  FileSystemFileHandleLike,
  getSuggestedModelingHtmlFileName,
  getViewTitle,
  ModelingStandalonePayload,
  syncEmbeddedModelingWorkspaceInDom,
} from './utils/exportUtils';
import {
  applyModelingJsonToAppData,
  exportModelingJsonFile,
  exportSinglePartJsonFile,
  ParsedModelingJsonImport,
} from './utils/modelingJson';
import {
  deleteStandaloneDraftFromIdb,
  loadStandaloneDraftFromIdb,
  rehydrateWorkspaceImages,
  saveStandaloneDraftToIdb,
} from './utils/localStorageDb';
import { DiameterLineSettingsModal } from './components/DiameterLineSettingsModal';
import { ImageInputModal } from './components/ImageInputModal';
import { PrintReportView } from './components/PrintReportView';
import { SimSection } from './components/SimSection';

function ensureNamedOption(
  list: NamedOption[],
  rawName: string | undefined,
  prefix: 'projects' | 'modules'
): NamedOption[] {
  const trimmed = (rawName || '').trim().slice(0, 120);
  if (!trimmed) return list;
  const exists = list.some((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (exists) return list;
  const rand = Math.random().toString(36).slice(2, 6);
  return [
    ...list,
    {
      id: `${prefix}-${Date.now()}-${rand}`,
      name: trimmed,
      description: '',
    },
  ];
}

function getEmbeddedModelingPayload(): ModelingStandalonePayload | null {
  try {
    const win = window as Window & {
      __AGEAR_MODELING_WORKSPACE__?: ModelingStandalonePayload;
    };
    const embedded = win.__AGEAR_MODELING_WORKSPACE__;
    if (embedded && typeof embedded === 'object' && Array.isArray(embedded.gears)) {
      return embedded;
    }
  } catch {
    // ignore
  }
  return null;
}

function normalizeGears(rawGears?: GearPart[]): GearPart[] {
  return (rawGears ?? DEFAULT_APP_DATA.gears).map((g) => {
    if (!Array.isArray(g.toolDesigns) || g.toolDesigns.length === 0) return g;
    return {
      ...g,
      toolDesigns: g.toolDesigns.map((td) => {
        const raw = String((td as { toolType?: unknown }).toolType || '').toUpperCase();
        const normalizedType: 'GENERATING' | 'FORM' | 'BEVEL_FORM' =
          raw === 'BEVEL_FORM'
            ? 'BEVEL_FORM'
            : raw === 'FORM'
              ? 'FORM'
              : raw === 'GENERATING' || raw === 'HOB' || Boolean(td.hobSpecs)
                ? 'GENERATING'
                : 'FORM';
        return {
          ...td,
          toolType: normalizedType,
        };
      }),
    };
  });
}

function buildAppDataFromPayload(payload: ModelingStandalonePayload | null): AppData {
  const base: AppData = {
    basicItems: [],
    mfgItems: [],
    refItems: [],
    gears: normalizeGears(payload?.gears),
    projects:
      Array.isArray(payload?.projects) && payload.projects.length > 0
        ? payload.projects
        : DEFAULT_APP_DATA.projects,
    modules:
      Array.isArray(payload?.modules) && payload.modules.length > 0
        ? payload.modules
        : DEFAULT_APP_DATA.modules,
    shapes: Array.isArray(payload?.shapes) ? payload.shapes : [],
    settings: {
      ...DEFAULT_APP_DATA.settings,
      ...(payload?.settings || {}),
      requirePasswordOnEdit: false,
      password: '0000',
    },
  };
  return rehydrateWorkspaceImages(base);
}

const STORAGE_PREFIX = 'agear_modeling_standalone_';

export default function ModelingStandaloneApp() {
  const embeddedPayload = useMemo(() => getEmbeddedModelingPayload(), []);
  const initialWorkspace = useMemo(() => {
    const snapId = embeddedPayload?.snapshotId || 'default';
    const key = `${STORAGE_PREFIX}${snapId}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved) as ModelingStandalonePayload;
        const embeddedSavedAt = embeddedPayload?.savedAt || 0;
        const localSavedAt = typeof parsed?.savedAt === 'number' ? parsed.savedAt : 0;
        const sameSnapshot = parsed?.snapshotId === snapId;
        // Prefer localStorage only if it holds strictly newer unsaved edits for the exact same HTML snapshot
        if (parsed && Array.isArray(parsed.gears) && sameSnapshot && localSavedAt > embeddedSavedAt) {
          return {
            appData: buildAppDataFromPayload(parsed),
            restoredUnsavedDraft: true,
            localSavedAt,
            initialSimTab: parsed.initialSimTab || embeddedPayload?.initialSimTab || ('design' as SimSubTab),
            initialSelectedGearId: parsed.initialSelectedGearId || embeddedPayload?.initialSelectedGearId,
          };
        }
      }
    } catch {
      // fallback to embedded HTML data
    }
    return {
      appData: buildAppDataFromPayload(embeddedPayload),
      restoredUnsavedDraft: false,
      localSavedAt: embeddedPayload?.savedAt || 0,
      initialSimTab: embeddedPayload?.initialSimTab || ('design' as SimSubTab),
      initialSelectedGearId: embeddedPayload?.initialSelectedGearId,
    };
  }, [embeddedPayload]);

  const [data, setData] = useState<AppData>(() => initialWorkspace.appData);
  const [simTab, setSimTab] = useState<SimSubTab>(() =>
    initialWorkspace.initialSimTab === 'summary' ? 'parts' : initialWorkspace.initialSimTab
  );
  const [selectedGearId, setSelectedGearId] = useState<string>(
    () =>
      initialWorkspace.initialSelectedGearId ||
      (initialWorkspace.appData.gears.find((g) => !g.excludedFromReview) ||
        initialWorkspace.appData.gears[0])?.id ||
      ''
  );
  const [lineSettingsModalOpen, setLineSettingsModalOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportingModelingHtml, setExportingModelingHtml] = useState(false);
  const [hasUnsavedHtmlChanges, setHasUnsavedHtmlChanges] = useState<boolean>(
    () => initialWorkspace.restoredUnsavedDraft
  );
  const [justSavedHtml, setJustSavedHtml] = useState(false);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(() =>
    window.location.protocol === 'file:' ? getSuggestedModelingHtmlFileName() : null
  );
  const [saveBanner, setSaveBanner] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [imageModalTarget, setImageModalTarget] = useState<{
    kind: 'heat' | 'heatPart' | 'productImage';
    gearId: string;
    heatEntryId?: string;
    sourceLabel: string;
  } | null>(null);

  const latestDataRef = useRef<AppData>(data);
  latestDataRef.current = data;
  const simTabRef = useRef<SimSubTab>(simTab);
  simTabRef.current = simTab;
  const selectedGearIdRef = useRef<string>(selectedGearId);
  selectedGearIdRef.current = selectedGearId;
  const embeddedSnapshotIdRef = useRef<string>(embeddedPayload?.snapshotId || 'default');
  const activeSnapshotIdRef = useRef<string>(embeddedPayload?.snapshotId || 'default');
  const hasSessionMutationRef = useRef<boolean>(false);
  const fileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const savingHtmlLockRef = useRef<boolean>(false);
  const bannerTimerRef = useRef<number | null>(null);

  const showSaveBanner = useCallback((tone: 'success' | 'info' | 'error', text: string) => {
    setSaveBanner({ tone, text });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setSaveBanner(null);
      bannerTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Recover newer edits from IndexedDB on mount (handles >5MB workspaces with images where localStorage hits quota)
  useEffect(() => {
    let cancelled = false;
    const snapId = embeddedSnapshotIdRef.current;
    const key = `${STORAGE_PREFIX}${snapId}`;
    const baselineSavedAt = initialWorkspace.localSavedAt || 0;
    void loadStandaloneDraftFromIdb<ModelingStandalonePayload>(key).then((idbDraft) => {
      if (cancelled || hasSessionMutationRef.current || !idbDraft) return;
      const idbSavedAt = typeof idbDraft.savedAt === 'number' ? idbDraft.savedAt : 0;
      if (
        Array.isArray(idbDraft.gears) &&
        idbDraft.snapshotId === snapId &&
        idbSavedAt > baselineSavedAt
      ) {
        const hydrated = buildAppDataFromPayload(idbDraft);
        latestDataRef.current = hydrated;
        setData(hydrated);
        if (idbDraft.initialSimTab) {
          setSimTab(idbDraft.initialSimTab);
        }
        if (idbDraft.initialSelectedGearId) {
          setSelectedGearId(idbDraft.initialSelectedGearId);
        }
        setHasUnsavedHtmlChanges(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialWorkspace.localSavedAt]);

  // Apply accent color & dark mode
  useEffect(() => {
    document.documentElement.style.setProperty('--agear-accent', data.settings.accentColor || '#2563eb');
    if (data.settings.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [data.settings.accentColor, data.settings.darkMode]);

  // Persist local edits to browser storage (localStorage + IndexedDB) & keep embedded HTML script tag synced in live DOM
  const persistLocal = useCallback((next: AppData): Promise<boolean> => {
    const snapId = embeddedSnapshotIdRef.current;
    const compact = buildModelingOnlyPayload(next, {
      simTab: simTabRef.current,
      selectedGearId: selectedGearIdRef.current,
      snapshotId: snapId,
    });
    syncEmbeddedModelingWorkspaceInDom(compact);
    const key = `${STORAGE_PREFIX}${snapId}`;
    let savedLs = false;
    try {
      localStorage.setItem(key, JSON.stringify(compact));
      savedLs = true;
    } catch {
      savedLs = false;
    }
    return saveStandaloneDraftToIdb(key, compact).then((savedIdb) => savedLs || savedIdb);
  }, []);

  const updateAppData = useCallback(
    (updater: (prev: AppData) => AppData) => {
      hasSessionMutationRef.current = true;
      setData((prev) => {
        const next = updater(prev);
        latestDataRef.current = next;
        void persistLocal(next);
        return next;
      });
      setHasUnsavedHtmlChanges(true);
    },
    [persistLocal]
  );

  const selectedGear = useMemo(
    () =>
      data.gears.find((g) => g.id === selectedGearId) ||
      data.gears.find((g) => !g.excludedFromReview) ||
      data.gears[0],
    [data.gears, selectedGearId]
  );

  // Standalone local modeling requires no password lock
  const requireUnlock = useCallback((action: () => void) => {
    action();
  }, []);

  const handleAddGear = (payload: {
    project: string;
    moduleName: string;
    partNumber?: string;
    gearName: string;
    gearType: GearType;
    initialGears?: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }>;
    ioInfo?: PartIOInfo;
  }) => {
    const newId = `gear-${Date.now()}`;
    const rawElements: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }> =
      payload.initialGears && payload.initialGears.length > 0
        ? payload.initialGears
        : [{ label: '기어 1', gearType: payload.gearType }];
    const subGears: GearElement[] = rawElements.slice(0, 20).map((item, idx) => ({
      id: `${newId}-g${idx + 1}`,
      label: item.label.trim().slice(0, 80) || `기어 ${idx + 1}`,
      gearType: item.gearType,
      specs: item.specs ? cloneGearSpecs(item.specs) : createDefaultGearSpecs(item.gearType),
    }));
    const primary = subGears[0];

    const newGear: GearPart = {
      id: newId,
      project: payload.project.trim() || '기본 사업',
      moduleName: payload.moduleName.trim() || '기본 모듈',
      partNumber: (payload.partNumber || '').trim().slice(0, 80),
      gearName: payload.gearName.trim(),
      gearType: primary.gearType,
      specs: primary.specs,
      subGears,
      ioInfo: cleanIOInfo(payload.ioInfo),
      toolNote: '',
      heatEntries: [],
      compEntries: [],
      createdAt: new Date().toISOString().slice(0, 10),
    };

    updateAppData((prev) => ({
      ...prev,
      projects: ensureNamedOption(prev.projects, newGear.project, 'projects'),
      modules: ensureNamedOption(prev.modules, newGear.moduleName, 'modules'),
      gears: [...prev.gears, newGear],
    }));
    setSelectedGearId(newGear.id);
    setSimTab('design');
  };

  const handleUpdateGear = (id: string, patch: Partial<GearPart>) => {
    updateAppData((prev) => {
      let nextProjects = prev.projects;
      let nextModules = prev.modules;
      if (patch.project) {
        nextProjects = ensureNamedOption(nextProjects, patch.project, 'projects');
      }
      if (patch.moduleName) {
        nextModules = ensureNamedOption(nextModules, patch.moduleName, 'modules');
      }
      return {
        ...prev,
        projects: nextProjects,
        modules: nextModules,
        gears: prev.gears.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      };
    });
  };

  const handleDuplicateGear = (id: string) => {
    const source = data.gears.find((g) => g.id === id);
    if (!source) return;
    const now = Date.now();
    const newId = `gear-${now}`;
    const today = new Date().toISOString().slice(0, 10);

    const existingNames = new Set(data.gears.map((g) => g.gearName));
    let copyName = `${source.gearName} (복사)`;
    let suffix = 2;
    while (existingNames.has(copyName)) {
      copyName = `${source.gearName} (복사 ${suffix})`;
      suffix += 1;
    }

    const clonedSubGears: GearElement[] | undefined =
      Array.isArray(source.subGears) && source.subGears.length > 0
        ? source.subGears.map((el, idx) => ({
            id: `${newId}-g${idx + 1}`,
            label: el.label,
            gearType: el.gearType,
            specs: cloneGearSpecs(el.specs),
          }))
        : undefined;

    const clonedGear: GearPart = {
      ...source,
      id: newId,
      gearName: copyName.slice(0, 120),
      specs: clonedSubGears ? clonedSubGears[0].specs : cloneGearSpecs(source.specs),
      gearType: clonedSubGears ? clonedSubGears[0].gearType : source.gearType,
      subGears: clonedSubGears,
      ioInfo: cloneIOInfo(source.ioInfo),
      excludedFromReview: false,
      heatEntries: source.heatEntries.map((h, idx) => ({
        ...h,
        id: `ht-${now}-${idx}`,
      })),
      compEntries: source.compEntries.map((c, idx) => ({
        ...c,
        id: `cmp-${now}-${idx}`,
      })),
      createdAt: today,
    };

    updateAppData((prev) => {
      const idx = prev.gears.findIndex((g) => g.id === id);
      const nextGears = [...prev.gears];
      nextGears.splice(idx >= 0 ? idx + 1 : nextGears.length, 0, clonedGear);
      return { ...prev, gears: nextGears };
    });
    setSelectedGearId(clonedGear.id);
  };

  const handleDeleteGear = (id: string) => {
    updateAppData((prev) => {
      const remaining = prev.gears.filter((g) => g.id !== id);
      if (selectedGearId === id) {
        setSelectedGearId(remaining[0]?.id || '');
      }
      return { ...prev, gears: remaining };
    });
  };

  const handleReorderGears = (from: number, to: number) => {
    updateAppData((prev) => {
      const copy = [...prev.gears];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return { ...prev, gears: copy };
    });
  };

  const saveToHtmlFile = useCallback(
    async (options?: {
      forceSaveAs?: boolean;
    }): Promise<{ ok: boolean; cancelled?: boolean; message: string }> => {
      if (savingHtmlLockRef.current) {
        return { ok: false, message: 'HTML 파일 저장이 이미 진행 중입니다.' };
      }
      savingHtmlLockRef.current = true;
      setExportingModelingHtml(true);
      try {
        // Flush any currently focused input field before snapshotting state
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        await new Promise((r) => window.setTimeout(r, 40));

        const snapshot = latestDataRef.current;
        await persistLocal(snapshot);

        const currentGearId = selectedGearIdRef.current || snapshot.gears[0]?.id || '';
        const res = await exportStandaloneModelingHtml(snapshot, {
          simTab: simTabRef.current,
          selectedGearId: currentGearId,
          existingHandle: fileHandleRef.current,
          forceSaveAs: options?.forceSaveAs,
          useFilePicker: true,
          suggestedFileName: linkedFileName || getSuggestedModelingHtmlFileName(),
        });

        if (res.cancelled) {
          await persistLocal(snapshot);
          const msg = 'HTML 파일 저장이 취소되었습니다. 변경 내용은 브라우저에 보관됩니다.';
          showSaveBanner('info', msg);
          return { ok: false, cancelled: true, message: msg };
        }

        if (res.ok) {
          if (res.handle) {
            fileHandleRef.current = res.handle;
          }
          if (res.fileName) {
            setLinkedFileName(res.fileName);
          }

          if (res.savedDirect) {
            // File on disk was directly overwritten: clean up old snapshot draft and align snapshot IDs
            const prevSnapId = embeddedSnapshotIdRef.current;
            const prevKey = `${STORAGE_PREFIX}${prevSnapId}`;
            try {
              localStorage.removeItem(prevKey);
            } catch {
              // ignore storage cleanup errors
            }
            void deleteStandaloneDraftFromIdb(prevKey);
            if (res.snapshotId) {
              embeddedSnapshotIdRef.current = res.snapshotId;
              activeSnapshotIdRef.current = res.snapshotId;
            }
          } else {
            // Browser downloaded a copy instead of overwriting the currently open file in place:
            // keep localStorage + IndexedDB synced under the currently open file's snapshotId
            // so reopening or refreshing THIS .html file ALSO preserves all saved changes.
            await persistLocal(snapshot);
          }

          setHasUnsavedHtmlChanges(false);
          setJustSavedHtml(true);
          window.setTimeout(() => setJustSavedHtml(false), 2000);
          showSaveBanner('success', res.message);
          return { ok: true, message: res.message };
        }

        showSaveBanner('error', res.message);
        return { ok: false, message: res.message };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : '모델링 HTML 저장 중 오류가 발생했습니다.';
        showSaveBanner('error', msg);
        return { ok: false, message: msg };
      } finally {
        savingHtmlLockRef.current = false;
        setExportingModelingHtml(false);
      }
    },
    [linkedFileName, persistLocal, showSaveBanner]
  );

  const handleSaveNow = useCallback(async (): Promise<{
    ok: boolean;
    mode: 'cloud' | 'local';
    message: string;
  }> => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    await new Promise((r) => window.setTimeout(r, 40));

    await persistLocal(latestDataRef.current);
    setHasUnsavedHtmlChanges(false);
    setJustSavedHtml(true);
    window.setTimeout(() => setJustSavedHtml(false), 2000);
    const msg = '현재 작업 내용이 브라우저에 즉시 저장되었습니다.';
    showSaveBanner('success', msg);
    return {
      ok: true,
      mode: 'local',
      message: msg,
    };
  }, [persistLocal, showSaveBanner]);

  // Intercept Ctrl+S / Cmd+S to save directly without opening an OS folder dialog
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveNow]);

  // Warn before closing tab if there are edits not yet saved
  useEffect(() => {
    if (!hasUnsavedHtmlChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedHtmlChanges]);

  const handleExport = async (format: ExportFormat) => {
    setExportingFormat(format);
    try {
      await exportCurrentView(format, {
        data: latestDataRef.current,
        activeMenu: 'SIM',
        simTab,
        setTab: 'projects',
        selectedGear,
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportModelingHtml = async (): Promise<{ ok: boolean; message: string }> => {
    const res = await saveToHtmlFile({ forceSaveAs: true });
    if (res.cancelled) {
      return { ok: true, message: '다른 이름으로 HTML 저장이 취소되었습니다.' };
    }
    return { ok: res.ok, message: res.message };
  };

  const handleExportModelingJson = (): { ok: boolean; message: string } => {
    const res = exportModelingJsonFile(latestDataRef.current, {
      simTab,
      selectedGearId: selectedGear?.id,
    });
    return { ok: res.ok, message: res.message };
  };

  const handleExportPartJson = (gearId: string): { ok: boolean; message: string } => {
    const res = exportSinglePartJsonFile(latestDataRef.current, gearId);
    return { ok: res.ok, message: res.message };
  };

  const handleImportModelingJson = (
    imported: ParsedModelingJsonImport,
    mode: 'replace' | 'merge' | 'replace-part',
    targetGearId?: string
  ): { ok: boolean; message: string } => {
    const { nextData, nextSelectedGearId, importedCount, updatedPartName } =
      applyModelingJsonToAppData(latestDataRef.current, imported, mode, targetGearId);
    updateAppData(() => nextData);
    setSelectedGearId(nextSelectedGearId);
    return {
      ok: true,
      message:
        mode === 'replace-part'
          ? `"${updatedPartName || '선택 부품'}" 데이터를 .json 파일로 업데이트했습니다.`
          : mode === 'replace'
          ? `모델링 데이터(${importedCount}개 부품)를 .json 파일로 교체했습니다.`
          : importedCount === 1 && updatedPartName
          ? `"${updatedPartName}" 부품을 .json 파일에서 추가했습니다.`
          : `기존 부품에 ${importedCount}개 부품을 .json 파일에서 추가했습니다.`,
    };
  };

  const applyImageToTarget = (shapeId: string, dataUrl: string) => {
    const target = imageModalTarget;
    if (!target) return;
    updateAppData((prev) => ({
      ...prev,
      gears: prev.gears.map((g) => {
        if (g.id !== target.gearId) return g;
        if (target.kind === 'productImage') {
          return { ...g, productImageId: shapeId, productImageUrl: dataUrl };
        }
        if (target.kind === 'heatPart') {
          return { ...g, heatImageId: shapeId, heatImageUrl: dataUrl };
        }
        return {
          ...g,
          heatEntries: g.heatEntries.map((h) =>
            h.id === target.heatEntryId ? { ...h, imageId: shapeId, imageUrl: dataUrl } : h
          ),
        };
      }),
    }));
  };

  const handleSelectNewImage = (resized: {
    dataUrl: string;
    width: number;
    height: number;
    name: string;
  }) => {
    const target = imageModalTarget;
    if (!target) return;
    const newShape: ShapeAsset = {
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: resized.name,
      dataUrl: resized.dataUrl,
      width: resized.width,
      height: resized.height,
      sourceMenu: target.sourceLabel,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    updateAppData((prev) => ({
      ...prev,
      shapes: [newShape, ...prev.shapes],
    }));
    applyImageToTarget(newShape.id, newShape.dataUrl);
    setImageModalTarget(null);
  };

  const handleSelectExistingShape = (shape: ShapeAsset) => {
    applyImageToTarget(shape.id, shape.dataUrl);
    setImageModalTarget(null);
  };

  const breadcrumb = getViewTitle({
    data,
    activeMenu: 'SIM',
    simTab,
    setTab: 'projects',
    selectedGear,
  });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Standalone Modeling Top Header */}
      <header className="no-print sticky top-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1580px] h-full mx-auto px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {data.settings.showCiInHeader && data.settings.ciLogoDataUrl ? (
              <img
                src={data.settings.ciLogoDataUrl}
                alt={data.settings.ciName || 'CI'}
                className="h-7 max-w-[100px] object-contain shrink-0"
              />
            ) : (
              <div
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0"
              >
                AG
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
                  A.GEAR 모델링
                </span>
                <span className="hidden sm:inline text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  로컬 단독 실행판
                </span>
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate hidden md:block">
                {breadcrumb}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLineSettingsModalOpen(true)}
              title="기어 지름선 및 시뮬레이션 선 색상·굵기 설정"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">치수선 스타일</span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateAppData((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, darkMode: !prev.settings.darkMode },
                }))
              }
              title={data.settings.darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-400 cursor-pointer"
            >
              {data.settings.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block" />

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport('PDF')}
              title="현재 모델링 화면 PDF 출력"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400 disabled:opacity-50 cursor-pointer"
            >
              {exportingFormat === 'PDF' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-rose-500" />
              )}
              <span className="hidden md:inline">PDF</span>
            </button>

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport('PPT')}
              title="현재 모델링 화면 PPT 출력"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400 disabled:opacity-50 cursor-pointer"
            >
              {exportingFormat === 'PPT' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Presentation className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span className="hidden md:inline">PPT</span>
            </button>

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport('EXCEL')}
              title="기어 제원 Excel 출력"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400 disabled:opacity-50 cursor-pointer"
            >
              {exportingFormat === 'EXCEL' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span className="hidden md:inline">Excel</span>
            </button>

            <button
              type="button"
              disabled={exportingModelingHtml}
              onClick={() => void saveToHtmlFile({ forceSaveAs: false })}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              title={
                linkedFileName
                  ? `${linkedFileName} 파일에 현재 수정된 모델링 데이터를 저장합니다 (Ctrl+S)`
                  : '현재 수정된 모델링 데이터를 .HTML 파일에 직접 저장합니다 (Ctrl+S)'
              }
              className="relative inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {exportingModelingHtml ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : justSavedHtml ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{justSavedHtml ? '저장됨' : '.HTML 저장'}</span>
              {hasUnsavedHtmlChanges && !exportingModelingHtml && !justSavedHtml && (
                <span
                  aria-label="저장되지 않은 변경사항 있음"
                  className="w-1.5 h-1.5 rounded-full bg-amber-300 ring-2 ring-white/40 ml-0.5"
                />
              )}
            </button>

            <button
              type="button"
              disabled={exportingModelingHtml}
              onClick={() => void saveToHtmlFile({ forceSaveAs: true })}
              title="현재 모델링 데이터를 새 이름의 .HTML 파일로 저장합니다"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">다른 이름으로</span>
            </button>
          </div>
        </div>
      </header>

      {saveBanner && (
        <div className="no-print fixed bottom-4 right-4 z-50 max-w-md pointer-events-auto">
          <div
            className={`px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-medium flex items-center gap-2 backdrop-blur ${
              saveBanner.tone === 'success'
                ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : saveBanner.tone === 'error'
                  ? 'bg-rose-50/95 dark:bg-rose-950/95 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-slate-900/95 dark:bg-slate-800/95 border-slate-700 text-white'
            }`}
          >
            {saveBanner.tone === 'success' && <Check className="w-3.5 h-3.5 shrink-0" />}
            <span>{saveBanner.text}</span>
          </div>
        </div>
      )}

      {/* Main Modeling Workspace */}
      <main
        id="agear-export-root"
        className="flex-1 w-full max-w-[1580px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-16 md:pb-8"
      >
        <SimSection
          gears={data.gears}
          projects={data.projects}
          modules={data.modules}
          simTab={simTab}
          onChangeSimTab={setSimTab}
          selectedGearId={selectedGear?.id || ''}
          onSelectGearId={setSelectedGearId}
          onAddGear={handleAddGear}
          onDuplicateGear={handleDuplicateGear}
          onDeleteGear={handleDeleteGear}
          onUpdateGear={handleUpdateGear}
          onReorderGears={handleReorderGears}
          accentColor={data.settings.accentColor}
          diameterLineStyles={data.settings.diameterLineStyles}
          pinStyleSettings={data.settings.pinStyleSettings}
          onOpenLineSettings={() => setLineSettingsModalOpen(true)}
          onSaveNow={handleSaveNow}
          onExportModelingHtml={handleExportModelingHtml}
          exportingModelingHtml={exportingModelingHtml}
          onExportModelingJson={handleExportModelingJson}
          onExportPartJson={handleExportPartJson}
          onImportModelingJson={handleImportModelingJson}
          shapes={data.shapes}
          onOpenProductImageModal={(gearId, label) =>
            setImageModalTarget({
              kind: 'productImage',
              gearId,
              sourceLabel: `제품 이미지 · ${label}`,
            })
          }
          onOpenHeatPartImageModal={(gearId, label) =>
            setImageModalTarget({
              kind: 'heatPart',
              gearId,
              sourceLabel: `열처리 도면 · ${label}`,
            })
          }
          onOpenHeatImageModal={(gearId, heatEntryId, label) =>
            setImageModalTarget({
              kind: 'heat',
              gearId,
              heatEntryId,
              sourceLabel: `열처리 변화량 · ${label}`,
            })
          }
          onExportHeatReport={(format) => handleExport(format)}
          requireUnlock={requireUnlock}
        />
      </main>

      <PrintReportView
        data={data}
        activeMenu="SIM"
        simTab={simTab}
        setTab="projects"
        selectedGear={selectedGear}
      />

      <DiameterLineSettingsModal
        isOpen={lineSettingsModalOpen}
        diameterLineStyles={data.settings.diameterLineStyles}
        onClose={() => setLineSettingsModalOpen(false)}
        requireUnlock={requireUnlock}
        onChangeLineStyles={(nextStyles) => {
          updateAppData((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              diameterLineStyles: nextStyles,
            },
          }));
        }}
      />

      <ImageInputModal
        isOpen={!!imageModalTarget}
        sourceMenuLabel={imageModalTarget?.sourceLabel || ''}
        shapes={data.shapes}
        maxWidth={880}
        maxHeight={660}
        onClose={() => setImageModalTarget(null)}
        onSelectNewImage={handleSelectNewImage}
        onSelectExistingShape={handleSelectExistingShape}
      />
    </div>
  );
}
