import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { DEFAULT_APP_DATA } from './data/defaultData';
import { REF_STD_CATALOG_VERSION, syncBuiltInRefStandards } from './data/defaultReferences';
import {
  encodeMfgGroupName,
  getMfgItemSubTab,
  isMfgDrawingItem,
  MFG_CATALOG_VERSION,
  stripMfgDrawingPrefix,
  syncBuiltInMfgItems,
} from './data/defaultMfgProcesses';
import { BASIC_CATALOG_VERSION, syncBuiltInBasicItems } from './data/defaultBasicGuides';
import { auth, signInWithGoogle, signOutFirebase } from './firebase';
import {
  ensurePublicWorkspaceSeeded,
  ensureUserWorkspace,
  isWorkspacePublisherUser,
  loadPublicWorkspaceFromFirestore,
  loadWorkspaceFromFirestore,
  publishWorkspaceToPublicFirestore,
  PublicAppDataPatch,
  replaceWorkspaceInFirestore,
  saveFullWorkspaceToFirestore,
  subscribeToPublicWorkspace,
  subscribeToWorkspace,
  syncAppDataDiff,
  syncPublicWorkspaceDiff,
} from './services/firestoreSync';
import {
  AppData,
  ExportFormat,
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  MainMenuKey,
  MasterSearchResult,
  MfgSubTab,
  NamedOption,
  NoteItem,
  PartIOInfo,
  RefItem,
  RefSubTab,
  SetSubTab,
  ShapeAsset,
  SimSubTab,
} from './types/gear';
import {
  cleanIOInfo,
  cloneGearSpecs,
  cloneIOInfo,
  createDefaultGearSpecs,
} from './utils/gearPartHelpers';
import { generateSampleGearParts } from './utils/samplePartsGenerator';
import {
  exportCurrentView,
  exportNoteItemToPpt,
  exportStandaloneAppHtml,
  exportStandaloneModelingHtml,
  FileSystemFileHandleLike,
  FullStandaloneMeta,
  getSuggestedFullHtmlFileName,
  getViewTitle,
  syncEmbeddedFullWorkspaceInDom,
} from './utils/exportUtils';
import {
  applyModelingJsonToAppData,
  exportModelingJsonFile,
  exportSinglePartJsonFile,
  ParsedModelingJsonImport,
} from './utils/modelingJson';
import { exportSingleNoteToPdf } from './utils/screenExport';
import { PlatformShell } from './components/PlatformShell';
import { NoteAccordionSection } from './components/NoteAccordionSection';
import { SimSection } from './components/SimSection';
import { RefSection } from './components/RefSection';
import { SetSection } from './components/SetSection';
import { DiameterLineSettingsModal } from './components/DiameterLineSettingsModal';
import { ImageInputModal } from './components/ImageInputModal';
import { PasswordModal } from './components/PasswordModal';
import { PrintReportView } from './components/PrintReportView';
import {
  clearWorkspaceLocal,
  deleteStandaloneDraftFromIdb,
  getLocalWorkspaceMeta,
  loadStandaloneDraftFromIdb,
  loadWorkspaceRecordFromIndexedDB,
  rehydrateWorkspaceImages,
  saveStandaloneDraftToIdb,
  saveWorkspaceLocal,
  STORAGE_KEY,
} from './utils/localStorageDb';

function mergeWithDefaultData(parsed: Partial<AppData>): AppData {
  const mergedGears = (parsed.gears ?? DEFAULT_APP_DATA.gears).map((g) => {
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
  return rehydrateWorkspaceImages({
    ...DEFAULT_APP_DATA,
    ...parsed,
    gears: mergedGears,
    settings: {
      ...DEFAULT_APP_DATA.settings,
      ...(parsed.settings || {}),
    },
  });
}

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

const UNLOCK_STORAGE_KEY = 'agear_edit_unlocked_session_v1';

function loadInitialUnlockState(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const FULL_STANDALONE_STORAGE_PREFIX = 'agear_full_standalone_';

interface StoredFullStandaloneDraft {
  snapshotId: string;
  savedAt: number;
  data: AppData;
}

function isFullStandaloneRuntime(): boolean {
  try {
    const win = window as Window & {
      __AGEAR_STANDALONE__?: boolean;
      __AGEAR_STANDALONE_MODE__?: string;
    };
    return Boolean(win.__AGEAR_STANDALONE__ && win.__AGEAR_STANDALONE_MODE__ !== 'modeling');
  } catch {
    return false;
  }
}

function getEmbeddedStandaloneMeta(): FullStandaloneMeta {
  try {
    const meta = (window as Window & { __AGEAR_EMBEDDED_META__?: Partial<FullStandaloneMeta> })
      .__AGEAR_EMBEDDED_META__;
    if (meta && typeof meta.snapshotId === 'string' && meta.snapshotId.trim()) {
      return {
        snapshotId: meta.snapshotId,
        savedAt: typeof meta.savedAt === 'number' && Number.isFinite(meta.savedAt) ? meta.savedAt : 0,
      };
    }
  } catch {
    // ignore
  }
  // Stable fallback key for older full standalone HTML exports without __AGEAR_EMBEDDED_META__
  const pathKey = (() => {
    try {
      return (window.location.pathname || 'default').replace(/[^a-zA-Z0-9가-힣._-]/g, '_').slice(-64);
    } catch {
      return 'default';
    }
  })();
  return { snapshotId: `legacy_${pathKey}`, savedAt: 0 };
}

function getEmbeddedStandaloneWorkspace(): Partial<AppData> | null {
  try {
    const embedded = (window as Window & { __AGEAR_EMBEDDED_WORKSPACE__?: Partial<AppData> })
      .__AGEAR_EMBEDDED_WORKSPACE__;
    if (embedded && typeof embedded === 'object' && Array.isArray(embedded.gears)) {
      return embedded;
    }
  } catch {
    // ignore
  }
  return null;
}

const INSPECTION_THEME_MIGRATION_KEY = 'agear_inspection_theme_v1';

function loadInitialData(): AppData {
  const embedded = getEmbeddedStandaloneWorkspace();
  if (embedded) {
    const meta = getEmbeddedStandaloneMeta();
    try {
      const rawDraft = localStorage.getItem(`${FULL_STANDALONE_STORAGE_PREFIX}${meta.snapshotId}`);
      if (rawDraft) {
        const parsedDraft = JSON.parse(rawDraft) as Partial<StoredFullStandaloneDraft>;
        const draftSavedAt =
          typeof parsedDraft?.savedAt === 'number' && Number.isFinite(parsedDraft.savedAt)
            ? parsedDraft.savedAt
            : 0;
        if (
          parsedDraft?.data &&
          Array.isArray(parsedDraft.data.gears) &&
          parsedDraft.snapshotId === meta.snapshotId &&
          draftSavedAt > meta.savedAt
        ) {
          return mergeWithDefaultData(parsedDraft.data);
        }
      }
    } catch {
      // fall back to embedded snapshot
    }
    return mergeWithDefaultData(embedded);
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_DATA;
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const merged = mergeWithDefaultData(parsed);
    if (!localStorage.getItem(INSPECTION_THEME_MIGRATION_KEY)) {
      localStorage.setItem(INSPECTION_THEME_MIGRATION_KEY, '1');
      if (merged.settings.accentColor?.toLowerCase() === '#2563eb') {
        return {
          ...merged,
          settings: {
            ...merged.settings,
            accentColor: '#1e3a5f',
          },
        };
      }
    }
    return merged;
  } catch {
    return DEFAULT_APP_DATA;
  }
}

export default function App() {
  const [data, setData] = useState<AppData>(loadInitialData);
  const [activeMenu, setActiveMenu] = useState<MainMenuKey>('SIM');
  const [mfgTab, setMfgTab] = useState<MfgSubTab>('production');
  const [simTab, setSimTab] = useState<SimSubTab>('design');
  const [refTab, setRefTab] = useState<RefSubTab>('class');
  const [setTab, setSetTab] = useState<SetSubTab>('projects');
  const [setColorSubTab, setSetColorSubTab] = useState<'theme' | 'numbering'>('theme');
  const [basicGroupFilter, setBasicGroupFilter] = useState<string>('all');
  const [mfgGroupFilter, setMfgGroupFilter] = useState<string>('all');
  const [selectedGearId, setSelectedGearId] = useState<string>(
    () => (data.gears.find((g) => !g.excludedFromReview) || data.gears[0])?.id || ''
  );

  // Firebase Auth & Cloud Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [cloudReady, setCloudReady] = useState<boolean>(false);
  const [publicCloudReady, setPublicCloudReady] = useState<boolean>(false);
  const [cloudBusy, setCloudBusy] = useState<'save' | 'load' | null>(null);
  const [exportingHtmlApp, setExportingHtmlApp] = useState<boolean>(false);
  const [exportingModelingHtml, setExportingModelingHtml] = useState<boolean>(false);
  const [lastCloudSavedAt, setLastCloudSavedAt] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string>('');

  // GitHub Backend OAuth Session Token (memory-only, never stored in localStorage)
  const [githubSessionToken, setGithubSessionToken] = useState<string | null>(null);

  const isStandaloneHtml = useMemo(() => isFullStandaloneRuntime(), []);
  const standaloneMetaInit = useMemo(() => getEmbeddedStandaloneMeta(), []);
  const standaloneSnapshotIdRef = useRef<string>(standaloneMetaInit.snapshotId);
  const standaloneFileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const [standaloneFileName, setStandaloneFileName] = useState<string | null>(() =>
    isFullStandaloneRuntime() && window.location.protocol === 'file:'
      ? getSuggestedFullHtmlFileName()
      : null
  );
  const [standaloneSaveToast, setStandaloneSaveToast] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const standaloneToastTimerRef = useRef<number | null>(null);
  const standaloneSavingLockRef = useRef<boolean>(false);

  const showStandaloneToast = useCallback((tone: 'success' | 'info' | 'error', text: string) => {
    setStandaloneSaveToast({ tone, text });
    if (standaloneToastTimerRef.current !== null) {
      window.clearTimeout(standaloneToastTimerRef.current);
    }
    standaloneToastTimerRef.current = window.setTimeout(() => {
      setStandaloneSaveToast(null);
      standaloneToastTimerRef.current = null;
    }, 4500);
  }, []);

  const persistFullStandaloneDraft = useCallback((snapshot: AppData): Promise<boolean> => {
    const snapId = standaloneSnapshotIdRef.current;
    const savedAt = Date.now();
    const record: StoredFullStandaloneDraft = {
      snapshotId: snapId,
      savedAt,
      data: snapshot,
    };
    syncEmbeddedFullWorkspaceInDom(snapshot, { snapshotId: snapId, savedAt });
    const key = `${FULL_STANDALONE_STORAGE_PREFIX}${snapId}`;
    let savedLs = false;
    try {
      localStorage.setItem(key, JSON.stringify(record));
      savedLs = true;
    } catch {
      savedLs = false;
    }
    return saveStandaloneDraftToIdb(key, record).then((savedIdb) => savedLs || savedIdb);
  }, []);

  const initialLocalMeta = useMemo(() => getLocalWorkspaceMeta(), []);
  const lastSyncedRef = useRef<AppData>(data);
  const latestDataRef = useRef<AppData>(data);
  const syncTimerRef = useRef<number | null>(null);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightSyncCountRef = useRef<number>(0);
  const hasLocalMutationRef = useRef<boolean>(false);
  const hasLocalUserEditsRef = useRef<boolean>(initialLocalMeta.userModified);
  const localSavedAtRef = useRef<number>(initialLocalMeta.savedAt);
  const hasUnsyncedLocalRef = useRef<boolean>(false);
  const cloudHydratedRef = useRef<boolean>(false);
  const authUserRef = useRef<User | null>(authUser);
  const cloudReadyRef = useRef<boolean>(cloudReady);
  const publicCloudReadyRef = useRef<boolean>(publicCloudReady);
  latestDataRef.current = data;
  authUserRef.current = authUser;
  cloudReadyRef.current = cloudReady;
  publicCloudReadyRef.current = publicCloudReady;

  // Highlighted ID from Master Search
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Password Lock State (persisted once unlocked and synced across all pages/tabs)
  const [isUnlocked, setIsUnlocked] = useState<boolean>(loadInitialUnlockState);
  const isUnlockedRef = useRef<boolean>(isUnlocked);
  isUnlockedRef.current = isUnlocked;
  const [pwModalState, setPwModalState] = useState<{
    open: boolean;
    desc?: string;
    pendingAction?: () => void;
  }>({ open: false });

  const setUnlockPersisted = useCallback((unlocked: boolean) => {
    isUnlockedRef.current = unlocked;
    setIsUnlocked(unlocked);
    try {
      if (unlocked) {
        sessionStorage.setItem(UNLOCK_STORAGE_KEY, '1');
      } else {
        sessionStorage.removeItem(UNLOCK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  // Image Input Modal Target
  const [imageModalTarget, setImageModalTarget] = useState<{
    kind: 'basic' | 'mfg' | 'shape' | 'ci' | 'slideBg' | 'heat' | 'heatPart' | 'productImage';
    itemId?: string;
    gearId?: string;
    heatEntryId?: string;
    sourceLabel: string;
  } | null>(null);

  // Diameter & Simulation Line Settings Popup Modal
  const [lineSettingsModalOpen, setLineSettingsModalOpen] = useState(false);

  // Per-item PDF print target for BASIC HTML slide export
  const [singleNotePrintTarget, setSingleNotePrintTarget] = useState<NoteItem | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const singlePrintFallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleAfterPrint = () => {
      if (singlePrintFallbackTimerRef.current !== null) {
        window.clearTimeout(singlePrintFallbackTimerRef.current);
        singlePrintFallbackTimerRef.current = null;
      }
      setSingleNotePrintTarget(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      if (singlePrintFallbackTimerRef.current !== null) {
        window.clearTimeout(singlePrintFallbackTimerRef.current);
      }
    };
  }, []);

  // Hydrate full workspace from IndexedDB on initial mount (recovers images even when localStorage hits 5MB quota),
  // or load ./published-workspace.json on static GitHub Pages hosting when no local edits exist yet.
  useEffect(() => {
    let cancelled = false;
    // When opened as a standalone exported .html with embedded data, check IndexedDB for newer edits saved for this file
    if (getEmbeddedStandaloneWorkspace()) {
      const snapId = standaloneSnapshotIdRef.current;
      const key = `${FULL_STANDALONE_STORAGE_PREFIX}${snapId}`;
      let baselineSavedAt = standaloneMetaInit.savedAt;
      try {
        const lsRaw = localStorage.getItem(key);
        if (lsRaw) {
          const lsParsed = JSON.parse(lsRaw) as Partial<StoredFullStandaloneDraft>;
          if (typeof lsParsed?.savedAt === 'number' && lsParsed.savedAt > baselineSavedAt) {
            baselineSavedAt = lsParsed.savedAt;
          }
        }
      } catch {
        // ignore
      }
      void loadStandaloneDraftFromIdb<StoredFullStandaloneDraft>(key).then((idbDraft) => {
        if (cancelled || hasLocalMutationRef.current || !idbDraft) return;
        const idbSavedAt = typeof idbDraft.savedAt === 'number' ? idbDraft.savedAt : 0;
        if (
          idbDraft.snapshotId === snapId &&
          idbDraft.data &&
          Array.isArray(idbDraft.data.gears) &&
          idbSavedAt > baselineSavedAt
        ) {
          const hydrated = mergeWithDefaultData(idbDraft.data);
          latestDataRef.current = hydrated;
          lastSyncedRef.current = hydrated;
          setData(hydrated);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    void loadWorkspaceRecordFromIndexedDB().then(async (idbRec) => {
      if (cancelled || hasLocalMutationRef.current || cloudHydratedRef.current) {
        return;
      }
      let hasLocalStorageSnapshot = false;
      try {
        hasLocalStorageSnapshot = Boolean(localStorage.getItem(STORAGE_KEY));
      } catch {
        hasLocalStorageSnapshot = false;
      }

      if (idbRec) {
        if (idbRec.userModified) {
          hasLocalUserEditsRef.current = true;
        }
        // Only apply IndexedDB snapshot when localStorage has no snapshot or IDB is at least as fresh
        if (!hasLocalStorageSnapshot || idbRec.savedAt >= localSavedAtRef.current) {
          const hydrated = mergeWithDefaultData(idbRec.data);
          localSavedAtRef.current = Math.max(localSavedAtRef.current, idbRec.savedAt);
          latestDataRef.current = hydrated;
          lastSyncedRef.current = hydrated;
          setData(hydrated);
        }
        return;
      }
      if (hasLocalStorageSnapshot) return;
      try {
        const res = await fetch('./published-workspace.json', { cache: 'no-cache' });
        if (!res.ok) return;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return;
        const parsed = (await res.json()) as Partial<AppData>;
        if (
          cancelled ||
          hasLocalMutationRef.current ||
          hasLocalUserEditsRef.current ||
          cloudHydratedRef.current ||
          !Array.isArray(parsed.gears) ||
          !parsed.settings
        ) {
          return;
        }
        const hydrated = mergeWithDefaultData(parsed);
        latestDataRef.current = hydrated;
        lastSyncedRef.current = hydrated;
        setData(hydrated);
        if (hydrated.gears[0]?.id) {
          setSelectedGearId(hydrated.gears[0].id);
        }
      } catch {
        // Ignore when published-workspace.json is absent
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Firebase Auth Listener & Automatic Google Firestore DB Connection (Private + Public Viewer Auto-Hydration)
  useEffect(() => {
    if (isStandaloneHtml) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    let unsubFirestore: (() => void) | null = null;
    let unsubPublic: (() => void) | null = null;

    const applyPublicPatch = (patch: PublicAppDataPatch) => {
      // Never overwrite user's locally saved or in-session edits with the read-only public mirror
      if (
        !active ||
        authUserRef.current?.emailVerified ||
        hasLocalMutationRef.current ||
        hasLocalUserEditsRef.current
      ) {
        return;
      }
      const hasAnyField =
        patch.basicItems !== undefined ||
        patch.mfgItems !== undefined ||
        patch.gears !== undefined ||
        patch.refItems !== undefined ||
        patch.projects !== undefined ||
        patch.modules !== undefined ||
        patch.shapes !== undefined ||
        patch.settings !== undefined;
      if (!hasAnyField) return;
      cloudHydratedRef.current = true;
      setPublicCloudReady(true);
      setData((prev) => {
        const next: AppData = mergeWithDefaultData({
          ...prev,
          ...patch,
          settings: patch.settings
            ? {
                ...prev.settings,
                ...patch.settings,
                password: prev.settings.password || DEFAULT_APP_DATA.settings.password,
              }
            : prev.settings,
        });
        latestDataRef.current = next;
        lastSyncedRef.current = next;
        void saveWorkspaceLocal(next, { userModified: false });
        return next;
      });
    };

    const startPublicAutoSync = () => {
      if (unsubPublic) return;
      // If user already has locally saved edits in this browser, preserve them and skip auto-overwriting from public mirror
      if (hasLocalUserEditsRef.current || hasLocalMutationRef.current) {
        setPublicCloudReady(true);
        return;
      }
      void loadPublicWorkspaceFromFirestore().then((patch) => {
        if (
          patch &&
          active &&
          !authUserRef.current?.emailVerified &&
          !hasLocalMutationRef.current &&
          !hasLocalUserEditsRef.current
        ) {
          applyPublicPatch(patch);
        }
      });
      unsubPublic = subscribeToPublicWorkspace(
        (patch) => {
          applyPublicPatch(patch);
        },
        (connected) => {
          if (active && connected && !authUserRef.current?.emailVerified) {
            setPublicCloudReady(true);
          }
        }
      );
    };

    const stopPublicAutoSync = () => {
      if (unsubPublic) {
        unsubPublic();
        unsubPublic = null;
      }
      setPublicCloudReady(false);
    };

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (unsubFirestore) {
        unsubFirestore();
        unsubFirestore = null;
      }

      setAuthUser(user);
      setAuthLoading(false);
      setCloudReady(false);
      hasUnsyncedLocalRef.current = false;

      if (user && user.emailVerified) {
        stopPublicAutoSync();
        cloudHydratedRef.current = false;
        try {
          await ensureUserWorkspace(user, latestDataRef.current);
          if (!active) return;

          // Atomic one-shot hydration immediately on auth resolution
          const initialPatch = await loadWorkspaceFromFirestore(user.uid);
          if (!active) return;

          const cloudBaseline = mergeWithDefaultData({
            ...latestDataRef.current,
            ...initialPatch,
            settings: initialPatch.settings
              ? { ...latestDataRef.current.settings, ...initialPatch.settings }
              : latestDataRef.current.settings,
          });

          let hydratedSnapshot = cloudBaseline;
          const preserveLocalEdits = hasLocalMutationRef.current || hasLocalUserEditsRef.current;

          if (!preserveLocalEdits) {
            cloudHydratedRef.current = true;
            latestDataRef.current = cloudBaseline;
            lastSyncedRef.current = cloudBaseline;
            setData(cloudBaseline);
            void saveWorkspaceLocal(cloudBaseline, { userModified: false });
          } else {
            // Keep user's local edits and compute diff against the real cloud baseline
            hydratedSnapshot = latestDataRef.current;
            lastSyncedRef.current = cloudBaseline;
            hasUnsyncedLocalRef.current = true;
          }

          cloudReadyRef.current = true;
          setCloudReady(true);

          if (preserveLocalEdits) {
            // Immediately push preserved local edits up to Firestore so they survive reloads
            void flushCloudSync(hydratedSnapshot).catch((err) => {
              if (active) {
                setAuthError(
                  err instanceof Error
                    ? `로컬 변경사항 클라우드 반영 오류: ${err.message}`
                    : '로컬 변경사항을 클라우드에 반영하지 못했습니다.'
                );
              }
            });
          } else if (isWorkspacePublisherUser(user)) {
            // Automatically seed/sync read-only public mirror when workspace owner connects
            void ensurePublicWorkspaceSeeded(user, hydratedSnapshot);
          }

          unsubFirestore = subscribeToWorkspace(user.uid, (patch) => {
            if (!active) return;
            cloudHydratedRef.current = true;
            setCloudReady(true);
            // Never let an in-flight or stale server echo clobber uncommitted local edits/images
            if (
              syncTimerRef.current !== null ||
              inFlightSyncCountRef.current > 0 ||
              hasUnsyncedLocalRef.current
            ) {
              return;
            }
            setData((prev) => {
              const next: AppData = rehydrateWorkspaceImages({
                ...prev,
                ...patch,
                settings: patch.settings ? { ...prev.settings, ...patch.settings } : prev.settings,
              });
              latestDataRef.current = next;
              lastSyncedRef.current = next;
              void saveWorkspaceLocal(next, { userModified: false });
              return next;
            });
          });
        } catch (err) {
          if (active) {
            setAuthError(err instanceof Error ? err.message : '클라우드 연결 중 오류가 발생했습니다.');
          }
        }
      } else {
        startPublicAutoSync();
      }
    });

    return () => {
      active = false;
      unsubAuth();
      if (unsubFirestore) unsubFirestore();
      stopPublicAutoSync();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One-time non-destructive upgrade of built-in ISO/AGMA gear standards into existing workspaces
  // (runs after initial cloud/local hydration so Firestore data isn't blocked and custom user items stay intact)
  useEffect(() => {
    if (authLoading) return;
    if (getEmbeddedStandaloneWorkspace()) return;
    const syncFlagKey = `agear_ref_std_sync_${REF_STD_CATALOG_VERSION}`;
    try {
      if (localStorage.getItem(syncFlagKey) === '1') return;
    } catch {
      return;
    }
    const isSignedInVerified = Boolean(authUser && authUser.emailVerified);
    if (isSignedInVerified && !cloudReady) return;

    const applyOnce = () => {
      try {
        if (localStorage.getItem(syncFlagKey) === '1') return;
      } catch {
        return;
      }
      const res = syncBuiltInRefStandards(latestDataRef.current.refItems);
      try {
        localStorage.setItem(syncFlagKey, '1');
      } catch {
        // ignore storage flag error
      }
      if (res.hasChanges) {
        updateAppData((prev) => ({
          ...prev,
          refItems: syncBuiltInRefStandards(prev.refItems).items,
        }));
      }
    };

    if (isSignedInVerified || publicCloudReady) {
      applyOnce();
      return;
    }
    const timer = window.setTimeout(applyOnce, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authUser, cloudReady, publicCloudReady]);

  // One-time non-destructive upgrade of comprehensive gear manufacturing guides into existing workspaces
  useEffect(() => {
    if (authLoading) return;
    if (getEmbeddedStandaloneWorkspace()) return;
    const syncFlagKey = `agear_mfg_catalog_sync_${MFG_CATALOG_VERSION}`;
    try {
      if (localStorage.getItem(syncFlagKey) === '1') return;
    } catch {
      return;
    }
    const isSignedInVerified = Boolean(authUser && authUser.emailVerified);
    if (isSignedInVerified && !cloudReady) return;

    const applyOnce = () => {
      try {
        if (localStorage.getItem(syncFlagKey) === '1') return;
      } catch {
        return;
      }
      const res = syncBuiltInMfgItems(latestDataRef.current.mfgItems);
      try {
        localStorage.setItem(syncFlagKey, '1');
      } catch {
        // ignore storage flag error
      }
      if (res.hasChanges) {
        updateAppData((prev) => ({
          ...prev,
          mfgItems: syncBuiltInMfgItems(prev.mfgItems).items,
        }));
      }
    };

    if (isSignedInVerified || publicCloudReady) {
      applyOnce();
      return;
    }
    const timer = window.setTimeout(applyOnce, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authUser, cloudReady, publicCloudReady]);

  const mfgCatalogSync = useMemo(
    () => syncBuiltInMfgItems(data.mfgItems),
    [data.mfgItems]
  );

  const mfgDrawingCount = useMemo(
    () => data.mfgItems.filter((it) => isMfgDrawingItem(it)).length,
    [data.mfgItems]
  );

  const mfgProductionCount = data.mfgItems.length - mfgDrawingCount;

  const visibleMfgItems = useMemo(() => {
    if (mfgTab === 'drawing') {
      return data.mfgItems
        .filter((it) => isMfgDrawingItem(it))
        .map((it) => ({
          ...it,
          groupName: stripMfgDrawingPrefix(it.groupName),
        }));
    }
    return data.mfgItems.filter((it) => !isMfgDrawingItem(it));
  }, [data.mfgItems, mfgTab]);

  const basicCategories = useMemo(() => {
    const map = new Map<string, number>();
    data.basicItems.forEach((it) => {
      const name = (it.groupName || '').trim() || '기본 그룹';
      map.set(name, (map.get(name) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [data.basicItems]);

  const mfgCategories = useMemo(() => {
    const map = new Map<string, number>();
    visibleMfgItems.forEach((it) => {
      const name = (it.groupName || '').trim() || '기본 그룹';
      map.set(name, (map.get(name) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [visibleMfgItems]);

  useEffect(() => {
    setMfgGroupFilter('all');
  }, [mfgTab]);

  const effectiveBasicGroupFilter =
    basicGroupFilter === 'all' || basicCategories.some((c) => c.name === basicGroupFilter)
      ? basicGroupFilter
      : 'all';

  const effectiveMfgGroupFilter =
    mfgGroupFilter === 'all' || mfgCategories.some((c) => c.name === mfgGroupFilter)
      ? mfgGroupFilter
      : 'all';

  // One-time non-destructive upgrade of comprehensive gear fundamentals training guides into existing workspaces
  useEffect(() => {
    if (authLoading) return;
    if (getEmbeddedStandaloneWorkspace()) return;
    const syncFlagKey = `agear_basic_catalog_sync_${BASIC_CATALOG_VERSION}`;
    try {
      if (localStorage.getItem(syncFlagKey) === '1') return;
    } catch {
      return;
    }
    const isSignedInVerified = Boolean(authUser && authUser.emailVerified);
    if (isSignedInVerified && !cloudReady) return;

    const applyOnce = () => {
      try {
        if (localStorage.getItem(syncFlagKey) === '1') return;
      } catch {
        return;
      }
      const res = syncBuiltInBasicItems(latestDataRef.current.basicItems);
      try {
        localStorage.setItem(syncFlagKey, '1');
      } catch {
        // ignore storage flag error
      }
      if (res.hasChanges) {
        updateAppData((prev) => ({
          ...prev,
          basicItems: syncBuiltInBasicItems(prev.basicItems).items,
        }));
      }
    };

    if (isSignedInVerified || publicCloudReady) {
      applyOnce();
      return;
    }
    const timer = window.setTimeout(applyOnce, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authUser, cloudReady, publicCloudReady]);

  const basicCatalogSync = useMemo(
    () => syncBuiltInBasicItems(data.basicItems),
    [data.basicItems]
  );

  // Listen for GitHub OAuth popup callback message
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const isTrustedOrigin =
        event.origin === window.location.origin ||
        /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(event.origin) ||
        /^http:\/\/localhost(:\d+)?$/i.test(event.origin);
      if (!isTrustedOrigin) return;
      if (
        event.data &&
        typeof event.data === 'object' &&
        event.data.type === 'GITHUB_OAUTH_SUCCESS' &&
        typeof event.data.sessionToken === 'string'
      ) {
        setGithubSessionToken(event.data.sessionToken);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Keep local browser snapshot synced whenever state mutates (skip initial mount to avoid overwriting stored timestamps)
  const didMountPersistRef = useRef(false);
  useEffect(() => {
    if (!didMountPersistRef.current) {
      didMountPersistRef.current = true;
      return;
    }
    if (isStandaloneHtml) {
      void persistFullStandaloneDraft(data);
    } else {
      void saveWorkspaceLocal(data, { userModified: hasLocalUserEditsRef.current });
    }
  }, [data, isStandaloneHtml, persistFullStandaloneDraft]);

  // Apply Accent Color & Dark Mode to documentElement
  useEffect(() => {
    const root = document.documentElement;
    const accent = data.settings.accentColor || '#1e3a5f';
    root.style.setProperty('--agear-accent', accent);
    const hexMatch = /^#?([0-9a-f]{6})$/i.exec(accent.trim());
    if (hexMatch) {
      const n = parseInt(hexMatch[1], 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      root.style.setProperty('--agear-accent-soft', `rgba(${r}, ${g}, ${b}, 0.08)`);
      root.style.setProperty('--agear-accent-ring', `rgba(${r}, ${g}, ${b}, 0.22)`);
    }
    if (data.settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [data.settings.accentColor, data.settings.darkMode]);

  // Ensure selectedGearId stays valid
  useEffect(() => {
    if (data.gears.length > 0 && !data.gears.some((g) => g.id === selectedGearId)) {
      const firstActive = data.gears.find((g) => !g.excludedFromReview) || data.gears[0];
      setSelectedGearId(firstActive.id);
    }
  }, [data.gears, selectedGearId]);

  const flushCloudSync = (targetState: AppData): Promise<void> => {
    const currentUser = authUserRef.current;
    if (!currentUser || !currentUser.emailVerified || !cloudReadyRef.current) {
      return Promise.resolve();
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const uid = currentUser.uid;
    inFlightSyncCountRef.current += 1;

    const task = syncQueueRef.current
      .catch(() => {})
      .then(async () => {
        const prevSynced = lastSyncedRef.current;
        await syncAppDataDiff(uid, prevSynced, targetState);
        if (isWorkspacePublisherUser(currentUser)) {
          await syncPublicWorkspaceDiff(currentUser, prevSynced, targetState);
        }
        lastSyncedRef.current = targetState;
        if (latestDataRef.current === targetState) {
          hasUnsyncedLocalRef.current = false;
          hasLocalUserEditsRef.current = false;
          void saveWorkspaceLocal(targetState, { userModified: false });
        }
        setLastCloudSavedAt(new Date().toLocaleTimeString('ko-KR'));
      })
      .finally(() => {
        inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
      });

    syncQueueRef.current = task.catch(() => {});
    return task;
  };

  const scheduleCloudSync = (nextState: AppData) => {
    const currentUser = authUserRef.current;
    if (!currentUser || !currentUser.emailVerified || !cloudReadyRef.current) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void flushCloudSync(nextState).catch((err) => {
        setAuthError(
          err instanceof Error
            ? `클라우드 저장 중 오류가 발생했습니다: ${err.message}`
            : '클라우드 저장 중 오류가 발생했습니다.'
        );
      });
    }, 300);
  };

  const updateAppData = (
    updater: (prev: AppData) => AppData,
    options?: { skipDebounceSync?: boolean }
  ): AppData => {
    hasLocalMutationRef.current = true;
    hasLocalUserEditsRef.current = true;
    if (authUserRef.current && authUserRef.current.emailVerified && cloudReadyRef.current) {
      hasUnsyncedLocalRef.current = true;
    }
    const next = updater(latestDataRef.current);
    latestDataRef.current = next;
    // Write synchronously to localStorage (and asynchronously to IndexedDB) right away
    void saveWorkspaceLocal(next, { userModified: true });
    setData(next);
    if (!options?.skipDebounceSync) {
      scheduleCloudSync(next);
    }
    return next;
  };

  const replaceAppData = (next: AppData) => {
    hasLocalMutationRef.current = true;
    hasLocalUserEditsRef.current = true;
    hasUnsyncedLocalRef.current = true;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    latestDataRef.current = next;
    setData(next);
    void saveWorkspaceLocal(next, { userModified: true });
    const currentUser = authUserRef.current;
    if (currentUser && currentUser.emailVerified && cloudReadyRef.current) {
      inFlightSyncCountRef.current += 1;
      void replaceWorkspaceInFirestore(currentUser.uid, next)
        .then(async () => {
          if (isWorkspacePublisherUser(currentUser)) {
            await publishWorkspaceToPublicFirestore(currentUser, next);
          }
          lastSyncedRef.current = next;
          if (latestDataRef.current === next) {
            hasUnsyncedLocalRef.current = false;
            hasLocalUserEditsRef.current = false;
            void saveWorkspaceLocal(next, { userModified: false });
          }
        })
        .catch((err) => {
          setAuthError(
            err instanceof Error
              ? `클라우드 전체 저장 실패: ${err.message}`
              : '클라우드 전체 저장에 실패했습니다.'
          );
        })
        .finally(() => {
          inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
        });
    } else {
      hasUnsyncedLocalRef.current = false;
    }
  };

  const handleSaveStandaloneFullHtml = useCallback(
    async (options?: {
      forceSaveAs?: boolean;
    }): Promise<{ ok: boolean; cancelled?: boolean; message: string }> => {
      if (standaloneSavingLockRef.current) {
        return { ok: false, message: 'HTML 파일 저장이 이미 진행 중입니다.' };
      }
      standaloneSavingLockRef.current = true;
      setExportingHtmlApp(true);
      try {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        await new Promise((r) => window.setTimeout(r, 40));

        const snapshot = latestDataRef.current;
        await persistFullStandaloneDraft(snapshot);

        const res = await exportStandaloneAppHtml(snapshot, {
          existingHandle: standaloneFileHandleRef.current,
          forceSaveAs: options?.forceSaveAs,
          useFilePicker: true,
          suggestedFileName: standaloneFileName || getSuggestedFullHtmlFileName(),
        });

        if (res.cancelled) {
          await persistFullStandaloneDraft(snapshot);
          const msg = 'HTML 파일 저장이 취소되었습니다. 변경 내용은 브라우저에 보관됩니다.';
          showStandaloneToast('info', msg);
          return { ok: false, cancelled: true, message: msg };
        }

        if (res.ok) {
          if (res.handle) {
            standaloneFileHandleRef.current = res.handle;
          }
          if (res.fileName) {
            setStandaloneFileName(res.fileName);
          }
          if (res.savedDirect) {
            const prevKey = `${FULL_STANDALONE_STORAGE_PREFIX}${standaloneSnapshotIdRef.current}`;
            try {
              localStorage.removeItem(prevKey);
            } catch {
              // ignore
            }
            void deleteStandaloneDraftFromIdb(prevKey);
            if (res.snapshotId) {
              standaloneSnapshotIdRef.current = res.snapshotId;
            }
          } else {
            await persistFullStandaloneDraft(snapshot);
          }
          showStandaloneToast('success', res.message);
          return { ok: true, message: res.message };
        }

        showStandaloneToast('error', res.message);
        return { ok: false, message: res.message };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'HTML 저장 중 오류가 발생했습니다.';
        showStandaloneToast('error', msg);
        return { ok: false, message: msg };
      } finally {
        standaloneSavingLockRef.current = false;
        setExportingHtmlApp(false);
      }
    },
    [persistFullStandaloneDraft, showStandaloneToast, standaloneFileName]
  );

  const handleSaveNow = useCallback(async (): Promise<{
    ok: boolean;
    mode: 'cloud' | 'local';
    message: string;
  }> => {
    // Allow any focused input to blur & commit its value before reading latest state
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    await new Promise((r) => window.setTimeout(r, 40));

    const snapshot = latestDataRef.current;

    if (isStandaloneHtml) {
      await persistFullStandaloneDraft(snapshot);
      const msg = '현재 작업 내용이 브라우저에 즉시 저장되었습니다.';
      showStandaloneToast('success', msg);
      return {
        ok: true,
        mode: 'local',
        message: msg,
      };
    }

    hasLocalUserEditsRef.current = true;
    const localRes = await saveWorkspaceLocal(snapshot, { userModified: true });

    if (authUserRef.current && authUserRef.current.emailVerified && cloudReadyRef.current) {
      try {
        setAuthError('');
        await flushCloudSync(snapshot);
        const msg = '클라우드 및 로컬에 저장되었습니다.';
        showStandaloneToast('success', msg);
        return {
          ok: true,
          mode: 'cloud',
          message: msg,
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '클라우드 저장에 실패했습니다.';
        setAuthError(`클라우드 저장 오류: ${errMsg}`);
        const msg = `클라우드 저장 실패 (로컬 저장 ${localRes.ok ? '완료' : '실패'}): ${errMsg}`;
        showStandaloneToast('error', msg);
        return {
          ok: false,
          mode: 'cloud',
          message: msg,
        };
      }
    }

    if (localRes.ok) {
      const msg = '로컬 브라우저에 즉시 저장되었습니다.';
      showStandaloneToast('success', msg);
      return {
        ok: true,
        mode: 'local',
        message: msg,
      };
    }

    const failMsg = '브라우저 저장 공간이 부족하여 저장하지 못했습니다.';
    showStandaloneToast('error', failMsg);
    return {
      ok: false,
      mode: 'local',
      message: failMsg,
    };
  }, [isStandaloneHtml, persistFullStandaloneDraft, showStandaloneToast]);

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

  const selectedGear = useMemo(
    () =>
      data.gears.find((g) => g.id === selectedGearId) ||
      data.gears.find((g) => !g.excludedFromReview) ||
      data.gears[0],
    [data.gears, selectedGearId]
  );

  // Password gate wrapper (uses synchronous ref so unlocking once unlocks every page immediately)
  const requireUnlock = useCallback((action: () => void, desc?: string) => {
    if (!latestDataRef.current.settings.requirePasswordOnEdit || isUnlockedRef.current) {
      action();
      return;
    }
    setPwModalState({
      open: true,
      desc,
      pendingAction: action,
    });
  }, []);

  const handleForceSaveToFirebase = async (): Promise<{ ok: boolean; message: string }> => {
    const currentUser = authUserRef.current;
    if (!currentUser || !currentUser.emailVerified) {
      return { ok: false, message: '먼저 Google 계정으로 로그인해 주세요.' };
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    await new Promise((r) => window.setTimeout(r, 30));

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    const snapshot = latestDataRef.current;
    setCloudBusy('save');
    setAuthError('');
    inFlightSyncCountRef.current += 1;
    try {
      await saveWorkspaceLocal(snapshot, { userModified: false });
      await saveFullWorkspaceToFirestore(currentUser, snapshot);
      if (isWorkspacePublisherUser(currentUser)) {
        await publishWorkspaceToPublicFirestore(currentUser, snapshot);
      }
      lastSyncedRef.current = snapshot;
      if (latestDataRef.current === snapshot) {
        hasUnsyncedLocalRef.current = false;
        hasLocalUserEditsRef.current = false;
      }
      setCloudReady(true);
      const nowLabel = new Date().toLocaleTimeString('ko-KR');
      setLastCloudSavedAt(nowLabel);
      return {
        ok: true,
        message: `Firebase DB에 전체 데이터를 저장했습니다 (${nowLabel} · 기어 ${snapshot.gears.length}건, BASIC ${snapshot.basicItems.length}건, MFG ${snapshot.mfgItems.length}건).`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase DB 저장 중 오류가 발생했습니다.';
      setAuthError(`Firebase DB 저장 오류: ${msg}`);
      return { ok: false, message: `Firebase DB 저장 실패: ${msg}` };
    } finally {
      inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
      setCloudBusy(null);
    }
  };

  const handleReloadFromFirebase = async (): Promise<{ ok: boolean; message: string }> => {
    const currentUser = authUserRef.current;
    if (!currentUser || !currentUser.emailVerified) {
      return { ok: false, message: '먼저 Google 계정으로 로그인해 주세요.' };
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    setCloudBusy('load');
    setAuthError('');
    try {
      const patch = await loadWorkspaceFromFirestore(currentUser.uid);
      const hydrated = mergeWithDefaultData({
        ...latestDataRef.current,
        ...patch,
        settings: patch.settings
          ? { ...latestDataRef.current.settings, ...patch.settings }
          : latestDataRef.current.settings,
      });
      hasLocalMutationRef.current = false;
      hasLocalUserEditsRef.current = false;
      hasUnsyncedLocalRef.current = false;
      cloudHydratedRef.current = true;
      latestDataRef.current = hydrated;
      lastSyncedRef.current = hydrated;
      setData(hydrated);
      setCloudReady(true);
      await saveWorkspaceLocal(hydrated, { userModified: false });
      return {
        ok: true,
        message: `Firebase DB에서 최신 데이터를 불러왔습니다 (기어 ${hydrated.gears.length}건, BASIC ${hydrated.basicItems.length}건, MFG ${hydrated.mfgItems.length}건).`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase DB 불러오기 중 오류가 발생했습니다.';
      setAuthError(`Firebase DB 불러오기 오류: ${msg}`);
      return { ok: false, message: `Firebase DB 불러오기 실패: ${msg}` };
    } finally {
      setCloudBusy(null);
    }
  };

  const handleReloadPublicFromFirebase = async (): Promise<{ ok: boolean; message: string }> => {
    setCloudBusy('load');
    setAuthError('');
    try {
      const patch = await loadPublicWorkspaceFromFirestore();
      if (!patch) {
        return {
          ok: false,
          message: '아직 공유된 Google DB 데이터가 없습니다. 관리자 계정 로그인 후 DB 저장을 실행해 주세요.',
        };
      }
      const hydrated = mergeWithDefaultData({
        ...latestDataRef.current,
        ...patch,
        settings: patch.settings
          ? {
              ...latestDataRef.current.settings,
              ...patch.settings,
              password: latestDataRef.current.settings.password || DEFAULT_APP_DATA.settings.password,
            }
          : latestDataRef.current.settings,
      });
      hasLocalMutationRef.current = false;
      hasLocalUserEditsRef.current = false;
      hasUnsyncedLocalRef.current = false;
      cloudHydratedRef.current = true;
      latestDataRef.current = hydrated;
      lastSyncedRef.current = hydrated;
      setData(hydrated);
      setPublicCloudReady(true);
      await saveWorkspaceLocal(hydrated, { userModified: false });
      return {
        ok: true,
        message: `Google DB에서 최신 뷰어 데이터를 동기화했습니다 (기어 ${hydrated.gears.length}건, BASIC ${hydrated.basicItems.length}건, MFG ${hydrated.mfgItems.length}건).`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google DB 동기화 중 오류가 발생했습니다.';
      return { ok: false, message: `Google DB 동기화 실패: ${msg}` };
    } finally {
      setCloudBusy(null);
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      const combined = `${code} ${rawMsg}`;

      if (/unauthorized-domain/i.test(combined)) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `현재 도메인(${host})이 Firebase 승인 도메인에 등록되지 않았습니다. Firebase Console → Authentication → Settings → Authorized domains에 '${host}'를 추가한 뒤 다시 시도해 주세요.`
        );
      } else if (/popup-blocked/i.test(combined)) {
        setAuthError(
          '브라우저에서 로그인 팝업이 차단되었습니다. 주소창의 팝업 차단을 해제한 뒤 다시 로그인해 주세요.'
        );
      } else if (/popup-closed-by-user|cancelled-popup-request/i.test(combined)) {
        setAuthError('로그인이 취소되었습니다. 다시 로그인하려면 버튼을 클릭해 주세요.');
      } else if (/network-request-failed/i.test(combined)) {
        setAuthError('네트워크 연결이 불안정합니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
      } else if (/internal-error/i.test(combined)) {
        setAuthError(
          '로그인 창을 열지 못했습니다. 팝업 차단 설정이나 네트워크·브라우저 보안 상태를 확인해 주세요.'
        );
      } else {
        setAuthError('Google 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      }
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    await signOutFirebase();
    setCloudReady(false);
    setLastCloudSavedAt(null);
  };

  // Master Search across all menus
  const searchResults = useMemo<MasterSearchResult[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: MasterSearchResult[] = [];

    data.basicItems.forEach((it) => {
      const hay = `${it.groupName || ''} ${it.title} ${it.content}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-basic-${it.id}`,
          menu: 'BASIC',
          itemId: it.id,
          title: it.title,
          subtitle: `BASIC · ${it.groupName?.trim() || '기어 기본'}`,
          snippet: it.content.slice(0, 80),
        });
      }
    });

    data.mfgItems.forEach((it) => {
      const hay = `${it.groupName || ''} ${it.title} ${it.content}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-mfg-${it.id}`,
          menu: 'MFG',
          itemId: it.id,
          title: it.title,
          subtitle: `MFG · ${it.groupName?.trim() || '제조 검토'}`,
          snippet: it.content.slice(0, 80),
        });
      }
    });

    data.gears.forEach((g) => {
      const hay = `${g.project} ${g.moduleName} ${g.partNumber || ''} ${g.gearName} ${g.gearType}`.toLowerCase();
      const htMatch = g.heatEntries.some(
        (h) =>
          h.label.toLowerCase().includes(q) ||
          (h.batchNo || '').toLowerCase().includes(q)
      );
      if (hay.includes(q) || htMatch) {
        results.push({
          id: `sr-gear-${g.id}`,
          menu: 'SIM',
          subTab: htMatch && !hay.includes(q) ? 'heat' : 'design',
          itemId: g.id,
          title: `${g.partNumber ? `[${g.partNumber}] ` : ''}${g.gearName} (${g.gearType})`,
          subtitle: `MODEL · ${g.project}`,
          snippet: `${g.moduleName} · m=${g.specs.module}, z=${g.specs.teeth}`,
        });
      }
    });

    data.refItems.forEach((r) => {
      const hay = `${r.code} ${r.category} ${r.title} ${r.content}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `sr-ref-${r.id}`,
          menu: 'REF',
          itemId: r.id,
          title: `${r.code} — ${r.title}`,
          subtitle: `REF · ${r.category}`,
          snippet: r.content.slice(0, 80),
        });
      }
    });

    data.projects.forEach((p) => {
      if (p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q)) {
        results.push({
          id: `sr-proj-${p.id}`,
          menu: 'SET',
          subTab: 'projects',
          itemId: p.id,
          title: p.name,
          subtitle: 'SET · 사업',
          snippet: p.description || '',
        });
      }
    });

    data.modules.forEach((m) => {
      if (m.name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q)) {
        results.push({
          id: `sr-mod-${m.id}`,
          menu: 'SET',
          subTab: 'modules',
          itemId: m.id,
          title: m.name,
          subtitle: 'SET · 모듈',
          snippet: m.description || '',
        });
      }
    });

    data.shapes.forEach((s) => {
      if (s.name.toLowerCase().includes(q) || s.sourceMenu.toLowerCase().includes(q)) {
        results.push({
          id: `sr-shape-${s.id}`,
          menu: 'SET',
          subTab: 'shapes',
          itemId: s.id,
          title: s.name,
          subtitle: 'SET · 형상',
          snippet: `${s.width}×${s.height} · ${s.sourceMenu}`,
        });
      }
    });

    return results.slice(0, 20);
  }, [searchQuery, data]);

  const handleSelectSearchResult = (res: MasterSearchResult) => {
    setActiveMenu(res.menu);
    if (res.menu === 'MFG') {
      const target = data.mfgItems.find((it) => it.id === res.itemId);
      if (target) {
        setMfgTab(getMfgItemSubTab(target));
      }
    } else if (res.menu === 'SIM') {
      setSelectedGearId(res.itemId);
      setSimTab((res.subTab as SimSubTab) || 'design');
    } else if (res.menu === 'REF') {
      setRefTab('standard');
    } else if (res.menu === 'SET' && res.subTab) {
      setSetTab(res.subTab as SetSubTab);
    }
    setHighlightedId(res.itemId);
    setTimeout(() => setHighlightedId(null), 3500);
  };

  // Export handler
  const handleExport = async (format: ExportFormat) => {
    if (singleNotePrintTarget) {
      setSingleNotePrintTarget(null);
    }
    if (format === 'HTML_APP') {
      setExportingHtmlApp(true);
      setExportingFormat('HTML_APP');
      try {
        await exportCurrentView(format, {
          data,
          activeMenu,
          mfgTab,
          simTab,
          setTab,
          refTab,
          selectedGear,
        });
      } finally {
        setExportingHtmlApp(false);
        setExportingFormat(null);
      }
      return;
    }
    setExportingFormat(format);
    try {
      await exportCurrentView(format, {
        data,
        activeMenu,
        mfgTab,
        simTab,
        setTab,
        refTab,
        selectedGear,
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportStandaloneHtml = async (): Promise<{ ok: boolean; message: string }> => {
    if (isStandaloneHtml) {
      const res = await handleSaveStandaloneFullHtml({ forceSaveAs: true });
      return { ok: res.ok || Boolean(res.cancelled), message: res.message };
    }
    setExportingHtmlApp(true);
    try {
      const res = await exportStandaloneAppHtml(latestDataRef.current);
      if (!res.ok) {
        await exportCurrentView('HTML_REPORT', {
          data: latestDataRef.current,
          activeMenu,
          mfgTab,
          simTab,
          setTab,
          refTab,
          selectedGear,
        });
      }
      return { ok: true, message: res.message };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'HTML 출력 중 오류가 발생했습니다.',
      };
    } finally {
      setExportingHtmlApp(false);
    }
  };

  const handleExportModelingHtml = async (): Promise<{ ok: boolean; message: string }> => {
    setExportingModelingHtml(true);
    try {
      const res = await exportStandaloneModelingHtml(latestDataRef.current, {
        simTab,
        selectedGearId: selectedGear?.id,
      });
      return { ok: res.ok, message: res.message };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : '모델링 HTML 내보내기 중 오류가 발생했습니다.',
      };
    } finally {
      setExportingModelingHtml(false);
    }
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
    replaceAppData(nextData);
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

  const handleExportSingleNotePpt = async (item: NoteItem) => {
    setExportingFormat('PPT');
    try {
      await exportNoteItemToPpt(item, data.settings);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportSingleNotePdf = (item: NoteItem) => {
    setExportingFormat('PDF');
    void exportSingleNoteToPdf(item, data.settings).finally(() => {
      setExportingFormat(null);
    });
  };

  // Note items CRUD (BASIC / MFG)
  const handleAddNote = (key: 'basicItems' | 'mfgItems', defaultTitle: string, groupName?: string) => {
    const cleanGroup = (groupName || '').trim().slice(0, 100) || '기본 그룹';
    const existingInGroup = data[key].filter(
      (it) => ((it.groupName || '').trim() || '기본 그룹') === cleanGroup
    ).length;
    const now = Date.now();
    const defaultSlideSize = data.settings.slideSettings?.defaultSlideSize || '16:9';
    const newItem: NoteItem = {
      id: `${key}-${now}`,
      groupName: cleanGroup,
      title: `${defaultTitle} ${existingInGroup + 1}`,
      content: '',
      slideSize: defaultSlideSize,
      htmlPages: [{ id: `pg-${now}`, title: '', html: '' }],
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    updateAppData((prev) => ({
      ...prev,
      [key]: [...prev[key], newItem],
    }));
    setHighlightedId(newItem.id);
  };

  const handleRenameNoteGroup = (
    key: 'basicItems' | 'mfgItems',
    oldGroupName: string,
    newGroupName: string
  ) => {
    const cleanNew = newGroupName.trim().slice(0, 100);
    if (!cleanNew || cleanNew === oldGroupName) return;
    const today = new Date().toISOString().slice(0, 10);
    updateAppData((prev) => ({
      ...prev,
      [key]: prev[key].map((item) => {
        const currentGroup = (item.groupName || '').trim() || '기본 그룹';
        return currentGroup === oldGroupName
          ? { ...item, groupName: cleanNew, updatedAt: today }
          : item;
      }),
    }));
  };

  const handleUpdateNote = (key: 'basicItems' | 'mfgItems', id: string, patch: Partial<NoteItem>) => {
    updateAppData((prev) => ({
      ...prev,
      [key]: prev[key].map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : item
      ),
    }));
  };

  const handleDeleteNote = (key: 'basicItems' | 'mfgItems', id: string) => {
    updateAppData((prev) => ({
      ...prev,
      [key]: prev[key].filter((item) => item.id !== id),
    }));
  };

  const handleReorderNotes = (key: 'basicItems' | 'mfgItems', from: number, to: number) => {
    updateAppData((prev) => {
      const copy = [...prev[key]];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return { ...prev, [key]: copy };
    });
  };

  // Gear Part CRUD
  const handleAddGear = (payload: {
    project: string;
    moduleName: string;
    partNumber?: string;
    gearName: string;
    gearType: GearType;
    initialGears?: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }>;
    ioInfo?: PartIOInfo;
  }) => {
    const now = Date.now();
    const partId = `gear-${now}`;
    const rawList: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }> =
      payload.initialGears && payload.initialGears.length > 0
        ? payload.initialGears
        : [{ label: '기어 1', gearType: payload.gearType }];

    const subGears: GearElement[] = rawList.slice(0, 20).map((item, idx) => ({
      id: `${partId}-g${idx + 1}`,
      label: item.label.trim().slice(0, 80) || `기어 ${idx + 1}`,
      gearType: item.gearType,
      specs: item.specs ? cloneGearSpecs(item.specs) : createDefaultGearSpecs(item.gearType),
    }));

    const primary = subGears[0];
    const cleanProject = payload.project.trim().slice(0, 120) || '기본 사업';
    const cleanModule = payload.moduleName.trim().slice(0, 120) || '기본 모듈';
    const newGear: GearPart = {
      id: partId,
      project: cleanProject,
      moduleName: cleanModule,
      partNumber: (payload.partNumber || '').trim().slice(0, 80),
      gearName: payload.gearName,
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
      projects: ensureNamedOption(prev.projects, cleanProject, 'projects'),
      modules: ensureNamedOption(prev.modules, cleanModule, 'modules'),
      gears: [...prev.gears, newGear],
    }));
    setSelectedGearId(newGear.id);
  };

  const handleDuplicateGear = (id: string) => {
    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const duplicatedId = `gear-${now}-${rand}`;

    updateAppData((prev) => {
      const sourceIdx = prev.gears.findIndex((g) => g.id === id);
      if (sourceIdx === -1) return prev;
      const source = prev.gears[sourceIdx];

      const existingNames = new Set(prev.gears.map((g) => g.gearName));
      let nextName = `${source.gearName} (복사)`.slice(0, 120);
      if (existingNames.has(nextName)) {
        let seq = 2;
        while (existingNames.has(`${source.gearName} (복사 ${seq})`.slice(0, 120))) {
          seq += 1;
        }
        nextName = `${source.gearName} (복사 ${seq})`.slice(0, 120);
      }

      const rawPartNo = (source.partNumber || '').trim();
      let nextPartNumber = '';
      if (rawPartNo) {
        const existingPartNumbers = new Set(prev.gears.map((g) => (g.partNumber || '').trim()));
        let candidate = `${rawPartNo}-COPY`.slice(0, 80);
        if (existingPartNumbers.has(candidate)) {
          let seq = 2;
          while (existingPartNumbers.has(`${rawPartNo}-COPY${seq}`.slice(0, 80))) {
            seq += 1;
          }
          candidate = `${rawPartNo}-COPY${seq}`.slice(0, 80);
        }
        nextPartNumber = candidate;
      }

      const clonedSubGears =
        source.subGears && source.subGears.length > 0
          ? source.subGears.map((el, idx) => ({
              id: `${duplicatedId}-g${idx + 1}`,
              label: el.label,
              gearType: el.gearType,
              specs: cloneGearSpecs(el.specs),
            }))
          : undefined;

      const duplicated: GearPart = {
        ...source,
        id: duplicatedId,
        partNumber: nextPartNumber,
        gearName: nextName,
        specs: clonedSubGears ? clonedSubGears[0].specs : cloneGearSpecs(source.specs),
        gearType: clonedSubGears ? clonedSubGears[0].gearType : source.gearType,
        subGears: clonedSubGears,
        ioInfo: cloneIOInfo(source.ioInfo),
        excludedFromReview: false,
        toolDesigns: source.toolDesigns
          ? source.toolDesigns.map((td, i) => ({
              ...td,
              id: `tool-${now}-${i}-${rand}`,
              linkedGear: { ...td.linkedGear, partId: duplicatedId, gearName: nextName },
              hobSpecs: td.hobSpecs ? { ...td.hobSpecs } : undefined,
            }))
          : undefined,
        heatEntries: source.heatEntries.map((h, i) => ({
          ...h,
          id: `ht-${now}-${i}-${rand}`,
        })),
        compEntries: source.compEntries.map((c, i) => ({
          ...c,
          id: `cp-${now}-${i}-${rand}`,
        })),
        createdAt: new Date().toISOString().slice(0, 10),
      };

      const nextGears = [...prev.gears];
      nextGears.splice(sourceIdx + 1, 0, duplicated);
      return {
        ...prev,
        gears: nextGears,
      };
    });

    setSelectedGearId(duplicatedId);
  };

  const handleDeleteGear = (id: string) => {
    updateAppData((prev) => {
      const nextGears = prev.gears.filter((g) => g.id !== id);
      if (selectedGearId === id) {
        const fallback = nextGears.find((g) => !g.excludedFromReview) || nextGears[0];
        setSelectedGearId(fallback?.id || '');
      }
      return {
        ...prev,
        gears: nextGears,
      };
    });
  };

  const handleGenerateSampleParts = (): number => {
    const current = latestDataRef.current;
    const { newGears, newProjects, newModules } = generateSampleGearParts(
      current.gears,
      current.projects,
      current.modules
    );
    updateAppData((prev) => ({
      ...prev,
      projects: [...prev.projects, ...newProjects],
      modules: [...prev.modules, ...newModules],
      gears: [...prev.gears, ...newGears],
    }));
    if (!selectedGearId && newGears.length > 0) {
      setSelectedGearId(newGears[0].id);
    }
    return newGears.length;
  };

  const handleDeleteAllSampleParts = (): number => {
    const current = latestDataRef.current;
    const removedCount = current.gears.filter((g) => g.isSample === true).length;
    if (removedCount === 0) return 0;
    const remaining = current.gears.filter((g) => g.isSample !== true);
    updateAppData((prev) => ({
      ...prev,
      gears: prev.gears.filter((g) => g.isSample !== true),
    }));
    if (selectedGearId && !remaining.some((g) => g.id === selectedGearId)) {
      const fallback = remaining.find((g) => !g.excludedFromReview) || remaining[0];
      setSelectedGearId(fallback?.id || '');
    }
    return removedCount;
  };

  const handleUpdateGear = (id: string, patch: Partial<GearPart>) => {
    updateAppData((prev) => {
      const nextProjects =
        patch.project !== undefined
          ? ensureNamedOption(prev.projects, patch.project, 'projects')
          : prev.projects;
      const nextModules =
        patch.moduleName !== undefined
          ? ensureNamedOption(prev.modules, patch.moduleName, 'modules')
          : prev.modules;
      return {
        ...prev,
        projects: nextProjects,
        modules: nextModules,
        gears: prev.gears.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      };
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

  // REF CRUD
  const handleAddRef = (defaultCategory?: string) => {
    const groupName = (defaultCategory || 'ISO').trim().slice(0, 80) || 'ISO';
    const newRef: RefItem = {
      id: `ref-${Date.now()}`,
      code: `${groupName.split('/')[0].trim()}-NEW`,
      category: groupName,
      title: `새 기어 참조 규격 ${data.refItems.length + 1}`,
      content: '',
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    updateAppData((prev) => ({
      ...prev,
      refItems: [...prev.refItems, newRef],
    }));
    setHighlightedId(newRef.id);
  };

  const handleBulkAddRefs = (newItems: RefItem[]) => {
    if (!newItems.length) return;
    updateAppData((prev) => ({
      ...prev,
      refItems: [...prev.refItems, ...newItems],
    }));
  };

  const handleSyncBuiltInRefs = (nextItems: RefItem[]) => {
    updateAppData((prev) => ({
      ...prev,
      refItems: nextItems,
    }));
  };

  const handleRenameRefGroup = (oldGroup: string, newGroup: string) => {
    const cleaned = newGroup.trim().slice(0, 80);
    if (!cleaned || cleaned === oldGroup) return;
    const today = new Date().toISOString().slice(0, 10);
    updateAppData((prev) => ({
      ...prev,
      refItems: prev.refItems.map((r) => {
        const currentGrp = (r.category || '').trim() || '기타 규격';
        return currentGrp === oldGroup ? { ...r, category: cleaned, updatedAt: today } : r;
      }),
    }));
  };

  const handleMigrateLegacyRefGroups = (updates: Array<{ id: string; category: string }>) => {
    if (!updates.length) return;
    const map = new Map(updates.map((u) => [u.id, u.category]));
    const today = new Date().toISOString().slice(0, 10);
    updateAppData((prev) => ({
      ...prev,
      refItems: prev.refItems.map((r) =>
        map.has(r.id) ? { ...r, category: map.get(r.id)!, updatedAt: today } : r
      ),
    }));
  };

  const handleUpdateRef = (id: string, patch: Partial<RefItem>) => {
    updateAppData((prev) => ({
      ...prev,
      refItems: prev.refItems.map((r) =>
        r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : r
      ),
    }));
  };

  const handleDeleteRef = (id: string) => {
    updateAppData((prev) => ({
      ...prev,
      refItems: prev.refItems.filter((r) => r.id !== id),
    }));
  };

  const handleReorderRefs = (from: number, to: number) => {
    updateAppData((prev) => {
      const copy = [...prev.refItems];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return { ...prev, refItems: copy };
    });
  };

  // Handle Image Selection (Auto-save into SET > 형상 + apply to caller + immediate persistence)
  const handleSelectNewImage = async (resized: {
    dataUrl: string;
    width: number;
    height: number;
    name: string;
  }) => {
    const target = imageModalTarget;
    if (!target) return;
    const today = new Date().toISOString().slice(0, 10);
    const newShape: ShapeAsset = {
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: resized.name,
      dataUrl: resized.dataUrl,
      width: resized.width,
      height: resized.height,
      sourceMenu: target.sourceLabel,
      createdAt: today,
    };

    const next = updateAppData(
      (prev) => {
        const nextShapes = [newShape, ...prev.shapes];
        if (target.kind === 'basic' && target.itemId) {
          return {
            ...prev,
            shapes: nextShapes,
            basicItems: prev.basicItems.map((it) =>
              it.id === target.itemId
                ? { ...it, imageId: newShape.id, imageUrl: newShape.dataUrl, updatedAt: today }
                : it
            ),
          };
        }
        if (target.kind === 'mfg' && target.itemId) {
          return {
            ...prev,
            shapes: nextShapes,
            mfgItems: prev.mfgItems.map((it) =>
              it.id === target.itemId
                ? { ...it, imageId: newShape.id, imageUrl: newShape.dataUrl, updatedAt: today }
                : it
            ),
          };
        }
        if (target.kind === 'ci') {
          return {
            ...prev,
            shapes: nextShapes,
            settings: { ...prev.settings, ciLogoDataUrl: newShape.dataUrl },
          };
        }
        if (target.kind === 'slideBg') {
          return {
            ...prev,
            shapes: nextShapes,
            settings: {
              ...prev.settings,
              slideSettings: {
                backgroundColor: '#ffffff',
                backgroundPattern: 'none',
                backgroundImageOpacity: 0.2,
                headerBgColor: '#0f172a',
                headerTextColor: '#ffffff',
                showHeaderBar: true,
                showAccentBar: true,
                showFooter: true,
                defaultSlideSize: '16:9',
                ...(prev.settings.slideSettings || {}),
                backgroundImageDataUrl: newShape.dataUrl,
              },
            },
          };
        }
        if (target.kind === 'heat' && target.gearId && target.heatEntryId) {
          return {
            ...prev,
            shapes: nextShapes,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? {
                    ...g,
                    heatEntries: g.heatEntries.map((h) =>
                      h.id === target.heatEntryId
                        ? { ...h, imageId: newShape.id, imageUrl: newShape.dataUrl }
                        : h
                    ),
                  }
                : g
            ),
          };
        }
        if (target.kind === 'heatPart' && target.gearId) {
          return {
            ...prev,
            shapes: nextShapes,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? { ...g, heatImageId: newShape.id, heatImageUrl: newShape.dataUrl }
                : g
            ),
          };
        }
        if (target.kind === 'productImage' && target.gearId) {
          return {
            ...prev,
            shapes: nextShapes,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? { ...g, productImageId: newShape.id, productImageUrl: newShape.dataUrl }
                : g
            ),
          };
        }
        return {
          ...prev,
          shapes: nextShapes,
        };
      },
      { skipDebounceSync: true }
    );

    const localRes = await saveWorkspaceLocal(next);
    if (authUserRef.current && authUserRef.current.emailVerified && cloudReadyRef.current) {
      await flushCloudSync(next);
    } else if (!localRes.ok) {
      throw new Error('브라우저 저장소 용량이 부족하여 이미지를 저장할 수 없습니다.');
    }
  };

  const handleSelectExistingShape = async (shape: ShapeAsset) => {
    const target = imageModalTarget;
    if (!target) return;
    const today = new Date().toISOString().slice(0, 10);

    const next = updateAppData(
      (prev) => {
        if (target.kind === 'basic' && target.itemId) {
          return {
            ...prev,
            basicItems: prev.basicItems.map((it) =>
              it.id === target.itemId
                ? { ...it, imageId: shape.id, imageUrl: shape.dataUrl, updatedAt: today }
                : it
            ),
          };
        }
        if (target.kind === 'mfg' && target.itemId) {
          return {
            ...prev,
            mfgItems: prev.mfgItems.map((it) =>
              it.id === target.itemId
                ? { ...it, imageId: shape.id, imageUrl: shape.dataUrl, updatedAt: today }
                : it
            ),
          };
        }
        if (target.kind === 'ci') {
          return {
            ...prev,
            settings: { ...prev.settings, ciLogoDataUrl: shape.dataUrl },
          };
        }
        if (target.kind === 'slideBg') {
          return {
            ...prev,
            settings: {
              ...prev.settings,
              slideSettings: {
                backgroundColor: '#ffffff',
                backgroundPattern: 'none',
                backgroundImageOpacity: 0.2,
                headerBgColor: '#0f172a',
                headerTextColor: '#ffffff',
                showHeaderBar: true,
                showAccentBar: true,
                showFooter: true,
                defaultSlideSize: '16:9',
                ...(prev.settings.slideSettings || {}),
                backgroundImageDataUrl: shape.dataUrl,
              },
            },
          };
        }
        if (target.kind === 'heat' && target.gearId && target.heatEntryId) {
          return {
            ...prev,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? {
                    ...g,
                    heatEntries: g.heatEntries.map((h) =>
                      h.id === target.heatEntryId
                        ? { ...h, imageId: shape.id, imageUrl: shape.dataUrl }
                        : h
                    ),
                  }
                : g
            ),
          };
        }
        if (target.kind === 'heatPart' && target.gearId) {
          return {
            ...prev,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? { ...g, heatImageId: shape.id, heatImageUrl: shape.dataUrl }
                : g
            ),
          };
        }
        if (target.kind === 'productImage' && target.gearId) {
          return {
            ...prev,
            gears: prev.gears.map((g) =>
              g.id === target.gearId
                ? { ...g, productImageId: shape.id, productImageUrl: shape.dataUrl }
                : g
            ),
          };
        }
        return prev;
      },
      { skipDebounceSync: true }
    );

    await saveWorkspaceLocal(next);
    if (authUserRef.current && authUserRef.current.emailVerified && cloudReadyRef.current) {
      try {
        await flushCloudSync(next);
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? `이미지 클라우드 저장 실패: ${err.message}`
            : '이미지 클라우드 저장에 실패했습니다.'
        );
      }
    }
  };

  const currentBreadcrumb = getViewTitle({
    data,
    activeMenu,
    mfgTab,
    simTab,
    setTab,
    refTab,
    selectedGear,
  });

  const handleSelectGearInSidebar = (gearId: string) => {
    setSelectedGearId(gearId);
    setActiveMenu('SIM');
    if (simTab === 'parts' || simTab === 'summary') {
      setSimTab('design');
    }
  };

  return (
    <>
      <PlatformShell
        activeMenu={activeMenu}
        onSelectMenu={setActiveMenu}
        simTab={simTab}
        onChangeSimTab={setSimTab}
        mfgTab={mfgTab}
        onChangeMfgTab={setMfgTab}
        mfgDrawingCount={mfgDrawingCount}
        mfgProductionCount={mfgProductionCount}
        refTab={refTab}
        onChangeRefTab={setRefTab}
        setTab={setTab}
        onChangeSetTab={setSetTab}
        basicCount={data.basicItems.length}
        refCount={data.refItems.length}
        noteCategories={
          activeMenu === 'BASIC'
            ? basicCategories
            : activeMenu === 'MFG'
            ? mfgCategories
            : undefined
        }
        noteTotalCount={
          activeMenu === 'BASIC'
            ? data.basicItems.length
            : activeMenu === 'MFG'
            ? visibleMfgItems.length
            : 0
        }
        activeNoteCategory={
          activeMenu === 'BASIC'
            ? effectiveBasicGroupFilter
            : activeMenu === 'MFG'
            ? effectiveMfgGroupFilter
            : 'all'
        }
        onSelectNoteCategory={(cat) => {
          if (activeMenu === 'BASIC') setBasicGroupFilter(cat);
          else if (activeMenu === 'MFG') setMfgGroupFilter(cat);
        }}
        gears={data.gears}
        selectedGearId={selectedGear?.id || ''}
        onSelectGearInSidebar={handleSelectGearInSidebar}
        settings={data.settings}
        isUnlocked={!data.settings.requirePasswordOnEdit || isUnlocked}
        onRequestUnlock={() => setPwModalState({ open: true })}
        onLock={() => setUnlockPersisted(false)}
        onExport={handleExport}
        exportingFormat={exportingFormat}
        exportingHtmlApp={exportingHtmlApp}
        onOpenExportSettings={() => {
          setActiveMenu('SET');
          setSetTab('export');
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchResults={searchResults}
        onSelectSearchResult={handleSelectSearchResult}
        currentBreadcrumb={currentBreadcrumb}
        authUser={
          authUser
            ? {
                uid: authUser.uid,
                email: authUser.email,
                displayName: authUser.displayName,
                photoURL: authUser.photoURL,
              }
            : null
        }
        authLoading={authLoading}
        publicCloudReady={publicCloudReady}
        cloudSaving={cloudBusy === 'save'}
        lastCloudSavedAt={lastCloudSavedAt}
        onSaveToFirebase={handleForceSaveToFirebase}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        isStandaloneHtml={isStandaloneHtml}
        onSaveNow={handleSaveNow}
        onSaveStandaloneHtml={
          isStandaloneHtml
            ? async () => {
                const res = await handleSaveNow();
                return { ok: res.ok, message: res.message };
              }
            : undefined
        }
        authError={authError}
        onDismissAuthError={() => setAuthError('')}
      >
        {activeMenu === 'BASIC' && (
          <NoteAccordionSection
            title="기어 기본 (Gear basic)"
            items={data.basicItems}
            activeGroupFilter={effectiveBasicGroupFilter}
            onChangeGroupFilter={setBasicGroupFilter}
            highlightedId={highlightedId}
            enableHtmlSlides
            defaultBoardView
            settings={data.settings}
            onAdd={(groupName) => handleAddNote('basicItems', '기어 기본 항목', groupName)}
            onUpdate={(id, patch) => handleUpdateNote('basicItems', id, patch)}
            onRenameGroup={(oldName, newName) => handleRenameNoteGroup('basicItems', oldName, newName)}
            onDelete={(id) => handleDeleteNote('basicItems', id)}
            onReorder={(from, to) => handleReorderNotes('basicItems', from, to)}
            onOpenImageModal={(itemId) =>
              setImageModalTarget({ kind: 'basic', itemId, sourceLabel: 'BASIC' })
            }
            onExportItemPpt={(item) => void handleExportSingleNotePpt(item)}
            onExportItemPdf={handleExportSingleNotePdf}
            catalogSyncLabel={
              basicCatalogSync.hasChanges
                ? `기어 기초 교육 불러오기 (+${basicCatalogSync.addedCount})`
                : undefined
            }
            onSyncCatalog={() => {
              if (!basicCatalogSync.hasChanges) return;
              updateAppData((prev) => ({
                ...prev,
                basicItems: syncBuiltInBasicItems(prev.basicItems).items,
              }));
            }}
            isLocked={data.settings.requirePasswordOnEdit && !isUnlocked}
            requireUnlock={requireUnlock}
          />
        )}

        {activeMenu === 'MFG' && (
          <NoteAccordionSection
            key={`mfg-${mfgTab}`}
            title="제조 공정 (MANUFACTURING)"
            headerSlot={
              <div
                role="tablist"
                aria-label="제조 공정 하위 분류"
                className="inline-flex items-center p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mfgTab === 'production'}
                  onClick={() => setMfgTab('production')}
                  style={mfgTab === 'production' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    mfgTab === 'production'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>제작검토</span>
                  <span className="font-mono-num text-[11px] opacity-80">{mfgProductionCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  disabled={mfgDrawingCount === 0}
                  aria-selected={mfgTab === 'drawing'}
                  aria-disabled={mfgDrawingCount === 0}
                  onClick={() => {
                    if (mfgDrawingCount > 0) setMfgTab('drawing');
                  }}
                  style={mfgTab === 'drawing' && mfgDrawingCount > 0 ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  title={mfgDrawingCount === 0 ? '도면검토 문서는 준비 중입니다.' : '도면검토 보기'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mfgDrawingCount === 0
                      ? 'text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                      : mfgTab === 'drawing'
                        ? 'text-white shadow-xs cursor-pointer'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer'
                  }`}
                >
                  <span>도면검토</span>
                  <span className="font-mono-num text-[11px] opacity-80">
                    {mfgDrawingCount === 0 ? '준비 중' : mfgDrawingCount}
                  </span>
                </button>
              </div>
            }
            items={visibleMfgItems}
            activeGroupFilter={effectiveMfgGroupFilter}
            onChangeGroupFilter={setMfgGroupFilter}
            highlightedId={highlightedId}
            enableHtmlSlides
            defaultBoardView
            settings={data.settings}
            onAdd={(groupName) =>
              handleAddNote(
                'mfgItems',
                mfgTab === 'drawing' ? '도면 검토 항목' : '제작 검토 항목',
                encodeMfgGroupName(mfgTab, groupName)
              )
            }
            onUpdate={(id, patch) =>
              handleUpdateNote(
                'mfgItems',
                id,
                patch.groupName !== undefined
                  ? { ...patch, groupName: encodeMfgGroupName(mfgTab, patch.groupName) }
                  : patch
              )
            }
            onRenameGroup={(oldName, newName) =>
              handleRenameNoteGroup(
                'mfgItems',
                encodeMfgGroupName(mfgTab, oldName),
                encodeMfgGroupName(mfgTab, newName)
              )
            }
            onDelete={(id) => handleDeleteNote('mfgItems', id)}
            onReorder={(fromFilteredIdx, toFilteredIdx) => {
              const fromId = visibleMfgItems[fromFilteredIdx]?.id;
              const toId = visibleMfgItems[toFilteredIdx]?.id;
              if (!fromId || !toId) return;
              const realFrom = data.mfgItems.findIndex((it) => it.id === fromId);
              const realTo = data.mfgItems.findIndex((it) => it.id === toId);
              if (realFrom >= 0 && realTo >= 0 && realFrom !== realTo) {
                handleReorderNotes('mfgItems', realFrom, realTo);
              }
            }}
            onOpenImageModal={(itemId) =>
              setImageModalTarget({
                kind: 'mfg',
                itemId,
                sourceLabel: mfgTab === 'drawing' ? 'MFG > 도면검토' : 'MFG > 제작검토',
              })
            }
            onExportItemPpt={(item) => void handleExportSingleNotePpt(item)}
            onExportItemPdf={handleExportSingleNotePdf}
            catalogSyncLabel={
              mfgTab === 'production' && mfgCatalogSync.hasChanges
                ? `기어 제조법 불러오기 (+${mfgCatalogSync.addedCount})`
                : undefined
            }
            onSyncCatalog={
              mfgTab === 'production'
                ? () => {
                    if (!mfgCatalogSync.hasChanges) return;
                    updateAppData((prev) => ({
                      ...prev,
                      mfgItems: syncBuiltInMfgItems(prev.mfgItems).items,
                    }));
                  }
                : undefined
            }
            isLocked={data.settings.requirePasswordOnEdit && !isUnlocked}
            requireUnlock={requireUnlock}
          />
        )}

        {activeMenu === 'SIM' && (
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
            onOpenPinStyleSettings={() => {
              setActiveMenu('SET');
              setSetTab('color');
              setSetColorSubTab('numbering');
            }}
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
            isLocked={data.settings.requirePasswordOnEdit && !isUnlocked}
            requireUnlock={requireUnlock}
          />
        )}

        {activeMenu === 'REF' && (
          <RefSection
            items={data.refItems}
            refTab={refTab}
            onChangeRefTab={setRefTab}
            highlightedId={highlightedId}
            onAdd={handleAddRef}
            onBulkAdd={handleBulkAddRefs}
            onSyncBuiltInRefs={handleSyncBuiltInRefs}
            onRenameGroup={handleRenameRefGroup}
            onMigrateLegacyGroups={handleMigrateLegacyRefGroups}
            onUpdate={handleUpdateRef}
            onDelete={handleDeleteRef}
            onReorder={handleReorderRefs}
            requireUnlock={requireUnlock}
          />
        )}

        {activeMenu === 'SET' && (
          <SetSection
            data={data}
            setTab={setTab}
            onChangeSetTab={setSetTab}
            colorSubTab={setColorSubTab}
            onChangeColorSubTab={setSetColorSubTab}
            onUpdateData={updateAppData}
            onReplaceWorkspace={replaceAppData}
            onResetData={() => {
              void clearWorkspaceLocal();
              replaceAppData(DEFAULT_APP_DATA);
            }}
            onOpenShapeUploadModal={() =>
              setImageModalTarget({ kind: 'shape', sourceLabel: 'SET > 형상' })
            }
            onOpenCiLogoModal={() =>
              setImageModalTarget({ kind: 'ci', sourceLabel: 'SET > CI' })
            }
            onOpenSlideBgModal={() =>
              setImageModalTarget({ kind: 'slideBg', sourceLabel: 'SET > 슬라이드' })
            }
            onLockNow={() => setUnlockPersisted(false)}
            requireUnlock={requireUnlock}
            authUser={
              authUser
                ? {
                    uid: authUser.uid,
                    email: authUser.email,
                    displayName: authUser.displayName,
                  }
                : null
            }
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            cloudReady={cloudReady}
            publicCloudReady={publicCloudReady}
            cloudBusy={cloudBusy}
            lastCloudSavedAt={lastCloudSavedAt}
            onSaveToFirebase={handleForceSaveToFirebase}
            onReloadFromFirebase={handleReloadFromFirebase}
            onReloadPublicFromFirebase={handleReloadPublicFromFirebase}
            onExportStandaloneHtml={handleExportStandaloneHtml}
            exportingHtmlApp={exportingHtmlApp}
            onExport={handleExport}
            exportingFormat={exportingFormat}
            githubSessionToken={githubSessionToken}
            onSetGithubSessionToken={setGithubSessionToken}
            onGenerateSampleParts={handleGenerateSampleParts}
            onDeleteAllSampleParts={handleDeleteAllSampleParts}
            onDeleteGear={handleDeleteGear}
            onOpenGearInModeling={(gearId, targetSimTab = 'design') => {
              setSelectedGearId(gearId);
              setActiveMenu('SIM');
              setSimTab(targetSimTab);
            }}
          />
        )}
      </PlatformShell>

      {standaloneSaveToast && (
        <div className="no-print fixed bottom-4 right-4 z-50 max-w-md pointer-events-auto">
          <div
            className={`px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-medium flex items-center gap-2 ${
              standaloneSaveToast.tone === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : standaloneSaveToast.tone === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-[#1A2B49] dark:bg-slate-800 border-slate-700 text-white'
            }`}
          >
            <span>{standaloneSaveToast.text}</span>
          </div>
        </div>
      )}

      {/* Print-only View for PDF Export */}
      <PrintReportView
        data={data}
        activeMenu={activeMenu}
        simTab={simTab}
        setTab={setTab}
        selectedGear={selectedGear}
        singleNoteTarget={singleNotePrintTarget}
      />

      {/* Image Input Popup (Ctrl+V Paste, Upload, Auto-Resize & Auto-Save to SET > 형상) */}
      <ImageInputModal
        isOpen={!!imageModalTarget}
        sourceMenuLabel={imageModalTarget?.sourceLabel || ''}
        shapes={data.shapes}
        preferPng={imageModalTarget?.kind === 'ci'}
        maxWidth={imageModalTarget?.kind === 'slideBg' ? 1280 : 880}
        maxHeight={imageModalTarget?.kind === 'slideBg' ? 720 : 660}
        onClose={() => setImageModalTarget(null)}
        onSelectNewImage={handleSelectNewImage}
        onSelectExistingShape={handleSelectExistingShape}
      />

      {/* Diameter & Simulation Line Settings Popup Modal */}
      <DiameterLineSettingsModal
        isOpen={lineSettingsModalOpen}
        diameterLineStyles={data.settings.diameterLineStyles}
        onChangeLineStyles={(nextStyles) =>
          updateAppData((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              diameterLineStyles: nextStyles,
            },
          }))
        }
        requireUnlock={requireUnlock}
        onClose={() => setLineSettingsModalOpen(false)}
      />

      {/* Password Gate Modal (Default: 0000) */}
      <PasswordModal
        isOpen={pwModalState.open}
        expectedPassword={data.settings.password}
        actionDescription={pwModalState.desc}
        onSuccess={() => {
          const pending = pwModalState.pendingAction;
          setUnlockPersisted(true);
          setPwModalState({ open: false });
          pending?.();
        }}
        onClose={() => setPwModalState({ open: false })}
      />
    </>
  );
}
