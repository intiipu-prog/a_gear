Command exited with code 0.

Command output:
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  GitCompareArrows,
  Hammer,
  ImagePlus,
  Info,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Ruler,
  Save,
  ScanLine,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  CompensationEntry,
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearDiameterLineKey,
  GearElement,
  GearFeatureFocusKey,
  GearFineTuneSpecs,
  GearFineTuneTolerances,
  GearPart,
  GearType,
  HeatTreatmentEntry,
  NamedOption,
  PartIOInfo,
  PinStyleSettings,
  ShapeAsset,
  SimSubTab,
  ToolDesignEntry,
  ToolProcessType,
} from '../types/gear';
import { resolveDiameterLineStyles } from '../utils/diameterLineStyles';
import {
  calculateGearMetrics,
  calcOverPinFromThickness,
  calcPinFromThicknessAndMop,
  calcThicknessFromPinAndMop,
  calcToleranceMidpoint,
  inToMm,
  LinkedPinThicknessTrigger,
  mmToIn,
  ProcessReviewField,
  ProcessReviewLinkedResult,
  solvePinOpdThicknessFineTune,
  solveProcessReviewLinked,
} from '../utils/gearMath';
import {
  ExcelCellCoord,
  excelCellAttrs,
  handleExcelGridKeyDown,
} from '../utils/excelGridNav';
import {
  buildCalledOutGearSpecs,
  cleanIOInfo,
  cloneGearSpecs,
  cloneIOInfo,
  createDefaultGearSpecs,
  formatIORoleLabel,
  GearCalloutMode,
  getPartGearElements,
  getPartIORole,
  hasIOInfo,
  patchPartGearElement,
} from '../utils/gearPartHelpers';
import { ParsedGearImport, parseClipboardGrid } from '../utils/gearSpecImport';
import {
  cleanFloat,
  evaluateMathExpression,
  evaluateToleranceExpression,
  exceedsPlainDecimalLimit,
  formatFixedDecimals,
  hasMathExpression,
  roundToDecimals,
} from '../utils/mathEval';
import {
  ParsedModelingJsonImport,
  parseModelingJsonText,
} from '../utils/modelingJson';
import { BevelGearDesignGrid } from './BevelGearDesignGrid';
import { CalcNumberInput } from './CalcNumberInput';
import { GearCanvas2D } from './GearCanvas2D';
import { GearCompareModal } from './GearCompareModal';
import { GearInputReferenceModal } from './GearInputReferenceModal';
import { GearSpecImportModal } from './GearSpecImportModal';
import { GearSpecScanModal } from './GearSpecScanModal';
import { HeatTreatmentSection } from './HeatTreatmentSection';
import { PartIOFormFields } from './PartIOFields';
import { PartsBoardView } from './PartsBoardView';
import { TOOL_PROCESS_LABELS, TOOL_PROCESS_TABS, ToolDesignSection } from './ToolDesignSection';

interface SimSectionProps {
  gears: GearPart[];
  projects: NamedOption[];
  modules: NamedOption[];
  simTab: SimSubTab;
  onChangeSimTab: (tab: SimSubTab) => void;
  selectedGearId: string;
  onSelectGearId: (id: string) => void;
  onAddGear: (payload: {
    project: string;
    moduleName: string;
    partNumber?: string;
    gearName: string;
    gearType: GearType;
    initialGears?: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }>;
    ioInfo?: PartIOInfo;
  }) => void;
  onDuplicateGear: (id: string) => void;
  onDeleteGear: (id: string) => void;
  onUpdateGear: (id: string, patch: Partial<GearPart>) => void;
  onReorderGears: (fromIdx: number, toIdx: number) => void;
  accentColor: string;
  diameterLineStyles?: DiameterLineStyleMap;
  pinStyleSettings?: PinStyleSettings;
  onOpenLineSettings?: () => void;
  onOpenPinStyleSettings?: () => void;
  onSaveNow?: () => Promise<{ ok: boolean; mode: 'cloud' | 'local'; message: string }>;
  onExportModelingHtml?: () => Promise<{ ok: boolean; message: string }>;
  exportingModelingHtml?: boolean;
  onExportModelingJson?: () => { ok: boolean; message: string };
  onExportPartJson?: (gearId: string) => { ok: boolean; message: string };
  onImportModelingJson?: (
    imported: ParsedModelingJsonImport,
    mode: 'replace' | 'merge' | 'replace-part',
    targetGearId?: string
  ) => { ok: boolean; message: string };
  shapes?: ShapeAsset[];
  onOpenProductImageModal?: (gearId: string, label: string) => void;
  onOpenHeatPartImageModal?: (gearId: string, label: string) => void;
  onOpenHeatImageModal?: (gearId: string, heatEntryId: string, label: string) => void;
  onExportHeatReport?: (format: 'PDF' | 'PPT') => Promise<void>;
  isLocked?: boolean;
  requireUnlock: (action: () => void, desc?: string) => void;
}

const GEAR_TYPES: GearType[] = ['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어'];

const SIM_TABS: Array<{ key: SimSubTab; label: string }> = [
  { key: 'parts', label: '부품 목록' },
  { key: 'design', label: '기어 설계' },
  { key: 'tool', label: '공구 설계' },
  { key: 'heat', label: '열처리 변형' },
  { key: 'comp', label: '가공 보정' },
];

export const SimSection: React.FC<SimSectionProps> = ({
  gears,
  projects,
  modules,
  simTab,
  onChangeSimTab,
  selectedGearId,
  onSelectGearId,
  onAddGear,
  onDuplicateGear,
  onDeleteGear,
  onUpdateGear,
  onReorderGears,
  accentColor,
  diameterLineStyles,
  pinStyleSettings,
  onOpenLineSettings,
  onOpenPinStyleSettings,
  onSaveNow,
  onExportModelingJson,
  onExportPartJson,
  onImportModelingJson,
  shapes = [],
  onOpenProductImageModal,
  onOpenHeatPartImageModal,
  onOpenHeatImageModal,
  onExportHeatReport,
  isLocked = false,
  requireUnlock,
}) => {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmDeleteGear, setConfirmDeleteGear] = useState<GearPart | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('success');
  const [lockToastOpen, setLockToastOpen] = useState(false);
  const lockToastTimerRef = useRef<number | null>(null);
  const showLockToast = () => {
    setLockToastOpen(true);
    if (lockToastTimerRef.current !== null) {
      window.clearTimeout(lockToastTimerRef.current);
    }
    lockToastTimerRef.current = window.setTimeout(() => {
      setLockToastOpen(false);
      lockToastTimerRef.current = null;
    }, 3200);
  };
  useEffect(() => {
    if (!isLocked) setLockToastOpen(false);
  }, [isLocked]);
  useEffect(() => {
    return () => {
      if (lockToastTimerRef.current !== null) {
        window.clearTimeout(lockToastTimerRef.current);
      }
    };
  }, []);
  const [isJsonDragOver, setIsJsonDragOver] = useState(false);
  const [pendingJsonImport, setPendingJsonImport] = useState<{
    fileName: string;
    payload: ParsedModelingJsonImport;
    targetGearId?: string;
  } | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportTargetRef = useRef<string | undefined>(undefined);
  const jsonDragCounterRef = useRef(0);
  const [popupState, setPopupState] = useState<{
    gearId: string;
    kind: 'design' | 'tool' | 'heat' | 'comp';
    elementId?: string;
  } | null>(null);

  // Active sub-gear element within the selected part
  const [activeGearElementId, setActiveGearElementId] = useState<string>('');
  const [inputRefModalOpen, setInputRefModalOpen] = useState(false);

  // Add Part Modal Form
  const [newProject, setNewProject] = useState(projects[0]?.name || '');
  const [newModule, setNewModule] = useState(modules[0]?.name || '');
  const [newPartNumber, setNewPartNumber] = useState('');
  const [newGearName, setNewGearName] = useState('');
  const [newInitialGears, setNewInitialGears] = useState<
    Array<{
      label: string;
      gearType: GearType;
      refKey?: string;
      calloutMode?: GearCalloutMode;
      specs?: GearDesignSpecs;
    }>
  >([{ label: '기어 1', gearType: '인볼루트' }]);
  const [newIOInfo, setNewIOInfo] = useState<PartIOInfo>({});

  // Edit Part Modal Form
  const [editingGearId, setEditingGearId] = useState<string | null>(null);
  const [editProject, setEditProject] = useState('');
  const [editModule, setEditModule] = useState('');
  const [editPartNumber, setEditPartNumber] = useState('');
  const [editGearName, setEditGearName] = useState('');
  const [editIOInfo, setEditIOInfo] = useState<PartIOInfo>({});

  // Quick Add / Rename Sub-Gear Modal
  const [subGearModal, setSubGearModal] = useState<{
    mode: 'add' | 'rename';
    partId: string;
    elementId?: string;
  } | null>(null);
  const [subGearLabel, setSubGearLabel] = useState('');
  const [subGearType, setSubGearType] = useState<GearType>('인볼루트');
  const [subGearRefKey, setSubGearRefKey] = useState<string>('');
  const [subGearCalloutMode, setSubGearCalloutMode] = useState<GearCalloutMode>('mating');
  const [subGearCalloutSpecs, setSubGearCalloutSpecs] = useState<GearDesignSpecs | null>(null);

  // Tool Design selector state
  const [toolProcessTab, setToolProcessTab] = useState<ToolProcessType>('GENERATING');

  // Logic info accordion in Gear Design
  const [showMathLogic, setShowMathLogic] = useState(false);

  // Heat treatment image preview lightbox
  const [heatImagePreview, setHeatImagePreview] = useState<{
    gearId: string;
    gearName: string;
    entryId: string;
    label: string;
    imageUrl: string;
  } | null>(null);

  const shapeUrlMap = useMemo(() => {
    const map = new Map<string, string>();
    shapes.forEach((s) => {
      if (s.id && s.dataUrl) map.set(s.id, s.dataUrl);
    });
    return map;
  }, [shapes]);

  const resolveHeatImageUrl = (entry: HeatTreatmentEntry): string => {
    if (entry.imageUrl) return entry.imageUrl;
    if (entry.imageId) return shapeUrlMap.get(entry.imageId) || '';
    return '';
  };

  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  // Redirect legacy 'summary' tab to unified 'parts' tab (comp is a first-class tab)
  useEffect(() => {
    if (simTab === 'summary') {
      onChangeSimTab('parts');
    }
  }, [simTab, onChangeSimTab]);

  // Review-active gears (excluding '검토제외' parts), strictly preserving parts tab order
  const reviewGears = useMemo(
    () => gears.filter((g) => !g.excludedFromReview),
    [gears]
  );
  const activeReviewGear =
    reviewGears.find((g) => g.id === selectedGearId) || reviewGears[0] || null;
  const selectedGear =
    simTab === 'summary' || simTab === 'parts'
      ? gears.find((g) => g.id === selectedGearId) || gears[0] || null
      : activeReviewGear;
  const popupGear = popupState ? gears.find((g) => g.id === popupState.gearId) || null : null;

  // Keep selectedGearId synced to a review-active gear whenever viewing non-parts tabs
  useEffect(() => {
    if (simTab === 'summary' || simTab === 'parts') return;
    if (reviewGears.length > 0 && !reviewGears.some((g) => g.id === selectedGearId)) {
      onSelectGearId(reviewGears[0].id);
    }
  }, [simTab, reviewGears, selectedGearId, onSelectGearId]);

  const selectedPartElements = useMemo(
    () => (selectedGear ? getPartGearElements(selectedGear) : []),
    [selectedGear]
  );

  const activeGearElement = useMemo<GearElement | null>(() => {
    if (!selectedPartElements.length) return null;
    return selectedPartElements.find((el) => el.id === activeGearElementId) || selectedPartElements[0];
  }, [selectedPartElements, activeGearElementId]);

  useEffect(() => {
    if (!selectedPartElements.length) return;
    if (!selectedPartElements.some((el) => el.id === activeGearElementId)) {
      setActiveGearElementId(selectedPartElements[0].id);
    }
  }, [selectedPartElements, activeGearElementId]);

  const effectiveSelectedGear = useMemo<GearPart | null>(() => {
    if (!selectedGear || !activeGearElement) return selectedGear;
    return {
      ...selectedGear,
      id: `${selectedGear.id}::${activeGearElement.id}`,
      gearName:
        selectedPartElements.length > 1
          ? `${selectedGear.gearName} · ${activeGearElement.label}`
          : selectedGear.gearName,
      gearType: activeGearElement.gearType,
      specs: activeGearElement.specs,
    };
  }, [selectedGear, activeGearElement, selectedPartElements.length]);

  // Registered gear elements available for counterpart spec Call-out (preserves 종합 tab order)
  const calloutGearOptions = useMemo(() => {
    const list: Array<{
      key: string;
      partId: string;
      partName: string;
      elementId: string;
      elementLabel: string;
      gearType: GearType;
      specs: GearDesignSpecs;
      label: string;
    }> = [];
    gears.forEach((part, partIdx) => {
      const els = getPartGearElements(part);
      els.forEach((el, elIdx) => {
        const partPrefix = part.partNumber ? `[${part.partNumber}] ` : '';
        const elSuffix = els.length > 1 ? ` · #${elIdx + 1} ${el.label}` : '';
        const excludedSuffix = part.excludedFromReview ? ' [검토제외]' : '';
        list.push({
          key: `${part.id}::${el.id}`,
          partId: part.id,
          partName: part.gearName,
          elementId: el.id,
          elementLabel: el.label,
          gearType: el.gearType,
          specs: el.specs,
          label: `${partIdx + 1}. ${partPrefix}${part.gearName}${elSuffix}${excludedSuffix} (${el.gearType} · m=${el.specs.module} · z=${el.specs.teeth} · α=${el.specs.pressureAngle}°${el.specs.helixAngle ? ` · β=${el.specs.helixAngle}°` : ''})`,
        });
      });
    });
    return list;
  }, [gears]);

  const applyCalloutToNewRow = (
    rowIdx: number,
    refKey: string,
    mode: GearCalloutMode
  ) => {
    if (!refKey) {
      setNewInitialGears((prev) =>
        prev.map((it, i) =>
          i === rowIdx
            ? { label: it.label, gearType: it.gearType, refKey: '', calloutMode: mode, specs: undefined }
            : it
        )
      );
      return;
    }
    const found = calloutGearOptions.find((opt) => opt.key === refKey);
    if (!found) return;
    const called = buildCalledOutGearSpecs(found.gearType, found.specs, mode);
    setNewInitialGears((prev) =>
      prev.map((it, i) =>
        i === rowIdx
          ? {
              ...it,
              refKey,
              calloutMode: mode,
              gearType: called.gearType,
              specs: called.specs,
            }
          : it
      )
    );
  };

  const applyCalloutToSubGear = (refKey: string, mode: GearCalloutMode) => {
    setSubGearRefKey(refKey);
    setSubGearCalloutMode(mode);
    if (!refKey) {
      setSubGearCalloutSpecs(null);
      return;
    }
    const found = calloutGearOptions.find((opt) => opt.key === refKey);
    if (!found) {
      setSubGearCalloutSpecs(null);
      return;
    }
    const called = buildCalledOutGearSpecs(found.gearType, found.specs, mode);
    setSubGearType(called.gearType);
    setSubGearCalloutSpecs(called.specs);
  };

  const handleCreateGearSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGearName.trim()) return;
    const safeGears: Array<{ label: string; gearType: GearType; specs?: GearDesignSpecs }> =
      newInitialGears.length > 0
        ? newInitialGears.map((item, idx) => ({
            label: item.label.trim() || `기어 ${idx + 1}`,
            gearType: item.gearType,
            ...(item.specs ? { specs: cloneGearSpecs(item.specs) } : {}),
          }))
        : [{ label: '기어 1', gearType: '인볼루트' as GearType }];
    const finalProject = newProject.trim() || '기본 사업';
    const finalModule = newModule.trim() || '기본 모듈';
    const isNewProject = !projects.some(
      (p) => p.name.trim().toLowerCase() === finalProject.toLowerCase()
    );
    const isNewModule = !modules.some(
      (m) => m.name.trim().toLowerCase() === finalModule.toLowerCase()
    );

    onAddGear({
      project: finalProject,
      moduleName: finalModule,
      partNumber: newPartNumber.trim(),
      gearName: newGearName.trim(),
      gearType: safeGears[0].gearType,
      initialGears: safeGears,
      ioInfo: cleanIOInfo(newIOInfo),
    });

    if (isNewProject || isNewModule) {
      const addedLabels = [isNewProject ? '사업' : null, isNewModule ? '모듈' : null]
        .filter(Boolean)
        .join('·');
      setNoticeTone('success');
      setCopyNotice(
        `"${newGearName.trim()}" 부품이 추가되었고, 직접 입력한 ${addedLabels} 항목이 SET에 자동 등록되었습니다.`
      );
    }

    setNewPartNumber('');
    setNewGearName('');
    setNewInitialGears([{ label: '기어 1', gearType: '인볼루트' }]);
    setNewIOInfo({});
    setAddModalOpen(false);
  };

  const openEditGearModal = (gear: GearPart) => {
    setEditingGearId(gear.id);
    setEditProject(gear.project);
    setEditModule(gear.moduleName);
    setEditPartNumber(gear.partNumber || '');
    setEditGearName(gear.gearName);
    setEditIOInfo(cloneIOInfo(gear.ioInfo) || {});
  };

  const handleEditGearSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGearId || !editGearName.trim()) return;
    onUpdateGear(editingGearId, {
      project: editProject.trim() || '기본 사업',
      moduleName: editModule.trim() || '기본 모듈',
      partNumber: editPartNumber.trim().slice(0, 80),
      gearName: editGearName.trim().slice(0, 120),
      ioInfo: cleanIOInfo(editIOInfo),
    });
    setNoticeTone('success');
    setCopyNotice(`"${editGearName.trim()}" 부품 정보가 수정되었습니다.`);
    setEditingGearId(null);
  };

  const openAddSubGearModal = (part: GearPart) => {
    const existing = getPartGearElements(part);
    if (existing.length >= 20) {
      setNoticeTone('error');
      setCopyNotice('하나의 부품에는 최대 20개까지 기어를 추가할 수 있습니다.');
      return;
    }
    setSubGearModal({ mode: 'add', partId: part.id });
    setSubGearLabel(`기어 ${existing.length + 1}`);
    setSubGearType('인볼루트');
    setSubGearRefKey('');
    setSubGearCalloutMode('mating');
    setSubGearCalloutSpecs(null);
  };

  const openRenameSubGearModal = (part: GearPart, element: GearElement) => {
    setSubGearModal({ mode: 'rename', partId: part.id, elementId: element.id });
    setSubGearLabel(element.label);
    setSubGearType(element.gearType);
    setSubGearRefKey('');
    setSubGearCalloutSpecs(null);
  };

  const handleSubGearModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subGearModal) return;
    const part = gears.find((g) => g.id === subGearModal.partId);
    if (!part) return;
    const elements = getPartGearElements(part);
    const trimmedLabel = subGearLabel.trim().slice(0, 80);
    if (!trimmedLabel) return;

    if (subGearModal.mode === 'add') {
      const newElId = `${part.id}-g${Date.now().toString(36)}`;
      const nextEl: GearElement = {
        id: newElId,
        label: trimmedLabel,
        gearType: subGearType,
        specs: subGearCalloutSpecs
          ? cloneGearSpecs(subGearCalloutSpecs)
          : createDefaultGearSpecs(subGearType),
      };
      const nextSubGears = [...elements, nextEl];
      onUpdateGear(part.id, {
        subGears: nextSubGears,
        gearType: nextSubGears[0].gearType,
        specs: nextSubGears[0].specs,
      });
      if (selectedGear?.id === part.id) {
        setActiveGearElementId(newElId);
      }
      setNoticeTone('success');
      setCopyNotice(
        subGearCalloutSpecs
          ? `"${part.gearName}" 부품에 [${trimmedLabel}] 기어(Call-out 제원 m=${nextEl.specs.module}, z=${nextEl.specs.teeth})가 추가되었습니다.`
          : `"${part.gearName}" 부품에 [${trimmedLabel}] 기어가 추가되었습니다.`
      );
    } else if (subGearModal.elementId) {
      const patch = patchPartGearElement(part, subGearModal.elementId, {
        label: trimmedLabel,
      });
      onUpdateGear(part.id, patch);
      setNoticeTone('success');
      setCopyNotice(`기어 이름이 "${trimmedLabel}"(으)로 변경되었습니다.`);
    }
    setSubGearModal(null);
  };

  const handleDuplicateSubGear = (part: GearPart, element: GearElement) => {
    const elements = getPartGearElements(part);
    if (elements.length >= 20) {
      setNoticeTone('error');
      setCopyNotice('하나의 부품에는 최대 20개까지 기어를 추가할 수 있습니다.');
      return;
    }
    const newElId = `${part.id}-g${Date.now().toString(36)}`;
    const nextEl: GearElement = {
      id: newElId,
      label: `${element.label} (복사)`.slice(0, 80),
      gearType: element.gearType,
      specs: cloneGearSpecs(element.specs),
    };
    const idx = elements.findIndex((el) => el.id === element.id);
    const nextSubGears = [...elements];
    nextSubGears.splice(idx >= 0 ? idx + 1 : elements.length, 0, nextEl);
    onUpdateGear(part.id, {
      subGears: nextSubGears,
      gearType: nextSubGears[0].gearType,
      specs: nextSubGears[0].specs,
    });
    setActiveGearElementId(newElId);
    setNoticeTone('success');
    setCopyNotice(`[${element.label}] 기어가 복사되었습니다.`);
  };

  const handleDeleteSubGear = (part: GearPart, elementId: string) => {
    const elements = getPartGearElements(part);
    if (elements.length <= 1) return;
    const nextSubGears = elements.filter((el) => el.id !== elementId);
    onUpdateGear(part.id, {
      subGears: nextSubGears,
      gearType: nextSubGears[0].gearType,
      specs: nextSubGears[0].specs,
    });
    if (activeGearElementId === elementId) {
      setActiveGearElementId(nextSubGears[0].id);
    }
    setNoticeTone('success');
    setCopyNotice('부품 내 기어가 삭제되었습니다.');
  };

  const handlePartJsonExportClick = (gearId: string) => {
    if (!onExportPartJson) return;
    try {
      const res = onExportPartJson(gearId);
      setNoticeTone(res.ok ? 'success' : 'error');
      setCopyNotice(res.message);
    } catch (err) {
      setNoticeTone('error');
      setCopyNotice(
        err instanceof Error ? err.message : '부품 JSON 내보내기 중 오류가 발생했습니다.'
      );
    }
  };

  const triggerJsonFilePicker = (targetGearId?: string) => {
    jsonImportTargetRef.current = targetGearId;
    jsonFileInputRef.current?.click();
  };

  const processJsonFile = (file: File, targetGearId?: string) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const parsed = parseModelingJsonText(raw);
      if (!parsed.ok) {
        setNoticeTone('error');
        setCopyNotice(parsed.error);
        return;
      }
      setPendingJsonImport({
        fileName: file.name,
        payload: parsed.payload,
        targetGearId,
      });
    };
    reader.onerror = () => {
      setNoticeTone('error');
      setCopyNotice('선택한 .json 파일을 읽는 중 오류가 발생했습니다.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleModelingJsonFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const requestedTargetId = jsonImportTargetRef.current;
    jsonImportTargetRef.current = undefined;
    if (!file) return;
    processJsonFile(file, requestedTargetId);
  };

  const isFileDragEvent = (e: React.DragEvent): boolean =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleRootJsonDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!onImportModelingJson || !isFileDragEvent(e)) return;
    e.preventDefault();
    jsonDragCounterRef.current += 1;
    if (!isJsonDragOver) setIsJsonDragOver(true);
  };

  const handleRootJsonDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!onImportModelingJson || !isFileDragEvent(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleRootJsonDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!onImportModelingJson || !isFileDragEvent(e)) return;
    e.preventDefault();
    jsonDragCounterRef.current = Math.max(0, jsonDragCounterRef.current - 1);
    if (jsonDragCounterRef.current === 0) {
      setIsJsonDragOver(false);
    }
  };

  const handleRootJsonDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!onImportModelingJson || !isFileDragEvent(e)) return;
    e.preventDefault();
    jsonDragCounterRef.current = 0;
    setIsJsonDragOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    const jsonFile =
      files.find((f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json') ||
      files[0];
    if (!jsonFile) return;
    processJsonFile(jsonFile, selectedGear?.id);
  };

  const handleConfirmModelingJsonImport = (mode: 'replace' | 'merge' | 'replace-part') => {
    if (!pendingJsonImport || !onImportModelingJson) return;
    const target = pendingJsonImport;
    const effectiveTargetGearId = target.targetGearId || selectedGear?.id;
    requireUnlock(() => {
      try {
        const res = onImportModelingJson(
          target.payload,
          mode,
          mode === 'replace-part' ? effectiveTargetGearId : undefined
        );
        setNoticeTone(res.ok ? 'success' : 'error');
        setCopyNotice(res.message);
        setPendingJsonImport(null);
      } catch (err) {
        setNoticeTone('error');
        setCopyNotice(
          err instanceof Error ? err.message : 'JSON 데이터 적용 중 오류가 발생했습니다.'
        );
      }
    }, 'JSON 데이터를 불러오려면 비밀번호를 입력하세요.');
  };

  return (
    <section
      onDragEnter={handleRootJsonDragEnter}
      onDragOver={handleRootJsonDragOver}
      onDragLeave={handleRootJsonDragLeave}
      onDrop={handleRootJsonDrop}
      className={`relative ${simTab === 'tool' ? 'space-y-2.5' : 'space-y-4'}`}
    >
      {isJsonDragOver && onImportModelingJson && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px]">
          <div className="mx-4 max-w-sm w-full rounded-2xl border-2 border-dashed border-blue-500 dark:border-sky-400 bg-white/95 dark:bg-slate-900/95 px-6 py-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-sky-950/60 text-blue-600 dark:text-sky-300">
              <FileJson className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
              여기에 .json 파일을 놓아 불러오기
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              부품별 .json 또는 전체 모델링 .json 파일을 지원합니다
            </div>
          </div>
        </div>
      )}
      {/* Section Header: Unified Platform Sub-Bar */}
      <div className="md:sticky md:top-0 z-30 -mx-3 sm:-mx-5 px-3 sm:px-5 -mt-4 sm:-mt-5 pt-2.5 sm:pt-3 pb-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200/85 dark:border-slate-800 space-y-2">
        {/* Row 1: Title + Primary Sub-Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
              작업
            </h1>

            <span className="agear-sidebar-active-label items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
              <span className="text-slate-800 dark:text-slate-100">
                {SIM_TABS.find((t) => t.key === (simTab === 'summary' ? 'parts' : simTab))?.label ??
                  '부품 목록'}
              </span>
            </span>

            <div
              role="tablist"
              aria-label="작업 하위 탭"
              className="agear-sidebar-dup-tabs inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-full"
            >
              {SIM_TABS.map((t) => {
                const active = simTab === t.key || (simTab === 'summary' && t.key === 'parts');
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeSimTab(t.key)}
                    style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Clean Part Action Controls (no duplicate Save / .json buttons) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full xl:w-auto xl:justify-end">
            <input
              ref={jsonFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleModelingJsonFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() =>
                  requireUnlock(() => {
                    setNewProject(projects[0]?.name || '');
                    setNewModule(modules[0]?.name || '');
                    setNewPartNumber('');
                    setNewGearName('');
                    setNewInitialGears([{ label: '기어 1', gearType: '인볼루트' }]);
                    setNewIOInfo({});
                    setAddModalOpen(true);
                  }, '새 부품을 추가하려면 편집 잠금을 해제하세요.')
                }
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="shrink-0 inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>부품 추가</span>
              </button>

              <button
                type="button"
                disabled={!selectedGear}
                onClick={() =>
                  requireUnlock(() => {
                    if (selectedGear) openEditGearModal(selectedGear);
                  }, '부품 정보를 수정하려면 편집 잠금을 해제하세요.')
                }
                title={selectedGear ? `${selectedGear.gearName} 기본 정보 수정` : '수정할 기어를 선택하세요'}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span>정보 수정</span>
              </button>

              <button
                type="button"
                disabled={gears.length === 0}
                onClick={() =>
                  requireUnlock(
                    () => setDeleteModalOpen(true),
                    '부품을 삭제하려면 편집 잠금을 해제하세요.'
                  )
                }
                className="inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>삭제</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Read-Only Lock Click Toast (non-blocking, replaces forced modal on click) */}
      {lockToastOpen && isLocked && (
        <div
          role="status"
          aria-live="polite"
          data-export-ignore="true"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-24px)] px-4 py-2.5 rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white border border-amber-400/40 shadow-xl flex items-center gap-2.5 text-xs font-medium"
        >
          <Info className="w-4 h-4 text-amber-400 shrink-0" />
          <span>읽기 전용 모드입니다. 상단 &apos;읽기 전용 · 편집 잠금&apos;을 눌러 해제하세요.</span>
          <button
            type="button"
            onClick={() => setLockToastOpen(false)}
            className="text-slate-300 hover:text-white ml-1 shrink-0 cursor-pointer"
            aria-label="알림 닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Global SIM Status Notice (Edit / Save / Copy) */}
      {copyNotice && (
        <div
          className={`px-3.5 py-2 text-xs font-medium rounded-lg border flex items-center justify-between gap-2 ${
            noticeTone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {noticeTone === 'error' ? (
              <Info className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Check className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{copyNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setCopyNotice(null)}
            className="hover:underline cursor-pointer shrink-0"
          >
            닫기
          </button>
        </div>
      )}

      {/* Empty State when no gears exist */}
      {gears.length === 0 && simTab !== 'tool' && (
        <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            등록된 기어 부품이 없습니다.
          </p>
          <p className="text-xs text-slate-400 mt-1">
            상단 [+ 부품 추가] 버튼으로 사업명, 모듈명, 부품번호, 부품명 및 기어 구성·인풋/아웃풋 정보를 등록하세요.
          </p>
        </div>
      )}

      {/* Empty State when all parts are excluded from review on non-parts tabs */}
      {gears.length > 0 && reviewGears.length === 0 && simTab !== 'summary' && simTab !== 'parts' && (
        <div className="border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 rounded-xl p-10 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400">
            <EyeOff className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              모든 부품이 '검토제외' 상태로 설정되어 있습니다.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              부품 탭에서 검토제외를 해제하면 기어설계·공구설계·열처리 변화량·가공 보정 탭에서 확인할 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeSimTab('parts')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
          >
            부품 탭으로 이동
          </button>
        </div>
      )}

      {/* 3-1) 부품 (등록 부품 리스트 + 기어정보 확인/추가 + 드래그 순서변경 + 복사/검토제외 + 팝업) */}
      {(simTab === 'parts' || simTab === 'summary') && gears.length > 0 && (
        <PartsBoardView
          gears={gears}
          selectedGearId={selectedGear?.id || ''}
          onSelectPart={onSelectGearId}
          onOpenDesign={(gearId, elementId) => {
            const target = gears.find((g) => g.id === gearId);
            if (!target) return;
            const els = getPartGearElements(target);
            onSelectGearId(gearId);
            setActiveGearElementId(elementId || els[0]?.id || '');
            onChangeSimTab('design');
          }}
          onOpenTool={(gearId, processType) => {
            onSelectGearId(gearId);
            if (processType) {
              setToolProcessTab(processType);
            }
            onChangeSimTab('tool');
          }}
          onOpenHeat={(gearId) => {
            onSelectGearId(gearId);
            onChangeSimTab('heat');
          }}
          onOpenComp={(gearId, elementId) => {
            const target = gears.find((g) => g.id === gearId);
            if (!target) return;
            const els = getPartGearElements(target);
            onSelectGearId(gearId);
            setActiveGearElementId(elementId || els[0]?.id || '');
            onChangeSimTab('comp');
          }}
          onPreviewTab={(gearId, kind, opts) => {
            if (kind === 'tool' && opts?.processType) {
              setToolProcessTab(opts.processType);
            }
            setPopupState({
              gearId,
              kind,
              elementId: opts?.elementId,
            });
          }}
          onToggleExclude={(gearId) => {
            const target = gears.find((g) => g.id === gearId);
            if (!target) return;
            requireUnlock(() => {
              const nextExcluded = !Boolean(target.excludedFromReview);
              onUpdateGear(gearId, { excludedFromReview: nextExcluded });
              setNoticeTone('success');
              setCopyNotice(
                nextExcluded
                  ? `"${target.gearName}" 부품이 검토제외 처리되었습니다. (다른 탭에서 숨김)`
                  : `"${target.gearName}" 부품의 검토제외가 해제되었습니다.`
              );
            }, '검토제외 상태를 변경하려면 비밀번호를 입력하세요.');
          }}
          onRestoreExcluded={(gearId) => {
            const target = gears.find((g) => g.id === gearId);
            if (!target) return;
            requireUnlock(() => {
              onUpdateGear(gearId, { excludedFromReview: false });
              setNoticeTone('success');
              setCopyNotice(`"${target.gearName}" 부품의 검토제외가 해제되었습니다.`);
            }, '검토제외 상태를 변경하려면 비밀번호를 입력하세요.');
          }}
          onDuplicatePart={(target) =>
            requireUnlock(() => {
              onDuplicateGear(target.id);
              setNoticeTone('success');
              setCopyNotice(`"${target.gearName}" 부품이 복사되었습니다.`);
            }, '부품을 복사하려면 비밀번호를 입력하세요.')
          }
          onReorderParts={(fromIdx, toIdx) =>
            requireUnlock(
              () => onReorderGears(fromIdx, toIdx),
              '부품 순서를 변경하려면 비밀번호를 입력하세요.'
            )
          }
          onAddSubGear={(target) =>
            requireUnlock(
              () => openAddSubGearModal(target),
              '부품에 기어를 추가하려면 비밀번호를 입력하세요.'
            )
          }
          onRenameSubGear={(target, element) =>
            requireUnlock(
              () => openRenameSubGearModal(target, element),
              '기어 이름을 변경하려면 비밀번호를 입력하세요.'
            )
          }
          onDuplicateSubGear={(target, element) =>
            requireUnlock(
              () => handleDuplicateSubGear(target, element),
              '기어를 복사하려면 비밀번호를 입력하세요.'
            )
          }
          onDeleteSubGear={(target, elementId) =>
            requireUnlock(
              () => handleDeleteSubGear(target, elementId),
              '부품 내 기어를 삭제하려면 비밀번호를 입력하세요.'
            )
          }
          onUpdateIO={(gearId, nextIO) =>
            requireUnlock(
              () => onUpdateGear(gearId, { ioInfo: nextIO }),
              '부품의 인풋/아웃풋 구분을 변경하려면 비밀번호를 입력하세요.'
            )
          }
          onExportPartJson={
            onExportPartJson ? (gearId) => handlePartJsonExportClick(gearId) : undefined
          }
          onImportPartJson={
            onImportModelingJson
              ? (gearId) => triggerJsonFilePicker(gearId)
              : undefined
          }
          onDropJsonFile={
            onImportModelingJson
              ? (file, gearId) => {
                  jsonDragCounterRef.current = 0;
                  setIsJsonDragOver(false);
                  processJsonFile(file, gearId);
                }
              : undefined
          }
          onEditPart={(target) =>
            requireUnlock(
              () => openEditGearModal(target),
              '부품 정보를 수정하려면 비밀번호를 입력하세요.'
            )
          }
          onDeletePart={(target) =>
            requireUnlock(() => {
              onDeleteGear(target.id);
              setNoticeTone('success');
              setCopyNotice(`"${target.gearName}" 부품이 삭제되었습니다.`);
            }, '부품을 삭제하려면 비밀번호를 입력하세요.')
          }
          onOpenAddModal={() =>
            requireUnlock(() => {
              setNewProject(projects[0]?.name || '');
              setNewModule(modules[0]?.name || '');
              setNewPartNumber('');
              setNewGearName('');
              setNewInitialGears([{ label: '기어 1', gearType: '인볼루트' }]);
              setNewIOInfo({});
              setAddModalOpen(true);
            }, '새 부품을 추가하려면 비밀번호를 입력하세요.')
          }
        />
      )}

      {/* 3-2) 기어설계 (부품 내 다중 기어 선택 바 + I/O + 제원 입력 + 실시간 2D/3D 모델링) */}
      {simTab === 'design' && selectedGear && effectiveSelectedGear && activeGearElement && (
        <div className="space-y-2.5">
          {/* 대상 부품 메인 헤더 (흰 배경 · 모듈/이름만) + 아이콘 기어 전환/관리 + 입력참조 */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 sm:px-3 py-2 flex flex-col lg:flex-row lg:flex-wrap lg:items-center gap-2 lg:gap-2.5">
            {/* Primary Focal Anchor: White Single-Line Part Selector (PartNumber first + Name) */}
            <div className="relative group flex items-center gap-2.5 h-10 px-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors min-w-0 w-full lg:flex-1 lg:min-w-[360px] lg:max-w-[680px]">
              {(selectedGear.partNumber || selectedGear.moduleName) && (
                <>
                  <span className="font-mono-num text-xs sm:text-[13px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                    {selectedGear.partNumber || selectedGear.moduleName}
                  </span>
                  <span aria-hidden="true" className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />
                </>
              )}
              <span className="text-base sm:text-[19px] leading-none font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                {selectedGear.gearName}
              </span>
              <ChevronDown className="w-4 h-4 ml-auto text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors shrink-0" />

              <select
                aria-label="부품 선택"
                value={selectedGear.id}
                onChange={(e) => {
                  onSelectGearId(e.target.value);
                  const g = reviewGears.find((item) => item.id === e.target.value);
                  if (g) {
                    const els = getPartGearElements(g);
                    setActiveGearElementId(els[0]?.id || '');
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              >
                {reviewGears.map((g) => (
                  <option key={g.id} value={g.id} className="bg-white dark:bg-slate-900">
                    {g.partNumber
                      ? `[${g.partNumber}] `
                      : g.moduleName
                        ? `[${g.moduleName}] `
                        : ''}
                    {g.gearName}
                  </option>
                ))}
              </select>
            </div>

            <span className="hidden lg:inline-block h-6 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />

            {/* Compact Icon-Based Sub-Gear Switcher & Action Icons */}
            <div className="flex items-center justify-between lg:justify-start gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
                <div
                  role="tablist"
                  aria-label="부품 내 기어 선택"
                  className="inline-flex items-center gap-0.5 p-0.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0"
                >
                  {selectedPartElements.map((el, idx) => {
                    const isActive = el.id === activeGearElement.id;
                    const renderTypeIcon = () => {
                      if (el.gearType === '베벨기어') {
                        return (
                          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M2.5 11.5L5 4.5h6l2.5 7H2.5z" />
                            <path d="M6.5 4.5L5.5 11.5M9.5 4.5l1 7M8 4.5v7" />
                          </svg>
                        );
                      }
                      if (el.gearType === '스플라인(IN)') {
                        return (
                          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                            <circle cx="8" cy="8" r="6" />
                            <circle cx="8" cy="8" r="2.75" strokeDasharray="1.8 1.5" />
                          </svg>
                        );
                      }
                      if (el.gearType === '스플라인(EX)') {
                        return (
                          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                            <circle cx="8" cy="8" r="5.5" strokeDasharray="1.6 1.4" />
                            <circle cx="8" cy="8" r="2.2" />
                          </svg>
                        );
                      }
                      return (
                        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="8" cy="8" r="2.3" />
                          <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
                          <circle cx="8" cy="8" r="4.6" />
                        </svg>
                      );
                    };

                    return (
                      <button
                        key={el.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveGearElementId(el.id)}
                        title={`#${idx + 1} ${el.label} (${el.gearType})`}
                        style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800'
                        }`}
                      >
                        {renderTypeIcon()}
                        <span className="font-mono-num text-[11px]">{idx + 1}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Icon-only Gear Manage Strip: Rename · Duplicate · Delete · Add */}
                <div className="inline-flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg divide-x divide-slate-200 dark:divide-slate-700 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      requireUnlock(
                        () => openRenameSubGearModal(selectedGear, activeGearElement),
                        '기어 이름을 수정하려면 비밀번호를 입력하세요.'
                      )
                    }
                    title={`기어 이름 변경 (${activeGearElement.label})`}
                    aria-label="기어 이름 변경"
                    className="inline-flex items-center justify-center w-7 h-7 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-l-lg cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requireUnlock(
                        () => handleDuplicateSubGear(selectedGear, activeGearElement),
                        '기어를 복제하려면 비밀번호를 입력하세요.'
                      )
                    }
                    title={`현재 기어 복제 (${activeGearElement.label})`}
                    aria-label="현재 기어 복제"
                    className="inline-flex items-center justify-center w-7 h-7 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {selectedPartElements.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        requireUnlock(
                          () => handleDeleteSubGear(selectedGear, activeGearElement.id),
                          '부품 내 기어를 삭제하려면 비밀번호를 입력하세요.'
                        )
                      }
                      title={`현재 기어 삭제 (${activeGearElement.label})`}
                      aria-label="현재 기어 삭제"
                      className="inline-flex items-center justify-center w-7 h-7 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      requireUnlock(
                        () => openAddSubGearModal(selectedGear),
                        '현재 부품에 새 기어를 추가하려면 비밀번호를 입력하세요.'
                      )
                    }
                    title="부품에 새 기어 추가"
                    aria-label="부품에 새 기어 추가"
                    className="inline-flex items-center justify-center w-7 h-7 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-r-lg cursor-pointer"
                    style={{ color: 'var(--agear-accent)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mobile-inline 입력참조 (desktop sits far-right via lg:ml-auto below) */}
              <button
                type="button"
                onClick={() => setInputRefModalOpen(true)}
                className="lg:hidden inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                title="기어 기본 정보 및 치형 세부 입력 항목이 도면의 어느 부위를 가리키는지 팝업으로 확인"
              >
                <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--agear-accent)' }} />
                <span>입력참조</span>
              </button>
            </div>

            {/* Far Right (Desktop): 입력참조 */}
            <div className="hidden lg:flex items-center justify-end lg:ml-auto shrink-0">
              <button
                type="button"
                onClick={() => setInputRefModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11.5px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 transition-colors cursor-pointer shrink-0"
                title="기어 기본 정보 및 치형 세부 입력 항목이 도면의 어느 부위를 가리키는지 팝업으로 확인"
              >
                <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--agear-accent)' }} />
                <span>입력참조</span>
              </button>
            </div>
          </div>

          <GearDesignPanel
            gear={effectiveSelectedGear}
            allGears={reviewGears}
            accentColor={accentColor}
            diameterLineStyles={diameterLineStyles}
            onOpenLineSettings={onOpenLineSettings}
            showMathLogic={showMathLogic}
            onToggleMathLogic={() => setShowMathLogic((v) => !v)}
            inputRefModalOpen={inputRefModalOpen}
            onCloseInputRefModal={() => setInputRefModalOpen(false)}
            isLocked={isLocked}
            onLockedClick={showLockToast}
            onUpdateGear={(patch) =>
              requireUnlock(() => {
                if (patch.gearType !== undefined || patch.specs !== undefined) {
                  const elementPatch = patchPartGearElement(selectedGear, activeGearElement.id, {
                    ...(patch.gearType !== undefined ? { gearType: patch.gearType } : {}),
                    ...(patch.specs !== undefined ? { specs: patch.specs } : {}),
                  });
                  onUpdateGear(selectedGear.id, { ...patch, ...elementPatch });
                } else {
                  onUpdateGear(selectedGear.id, patch);
                }
              }, '기어 설계 제원을 변경하려면 비밀번호를 입력하세요.')
            }
          />
        </div>
      )}

      {/* 3-3) 공구설계 (GENERATING · FORM) */}
      {simTab === 'tool' && (gears.length === 0 || reviewGears.length > 0) && (
        <ToolDesignSection
          gears={reviewGears}
          selectedGearId={activeReviewGear?.id || ''}
          onSelectGearId={onSelectGearId}
          onUpdateGear={onUpdateGear}
          toolProcessTab={toolProcessTab}
          onChangeToolProcessTab={setToolProcessTab}
          requireUnlock={requireUnlock}
        />
      )}

      {/* 3-4) 열처리 변화량 (상단 통합 부품 선택 바 + 좌: 정사각형 도면 + 우: 오더별 입력 시트 & 오더별 분석 탭) */}
      {simTab === 'heat' && selectedGear && (
        <HeatTreatmentSection
          gear={selectedGear}
          allGears={reviewGears}
          onSelectGearId={onSelectGearId}
          shapes={shapes}
          accentColor={accentColor}
          pinStyleSettings={pinStyleSettings}
          onOpenPinStyleSettings={onOpenPinStyleSettings}
          onUpdateGear={onUpdateGear}
          onOpenEditGearModal={openEditGearModal}
          onOpenProductImageModal={(gearId, label) =>
            onOpenProductImageModal?.(gearId, label)
          }
          onOpenHeatPartImageModal={(gearId, label) =>
            onOpenHeatPartImageModal?.(gearId, label)
          }
          onOpenHeatEntryImageModal={onOpenHeatImageModal}
          onPreviewEntryImage={setHeatImagePreview}
          onExportReport={onExportHeatReport}
          requireUnlock={requireUnlock}
        />
      )}

      {/* 3-5) 가공 보정 (PIN DIA <-> 두께 양방향 계산, mm + in 동시 표기) */}
      {simTab === 'comp' && selectedGear && effectiveSelectedGear && activeGearElement && (
        <div className="space-y-2.5">
          {selectedPartElements.length > 1 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                보정 기준 기어
              </span>
              <div
                role="tablist"
                aria-label="보정 기준 기어 선택"
                className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full"
              >
                {selectedPartElements.map((el, idx) => {
                  const isActive = el.id === activeGearElement.id;
                  return (
                    <button
                      key={el.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveGearElementId(el.id)}
                      style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="font-mono-num text-[10.5px] opacity-75">#{idx + 1}</span>
                      <span>{el.label}</span>
                      <span className="text-[10px] opacity-80">({el.gearType})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <MachiningCompensationPanel
            gear={effectiveSelectedGear}
            onUpdateGear={(patch) =>
              requireUnlock(
                () => onUpdateGear(selectedGear.id, patch),
                '가공 보정 기록을 저장/삭제하려면 비밀번호를 입력하세요.'
              )
            }
          />
        </div>
      )}

      {/* [+ 부품 추가] Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateGearSubmit}
            className="w-full max-w-2xl max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  신규 부품 등록
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  하나의 부품에 여러 기어 치형과 인풋/아웃풋(I/O) 동력 전달 정보를 함께 등록할 수 있습니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    사업명
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={projects.some((p) => p.name === newProject) ? newProject : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setNewProject('');
                        } else {
                          setNewProject(e.target.value);
                        }
                      }}
                      className="w-1/2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                      <option value="__custom__">직접 입력</option>
                    </select>
                    <input
                      type="text"
                      value={newProject}
                      onChange={(e) => setNewProject(e.target.value)}
                      placeholder="사업명 직접 입력"
                      className="w-1/2 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    직접 입력한 사업명은 SET &gt; 사업 목록에 자동 추가됩니다.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    모듈명
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={modules.some((m) => m.name === newModule) ? newModule : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setNewModule('');
                        } else {
                          setNewModule(e.target.value);
                        }
                      }}
                      className="w-1/2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      {modules.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                      <option value="__custom__">직접 입력</option>
                    </select>
                    <input
                      type="text"
                      value={newModule}
                      onChange={(e) => setNewModule(e.target.value)}
                      placeholder="모듈명 직접 입력"
                      className="w-1/2 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    직접 입력한 모듈명은 SET &gt; 모듈 목록에 자동 추가됩니다.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    부품번호
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={newPartNumber}
                    onChange={(e) => setNewPartNumber(e.target.value)}
                    placeholder="예: EV-G1-001"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    부품명
                  </label>
                  <input
                    type="text"
                    required
                    value={newGearName}
                    onChange={(e) => setNewGearName(e.target.value)}
                    placeholder="예: Input Shaft Gear Assembly"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* 부품 내 기어 구성 (다중 추가 가능) */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    부품 내 기어 구성 ({newInitialGears.length}개)
                  </label>
                  <button
                    type="button"
                    disabled={newInitialGears.length >= 20}
                    onClick={() =>
                      setNewInitialGears((prev) => [
                        ...prev,
                        { label: `기어 ${prev.length + 1}`, gearType: '인볼루트' },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>기어 항목 추가</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {newInitialGears.map((row, rIdx) => {
                    const rowMode: GearCalloutMode = row.calloutMode || 'mating';
                    return (
                      <div
                        key={rIdx}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <span className="text-[11px] font-mono font-bold text-slate-400 w-6 text-center shrink-0">
                            #{rIdx + 1}
                          </span>
                          <input
                            type="text"
                            maxLength={80}
                            value={row.label}
                            onChange={(e) =>
                              setNewInitialGears((prev) =>
                                prev.map((it, i) => (i === rIdx ? { ...it, label: e.target.value } : it))
                              )
                            }
                            placeholder="예: 1단 헬리컬, 입력 스플라인"
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                          />
                          <select
                            value={row.gearType}
                            onChange={(e) => {
                              const nextType = e.target.value as GearType;
                              setNewInitialGears((prev) =>
                                prev.map((it, i) =>
                                  i === rIdx
                                    ? {
                                        ...it,
                                        gearType: nextType,
                                        specs: it.specs
                                          ? {
                                              ...it.specs,
                                              helixAngle:
                                                nextType === '인볼루트' || nextType === '베벨기어'
                                                  ? it.specs.helixAngle
                                                  : 0,
                                            }
                                          : undefined,
                                      }
                                    : it
                                )
                              );
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                          >
                            {GEAR_TYPES.map((gt) => (
                              <option key={gt} value={gt}>
                                {gt}
                              </option>
                            ))}
                          </select>
                          {newInitialGears.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setNewInitialGears((prev) => prev.filter((_, i) => i !== rIdx))
                              }
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                              title="항목 제거"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* 상대 기어 기본 제원 Call-out 선택 */}
                        {calloutGearOptions.length > 0 && (
                          <div className="pl-0 sm:pl-8 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10.5px] font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                                상대 기어 Call-out:
                              </span>
                              <select
                                value={row.refKey || ''}
                                onChange={(e) => applyCalloutToNewRow(rIdx, e.target.value, rowMode)}
                                className="flex-1 min-w-[180px] px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/80 rounded-md text-slate-800 dark:text-slate-100"
                              >
                                <option value="">직접 입력 (기본 제원 사용)</option>
                                {calloutGearOptions.map((opt) => (
                                  <option key={opt.key} value={opt.key}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              {row.refKey && (
                                <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => applyCalloutToNewRow(rIdx, row.refKey || '', 'mating')}
                                    style={rowMode === 'mating' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                                      rowMode === 'mating'
                                        ? 'text-white shadow-xs'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                    }`}
                                    title="모듈·압력각·비틀림각·치폭을 불러오고 상대 치합 기어로 자동 설정 (스플라인 EX↔IN, 전위 -x, 잇수 교환)"
                                  >
                                    상대 치합
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => applyCalloutToNewRow(rIdx, row.refKey || '', 'copy')}
                                    style={rowMode === 'copy' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                                      rowMode === 'copy'
                                        ? 'text-white shadow-xs'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                    }`}
                                    title="선택 기어의 기본 제원을 동일하게 복사"
                                  >
                                    동일 복사
                                  </button>
                                </div>
                              )}
                            </div>

                            {row.specs && (
                              <div className="p-2 rounded-md bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/70 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    모듈(m)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.0001"
                                    min="0.1"
                                    value={row.specs.module}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= 0.1 && v <= 50) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, module: roundToDecimals(v, 4) } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    잇수(z)
                                  </span>
                                  <input
                                    type="number"
                                    step="1"
                                    min="4"
                                    max="300"
                                    value={row.specs.teeth}
                                    onChange={(e) => {
                                      const v = Math.round(Number(e.target.value));
                                      if (Number.isFinite(v) && v >= 4 && v <= 1000) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, teeth: v } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    압력각(α°)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="10"
                                    max="45"
                                    value={row.specs.pressureAngle}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= 10 && v <= 45) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, pressureAngle: v } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    비틀림(β°)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="60"
                                    value={row.specs.helixAngle}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= 0 && v <= 60) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, helixAngle: v } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    전위(x)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.05"
                                    value={row.specs.profileShift}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= -2 && v <= 2) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, profileShift: v } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="block text-[9.5px] font-semibold text-blue-700 dark:text-blue-300">
                                    치폭(b)
                                  </span>
                                  <input
                                    type="number"
                                    step="1"
                                    min="1"
                                    value={row.specs.faceWidth}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v) && v >= 1 && v <= 2000) {
                                        setNewInitialGears((prev) =>
                                          prev.map((it, i) =>
                                            i === rIdx && it.specs
                                              ? { ...it, specs: { ...it.specs, faceWidth: v } }
                                              : it
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 인풋 / 아웃풋 선택 */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  인풋 / 아웃풋 선택 <span className="font-normal text-slate-400">(선택)</span>
                </div>
                <PartIOFormFields value={newIOInfo} onChange={setNewIOInfo} compact />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 shrink-0">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              >
                부품 생성
              </button>
            </div>
          </form>
        </div>
      )}

      {/* [부품 정보 수정] Modal */}
      {editingGearId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleEditGearSubmit}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  부품 정보 수정
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  부품 기본 정보 및 인풋/아웃풋 동력 전달 정보를 수정합니다. (개별 기어 추가·변경은 부품 내 기어 바에서 관리)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingGearId(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    사업명
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={projects.some((p) => p.name === editProject) ? editProject : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setEditProject('');
                        } else {
                          setEditProject(e.target.value);
                        }
                      }}
                      className="w-1/2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                      <option value="__custom__">직접 입력</option>
                    </select>
                    <input
                      type="text"
                      value={editProject}
                      onChange={(e) => setEditProject(e.target.value)}
                      placeholder="사업명 직접 입력"
                      className="w-1/2 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    모듈명
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={modules.some((m) => m.name === editModule) ? editModule : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setEditModule('');
                        } else {
                          setEditModule(e.target.value);
                        }
                      }}
                      className="w-1/2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      {modules.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                      <option value="__custom__">직접 입력</option>
                    </select>
                    <input
                      type="text"
                      value={editModule}
                      onChange={(e) => setEditModule(e.target.value)}
                      placeholder="모듈명 직접 입력"
                      className="w-1/2 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    부품번호
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={editPartNumber}
                    onChange={(e) => setEditPartNumber(e.target.value)}
                    placeholder="예: EV-G1-001"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    부품명
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editGearName}
                    onChange={(e) => setEditGearName(e.target.value)}
                    placeholder="예: 2nd Driven Gear"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  인풋 / 아웃풋 구분
                </div>
                <PartIOFormFields value={editIOInfo} onChange={setEditIOInfo} compact />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 shrink-0">
              <button
                type="button"
                onClick={() => setEditingGearId(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              >
                저장하기
              </button>
            </div>
          </form>
        </div>
      )}

      {/* [부품 내 기어 추가 / 이름 수정] Modal */}
      {subGearModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubGearModalSubmit}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {subGearModal.mode === 'add' ? '부품 내 기어 추가' : '기어 이름 변경'}
              </h3>
              <button
                type="button"
                onClick={() => setSubGearModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              대상 부품:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {gears.find((g) => g.id === subGearModal.partId)?.gearName}
              </strong>
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  기어 이름 / 구분 라벨
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={subGearLabel}
                  onChange={(e) => setSubGearLabel(e.target.value)}
                  placeholder="예: 입력 스플라인, 2단 헬리컬, 베벨 피니언"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              {subGearModal.mode === 'add' && (
                <>
                  {/* 상대 기어 기본 제원 불러오기 (Call-out) */}
                  {calloutGearOptions.length > 0 && (
                    <div className="p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-900/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-blue-800 dark:text-blue-200">
                          상대 기어 제원 불러오기 (Call-out)
                        </label>
                        {subGearRefKey && (
                          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                            <button
                              type="button"
                              onClick={() => applyCalloutToSubGear(subGearRefKey, 'mating')}
                              style={subGearCalloutMode === 'mating' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                                subGearCalloutMode === 'mating'
                                  ? 'text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              상대 치합
                            </button>
                            <button
                              type="button"
                              onClick={() => applyCalloutToSubGear(subGearRefKey, 'copy')}
                              style={subGearCalloutMode === 'copy' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                                subGearCalloutMode === 'copy'
                                  ? 'text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              동일 복사
                            </button>
                          </div>
                        )}
                      </div>
                      <select
                        value={subGearRefKey}
                        onChange={(e) => applyCalloutToSubGear(e.target.value, subGearCalloutMode)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg text-slate-900 dark:text-slate-100"
                      >
                        <option value="">선택 안함 (기본 제원으로 생성)</option>
                        {calloutGearOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {subGearCalloutSpecs && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[10.5px] text-blue-700/90 dark:text-blue-300/90">
                            {subGearCalloutMode === 'mating'
                              ? '상대 기어의 모듈·압력각·비틀림각·치폭 등을 Call-out하여 치합 기준 기본 제원을 자동 구성했습니다.'
                              : '선택한 기어의 기본 제원을 그대로 Call-out했습니다.'}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                모듈 (m)
                              </span>
                              <input
                                type="number"
                                step="0.0001"
                                min="0.1"
                                value={subGearCalloutSpecs.module}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= 0.1 && v <= 50) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, module: roundToDecimals(v, 4) } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                잇수 (z)
                              </span>
                              <input
                                type="number"
                                step="1"
                                min="4"
                                max="300"
                                value={subGearCalloutSpecs.teeth}
                                onChange={(e) => {
                                  const v = Math.round(Number(e.target.value));
                                  if (Number.isFinite(v) && v >= 4 && v <= 1000) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, teeth: v } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                압력각 (α°)
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min="10"
                                max="45"
                                value={subGearCalloutSpecs.pressureAngle}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= 10 && v <= 45) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, pressureAngle: v } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                비틀림각 (β°)
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="60"
                                value={subGearCalloutSpecs.helixAngle}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= 0 && v <= 60) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, helixAngle: v } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                전위계수 (x)
                              </span>
                              <input
                                type="number"
                                step="0.05"
                                value={subGearCalloutSpecs.profileShift}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= -2 && v <= 2) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, profileShift: v } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                치폭 (b)
                              </span>
                              <input
                                type="number"
                                step="1"
                                min="1"
                                value={subGearCalloutSpecs.faceWidth}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v >= 1 && v <= 2000) {
                                    setSubGearCalloutSpecs((prev) =>
                                      prev ? { ...prev, faceWidth: v } : prev
                                    );
                                  }
                                }}
                                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-900 dark:text-slate-100"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      기어 종류
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {GEAR_TYPES.map((gt) => (
                        <button
                          key={gt}
                          type="button"
                          onClick={() => {
                            setSubGearType(gt);
                            setSubGearCalloutSpecs((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    helixAngle:
                                      gt === '인볼루트' || gt === '베벨기어'
                                        ? prev.helixAngle
                                        : 0,
                                  }
                                : prev
                            );
                          }}
                          style={
                            subGearType === gt
                              ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' }
                              : undefined
                          }
                          className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            subGearType === gt
                              ? 'text-white shadow-xs'
                              : 'bg-[#F4F7FA] dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {gt}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSubGearModal(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              >
                {subGearModal.mode === 'add' ? '추가하기' : '변경하기'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* [부품 삭제] Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">부품 삭제 선택</h3>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {gears.map((g) => (
                <div key={g.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {g.partNumber && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mr-1.5">
                          [{g.partNumber}]
                        </span>
                      )}
                      {g.gearName}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {g.project} · {g.moduleName} · {g.gearType}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteGear(g.id);
                      if (gears.length <= 1) setDeleteModalOpen(false);
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded hover:bg-rose-100 cursor-pointer shrink-0"
                  >
                    삭제
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* [부품 단건 삭제 확인] Modal (종합 탭 행/카드 삭제 버튼) */}
      {confirmDeleteGear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  부품 삭제 확인
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  선택한 부품과 연결된 기어·공구·열처리·보정 데이터가 함께 삭제됩니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteGear(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {confirmDeleteGear.partNumber && (
                  <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                    [{confirmDeleteGear.partNumber}]
                  </span>
                )}
                {confirmDeleteGear.gearName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {confirmDeleteGear.project} · {confirmDeleteGear.moduleName} · {confirmDeleteGear.gearType}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteGear(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteGear;
                  onDeleteGear(target.id);
                  setConfirmDeleteGear(null);
                  setNoticeTone('success');
                  setCopyNotice(`"${target.gearName}" 부품이 삭제되었습니다.`);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 기어 종합 / 부품 탭 정보 Popup Modal ([설계], [공구], [열처리], [보정]) */}
      {popupState && popupGear && (() => {
        const popupElements = getPartGearElements(popupGear);
        const popupLinkedTools: Array<{ tool: ToolDesignEntry; isShared: boolean }> = [];
        gears.forEach((owner) => {
          (owner.toolDesigns || []).forEach((tool) => {
            const isOwn = owner.id === popupGear.id;
            const isShared =
              !isOwn && (tool.appliedParts || []).some((ap) => ap.partId === popupGear.id);
            if ((isOwn || isShared) && !popupLinkedTools.some((x) => x.tool.id === tool.id)) {
              popupLinkedTools.push({ tool, isShared });
            }
          });
        });
        const popupHeatCount = popupGear.heatEntries?.length || 0;
        const popupHasHeat = popupHeatCount > 0 || Boolean(popupGear.heatImageUrl);
        const popupCompCount = popupGear.compEntries?.length || 0;
        const popupTabs: Array<{
          key: 'design' | 'tool' | 'heat' | 'comp';
          label: string;
          countLabel: string;
          hasData: boolean;
        }> = [
          {
            key: 'design',
            label: '기어설계',
            countLabel: popupElements.length > 1 ? `${popupElements.length}` : '',
            hasData: popupElements.length > 0,
          },
          {
            key: 'tool',
            label: '공구설계',
            countLabel: popupLinkedTools.length > 0 ? `${popupLinkedTools.length}` : '-',
            hasData: popupLinkedTools.length > 0,
          },
          {
            key: 'heat',
            label: '열처리',
            countLabel: popupHasHeat ? `${popupHeatCount || '도면'}` : '-',
            hasData: popupHasHeat,
          },
          {
            key: 'comp',
            label: '가공보정',
            countLabel: popupCompCount > 0 ? `${popupCompCount}` : '-',
            hasData: popupCompCount > 0,
          },
        ];

        return (
          <div
            onClick={() => setPopupState(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {popupGear.partNumber && (
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-1.5">
                        [{popupGear.partNumber}]
                      </span>
                    )}
                    {popupGear.gearName} —{' '}
                    {popupState.kind === 'design'
                      ? '기어 설계 제원'
                      : popupState.kind === 'tool'
                      ? '공구 설계 정보'
                      : popupState.kind === 'heat'
                      ? '열처리 변화량 현황'
                      : '가공 보정 현황'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {popupGear.project}
                    {popupGear.moduleName ? ` · ${popupGear.moduleName}` : ''} · {popupGear.gearType}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPopupState(null)}
                  aria-label="팝업 닫기"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Quick 4-Tab Switcher inside Popup */}
              <div className="px-5 py-2 bg-[#F8FAFC] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto no-scrollbar">
                <div className="inline-flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
                  {popupTabs.map((tab) => {
                    const isActive = popupState.kind === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          if (tab.key === 'tool') {
                            const hasInCurrent = popupLinkedTools.some(
                              (x) => x.tool.toolType === toolProcessTab
                            );
                            if (!hasInCurrent && popupLinkedTools[0]) {
                              setToolProcessTab(popupLinkedTools[0].tool.toolType);
                            }
                          }
                          setPopupState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  kind: tab.key,
                                  elementId:
                                    tab.key === 'design'
                                      ? prev.elementId || popupElements[0]?.id
                                      : prev.elementId,
                                }
                              : null
                          );
                        }}
                        style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'text-white'
                            : tab.hasData
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.countLabel && (
                          <span className={`ml-1 font-mono-num ${isActive ? 'opacity-85' : 'opacity-70'}`}>
                            {tab.countLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 max-h-[64vh] overflow-y-auto">
                {popupState.kind === 'design' && (() => {
                  const activePopupEl =
                    popupElements.find((el) => el.id === popupState.elementId) || popupElements[0];
                  return (
                    <div className="space-y-3">
                      {hasIOInfo(popupGear.ioInfo) && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            인풋 / 아웃풋 구분:
                          </span>
                          <span
                            className={`font-bold ${
                              getPartIORole(popupGear.ioInfo) === 'INPUT'
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {formatIORoleLabel(popupGear.ioInfo)}
                          </span>
                        </div>
                      )}

                      {popupElements.length > 1 && (
                        <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                          {popupElements.map((el, idx) => {
                            const isActive = el.id === activePopupEl.id;
                            return (
                              <button
                                key={el.id}
                                type="button"
                                onClick={() =>
                                  setPopupState((prev) =>
                                    prev ? { ...prev, elementId: el.id } : null
                                  )
                                }
                                style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                  isActive
                                    ? 'text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                }`}
                              >
                                #{idx + 1} {el.label} ({el.gearType})
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950">
                            <th className="py-2 px-3 text-left border-b border-slate-200 dark:border-slate-800">기호</th>
                            <th className="py-2 px-3 text-left border-b border-slate-200 dark:border-slate-800">항목</th>
                            <th className="py-2 px-3 text-right border-b border-slate-200 dark:border-slate-800">mm / deg</th>
                            <th className="py-2 px-3 text-right border-b border-slate-200 dark:border-slate-800">inch</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {calculateGearMetrics(activePopupEl.gearType, activePopupEl.specs).summaryRows.map((r) => (
                            <tr key={r.symbol}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300">{r.symbol}</td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{r.label}</td>
                              <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                                {r.valueMm}
                                {r.tolerance && (
                                  <span className="ml-1 text-[10px] font-normal text-blue-600 dark:text-blue-400">
                                    {r.tolerance}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-500">{r.valueIn || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}

                {popupState.kind === 'tool' && (() => {
                  const gearTools = popupLinkedTools.filter(
                    (x) => x.tool.toolType === toolProcessTab
                  );
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                          {TOOL_PROCESS_TABS.map((proc) => {
                            const cnt = popupLinkedTools.filter(
                              (x) => x.tool.toolType === proc
                            ).length;
                            const isActive = toolProcessTab === proc;
                            return (
                              <button
                                key={proc}
                                type="button"
                                onClick={() => setToolProcessTab(proc)}
                                style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                  isActive
                                    ? 'text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                }`}
                              >
                                {TOOL_PROCESS_LABELS[proc]}
                                {cnt > 0 && <span className="ml-1 opacity-75">({cnt})</span>}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectGearId(popupGear.id);
                            onChangeSimTab('tool');
                            setPopupState(null);
                          }}
                          style={{ backgroundColor: 'var(--agear-accent)' }}
                          className="px-2.5 py-1 text-xs font-semibold rounded-md hover:opacity-90 text-white cursor-pointer"
                        >
                          공구설계 탭에서 열기
                        </button>
                      </div>

                      {gearTools.length === 0 ? (
                        <div className="py-10 text-center space-y-2 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                          <Hammer className="w-7 h-7 mx-auto text-slate-400" />
                          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            등록된 [{TOOL_PROCESS_LABELS[toolProcessTab]}] 공구가 없습니다
                          </div>
                          <p className="text-xs text-slate-400">
                            공구설계 탭에서 [+ 공구 추가] 버튼으로 기어 정보와 연동된 공구를 등록할 수 있습니다.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {gearTools.map(({ tool, isShared }) => (
                            <div
                              key={tool.id}
                              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {tool.toolName}
                                  </span>
                                  {tool.toolCode && (
                                    <span className="text-[11px] font-mono text-slate-400">
                                      {tool.toolCode}
                                    </span>
                                  )}
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {tool.linkedGear.elementLabel}
                                  </span>
                                  {isShared && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                      공용적용
                                    </span>
                                  )}
                                </div>
                                {tool.hobSpecs && (
                                  <span className="text-[11px] font-semibold font-mono text-slate-700 dark:text-slate-300">
                                    {tool.hobSpecs.cutType === 'roughing'
                                      ? `황삭 · STOCK ${tool.hobSpecs.stockPerFlank.toFixed(3)} mm`
                                      : '완성 (Finishing)'}
                                  </span>
                                )}
                                {tool.formSpecs && (
                                  <span className="text-[11px] font-semibold font-mono text-slate-700 dark:text-slate-300">
                                    {tool.formSpecs.cutType === 'roughing'
                                      ? `황삭 · STOCK ${tool.formSpecs.stockPerFlank.toFixed(3)} mm`
                                      : '완성 (Finishing)'}
                                  </span>
                                )}
                                {tool.bevelSpecs && (
                                  <span className="text-[11px] font-semibold font-mono text-slate-700 dark:text-slate-300">
                                    {tool.bevelSpecs.cutType === 'roughing'
                                      ? `황삭 · STOCK ${tool.bevelSpecs.stockPerFlank.toFixed(3)} mm`
                                      : '완성 (Finishing)'}
                                  </span>
                                )}
                              </div>
                              {tool.hobSpecs ? (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                                  <div>m={tool.hobSpecs.module} / α={tool.hobSpecs.pressureAngle}°</div>
                                  <div>ØD={tool.hobSpecs.outerDia} / 조수 {tool.hobSpecs.starts}</div>
                                  <div>ha0={tool.hobSpecs.hobAddendum} / hf0={tool.hobSpecs.hobDedendum}</div>
                                  <div>r_tip={tool.hobSpecs.tipRadius} / 리드각 {tool.hobSpecs.leadAngle}°</div>
                                </div>
                              ) : tool.formSpecs ? (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                                  <div>m={tool.formSpecs.module} / α={tool.formSpecs.pressureAngle}°</div>
                                  <div>ØD={tool.formSpecs.cutterOuterDia} / W={tool.formSpecs.cutterWidth}</div>
                                  <div>h_c={tool.formSpecs.profileDepth} / s_tip={tool.formSpecs.tipWidth}</div>
                                  <div>r_tip={tool.formSpecs.tipRadius} / {tool.formSpecs.passes}패스</div>
                                </div>
                              ) : tool.bevelSpecs ? (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                                  <div>rc={tool.bevelSpecs.cutterRadius} / Nb={tool.bevelSpecs.bladeGroups}</div>
                                  <div>αi={tool.bevelSpecs.innerBladeAngle}° / αo={tool.bevelSpecs.outerBladeAngle}°</div>
                                  <div>Pw={tool.bevelSpecs.pointWidth} / hw={tool.bevelSpecs.cuttingDepth}</div>
                                  <div>βm={tool.bevelSpecs.spiralAngle}° ({tool.bevelSpecs.handOfSpiral})</div>
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {tool.note || '기본 기어 제원 연동 저장 완료'}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {popupState.kind === 'heat' && (
                  <div className="space-y-3">
                    {popupGear.heatImageUrl && (
                      <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={popupGear.heatImageUrl}
                            alt="열처리 측정 기준 도면"
                            referrerPolicy="no-referrer"
                            className="w-16 h-11 rounded border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-900 shrink-0"
                          />
                          <div className="text-xs">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              측정 기준 도면 (Inspection Form)
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              등록된 열처리 측정 기준 이미지
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setHeatImagePreview({
                              gearId: popupGear.id,
                              gearName: popupGear.gearName,
                              entryId: 'base-drawing',
                              label: '측정 기준 도면',
                              imageUrl: popupGear.heatImageUrl!,
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                        >
                          도면 확대
                        </button>
                      </div>
                    )}

                    {popupGear.heatEntries.length === 0 ? (
                      !popupGear.heatImageUrl && (
                        <p className="text-xs text-slate-500 text-center py-8">
                          등록된 열처리 변화량 항목이 없습니다.
                        </p>
                      )
                    ) : (
                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950">
                            <th className="py-2 px-2 text-center w-10">No.</th>
                            <th className="py-2 px-2 text-center w-14">이미지</th>
                            <th className="py-2 px-2.5 text-left">오더/배치</th>
                            <th className="py-2 px-2.5 text-left">항목</th>
                            <th className="py-2 px-2.5 text-right">열처리전</th>
                            <th className="py-2 px-2.5 text-right">열처리후</th>
                            <th className="py-2 px-2.5 text-right">가공후</th>
                            <th className="py-2 px-2.5 text-right">총변화량</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {popupGear.heatEntries.map((h, hIdx) => {
                            const b = h.beforeHT === '' ? null : Number(h.beforeHT);
                            const m = h.afterMachining === '' ? null : Number(h.afterMachining);
                            const thumbUrl = resolveHeatImageUrl(h);
                            return (
                              <tr key={h.id}>
                                <td className="py-1.5 px-2 text-center font-mono-num text-[11px] text-slate-500">
                                  {hIdx + 1}
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  {thumbUrl ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setHeatImagePreview({
                                          gearId: popupGear.id,
                                          gearName: popupGear.gearName,
                                          entryId: h.id,
                                          label: h.label,
                                          imageUrl: thumbUrl,
                                        })
                                      }
                                      className="w-11 h-7 rounded overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 inline-flex items-center justify-center cursor-pointer"
                                    >
                                      <img
                                        src={thumbUrl}
                                        alt={`${h.label} 측정 이미지`}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-contain"
                                      />
                                    </button>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600">-</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 font-mono text-slate-600 dark:text-slate-300">{h.batchNo || '-'}</td>
                                <td className="py-2 px-2.5 font-medium">{h.label} ({h.unit})</td>
                                <td className="py-2 px-2.5 text-right font-mono-num">{h.beforeHT === '' ? '-' : h.beforeHT}</td>
                                <td className="py-2 px-2.5 text-right font-mono-num">{h.afterHT === '' ? '-' : h.afterHT}</td>
                                <td className="py-2 px-2.5 text-right font-mono-num">{h.afterMachining === '' ? '-' : h.afterMachining}</td>
                                <td className="py-2 px-2.5 text-right font-mono-num font-semibold">
                                  <DeltaCell value={b !== null && m !== null ? m - b : null} unit={h.unit} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {popupState.kind === 'comp' && (
                  <div>
                    {popupGear.compEntries.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">
                        저장된 가공 보정 기록이 없습니다.
                      </p>
                    ) : (
                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950">
                            <th className="py-2 px-2.5 text-left">항목</th>
                            <th className="py-2 px-2.5 text-right">PIN DIA</th>
                            <th className="py-2 px-2.5 text-right">이두께</th>
                            <th className="py-2 px-2.5 text-right">오버핀(MOP)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {popupGear.compEntries.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2 px-2.5 font-medium">{c.label}</td>
                              <td className="py-2 px-2.5 text-right font-mono-num">
                                {c.pinDiaMm.toFixed(3)} mm ({mmToIn(c.pinDiaMm).toFixed(4)} in)
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono-num">
                                {c.toothThicknessMm.toFixed(4)} mm ({mmToIn(c.toothThicknessMm).toFixed(5)} in)
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono-num">
                                {c.mopMm.toFixed(3)} mm ({mmToIn(c.mopMm).toFixed(4)} in)
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    onSelectGearId(popupGear.id);
                    if (popupState.elementId) {
                      setActiveGearElementId(popupState.elementId);
                    }
                    onChangeSimTab(popupState.kind);
                    setPopupState(null);
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  해당 작업 탭으로 이동 &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => setPopupState(null)}
                  className="px-4 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md cursor-pointer"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 열처리 측정항목 이미지 확대 미리보기 팝업 */}
      {heatImagePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="측정 항목 이미지 미리보기"
          onClick={() => setHeatImagePreview(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {heatImagePreview.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {heatImagePreview.gearName} · 열처리 변화량 측정 이미지
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHeatImagePreview(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-center max-h-[68vh] overflow-auto">
              <img
                src={heatImagePreview.imageUrl}
                alt={`${heatImagePreview.label} 측정 이미지`}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[60vh] object-contain rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              />
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = heatImagePreview;
                    requireUnlock(() => {
                      setHeatImagePreview(null);
                      onOpenHeatImageModal?.(target.gearId, target.entryId, `${target.gearName} · ${target.label}`);
                    }, '측정 항목 이미지를 변경하려면 비밀번호를 입력하세요.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>이미지 변경</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = heatImagePreview;
                    requireUnlock(() => {
                      const targetGear = gears.find((g) => g.id === target.gearId);
                      if (targetGear) {
                        onUpdateGear(targetGear.id, {
                          heatEntries: targetGear.heatEntries.map((row) =>
                            row.id === target.entryId
                              ? { ...row, imageId: undefined, imageUrl: undefined }
                              : row
                          ),
                        });
                      }
                      setHeatImagePreview(null);
                    }, '측정 항목 이미지를 삭제하려면 비밀번호를 입력하세요.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>이미지 삭제</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setHeatImagePreview(null)}
                className="px-4 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingJsonImport && (() => {
        const isSinglePartImport =
          Boolean(pendingJsonImport.targetGearId) ||
          pendingJsonImport.payload.sourceFormat === 'part-json';
        const overwriteTargetGear = pendingJsonImport.targetGearId
          ? gears.find((g) => g.id === pendingJsonImport.targetGearId) || null
          : pendingJsonImport.payload.sourceFormat === 'part-json'
          ? selectedGear || null
          : null;
        const formatLabel =
          pendingJsonImport.payload.sourceFormat === 'part-json'
            ? '단일 부품 JSON'
            : pendingJsonImport.payload.sourceFormat === 'modeling-json'
            ? '모델링 JSON'
            : '전체 백업 JSON';

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setPendingJsonImport(null)}
          >
            <div
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileJson className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isSinglePartImport ? '부품 .json 데이터 불러오기' : '모델링 .json 데이터 읽기'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingJsonImport(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {pendingJsonImport.fileName}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                      {formatLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span>
                      포함 부품:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {pendingJsonImport.payload.gears.length}개
                      </strong>
                    </span>
                    {pendingJsonImport.payload.exportedAt && (
                      <span>
                        저장일: {pendingJsonImport.payload.exportedAt.slice(0, 10)}
                      </span>
                    )}
                  </div>
                </div>

                {overwriteTargetGear && (
                  <div className="px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      덮어쓰기 대상 부품
                    </span>
                    <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      {overwriteTargetGear.partNumber
                        ? `[${overwriteTargetGear.partNumber}] `
                        : ''}
                      {overwriteTargetGear.gearName}
                    </span>
                  </div>
                )}

                {pendingJsonImport.payload.gears.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      불러올 부품 목록
                    </div>
                    <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                      {pendingJsonImport.payload.gears.slice(0, 8).map((g) => (
                        <div
                          key={g.id}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {g.partNumber ? `[${g.partNumber}] ` : ''}
                            {g.gearName}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                            {g.gearType}
                          </span>
                        </div>
                      ))}
                      {pendingJsonImport.payload.gears.length > 8 && (
                        <div className="px-3 py-1.5 text-[10.5px] text-slate-400 text-center">
                          외 {pendingJsonImport.payload.gears.length - 8}개 부품
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isSinglePartImport
                    ? '선택한 부품의 기어 제원·공구·열처리·가공 보정 데이터를 덮어쓰거나 새 부품으로 추가할 수 있습니다.'
                    : '모델링 데이터(기어 설계·공구 설계·열처리·가공 보정)만 반영되며, 기존 BASIC/MFG/REF 문서는 유지됩니다.'}
                </p>
              </div>

              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingJsonImport(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={pendingJsonImport.payload.gears.length === 0}
                  onClick={() => handleConfirmModelingJsonImport('merge')}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 bg-slate-200/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  {isSinglePartImport ? '새 부품으로 추가' : '기존 부품에 추가'}
                </button>
                {isSinglePartImport && overwriteTargetGear ? (
                  <button
                    type="button"
                    disabled={pendingJsonImport.payload.gears.length === 0}
                    onClick={() => handleConfirmModelingJsonImport('replace-part')}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    대상 부품 덮어쓰기
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmModelingJsonImport('replace')}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
                  >
                    모델링 데이터 교체
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};

const DeltaCell: React.FC<{ value: number | null; unit: string }> = ({ value, unit }) => {
  if (value === null || Number.isNaN(value)) {
    return <span className="text-slate-400">-</span>;
  }
  const sign = value > 0 ? '+' : '';
  const cls =
    Math.abs(value) < 1e-6
      ? 'text-slate-500'
      : value > 0
      ? 'text-blue-600 dark:text-blue-400'
      : 'text-rose-600 dark:text-rose-400';
  return (
    <span className={cls}>
      {sign}
      {value.toFixed(unit === 'μm' ? 1 : 4)} {unit}
    </span>
  );
};

const DETAIL_FINE_TUNE_FIELDS: Array<{
  key: keyof GearFineTuneSpecs;
  focusKey: GearFeatureFocusKey;
  label: string;
  subLabel: string;
  decimals: number;
  allowZero?: boolean;
  isPinRef?: boolean;
  isLinkedGroup?: boolean;
}> = [
  { key: 'rootDia', focusKey: 'rootDia', label: '치저경', subLabel: 'Root Dia (df)', decimals: 3 },
  { key: 'tif', focusKey: 'tif', label: 'TIF', subLabel: '유효인볼루트경', decimals: 3 },
  { key: 'sap', focusKey: 'sap', label: 'SAP(Form)', subLabel: 'Form dia (물림시작경)', decimals: 3 },
  { key: 'outerDia', focusKey: 'outerDia', label: '수정경', subLabel: 'Outer / Mod Dia', decimals: 3 },
  { key: 'tipDia', focusKey: 'tipDia', label: 'TIP Dia', subLabel: '이끝경 (da)', decimals: 3 },
  { key: 'ca', focusKey: 'ca', label: 'Ca', subLabel: '치형 수정량 (Cα)', decimals: 3, allowZero: true },
  { key: 'cb', focusKey: 'cb', label: 'Cb', subLabel: '치선 수정량 (Cβ)', decimals: 3, allowZero: true },
  {
    key: 'profileCrown',
    focusKey: 'profileCrown',
    label: '프로파일Cα',
    subLabel: '프로파일 크라운 (Cα)',
    decimals: 3,
    allowZero: true,
  },
  {
    key: 'leadCrown',
    focusKey: 'leadCrown',
    label: '리드Cβ',
    subLabel: '리드 크라운 (Cβ)',
    decimals: 3,
    allowZero: true,
  },
  {
    key: 'measurePinDia',
    focusKey: 'overPin',
    label: 'Pin dia (dp)',
    subLabel: '기준핀 직경 dp — 입력 시 OPD·치두께·Circular Space 초기 연동',
    decimals: 3,
    isPinRef: true,
    isLinkedGroup: true,
  },
  {
    key: 'overPin',
    focusKey: 'overPin',
    label: 'OPD (M)',
    subLabel: '오버핀 / OBD 핀간 (M) — 치두께·Circular Space 상호 연동',
    decimals: 3,
    isLinkedGroup: true,
  },
  {
    key: 'toothThickness',
    focusKey: 'pcd',
    label: '치두께 (s)',
    subLabel: 'Circular Tooth Thickness (s) — OPD·Circular Space 상호 연동',
    decimals: 3,
    isLinkedGroup: true,
  },
  {
    key: 'circularSpaceThickness',
    focusKey: 'pcd',
    label: 'Space (e)',
    subLabel: 'Circular Space Thickness (e = p − s) — OPD·치두께 상호 연동',
    decimals: 3,
    isLinkedGroup: true,
  },
  { key: 'spanWk', focusKey: 'spanWk', label: '걸치기', subLabel: 'Span (Wk)', decimals: 3 },
];

const LINKED_PIN_THICKNESS_KEYS = new Set<keyof GearFineTuneSpecs>([
  'measurePinDia',
  'overPin',
  'toothThickness',
  'circularSpaceThickness',
]);

const ALLOW_ZERO_FINE_TUNE_KEYS = new Set<keyof GearFineTuneSpecs>([
  'ca',
  'cb',
  'profileCrown',
  'leadCrown',
]);

const ALL_FINE_TUNE_KEYS: Array<keyof GearFineTuneSpecs> = [
  'gearDepth',
  'addendum',
  'dedendum',
  ...DETAIL_FINE_TUNE_FIELDS.map((f) => f.key),
];

const GearDesignPanel: React.FC<{
  gear: GearPart;
  allGears: GearPart[];
  accentColor: string;
  diameterLineStyles?: DiameterLineStyleMap;
  onOpenLineSettings?: () => void;
  showMathLogic: boolean;
  onToggleMathLogic: () => void;
  inputRefModalOpen: boolean;
  onCloseInputRefModal: () => void;
  isLocked?: boolean;
  onLockedClick?: () => void;
  onUpdateGear: (patch: Partial<GearPart>) => void;
}> = ({
  gear,
  allGears,
  accentColor,
  diameterLineStyles,
  onOpenLineSettings,
  showMathLogic,
  onToggleMathLogic,
  inputRefModalOpen,
  onCloseInputRefModal,
  isLocked = false,
  onLockedClick,
  onUpdateGear,
}) => {
  const specs = gear.specs;
  const metrics = useMemo(() => calculateGearMetrics(gear.gearType, specs), [gear.gearType, specs]);
  const resolvedLineStyles = useMemo(
    () => resolveDiameterLineStyles(diameterLineStyles),
    [diameterLineStyles]
  );
  const [showAdvancedSpecs, setShowAdvancedSpecs] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const [designViewMode, setDesignViewMode] = useState<'input' | 'viewport' | 'all'>('input');
  const [focusedFeatures, setFocusedFeatures] = useState<GearFeatureFocusKey[]>([]);
  const [reviewValues, setReviewValues] = useState<ProcessReviewLinkedResult | null>(null);
  const [activeReviewField, setActiveReviewField] = useState<ProcessReviewField | null>(null);
  const [bevelReviewThickness, setBevelReviewThickness] = useState<number | null>(null);
  const [bevelReviewDepth, setBevelReviewDepth] = useState<number | null>(null);
  const [processSimActive, setProcessSimActive] = useState(false);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [toolsMenuOpen]);

  // Sync 공정검토 baseline whenever selected gear or its calculated metrics change
  useEffect(() => {
    setReviewValues(null);
    setActiveReviewField(null);
    setBevelReviewThickness(null);
    setBevelReviewDepth(null);
  }, [
    gear.id,
    gear.gearType,
    metrics.overPinMeasurement,
    metrics.toothThickness,
    metrics.circularToothThickness,
    metrics.circularSpaceThickness,
    metrics.normalChordalThickness,
    metrics.baseTangentLengthWk,
    metrics.rootDiameter,
    metrics.gearDepth,
    metrics.measurePinDia,
  ]);

  useEffect(() => {
    setProcessSimActive(false);
    if (gear.gearType === '베벨기어') {
      const bevelAllowed = new Set<GearFeatureFocusKey>([
        'pcd',
        'rootDia',
        'tipDia',
        'ca',
        'cb',
        'profileCrown',
        'leadCrown',
      ]);
      setFocusedFeatures((prev) => prev.filter((k) => bevelAllowed.has(k)));
    }
  }, [gear.id, gear.gearType]);

  const activeReview: ProcessReviewLinkedResult = reviewValues ?? {
    pinDia: metrics.overPinMeasurement,
    thickness: metrics.circularToothThickness,
    spaceWidth: metrics.circularSpaceThickness,
    spanWk: metrics.baseTangentLengthWk,
    rootDia: metrics.rootDiameter,
    gearDepth: metrics.gearDepth,
  };

  const hasReviewDiff =
    reviewValues !== null &&
    (Math.abs(reviewValues.pinDia - metrics.overPinMeasurement) > 1e-6 ||
      Math.abs(reviewValues.thickness - metrics.circularToothThickness) > 1e-6 ||
      Math.abs(reviewValues.spaceWidth - metrics.circularSpaceThickness) > 1e-6 ||
      Math.abs(reviewValues.spanWk - metrics.baseTangentLengthWk) > 1e-6 ||
      Math.abs(reviewValues.rootDia - metrics.rootDiameter) > 1e-6 ||
      Math.abs(reviewValues.gearDepth - metrics.gearDepth) > 1e-6);

  const reviewComparisonSpecs = useMemo<GearDesignSpecs | null>(() => {
    if (!processSimActive) return null;
    if (gear.gearType === '베벨기어') {
      const nextChordal = bevelReviewThickness ?? metrics.normalChordalThickness ?? metrics.toothThickness;
      const nextDepth = bevelReviewDepth ?? metrics.gearDepth;
      return {
        ...specs,
        bevelSpecs: {
          ...(specs.bevelSpecs || {}),
          normalChordalThickness: nextChordal,
        },
        fineTune: {
          ...(specs.fineTune || {}),
          gearDepth: nextDepth,
        },
      };
    }
    return {
      ...specs,
      fineTune: {
        ...(specs.fineTune || {}),
        toothThickness:
          gear.gearType === '스플라인(IN)' ? activeReview.spaceWidth : activeReview.thickness,
        circularSpaceThickness: activeReview.spaceWidth,
        overPin: activeReview.pinDia,
        spanWk: activeReview.spanWk,
        rootDia: activeReview.rootDia,
        gearDepth: activeReview.gearDepth,
      },
    };
  }, [
    processSimActive,
    gear.gearType,
    specs,
    activeReview,
    bevelReviewThickness,
    bevelReviewDepth,
    metrics.normalChordalThickness,
    metrics.toothThickness,
    metrics.gearDepth,
  ]);

  const handleProcessReviewChange = (field: ProcessReviewField, nextVal: number) => {
    if (isLocked) {
      onLockedClick?.();
      return;
    }
    const solved = solveProcessReviewLinked(
      gear.gearType,
      specs,
      metrics,
      field,
      nextVal,
      activeReview
    );
    setReviewValues(solved);
    setActiveReviewField(field);
  };

  const handleResetProcessReview = () => {
    if (isLocked) {
      onLockedClick?.();
      return;
    }
    setReviewValues(null);
    setActiveReviewField(null);
  };

  const toggleFocusFeature = (fk: GearFeatureFocusKey) => {
    setFocusedFeatures((prev) =>
      prev.includes(fk) ? prev.filter((item) => item !== fk) : [...prev, fk]
    );
  };

  const updateSpec = <K extends keyof GearDesignSpecs>(key: K, val: GearDesignSpecs[K]) => {
    onUpdateGear({
      specs: {
        ...specs,
        [key]: val,
      },
    });
  };

  const updateFineTune = (
    key: keyof GearFineTuneSpecs,
    val: number | undefined,
    allowZero = false
  ) => {
    let nextFineTune: GearFineTuneSpecs;
    if (LINKED_PIN_THICKNESS_KEYS.has(key)) {
      nextFineTune = solvePinOpdThicknessFineTune(
        gear.gearType,
        specs,
        metrics,
        key as LinkedPinThicknessTrigger,
        val
      );
    } else {
      nextFineTune = { ...(specs.fineTune || {}) };
      const isValid =
        val !== undefined && Number.isFinite(val) && (allowZero ? val >= 0 : val > 0);
      if (!isValid) {
        delete nextFineTune[key];
      } else {
        nextFineTune[key] = val;
      }
    }
    const hasAny = Object.keys(nextFineTune).length > 0;
    onUpdateGear({
      specs: {
        ...specs,
        fineTune: hasAny ? nextFineTune : undefined,
      },
    });
  };

  const updateFineTuneTolerance = (
    key: keyof GearFineTuneSpecs,
    bound: 'min' | 'max',
    tol: string | undefined
  ) => {
    const nextTol: GearFineTuneTolerances = { ...(specs.fineTuneTolerances || {}) };
    const prevRaw = nextTol[key] as { min?: string; max?: string } | string | undefined;
    const prevObj: { min?: string; max?: string } =
      typeof prevRaw === 'string' ? { min: prevRaw } : { ...(prevRaw || {}) };

    const trimmed = tol?.trim();
    if (!trimmed) {
      delete prevObj[bound];
    } else {
      prevObj[bound] = trimmed.slice(0, 24);
    }

    if (prevObj.min || prevObj.max) {
      nextTol[key] = prevObj;
    } else {
      delete nextTol[key];
    }

    const hasAny = Object.keys(nextTol).length > 0;
    onUpdateGear({
      specs: {
        ...specs,
        fineTuneTolerances: hasAny ? nextTol : undefined,
      },
    });
  };

  const handleResetFineTune = () => {
    onUpdateGear({
      specs: {
        ...specs,
        fineTune: undefined,
        fineTuneTolerances: undefined,
      },
    });
  };

  const fineTuneCount = ALL_FINE_TUNE_KEYS.filter((key) => {
    const numVal = specs.fineTune?.[key];
    const tolVal = specs.fineTuneTolerances?.[key] as { min?: string; max?: string } | string | undefined;
    const hasNum =
      typeof numVal === 'number' &&
      Number.isFinite(numVal) &&
      (ALLOW_ZERO_FINE_TUNE_KEYS.has(key) ? numVal >= 0 : numVal > 0);
    const hasTol =
      typeof tolVal === 'string'
        ? tolVal.trim().length > 0
        : Boolean(tolVal?.min?.trim() || tolVal?.max?.trim());
    return hasNum || hasTol;
  }).length;

  const handleChangeType = (gt: GearType) => {
    const patchSpecs: Partial<GearDesignSpecs> = {
      fineTune: undefined,
      fineTuneTolerances: undefined,
    };
    if (gt === '스플라인(EX)' || gt === '스플라인(IN)') {
      patchSpecs.pressureAngle = 30;
      patchSpecs.helixAngle = 0;
      patchSpecs.addendumCoef = 0.5;
      patchSpecs.dedendumCoef = 0.75;
    } else {
      patchSpecs.pressureAngle = 20;
      patchSpecs.addendumCoef = 1.0;
      patchSpecs.dedendumCoef = 1.25;
    }
    onUpdateGear({
      gearType: gt,
      specs: { ...specs, ...patchSpecs },
    });
  };

  const getActiveRefValue = (key: keyof GearFineTuneSpecs): number => {
    switch (key) {
      case 'rootDia':
        return metrics.rootDiameter;
      case 'tif':
        return metrics.formDiameter;
      case 'sap':
        return metrics.sapDiameter;
      case 'outerDia':
        return metrics.outerDiameter;
      case 'tipDia':
        return metrics.tipDiameter;
      case 'ca':
        return metrics.ca;
      case 'cb':
        return metrics.cb;
      case 'profileCrown':
        return metrics.profileCrown;
      case 'leadCrown':
        return metrics.leadCrown;
      case 'measurePinDia':
        return metrics.measurePinDia;
      case 'overPin':
        return metrics.overPinMeasurement;
      case 'toothThickness':
        return metrics.circularToothThickness;
      case 'circularSpaceThickness':
        return metrics.circularSpaceThickness;
      case 'spanWk':
        return metrics.baseTangentLengthWk;
      default:
        return metrics.fineTuneDefaults[key];
    }
  };

  const handleApplyImport = (parsed: ParsedGearImport) => {
    const nextFineTune: GearFineTuneSpecs = {
      ...(specs.fineTune || {}),
      ...parsed.fineTune,
    };
    const nextTol: GearFineTuneTolerances = {
      ...(specs.fineTuneTolerances || {}),
      ...parsed.fineTuneTolerances,
    };
    const nextBevelSpecs =
      parsed.bevelSpecs && Object.keys(parsed.bevelSpecs).length > 0
        ? { ...(specs.bevelSpecs || {}), ...parsed.bevelSpecs }
        : specs.bevelSpecs;
    const nextSpecs: GearDesignSpecs = {
      ...specs,
      ...parsed.basicSpecs,
      bevelSpecs: nextBevelSpecs,
      fineTune: Object.keys(nextFineTune).length > 0 ? nextFineTune : undefined,
      fineTuneTolerances: Object.keys(nextTol).length > 0 ? nextTol : undefined,
    };
    onUpdateGear({
      ...(parsed.gearType ? { gearType: parsed.gearType } : {}),
      specs: nextSpecs,
    });
  };

  const handleDetailGridPaste = (
    startRowIdx: number,
    startCol: 'val' | 'min' | 'max',
    rawClipboard: string
  ): boolean => {
    if (!rawClipboard.includes('\n') && !rawClipboard.includes('\t')) {
      return false;
    }
    const grid = parseClipboardGrid(rawClipboard);
    if (grid.length === 0) return false;
    if (grid.length === 1 && grid[0].length <= 1) return false;

    const colOrder: Array<'val' | 'min' | 'max'> = ['val', 'min', 'max'];
    const startColIdx = colOrder.indexOf(startCol);
    let nextFineTune: GearFineTuneSpecs = { ...(specs.fineTune || {}) };
    const nextTol: GearFineTuneTolerances = { ...(specs.fineTuneTolerances || {}) };
    const pastedValKeys = new Set<keyof GearFineTuneSpecs>();

    grid.forEach((rowCells, rOffset) => {
      const field = DETAIL_FINE_TUNE_FIELDS[startRowIdx + rOffset];
      if (!field) return;

      rowCells.forEach((cellVal, cOffset) => {
        const targetCol = colOrder[startColIdx + cOffset];
        if (!targetCol) return;
        const trimmed = cellVal.trim();

        if (targetCol === 'val') {
          pastedValKeys.add(field.key);
          if (!trimmed) {
            delete nextFineTune[field.key];
            return;
          }
          const num = Number(trimmed.replace(/,/g, ''));
          if (Number.isFinite(num) && (field.allowZero ? num >= 0 : num > 0)) {
            nextFineTune[field.key] = num;
          }
        } else {
          const prevRaw = nextTol[field.key] as { min?: string; max?: string } | string | undefined;
          const prevObj: { min?: string; max?: string } =
            typeof prevRaw === 'string' ? { min: prevRaw } : { ...(prevRaw || {}) };
          if (!trimmed) {
            delete prevObj[targetCol];
          } else {
            prevObj[targetCol] = trimmed.slice(0, 24);
          }
          if (prevObj.min || prevObj.max) {
            nextTol[field.key] = prevObj;
          } else {
            delete nextTol[field.key];
          }
        }
      });
    });

    // Keep linked Pin/OPD/ToothThickness/CircularSpace values synchronized after paste
    const pastedLinkedCount = (
      ['measurePinDia', 'overPin', 'toothThickness', 'circularSpaceThickness'] as LinkedPinThicknessTrigger[]
    ).filter((k) => pastedValKeys.has(k)).length;
    if (pastedLinkedCount > 0) {
      const tempSpecs: GearDesignSpecs = { ...specs, fineTune: nextFineTune };
      const tempMetrics = calculateGearMetrics(gear.gearType, tempSpecs);
      if (
        pastedValKeys.has('measurePinDia') &&
        !pastedValKeys.has('overPin') &&
        !pastedValKeys.has('toothThickness') &&
        !pastedValKeys.has('circularSpaceThickness')
      ) {
        nextFineTune = solvePinOpdThicknessFineTune(
          gear.gearType,
          tempSpecs,
          tempMetrics,
          'measurePinDia',
          nextFineTune.measurePinDia
        );
      } else if (
        pastedValKeys.has('overPin') &&
        !pastedValKeys.has('toothThickness') &&
        !pastedValKeys.has('circularSpaceThickness')
      ) {
        nextFineTune = solvePinOpdThicknessFineTune(
          gear.gearType,
          tempSpecs,
          tempMetrics,
          'overPin',
          nextFineTune.overPin
        );
      } else if (pastedValKeys.has('toothThickness') && !pastedValKeys.has('overPin')) {
        nextFineTune = solvePinOpdThicknessFineTune(
          gear.gearType,
          tempSpecs,
          tempMetrics,
          'toothThickness',
          nextFineTune.toothThickness
        );
      } else if (pastedValKeys.has('circularSpaceThickness') && !pastedValKeys.has('overPin')) {
        nextFineTune = solvePinOpdThicknessFineTune(
          gear.gearType,
          tempSpecs,
          tempMetrics,
          'circularSpaceThickness',
          nextFineTune.circularSpaceThickness
        );
      }
    }

    onUpdateGear({
      specs: {
        ...specs,
        fineTune: Object.keys(nextFineTune).length > 0 ? nextFineTune : undefined,
        fineTuneTolerances: Object.keys(nextTol).length > 0 ? nextTol : undefined,
      },
    });
    return true;
  };

  const processReviewRows: Array<{
    key: ProcessReviewField;
    group: 'thickness' | 'depth';
    label: string;
    subLabel: string;
    reviewVal: number;
    baseVal: number;
    decimals: number;
  }> = [
    {
      key: 'pinDia',
      group: 'thickness',
      label: gear.gearType === '스플라인(IN)' ? 'OBD (M)' : 'OPD (M)',
      subLabel:
        gear.gearType === '스플라인(IN)'
          ? `핀간 M (기준핀 Ø${metrics.measurePinDia.toFixed(2)})`
          : `오버핀 M (기준핀 Ø${metrics.measurePinDia.toFixed(2)})`,
      reviewVal: activeReview.pinDia,
      baseVal: metrics.overPinMeasurement,
      decimals: 3,
    },
    {
      key: 'thickness',
      group: 'thickness',
      label: '치두께 (s)',
      subLabel: 'Circular Tooth Thickness (s)',
      reviewVal: activeReview.thickness,
      baseVal: metrics.circularToothThickness,
      decimals: 3,
    },
    {
      key: 'spaceWidth',
      group: 'thickness',
      label: 'Space (e)',
      subLabel: 'Circular Space Thickness (e = p − s)',
      reviewVal: activeReview.spaceWidth,
      baseVal: metrics.circularSpaceThickness,
      decimals: 3,
    },
    {
      key: 'spanWk',
      group: 'thickness',
      label: '걸치기',
      subLabel: `Span W${metrics.spanTeethK}`,
      reviewVal: activeReview.spanWk,
      baseVal: metrics.baseTangentLengthWk,
      decimals: 3,
    },
    {
      key: 'rootDia',
      group: 'depth',
      label: '치저경',
      subLabel: 'Root Dia (df) · 치고와 연동',
      reviewVal: activeReview.rootDia,
      baseVal: metrics.rootDiameter,
      decimals: 3,
    },
    {
      key: 'gearDepth',
      group: 'depth',
      label: '치고',
      subLabel: '전치높이 (h) · 치저경과 연동',
      reviewVal: activeReview.gearDepth,
      baseVal: metrics.gearDepth,
      decimals: 3,
    },
  ];

  const mateTeethSafe = Math.max(4, Math.round(Number(specs.mateTeeth) || specs.teeth));
  const matingCenterDistance =
    gear.gearType === '스플라인(IN)'
      ? Math.abs((metrics.transverseModule * (mateTeethSafe - specs.teeth)) / 2)
      : (metrics.transverseModule * (specs.teeth + mateTeethSafe)) / 2;
  const gearRatio = mateTeethSafe / Math.max(1, specs.teeth);

  return (
    <div className="space-y-3" data-excel-scope="gear-design">
      {/* Sub-View Switcher: 치수 입력 / 결과 보기(2D·3D) / 전체 보기 — relieves first-screen crowding (B4) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
        <div
          role="tablist"
          aria-label="기어 설계 보기 전환"
          className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
        >
          {(
            [
              { key: 'input', label: '치수 입력' },
              { key: 'viewport', label: '결과 보기 (2D · 3D)' },
              { key: 'all', label: '전체 함께 보기' },
            ] as const
          ).map((mode) => {
            const active = designViewMode === mode.key;
            return (
              <button
                key={mode.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDesignViewMode(mode.key)}
                style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono-num">
            P.C.D <strong className="text-slate-800 dark:text-slate-100">{metrics.pitchDiameter.toFixed(3)}</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="font-mono-num">
            OPD <strong className="text-slate-800 dark:text-slate-100">{metrics.overPinMeasurement.toFixed(3)}</strong>
          </span>
        </div>
      </div>

      {/* Top Half: 치수 입력 보드 (shown in 'input' and 'all') */}
      {designViewMode !== 'viewport' && (
        gear.gearType === '베벨기어' ? (
        <BevelGearDesignGrid
          gear={gear}
          specs={specs}
          metrics={metrics}
          resolvedLineStyles={resolvedLineStyles}
          focusedFeatures={focusedFeatures}
          showMathLogic={showMathLogic}
          processSimActive={processSimActive}
          bevelReviewThickness={bevelReviewThickness}
          bevelReviewDepth={bevelReviewDepth}
          onChangeType={handleChangeType}
          onUpdateGear={onUpdateGear}
          onToggleFocusFeature={toggleFocusFeature}
          onToggleMathLogic={onToggleMathLogic}
          onOpenCompareModal={() => setCompareModalOpen(true)}
          onOpenScanModal={() => setScanModalOpen(true)}
          onOpenImportModal={() => setImportModalOpen(true)}
          onToggleProcessSim={() => setProcessSimActive((v) => !v)}
          onChangeBevelReview={(field, val) => {
            if (field === 'thickness') setBevelReviewThickness(val);
            else setBevelReviewDepth(val);
          }}
          onResetBevelReview={() => {
            setBevelReviewThickness(null);
            setBevelReviewDepth(null);
          }}
        />
      ) : (
      <div
        data-export-block="gear-spec-board"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.05)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.28)] overflow-hidden"
      >
      <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-[minmax(0,0.98fr)_minmax(0,1.24fr)_minmax(0,0.89fr)_minmax(0,0.89fr)] items-stretch">
        {/* Col 1: 기어종류 + 기본 정보 */}
        <div
          data-export-panel="gear-basic"
          className="flex flex-col min-w-0 border-b 2xl:border-b-0 xl:border-r border-slate-200/80 dark:border-slate-800"
        >
          {/* Section 1-1: 기어종류 + Single [도구 ▾] Dropdown */}
          <div className="p-3.5 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
                기어종류
              </h3>
              <div className="relative" ref={toolsMenuRef}>
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  aria-expanded={toolsMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 cursor-pointer"
                >
                  <span>도구</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                </button>
                {toolsMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setCompareModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <GitCompareArrows className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--agear-accent)' }} />
                      <span>기어 비교</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setScanModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ScanLine className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--agear-accent)' }} />
                      <span>재원 스캔</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setImportModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--agear-accent)' }} />
                      <span>일괄 입력(엑셀·텍스트)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {GEAR_TYPES.map((gt) => {
                const isCurrentType = gear.gearType === gt;
                return (
                  <button
                    key={gt}
                    type="button"
                    disabled={!isCurrentType}
                    aria-disabled={!isCurrentType}
                    title={
                      isCurrentType
                        ? `현재 기어종류: ${gt}`
                        : `${gt} 제원 정보 없음 (비활성)`
                    }
                    style={
                      isCurrentType
                        ? {
                            backgroundColor: 'var(--agear-accent)',
                            borderColor: 'var(--agear-accent)',
                          }
                        : undefined
                    }
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors truncate ${
                      isCurrentType
                        ? 'text-white cursor-default'
                        : 'bg-slate-50 dark:bg-slate-900/40 text-slate-400/80 dark:text-slate-600 border-slate-200/80 dark:border-slate-800/70 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    {gt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 1-2: 기본 정보 */}
          <div className="p-3.5 pt-3 flex-1 flex flex-col justify-between space-y-2.5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                  기본 정보
                </h3>
                <span className="text-[11.5px] font-mono text-slate-400">mm / ° · ↑↓ 이동</span>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-visible">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800 rounded-lg overflow-visible">
                  <BasicSpecCell label="모듈(m)" title="모듈 (m, mm · 소수점 4자리) — D.P와 상호 연동">
                    <BasicNumInput
                      value={specs.module}
                      step={0.05}
                      min={0.2}
                      max={50}
                      decimals={4}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 0, col: 0 }}
                      onChange={(v) => {
                        if (v > 0) updateSpec('module', roundToDecimals(v, 4));
                      }}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="D.P" title="Diametral Pitch (25.4 / m) — 변경 시 모듈 자동 반영">
                    <BasicNumInput
                      value={metrics.diametralPitch}
                      step={0.5}
                      min={0.5}
                      max={200}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 0, col: 1 }}
                      onChange={(v) => {
                        if (v > 0) updateSpec('module', roundToDecimals(25.4 / v, 4));
                      }}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="잇수(z)" title="잇수 (z, ea)">
                    <BasicNumInput
                      value={specs.teeth}
                      step={1}
                      min={6}
                      max={1000}
                      integer
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 1, col: 0 }}
                      onChange={(v) => updateSpec('teeth', Math.round(v))}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="압력각(α)" title="압력각 (α, °)">
                    <BasicNumInput
                      value={specs.pressureAngle}
                      step={0.5}
                      min={12}
                      max={45}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 1, col: 1 }}
                      onChange={(v) => updateSpec('pressureAngle', v)}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="비틀림(β)" title="비틀림각 (β, °)">
                    {gear.gearType === '인볼루트' ? (
                      <BasicNumInput
                        value={specs.helixAngle}
                        step={1}
                        min={0}
                        max={45}
                        flush
                        locked={isLocked}
                        onLockedClick={onLockedClick}
                        excelCell={{ grid: 'basic', row: 2, col: 0 }}
                        onChange={(v) => updateSpec('helixAngle', v)}
                      />
                    ) : (
                      <div className="w-full h-full min-h-[32px] flex items-center justify-end px-2 text-[12.5px] font-mono-num bg-slate-100/80 dark:bg-slate-800/50 text-slate-400">
                        0
                      </div>
                    )}
                  </BasicSpecCell>
                  <BasicSpecCell label="전위(x)" title="전위계수 (x)">
                    <BasicNumInput
                      value={specs.profileShift}
                      step={0.05}
                      min={-2}
                      max={2}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 2, col: 1 }}
                      onChange={(v) => updateSpec('profileShift', v)}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell
                    label="P.C.D"
                    subLabel="피치원"
                    dotColor={resolvedLineStyles.pcd.color}
                    isFocused={focusedFeatures.includes('pcd')}
                    onClickLabel={() => toggleFocusFeature('pcd')}
                  >
                    <div className="w-full h-full min-h-[32px] flex items-center justify-end px-2 text-[12.5px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100">
                      {metrics.pitchDiameter.toFixed(3)}
                    </div>
                  </BasicSpecCell>
                  <BasicSpecCell
                    label="B.C.D"
                    subLabel="기초원"
                    dotColor={resolvedLineStyles.bcd.color}
                    isFocused={focusedFeatures.includes('bcd')}
                    onClickLabel={() => toggleFocusFeature('bcd')}
                  >
                    <div className="w-full h-full min-h-[32px] flex items-center justify-end px-2 text-[12.5px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100">
                      {metrics.baseDiameter.toFixed(3)}
                    </div>
                  </BasicSpecCell>
                  <BasicSpecCell label="치폭(b)" title="치폭 (b, mm)">
                    <BasicNumInput
                      value={specs.faceWidth}
                      step={1}
                      min={1}
                      max={2000}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 4, col: 0 }}
                      onChange={(v) => updateSpec('faceWidth', v)}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell
                    label={gear.gearType === '스플라인(IN)' ? '외경(D)' : '축내경'}
                    title={gear.gearType === '스플라인(IN)' ? '외경 (D_out, mm)' : '축내경 (Bore, mm)'}
                  >
                    <BasicNumInput
                      value={specs.boreDiameter}
                      step={1}
                      min={0}
                      max={5000}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 4, col: 1 }}
                      onChange={(v) => updateSpec('boreDiameter', v)}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="Fillet Root" title="Fillet Root 반경 (rf, mm — 0 입력 시 Flat Root)">
                    <FineTuneInputCell
                      value={
                        typeof specs.filletRootRadius === 'number' &&
                        Number.isFinite(specs.filletRootRadius) &&
                        specs.filletRootRadius >= 0
                          ? specs.filletRootRadius
                          : undefined
                      }
                      placeholder={metrics.filletRootRadius.toFixed(3)}
                      allowZero
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 5, col: 0 }}
                      onCommit={(nextVal) => {
                        onUpdateGear({
                          specs: {
                            ...specs,
                            filletRootRadius: nextVal,
                            splineRootType: nextVal === 0 ? 'Flat Root' : 'Fillet Root',
                          },
                        });
                      }}
                    />
                  </BasicSpecCell>
                  <BasicSpecCell label="백래시(jt)" title="백래시 (jt, mm)">
                    <BasicNumInput
                      value={specs.backlash}
                      step={0.01}
                      min={0}
                      max={10}
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'basic', row: 5, col: 1 }}
                      onChange={(v) => updateSpec('backlash', v)}
                    />
                  </BasicSpecCell>
                </div>
              </div>
            </div>

            {/* Secondary / Advanced Specs + Math Model Accordions */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAdvancedSpecs((v) => !v)}
                className="flex items-center justify-between w-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <span>백래시 · 계수</span>
                {showAdvancedSpecs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {showAdvancedSpecs && (
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <NumField
                    label="백래시 jt (mm)"
                    value={specs.backlash}
                    step={0.01}
                    min={0}
                    max={10}
                    locked={isLocked}
                    onLockedClick={onLockedClick}
                    excelCell={{ grid: 'basic-adv', row: 0, col: 0 }}
                    onChange={(v) => updateSpec('backlash', v)}
                  />
                  <NumField
                    label="이끝계수 ha*"
                    value={specs.addendumCoef}
                    step={0.05}
                    min={0.2}
                    max={3}
                    locked={isLocked}
                    onLockedClick={onLockedClick}
                    excelCell={{ grid: 'basic-adv', row: 0, col: 1 }}
                    onChange={(v) => updateSpec('addendumCoef', v)}
                  />
                  <NumField
                    label="이뿌리계수 hf*"
                    value={specs.dedendumCoef}
                    step={0.05}
                    min={0.3}
                    max={3}
                    locked={isLocked}
                    onLockedClick={onLockedClick}
                    excelCell={{ grid: 'basic-adv', row: 1, col: 0 }}
                    onChange={(v) => updateSpec('dedendumCoef', v)}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onToggleMathLogic}
                className="flex items-center justify-between w-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" style={{ color: 'var(--agear-accent)' }} />
                  <span>적용된 기어 설계 수학 모델</span>
                </span>
                {showMathLogic ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {showMathLogic && (
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 space-y-0.5 font-mono">
                  <div>• 인볼루트: x(θ)=r_b(cosθ+θsinθ), y(θ)=r_b(sinθ-θcosθ)</div>
                  <div>• 역함수(Newton-Raphson): inv(φ)=tan(φ)-φ (10⁻¹¹ 정밀도)</div>
                  <div>• 내/외접 스플라인: ISO 4156 / 베벨: ISO 23509</div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Col 2: 치형 세부 (기준값 | 공차 min-max | 중간값 계산) */}
        <div
          data-export-panel="gear-profile"
          className="p-3.5 flex flex-col justify-between min-w-0 border-b 2xl:border-b-0 2xl:border-r border-slate-200/80 dark:border-slate-800"
        >
          <div>
            <div className="flex items-center justify-between gap-1 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
                  치형 세부
                </h3>
                {fineTuneCount > 0 && (
                  <span className="text-xs font-mono font-semibold truncate" style={{ color: 'var(--agear-accent)' }}>
                    ({fineTuneCount})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="sm:hidden text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  ← 좌우 스크롤 →
                </span>
                {fineTuneCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetFineTune}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                    title="모든 치형 세부 및 공차 초기화"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>초기화</span>
                  </button>
                )}
              </div>
            </div>

            <div className="relative border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] table-fixed text-[12.5px] border-collapse">
                  <colgroup>
                    <col className="w-[28%]" />
                    <col className="w-[21%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[21%]" />
                  </colgroup>
                  <thead>
                    <tr className="agear-sheet-thead text-[12px] font-semibold">
                      <th className="py-2 px-1.5 text-center border-r border-white/15">치형 세부</th>
                      <th className="py-2 px-1.5 text-center border-r border-white/15">기준값</th>
                      <th colSpan={2} className="py-2 px-1.5 text-center border-r border-white/15">
                        공차(min-max)
                      </th>
                      <th className="py-2 px-1.5 text-center">중간값</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DETAIL_FINE_TUNE_FIELDS.map((field, rowIdx) => {
                      const hasThicknessOverride =
                        (typeof specs.fineTune?.toothThickness === 'number' &&
                          Number.isFinite(specs.fineTune.toothThickness) &&
                          specs.fineTune.toothThickness > 0) ||
                        (typeof specs.fineTune?.circularSpaceThickness === 'number' &&
                          Number.isFinite(specs.fineTune.circularSpaceThickness) &&
                          specs.fineTune.circularSpaceThickness > 0);

                      const defaultVal =
                        field.key === 'toothThickness'
                          ? metrics.circularToothThicknessDefault
                          : field.key === 'circularSpaceThickness'
                          ? metrics.circularSpaceThicknessDefault
                          : metrics.fineTuneDefaults[field.key];
                      const overrideVal = specs.fineTune?.[field.key];
                      const isOverridden =
                        field.key === 'toothThickness' || field.key === 'circularSpaceThickness'
                          ? hasThicknessOverride
                          : typeof overrideVal === 'number' &&
                            Number.isFinite(overrideVal) &&
                            (field.allowZero ? overrideVal >= 0 : overrideVal > 0);
                      const displayOverrideVal =
                        field.key === 'toothThickness'
                          ? hasThicknessOverride
                            ? metrics.circularToothThickness
                            : undefined
                          : field.key === 'circularSpaceThickness'
                          ? hasThicknessOverride
                            ? metrics.circularSpaceThickness
                            : undefined
                          : isOverridden
                          ? overrideVal
                          : undefined;
                      const activeVal = getActiveRefValue(field.key);

                      const rawTol = specs.fineTuneTolerances?.[field.key] as
                        | { min?: string; max?: string }
                        | string
                        | undefined;
                      const tolMin = typeof rawTol === 'string' ? rawTol : rawTol?.min;
                      const tolMax = typeof rawTol === 'string' ? undefined : rawTol?.max;
                      const midpoint = calcToleranceMidpoint(activeVal, tolMin, tolMax);

                      const rowFocused = focusedFeatures.includes(field.focusKey);
                      const rowDotColor =
                        field.focusKey in resolvedLineStyles
                          ? resolvedLineStyles[field.focusKey as GearDiameterLineKey].color
                          : field.focusKey === 'profileCrown'
                          ? '#8b5cf6'
                          : field.focusKey === 'leadCrown'
                          ? '#ec4899'
                          : accentColor;

                      const linkedLeftBorder = field.isLinkedGroup
                        ? 'border-l-2 border-l-[#1E3A5F] dark:border-l-sky-400'
                        : '';

                      if (field.isPinRef) {
                        return (
                          <tr
                            key={field.key}
                            className={`excel-nav-row ${linkedLeftBorder} bg-sky-50/55 dark:bg-sky-950/25 border-t-2 border-t-slate-300 dark:border-t-slate-700 ${
                              rowFocused ? 'bg-blue-50/80 dark:bg-blue-950/35' : ''
                            }`}
                          >
                            <td className="h-[32px] px-1.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => toggleFocusFeature(field.focusKey)}
                                title={`Pin dia (dp) — 입력 시 OPD·치두께(s)·Circular Space(e) 초기 연동 (권장 ${metrics.idealPinDia.toFixed(3)} mm)`}
                                className="inline-flex items-center gap-1 text-left group cursor-pointer max-w-full"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: rowDotColor }}
                                />
                                <span
                                  className={`font-semibold leading-none truncate ${
                                    rowFocused
                                      ? 'text-[#1E3A5F] dark:text-sky-300 underline underline-offset-2'
                                      : 'text-slate-800 dark:text-slate-100 group-hover:text-[#1E3A5F] dark:group-hover:text-sky-300'
                                  }`}
                                >
                                  {field.label}
                                </span>
                              </button>
                            </td>
                            <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                              <FineTuneInputCell
                                value={displayOverrideVal}
                                placeholder={metrics.idealPinDia.toFixed(field.decimals)}
                                decimals={field.decimals}
                                flush
                                locked={isLocked}
                                onLockedClick={onLockedClick}
                                excelCell={{ grid: 'detail', row: rowIdx, col: 0 }}
                                onCommit={(nextVal) => updateFineTune('measurePinDia', nextVal)}
                                onGridPaste={(txt) => handleDetailGridPaste(rowIdx, 'val', txt)}
                              />
                            </td>
                            <td
                              colSpan={2}
                              className="h-[32px] px-1 border-r border-slate-200 dark:border-slate-800 text-center whitespace-nowrap overflow-hidden text-[11px] font-mono text-slate-500 dark:text-slate-400"
                              title="Pin 입력 시 아래 OPD · 치두께(s) · Circular Space(e)가 초기 연동되며 이후 상호 변동됩니다"
                            >
                              <span className="font-semibold text-[#1E3A5F] dark:text-sky-300">
                                연동 · 권장 {metrics.idealPinDia.toFixed(2)}
                              </span>
                            </td>
                            <td className="h-[32px] p-0 whitespace-nowrap">
                              <div
                                title={`적용 기준핀 Ø${metrics.measurePinDia.toFixed(3)} mm (${mmToIn(metrics.measurePinDia).toFixed(4)} in)`}
                                className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200"
                              >
                                Ø{metrics.measurePinDia.toFixed(2)}
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const isOverPinRow = field.key === 'overPin';
                      const overPinShortLabel = gear.gearType === '스플라인(IN)' ? 'OBD' : 'OPD';

                      return (
                        <tr
                          key={field.key}
                          className={`excel-nav-row border-t border-slate-200 dark:border-slate-800 ${linkedLeftBorder} ${
                            rowFocused
                              ? 'bg-sky-50/80 dark:bg-sky-950/30'
                              : field.isLinkedGroup
                              ? 'bg-sky-50/25 dark:bg-sky-950/10 hover:bg-sky-50/60 dark:hover:bg-sky-950/25'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="h-[32px] px-1.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => toggleFocusFeature(field.focusKey)}
                              title={
                                isOverPinRow
                                  ? `${overPinShortLabel} (${gear.gearType === '스플라인(IN)' ? '핀간 거리 M_Ri' : '오버핀 M_Re'}) · 기준핀 dp = ${metrics.measurePinDia.toFixed(3)} mm · 치두께(s)·Circular Space(e) 상호 연동`
                                  : `${field.label} (${field.subLabel}) — 클릭 시 부문 보기 다중 선택/해제`
                              }
                              className="inline-flex items-center gap-1 text-left group cursor-pointer max-w-full"
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: rowDotColor }}
                              />
                              <span
                                className={`font-semibold leading-none truncate ${
                                  rowFocused
                                    ? 'text-[#1E3A5F] dark:text-sky-300 underline underline-offset-2'
                                    : 'text-slate-800 dark:text-slate-100 group-hover:text-[#1E3A5F] dark:group-hover:text-sky-300'
                                }`}
                              >
                                {isOverPinRow ? overPinShortLabel : field.label}
                              </span>
                              {isOverPinRow && (
                                <span className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 leading-none shrink-0">
                                  Ø{metrics.measurePinDia.toFixed(2)}
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                            <FineTuneInputCell
                              value={displayOverrideVal}
                              placeholder={defaultVal.toFixed(field.decimals)}
                              decimals={field.decimals}
                              allowZero={field.allowZero}
                              flush
                              locked={isLocked}
                              onLockedClick={onLockedClick}
                              excelCell={{ grid: 'detail', row: rowIdx, col: 0 }}
                              onCommit={(nextVal) => updateFineTune(field.key, nextVal, field.allowZero)}
                              onGridPaste={(txt) => handleDetailGridPaste(rowIdx, 'val', txt)}
                            />
                          </td>
                          <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                            <FineTuneToleranceCell
                              value={tolMin}
                              placeholder="min"
                              flush
                              locked={isLocked}
                              onLockedClick={onLockedClick}
                              excelCell={{ grid: 'detail', row: rowIdx, col: 1 }}
                              onCommit={(nextMin) => updateFineTuneTolerance(field.key, 'min', nextMin)}
                              onGridPaste={(txt) => handleDetailGridPaste(rowIdx, 'min', txt)}
                            />
                          </td>
                          <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                            <FineTuneToleranceCell
                              value={tolMax}
                              placeholder="max"
                              flush
                              locked={isLocked}
                              onLockedClick={onLockedClick}
                              excelCell={{ grid: 'detail', row: rowIdx, col: 2 }}
                              onCommit={(nextMax) => updateFineTuneTolerance(field.key, 'max', nextMax)}
                              onGridPaste={(txt) => handleDetailGridPaste(rowIdx, 'max', txt)}
                            />
                          </td>
                          <td className="h-[32px] p-0 whitespace-nowrap">
                            <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                              {midpoint.toFixed(field.decimals)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Subtle right-edge scroll fade affordance on mobile (390px) */}
              <div
                aria-hidden="true"
                className="sm:hidden pointer-events-none absolute top-0 right-0 bottom-0 w-5 bg-gradient-to-l from-white/95 dark:from-slate-900/95 to-transparent"
              />
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 leading-tight truncate">
            Pin 입력 → OPD·치두께·Space 초기화 · 이후 OPD↔치두께↔Space 상호 연동 · ↑↓ Enter 이동
          </p>
        </div>

        {/* Col 3: 전위량 상세 (치수, inch 계산 + 상대 기어 참조) */}
        <div
          data-export-panel="gear-shift"
          className="p-3.5 flex flex-col justify-between space-y-2.5 min-w-0 border-b xl:border-b-0 xl:border-r border-slate-200/80 dark:border-slate-800"
        >
          <div className="space-y-2.5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                  전위량 상세
                </h3>
                <span className="text-xs font-mono text-slate-400">mm / inch</span>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full table-fixed text-[12.5px] border-collapse">
                  <colgroup>
                    <col className="w-[43%]" />
                    <col className="w-[28.5%]" />
                    <col className="w-[28.5%]" />
                  </colgroup>
                  <thead>
                    <tr className="agear-sheet-thead text-[12px] font-semibold">
                      <th className="py-2 px-1.5 text-center border-r border-white/15">항목</th>
                      <th className="py-2 px-1 text-center border-r border-white/15">치수 (mm)</th>
                      <th className="py-2 px-1 text-center">(inch)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="h-[32px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">치고</span>
                        <span className="ml-1 text-[11px] text-slate-400">h</span>
                      </td>
                      <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                        <FineTuneInputCell
                          value={
                            typeof specs.fineTune?.gearDepth === 'number' &&
                            Number.isFinite(specs.fineTune.gearDepth) &&
                            specs.fineTune.gearDepth > 0
                              ? specs.fineTune.gearDepth
                              : undefined
                          }
                          placeholder={metrics.fineTuneDefaults.gearDepth.toFixed(3)}
                          flush
                          locked={isLocked}
                          onLockedClick={onLockedClick}
                          excelCell={{ grid: 'shift', row: 0, col: 0 }}
                          onCommit={(v) => updateFineTune('gearDepth', v)}
                        />
                      </td>
                      <td className="h-[32px] p-0 whitespace-nowrap">
                        <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                          {mmToIn(metrics.gearDepth).toFixed(4)}
                        </div>
                      </td>
                    </tr>

                    <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="h-[32px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">Addendum</span>
                        <span className="ml-1 text-[11px] text-slate-400">ha</span>
                      </td>
                      <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                        <FineTuneInputCell
                          value={
                            typeof specs.fineTune?.addendum === 'number' &&
                            Number.isFinite(specs.fineTune.addendum) &&
                            specs.fineTune.addendum > 0
                              ? specs.fineTune.addendum
                              : undefined
                          }
                          placeholder={metrics.fineTuneDefaults.addendum.toFixed(3)}
                          flush
                          locked={isLocked}
                          onLockedClick={onLockedClick}
                          excelCell={{ grid: 'shift', row: 1, col: 0 }}
                          onCommit={(v) => updateFineTune('addendum', v)}
                        />
                      </td>
                      <td className="h-[32px] p-0 whitespace-nowrap">
                        <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                          {mmToIn(metrics.addendum).toFixed(4)}
                        </div>
                      </td>
                    </tr>

                    <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="h-[32px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">Dedendum</span>
                        <span className="ml-1 text-[11px] text-slate-400">hf</span>
                      </td>
                      <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                        <FineTuneInputCell
                          value={
                            typeof specs.fineTune?.dedendum === 'number' &&
                            Number.isFinite(specs.fineTune.dedendum) &&
                            specs.fineTune.dedendum > 0
                              ? specs.fineTune.dedendum
                              : undefined
                          }
                          placeholder={metrics.fineTuneDefaults.dedendum.toFixed(3)}
                          flush
                          locked={isLocked}
                          onLockedClick={onLockedClick}
                          excelCell={{ grid: 'shift', row: 2, col: 0 }}
                          onCommit={(v) => updateFineTune('dedendum', v)}
                        />
                      </td>
                      <td className="h-[32px] p-0 whitespace-nowrap">
                        <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                          {mmToIn(metrics.dedendum).toFixed(4)}
                        </div>
                      </td>
                    </tr>

                    <tr
                      className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      title="Circular Tooth Thickness (s) — OPD(M) · Circular Space(e) 상호 연동"
                    >
                      <td className="h-[32px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">치두께</span>
                        <span className="ml-1 text-[11px] text-slate-400">s</span>
                      </td>
                      <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                        <FineTuneInputCell
                          value={
                            (typeof specs.fineTune?.toothThickness === 'number' &&
                              Number.isFinite(specs.fineTune.toothThickness) &&
                              specs.fineTune.toothThickness > 0) ||
                            (typeof specs.fineTune?.circularSpaceThickness === 'number' &&
                              Number.isFinite(specs.fineTune.circularSpaceThickness) &&
                              specs.fineTune.circularSpaceThickness > 0)
                              ? metrics.circularToothThickness
                              : undefined
                          }
                          placeholder={metrics.circularToothThicknessDefault.toFixed(3)}
                          flush
                          locked={isLocked}
                          onLockedClick={onLockedClick}
                          excelCell={{ grid: 'shift', row: 3, col: 0 }}
                          onCommit={(v) => updateFineTune('toothThickness', v)}
                        />
                      </td>
                      <td className="h-[32px] p-0 whitespace-nowrap">
                        <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                          {mmToIn(metrics.circularToothThickness).toFixed(5)}
                        </div>
                      </td>
                    </tr>

                    <tr
                      className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      title="Circular Space Thickness (e = p − s) — 이홈폭 · OPD(M) · 치두께(s) 상호 연동"
                    >
                      <td className="h-[32px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Circular Space
                        </span>
                        <span className="ml-1 text-[11px] text-slate-400">e</span>
                      </td>
                      <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                        <FineTuneInputCell
                          value={
                            (typeof specs.fineTune?.toothThickness === 'number' &&
                              Number.isFinite(specs.fineTune.toothThickness) &&
                              specs.fineTune.toothThickness > 0) ||
                            (typeof specs.fineTune?.circularSpaceThickness === 'number' &&
                              Number.isFinite(specs.fineTune.circularSpaceThickness) &&
                              specs.fineTune.circularSpaceThickness > 0)
                              ? metrics.circularSpaceThickness
                              : undefined
                          }
                          placeholder={metrics.circularSpaceThicknessDefault.toFixed(3)}
                          flush
                          locked={isLocked}
                          onLockedClick={onLockedClick}
                          excelCell={{ grid: 'shift', row: 4, col: 0 }}
                          onCommit={(v) => updateFineTune('circularSpaceThickness', v)}
                        />
                      </td>
                      <td className="h-[32px] p-0 whitespace-nowrap">
                        <div className="w-full h-full flex items-center justify-end px-1.5 text-[12px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                          {mmToIn(metrics.circularSpaceThickness).toFixed(5)}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 상대 기어 참조 */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[12.5px] font-bold text-slate-700 dark:text-slate-200">
                  상대 기어 참조
                </span>
                <span className="text-[11px] font-mono text-slate-400">자동 계산</span>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-200 dark:divide-slate-800 text-[12px]">
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[32px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    상대 잇수 (z₂)
                  </span>
                  <div className="min-h-[32px] p-0">
                    <BasicNumInput
                      value={mateTeethSafe}
                      step={1}
                      min={6}
                      max={1000}
                      integer
                      flush
                      locked={isLocked}
                      onLockedClick={onLockedClick}
                      excelCell={{ grid: 'shift', row: 5, col: 0 }}
                      onChange={(v) => updateSpec('mateTeeth', Math.max(6, Math.round(v)))}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    중심거리 (a)
                  </span>
                  <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {matingCenterDistance.toFixed(3)} mm
                  </span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    기어비 (i = z₂/z₁)
                  </span>
                  <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {gearRatio.toFixed(3)}
                  </span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    원주피치 (p)
                  </span>
                  <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {metrics.circularPitch.toFixed(3)} mm
                  </span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    정면모듈 (mt)
                  </span>
                  <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {metrics.transverseModule.toFixed(4)} mm
                  </span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] items-stretch">
                  <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                    정면압력각 (αt)
                  </span>
                  <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {metrics.transversePressureAngle.toFixed(3)}°
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight truncate">
            치두께(s)·Circular Space(e) 변경 시 OPD(M)·걸치기(Wk) 자동 연동
          </p>
        </div>

        {/* Col 4: 두께 측정 (상단) + 공정검토(두께 검토) (하단, 3항목 상호 연계) */}
        <div data-export-panel="gear-review" className="flex flex-col min-w-0">
          {/* Section 4-1: 두께 측정 */}
          <div className="p-3.5 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                두께 측정
              </h3>
              <span className="text-[11px] font-mono text-slate-400">측정 기준</span>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-200 dark:divide-slate-800 text-[12px]">
              <div className="grid grid-cols-[minmax(0,1fr)_76px_76px] items-stretch">
                <div
                  className="flex items-center px-2 min-h-[32px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 min-w-0 truncate"
                  title={`치형 세부 Pin dia (dp) 입력과 실시간 동기화 · 권장 ${metrics.idealPinDia.toFixed(3)} mm`}
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">기준핀 (dp)</span>
                </div>
                <div className="min-h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                  <FineTuneInputCell
                    value={
                      typeof specs.fineTune?.measurePinDia === 'number' &&
                      Number.isFinite(specs.fineTune.measurePinDia) &&
                      specs.fineTune.measurePinDia > 0
                        ? specs.fineTune.measurePinDia
                        : undefined
                    }
                    placeholder={metrics.idealPinDia.toFixed(3)}
                    flush
                    locked={isLocked}
                    onLockedClick={onLockedClick}
                    excelCell={{ grid: 'review', row: 0, col: 0 }}
                    onCommit={(v) => updateFineTune('measurePinDia', v)}
                  />
                </div>
                <div className="flex items-center justify-end px-1.5 min-h-[32px] text-[11.5px] font-mono-num text-slate-600 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/40 whitespace-nowrap">
                  {mmToIn(metrics.measurePinDia).toFixed(4)} in
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_140px] items-stretch">
                <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 truncate">
                  걸치기 잇수 (Span k)
                </span>
                <span className="flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {metrics.spanTeethK} teeth
                </span>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_140px] items-stretch">
                <span className="flex items-center px-2 min-h-[30px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 truncate">
                  언더컷 한계 (z_min)
                </span>
                <span
                  className={`flex items-center justify-end px-2 min-h-[30px] font-mono-num font-semibold whitespace-nowrap ${
                    metrics.hasUndercutRisk
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {metrics.undercutMinTeeth.toFixed(1)}{' '}
                  {metrics.hasUndercutRisk ? '(주의)' : '(양호)'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 4-2: 공정검토(두께 검토) (두께 3항목 독립 연계 + 치저경/치고 독립 연계 + 3D 시뮬레이션) */}
          <div className="p-3.5 pt-3 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">
                    공정검토(두께 검토)
                  </h3>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                    두께4·저경2
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setProcessSimActive((v) => !v)}
                    style={
                      processSimActive
                        ? {
                            backgroundColor: resolvedLineStyles.simulation.color,
                            borderColor: resolvedLineStyles.simulation.color,
                            color: '#ffffff',
                          }
                        : {
                            borderColor: resolvedLineStyles.simulation.color,
                            color: resolvedLineStyles.simulation.color,
                          }
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-semibold rounded border transition-colors cursor-pointer ${
                      processSimActive
                        ? 'shadow-xs hover:opacity-90'
                        : 'bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                    title="검토 형상과 기존 형상을 2D/3D 기어에 동시 중첩 표시 (치수선 스타일에서 기존·검토 색상 모두 조정 가능)"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>시뮬레이션</span>
                  </button>
                  {hasReviewDiff && (
                    <button
                      type="button"
                      onClick={handleResetProcessReview}
                      className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[11.5px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                      title="공정검토(두께 검토) 초기화"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full min-w-[300px] table-fixed text-[12px] border-collapse">
                  <colgroup>
                    <col className="w-[24%]" />
                    <col className="w-[28%]" />
                    <col className="w-[24%]" />
                    <col className="w-[24%]" />
                  </colgroup>
                  <thead>
                    <tr className="agear-sheet-thead text-[11.5px] font-semibold">
                      <th className="py-2 px-1 text-center border-r border-white/15">항목</th>
                      <th className="py-2 px-1 text-center border-r border-white/15">검토</th>
                      <th className="py-2 px-1 text-center border-r border-white/15">기존</th>
                      <th className="py-2 px-1 text-center">차이</th>
                    </tr>
                  </thead>
                  <tbody>
                    {processReviewRows.map((row, idx) => {
                      const diff = row.reviewVal - row.baseVal;
                      const isChanged = Math.abs(diff) > 1e-6;
                      const isDriver = activeReviewField === row.key && hasReviewDiff;
                      const isGroupBoundary =
                        idx > 0 && processReviewRows[idx - 1].group !== row.group;
                      const formattedDiff =
                        Math.abs(diff) < 1e-6
                          ? (0).toFixed(row.decimals)
                          : `${diff > 0 ? '+' : ''}${diff.toFixed(row.decimals)}`;

                      return (
                        <tr
                          key={row.key}
                          className={`excel-nav-row ${
                            isGroupBoundary
                              ? 'border-t-2 border-t-slate-300 dark:border-t-slate-700'
                              : 'border-t border-slate-200 dark:border-slate-800'
                          } ${
                            isDriver
                              ? 'bg-sky-50/70 dark:bg-sky-950/25'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td
                            className="h-[32px] px-1.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                            title={`${row.label} (${row.subLabel})`}
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate block">
                              {row.label}
                            </span>
                          </td>
                          <td className="h-[32px] p-0 border-r border-slate-200 dark:border-slate-800">
                            <ProcessReviewInputCell
                              value={row.reviewVal}
                              decimals={row.decimals}
                              isModified={isChanged}
                              isDriver={isDriver}
                              flush
                              locked={isLocked}
                              onLockedClick={onLockedClick}
                              excelCell={{ grid: 'review', row: idx + 1, col: 0 }}
                              onLiveChange={(nextVal) => handleProcessReviewChange(row.key, nextVal)}
                              onReset={() => handleProcessReviewChange(row.key, row.baseVal)}
                            />
                          </td>
                          <td className="h-[32px] px-1.5 border-r border-slate-200 dark:border-slate-800 text-right font-mono-num text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.baseVal.toFixed(row.decimals)}
                          </td>
                          <td
                            className={`h-[32px] px-1.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                              !isChanged
                                ? 'text-slate-400 dark:text-slate-500'
                                : diff > 0
                                ? 'text-[#1E3A5F] dark:text-sky-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formattedDiff}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 leading-tight truncate">
              두께(4: OPD·s·e·Wk) · 치저경/치고(2) 독립연동 · ↑↓ 키로 빠른 행 이동
            </p>
          </div>
        </div>
      </div>
      </div>
      )
      )}

      {/* Bottom Half: 4-Panel Viewport (shown in 'viewport' and 'all' — keeps first screen uncluttered) */}
      {designViewMode !== 'input' && (
        <div
          data-export-block="gear-viewport-board"
          data-export-panel="gear-viewport"
          data-export-panel-wide="true"
        >
          <GearCanvas2D
            gearName={gear.gearName}
            gearType={gear.gearType}
            specs={specs}
            accentColor={accentColor}
            diameterLineStyles={resolvedLineStyles}
            focusedFeatures={focusedFeatures}
            onChangeFocusedFeatures={setFocusedFeatures}
            comparisonSpecs={reviewComparisonSpecs}
            onOpenLineSettings={onOpenLineSettings}
          />
        </div>
      )}

      {/* Excel / Spreadsheet / Text Bulk Import Modal */}
      <GearSpecImportModal
        isOpen={importModalOpen}
        gearName={gear.gearName}
        gearType={gear.gearType}
        specs={specs}
        onClose={() => setImportModalOpen(false)}
        onApply={handleApplyImport}
      />

      {/* Image Paste OCR Gear Spec Scan Modal */}
      <GearSpecScanModal
        isOpen={scanModalOpen}
        gearName={gear.gearName}
        gearType={gear.gearType}
        onClose={() => setScanModalOpen(false)}
        onApply={handleApplyImport}
      />

      {/* Interactive Gear Design Input Reference Guide Modal */}
      <GearInputReferenceModal
        isOpen={inputRefModalOpen}
        initialGearType={gear.gearType}
        onClose={onCloseInputRefModal}
      />

      {/* Interactive Gear Overlay Comparison Modal */}
      <GearCompareModal
        isOpen={compareModalOpen}
        baseGear={gear}
        allGears={allGears}
        onClose={() => setCompareModalOpen(false)}
      />
    </div>
  );
};

const BasicSpecCell: React.FC<{
  label: string;
  subLabel?: string;
  title?: string;
  dotColor?: string;
  isFocused?: boolean;
  onClickLabel?: () => void;
  children: React.ReactNode;
}> = ({ label, subLabel, title, dotColor, isFocused, onClickLabel, children }) => (
  <div
    className={`grid grid-cols-[minmax(0,1fr)_88px] items-stretch min-h-[34px] min-w-0 transition-colors ${
      isFocused
        ? 'bg-blue-50/90 dark:bg-blue-950/35'
        : 'bg-white dark:bg-slate-900'
    }`}
  >
    <div
      className={`min-w-0 flex items-center px-2 py-1 border-r border-slate-200 dark:border-slate-800 ${
        isFocused ? 'bg-blue-50/90 dark:bg-blue-950/35' : 'bg-slate-50/75 dark:bg-slate-900/70'
      }`}
    >
      {onClickLabel ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={onClickLabel}
          title={title || `${label}${subLabel ? ` (${subLabel})` : ''} — 클릭 시 하단 뷰포트 단독 표시`}
          className="inline-flex items-center gap-1.5 text-left group cursor-pointer min-w-0"
        >
          {dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
            />
          )}
          <span
            className={`text-[12.5px] font-semibold leading-snug break-keep line-clamp-2 ${
              isFocused
                ? 'text-blue-700 dark:text-blue-300 underline decoration-blue-400 underline-offset-2'
                : 'text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400'
            }`}
          >
            {label}
          </span>
        </button>
      ) : (
        <span
          title={title || label}
          className="text-[12.5px] font-semibold leading-snug break-keep line-clamp-2 text-slate-700 dark:text-slate-200"
        >
          {label}
        </span>
      )}
    </div>
    <div className="min-w-0 flex items-stretch">{children}</div>
  </div>
);

const BasicNumInput: React.FC<{
  value: number;
  step?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  decimals?: number;
  widthClass?: string;
  compact?: boolean;
  flush?: boolean;
  locked?: boolean;
  onLockedClick?: () => void;
  excelCell?: ExcelCellCoord;
  onChange: (val: number) => void;
}> = ({
  value,
  step = 0.1,
  min,
  max,
  integer = false,
  decimals = 3,
  widthClass = 'w-24',
  compact = false,
  flush = false,
  locked = false,
  onLockedClick,
  excelCell,
  onChange,
}) => (
  <CalcNumberInput
    value={Number.isFinite(value) ? value : 0}
    step={step}
    min={min}
    max={max}
    integer={integer}
    decimals={decimals}
    locked={locked}
    onLockedClick={onLockedClick}
    excelCell={excelCell}
    onCommit={(v) => {
      if (typeof v === 'number' && Number.isFinite(v)) onChange(v);
    }}
    onLiveChange={(v) => {
      if (Number.isFinite(v)) onChange(v);
    }}
    className={
      flush
        ? 'w-full h-full min-h-[32px] text-right px-2 py-1 text-[12.5px] leading-none font-mono-num rounded-none border-0 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/80 dark:focus:ring-sky-400/80 focus:bg-blue-50/35 dark:focus:bg-sky-950/35'
        : `${widthClass} text-right ${
            compact ? 'h-8 px-2 py-1 text-[12.5px] leading-none' : 'h-8 px-2 py-1 text-[13px]'
          } font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none`
    }
  />
);

const FineTuneInputCell: React.FC<{
  value?: number;
  placeholder: string;
  decimals?: number;
  allowZero?: boolean;
  min?: number;
  max?: number;
  widthClass?: string;
  compact?: boolean;
  fullWidth?: boolean;
  flush?: boolean;
  locked?: boolean;
  onLockedClick?: () => void;
  excelCell?: ExcelCellCoord;
  onCommit: (val: number | undefined) => void;
  onGridPaste?: (clipboardText: string) => boolean;
}> = ({
  value,
  placeholder,
  decimals = 3,
  allowZero = false,
  min,
  max = 100000,
  widthClass = 'w-[66px]',
  compact = false,
  fullWidth = false,
  flush = false,
  locked = false,
  onLockedClick,
  excelCell,
  onCommit,
  onGridPaste,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const cancelledRef = React.useRef(false);
  const dirtyRef = React.useRef(false);
  const warningTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const triggerWarning = (message: string) => {
    setWarningMsg(message);
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setWarningMsg(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const clearWarning = () => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (warningMsg !== null) setWarningMsg(null);
  };

  const formattedVal =
    value !== undefined && Number.isFinite(value) ? formatFixedDecimals(value, decimals) : '';

  const displayValue = focused && !locked ? draft : formattedVal;

  const showPreview = !locked && focused && hasMathExpression(draft);
  const previewVal = showPreview ? evaluateMathExpression(draft) : null;

  const commitDraft = () => {
    if (locked || !dirtyRef.current) return;
    dirtyRef.current = false;

    const trimmed = draft.trim();
    if (trimmed === '') {
      clearWarning();
      if (value !== undefined) {
        onCommit(undefined);
      }
      return;
    }
    const parsed = evaluateMathExpression(trimmed);
    if (parsed === null || !Number.isFinite(parsed)) {
      setDraft(formattedVal);
      triggerWarning('수식을 계산할 수 없습니다.');
      return;
    }
    const rounded = roundToDecimals(parsed, decimals);
    if (min !== undefined && rounded < min) {
      setDraft(formattedVal);
      triggerWarning(`${min} 이상 입력해 주세요.`);
      return;
    }
    if (allowZero ? rounded < 0 : rounded <= 0) {
      setDraft(formattedVal);
      triggerWarning(allowZero ? '0 이상 입력해 주세요.' : '0보다 큰 값을 입력해 주세요.');
      return;
    }
    if (rounded > max) {
      setDraft(formattedVal);
      triggerWarning(`${max} 이하로 입력해 주세요.`);
      return;
    }
    clearWarning();
    if (value === undefined || Math.abs(rounded - value) > 1e-6) {
      onCommit(rounded);
    }
  };

  return (
    <div
      className={`group/cell relative ${
        flush ? 'flex w-full h-full items-stretch' : fullWidth ? 'flex w-full items-center' : 'inline-flex items-center'
      }`}
    >
      <input
        type="text"
        inputMode="decimal"
        readOnly={locked}
        aria-readonly={locked || undefined}
        aria-invalid={warningMsg ? true : undefined}
        {...excelCellAttrs(excelCell)}
        value={displayValue}
        placeholder={placeholder}
        title={
          locked
            ? '편집 잠금을 해제하면 수정할 수 있습니다.'
            : warningMsg || '숫자(소수점 3자리) 또는 수식 직접 입력 가능 · ↑↓←→/Tab/Enter로 셀 이동'
        }
        onClick={() => {
          if (locked) onLockedClick?.();
        }}
        onFocus={(e) => {
          if (locked) return;
          cancelledRef.current = false;
          dirtyRef.current = false;
          setDraft(formattedVal);
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          if (locked) {
            onLockedClick?.();
            return;
          }
          const nextText = e.target.value;
          if (
            nextText.length === draft.length + 1 &&
            exceedsPlainDecimalLimit(nextText, decimals)
          ) {
            return;
          }
          dirtyRef.current = true;
          setDraft(nextText);
          clearWarning();
        }}
        onPaste={(e) => {
          if (locked) {
            e.preventDefault();
            onLockedClick?.();
            return;
          }
          if (!onGridPaste) return;
          const text = e.clipboardData.getData('text');
          if (onGridPaste(text)) {
            e.preventDefault();
            dirtyRef.current = false;
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (locked || cancelledRef.current) {
            cancelledRef.current = false;
            dirtyRef.current = false;
            return;
          }
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (locked) {
            if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
              e.preventDefault();
              onLockedClick?.();
            }
            return;
          }
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            cancelledRef.current = true;
            dirtyRef.current = false;
            clearWarning();
            setDraft(formattedVal);
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        className={
          flush
            ? `w-full h-full min-h-[32px] text-right pr-2 ${
                value !== undefined ? 'pl-4' : 'pl-2'
              } py-1 text-[12.5px] leading-none font-mono-num rounded-none border-0 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/80 dark:focus:ring-sky-400/80 focus:z-10 ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : value !== undefined
                  ? 'bg-sky-50/85 dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-blue-50/35 dark:focus:bg-sky-950/30'
              }`
            : `${widthClass} text-right ${
                compact ? 'h-8 py-1 text-[12.5px] leading-none' : 'h-8 py-1 text-[13px]'
              } pr-2 ${
                value !== undefined ? 'pl-4' : 'pl-2'
              } font-mono-num rounded border focus:outline-none ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : value !== undefined
                  ? 'bg-sky-50/75 dark:bg-sky-950/35 border-[#1E3A5F]/40 dark:border-sky-600 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400'
              }`
        }
      />
      {showPreview && previewVal !== null && (
        <span className="pointer-events-none absolute -top-5 right-0 z-30 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-sky-600 text-white text-[11px] font-mono-num font-semibold shadow-md whitespace-nowrap">
          = {formatFixedDecimals(previewVal, decimals)}
        </span>
      )}
      {warningMsg && (
        <span
          role="alert"
          className="pointer-events-none absolute -top-7 right-0 z-40 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap"
        >
          {warningMsg}
        </span>
      )}
      {value !== undefined && !locked && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommit(undefined)}
          className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 p-0.5 rounded text-slate-400/80 hover:text-rose-600 hover:bg-rose-50/80 dark:hover:bg-rose-950/50 opacity-70 group-hover/cell:opacity-100 focus:opacity-100 cursor-pointer transition-opacity"
          title="입력값 삭제 (자동)"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

const FineTuneToleranceCell: React.FC<{
  value?: string;
  placeholder: string;
  widthClass?: string;
  compact?: boolean;
  flush?: boolean;
  locked?: boolean;
  onLockedClick?: () => void;
  excelCell?: ExcelCellCoord;
  onCommit: (val: string | undefined) => void;
  onGridPaste?: (clipboardText: string) => boolean;
}> = ({
  value,
  placeholder,
  widthClass = 'w-[58px]',
  compact = false,
  flush = false,
  locked = false,
  onLockedClick,
  excelCell,
  onCommit,
  onGridPaste,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const cancelledRef = React.useRef(false);
  const warningTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const triggerWarning = (message: string) => {
    setWarningMsg(message);
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setWarningMsg(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const clearWarning = () => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (warningMsg !== null) setWarningMsg(null);
  };

  const displayValue = focused && !locked ? draft : value || '';
  const showPreview = !locked && focused && hasMathExpression(draft);
  const previewStr = showPreview ? evaluateToleranceExpression(draft) : '';

  const commitDraft = () => {
    if (locked) return;
    const trimmed = draft.trim();
    if (trimmed === '') {
      clearWarning();
      if (value) {
        onCommit(undefined);
      }
      return;
    }
    const parsed = evaluateMathExpression(trimmed);
    if (parsed === null || !Number.isFinite(parsed)) {
      setDraft(value || '');
      triggerWarning('숫자 또는 수식을 입력해 주세요.');
      return;
    }
    if (Math.abs(parsed) > 100000) {
      setDraft(value || '');
      triggerWarning('±100000 범위로 입력해 주세요.');
      return;
    }
    clearWarning();
    const evaluated = evaluateToleranceExpression(trimmed);
    if (evaluated !== value) {
      onCommit(evaluated);
    }
  };

  return (
    <div
      className={`group/cell relative ${
        flush ? 'flex w-full h-full items-stretch' : 'inline-flex items-center'
      }`}
    >
      <input
        type="text"
        inputMode="decimal"
        maxLength={32}
        readOnly={locked}
        aria-readonly={locked || undefined}
        aria-invalid={warningMsg ? true : undefined}
        {...excelCellAttrs(excelCell)}
        value={displayValue}
        placeholder={placeholder}
        title={
          locked
            ? '편집 잠금을 해제하면 수정할 수 있습니다.'
            : warningMsg || '공차 또는 수식 입력 (예: -0.02/2, +0.015*2) · ↑↓←→/Tab/Enter로 셀 이동'
        }
        onClick={() => {
          if (locked) onLockedClick?.();
        }}
        onFocus={(e) => {
          if (locked) return;
          cancelledRef.current = false;
          setDraft(value || '');
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          if (locked) {
            onLockedClick?.();
            return;
          }
          setDraft(e.target.value);
          clearWarning();
        }}
        onPaste={(e) => {
          if (locked) {
            e.preventDefault();
            onLockedClick?.();
            return;
          }
          if (!onGridPaste) return;
          const text = e.clipboardData.getData('text');
          if (onGridPaste(text)) {
            e.preventDefault();
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (locked || cancelledRef.current) {
            cancelledRef.current = false;
            return;
          }
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (locked) {
            if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
              e.preventDefault();
              onLockedClick?.();
            }
            return;
          }
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            cancelledRef.current = true;
            clearWarning();
            setDraft(value || '');
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        className={
          flush
            ? `w-full h-full min-h-[32px] text-right pr-1.5 ${
                value ? 'pl-3.5' : 'pl-1.5'
              } py-1 text-[12px] leading-none font-mono rounded-none border-0 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/80 dark:focus:ring-sky-400/80 focus:z-10 ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : value
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/80 focus:bg-blue-50/35 dark:focus:bg-sky-950/30'
              }`
            : `${widthClass} text-right ${
                compact ? 'h-8 py-1 text-[12px] leading-none' : 'h-8 py-1 text-[12.5px]'
              } pr-1.5 ${
                value ? 'pl-3.5' : 'pl-1.5'
              } font-mono rounded border focus:outline-none ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : value
                  ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400'
              }`
        }
      />
      {showPreview && previewStr && previewStr !== draft.trim() && (
        <span className="pointer-events-none absolute -top-5 right-0 z-30 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-emerald-600 text-white text-[11px] font-mono-num font-semibold shadow-md whitespace-nowrap">
          = {previewStr}
        </span>
      )}
      {warningMsg && (
        <span
          role="alert"
          className="pointer-events-none absolute -top-7 right-0 z-40 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap"
        >
          {warningMsg}
        </span>
      )}
      {value && !locked && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommit(undefined)}
          className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 p-0.5 rounded text-slate-400/80 hover:text-rose-600 hover:bg-rose-50/80 dark:hover:bg-rose-950/50 opacity-70 group-hover/cell:opacity-100 focus:opacity-100 cursor-pointer transition-opacity"
          title="공차 삭제"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

const ProcessReviewInputCell: React.FC<{
  value: number;
  decimals: number;
  isModified: boolean;
  isDriver: boolean;
  min?: number;
  max?: number;
  flush?: boolean;
  locked?: boolean;
  onLockedClick?: () => void;
  excelCell?: ExcelCellCoord;
  onLiveChange: (val: number) => void;
  onReset: () => void;
}> = ({
  value,
  decimals,
  isModified,
  isDriver,
  min,
  max = 100000,
  flush = false,
  locked = false,
  onLockedClick,
  excelCell,
  onLiveChange,
  onReset,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const prevValueRef = React.useRef(value);
  const cancelledRef = React.useRef(false);
  const dirtyRef = React.useRef(false);
  const warningTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const triggerWarning = (message: string) => {
    setWarningMsg(message);
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setWarningMsg(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const clearWarning = () => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (warningMsg !== null) setWarningMsg(null);
  };

  const displayValue = focused && !locked ? draft : value.toFixed(decimals);
  const showPreview = !locked && focused && hasMathExpression(draft);
  const previewVal = showPreview ? evaluateMathExpression(draft) : null;

  return (
    <span className={`relative ${flush ? 'flex w-full h-full items-stretch' : 'inline-flex items-center justify-end'}`}>
      <input
        type="text"
        inputMode="decimal"
        readOnly={locked}
        aria-readonly={locked || undefined}
        aria-invalid={warningMsg ? true : undefined}
        {...excelCellAttrs(excelCell)}
        value={displayValue}
        title={
          locked
            ? '편집 잠금을 해제하면 수정할 수 있습니다.'
            : warningMsg || '숫자 또는 수식 직접 입력 (예: 53.03-0.02) · ↑↓/Tab/Enter로 셀 이동'
        }
        onClick={() => {
          if (locked) onLockedClick?.();
        }}
        onFocus={(e) => {
          if (locked) return;
          cancelledRef.current = false;
          dirtyRef.current = false;
          prevValueRef.current = value;
          setDraft(value.toFixed(decimals));
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          if (locked) {
            onLockedClick?.();
            return;
          }
          const nextText = e.target.value;
          if (
            nextText.length === draft.length + 1 &&
            exceedsPlainDecimalLimit(nextText, decimals)
          ) {
            return;
          }
          dirtyRef.current = true;
          setDraft(nextText);
          clearWarning();
          const trimmed = nextText.trim();
          if (!trimmed) return;
          const parsed = evaluateMathExpression(trimmed);
          if (parsed !== null && Number.isFinite(parsed) && parsed > 0) {
            const rounded = roundToDecimals(parsed, decimals);
            const withinMin = min === undefined || rounded >= min;
            if (withinMin && rounded <= max) {
              onLiveChange(rounded);
            }
          }
        }}
        onPaste={(e) => {
          if (locked) {
            e.preventDefault();
            onLockedClick?.();
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (locked || cancelledRef.current) {
            cancelledRef.current = false;
            dirtyRef.current = false;
            return;
          }
          if (!dirtyRef.current) return;
          dirtyRef.current = false;

          const revertToPrev = () => {
            setDraft(prevValueRef.current.toFixed(decimals));
            if (Math.abs(value - prevValueRef.current) > 1e-6) {
              onLiveChange(prevValueRef.current);
            }
          };

          const trimmed = draft.trim();
          if (!trimmed) {
            clearWarning();
            onReset();
            return;
          }
          const parsed = evaluateMathExpression(trimmed);
          if (parsed === null || !Number.isFinite(parsed)) {
            revertToPrev();
            triggerWarning('수식을 계산할 수 없습니다.');
            return;
          }
          const rounded = roundToDecimals(parsed, decimals);
          if (min !== undefined && rounded < min) {
            revertToPrev();
            triggerWarning(`${min} 이상 입력해 주세요.`);
            return;
          }
          if (rounded <= 0) {
            revertToPrev();
            triggerWarning('0보다 큰 값을 입력해 주세요.');
            return;
          }
          if (rounded > max) {
            revertToPrev();
            triggerWarning(`${max} 이하로 입력해 주세요.`);
            return;
          }
          clearWarning();
          onLiveChange(rounded);
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (locked) {
            if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
              e.preventDefault();
              onLockedClick?.();
            }
            return;
          }
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            cancelledRef.current = true;
            dirtyRef.current = false;
            clearWarning();
            setDraft(prevValueRef.current.toFixed(decimals));
            if (Math.abs(value - prevValueRef.current) > 1e-6) {
              onLiveChange(prevValueRef.current);
            }
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        className={
          flush
            ? `w-full h-full min-h-[32px] text-right px-2 py-1 text-[12.5px] leading-none font-mono-num rounded-none border-0 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/80 dark:focus:ring-sky-400/80 focus:z-10 ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : isDriver
                  ? 'bg-sky-50 dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 font-bold'
                  : isModified
                  ? 'bg-amber-50/90 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                  : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:bg-blue-50/35 dark:focus:bg-sky-950/30'
              }`
            : `w-[76px] h-8 text-right px-2 py-1 text-[12px] leading-none font-mono-num rounded border focus:outline-none ${
                locked ? 'cursor-pointer ' : ''
              }${
                warningMsg
                  ? 'ring-2 ring-inset ring-rose-500 border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100'
                  : isDriver
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-[#1E3A5F]/50 dark:border-sky-600 text-[#1E3A5F] dark:text-sky-200 font-bold'
                  : isModified
                  ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold'
                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
              }`
        }
      />
      {showPreview && previewVal !== null && previewVal > 0 && (
        <span className="pointer-events-none absolute -top-5 right-0 z-30 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-sky-600 text-white text-[11px] font-mono-num font-semibold shadow-md whitespace-nowrap">
          = {cleanFloat(previewVal).toFixed(decimals)}
        </span>
      )}
      {warningMsg && (
        <span
          role="alert"
          className="pointer-events-none absolute -top-7 right-0 z-40 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap"
        >
          {warningMsg}
        </span>
      )}
    </span>
  );
};

const NumField: React.FC<{
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  decimals?: number;
  locked?: boolean;
  onLockedClick?: () => void;
  excelCell?: ExcelCellCoord;
  onChange: (val: number) => void;
}> = ({
  label,
  value,
  step = 0.1,
  min,
  max,
  integer = false,
  decimals = 3,
  locked = false,
  onLockedClick,
  excelCell,
  onChange,
}) => (
  <div>
    <label className="block text-[12px] font-medium text-slate-600 dark:text-slate-400 mb-1 truncate">
      {label}
    </label>
    <CalcNumberInput
      value={Number.isFinite(value) ? value : 0}
      step={step}
      min={min}
      max={max}
      integer={integer}
      decimals={decimals}
      locked={locked}
      onLockedClick={onLockedClick}
      excelCell={excelCell}
      onCommit={(v) => {
        if (typeof v === 'number' && Number.isFinite(v)) onChange(v);
      }}
      onLiveChange={(v) => {
        if (Number.isFinite(v)) onChange(v);
      }}
      className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none"
    />
  </div>
);

const MachiningCompensationPanel: React.FC<{
  gear: GearPart;
  onUpdateGear: (patch: Partial<GearPart>) => void;
}> = ({ gear, onUpdateGear }) => {
  const metrics = useMemo(() => calculateGearMetrics(gear.gearType, gear.specs), [gear.gearType, gear.specs]);

  const [mode, setMode] = useState<'pin_to_thickness' | 'thickness_to_mop' | 'mop_to_pin'>('pin_to_thickness');
  const [unitMode, setUnitMode] = useState<'mm' | 'in'>('mm');

  // Store internal calculator values in mm
  const [pinDiaMm, setPinDiaMm] = useState<number>(Number(metrics.measurePinDia.toFixed(3)));
  const [mopMm, setMopMm] = useState<number>(Number(metrics.overPinMeasurement.toFixed(4)));
  const [thicknessMm, setThicknessMm] = useState<number>(Number(metrics.toothThickness.toFixed(4)));
  const [entryLabel, setEntryLabel] = useState('가공 보정 측정');
  const [entryNote, setEntryNote] = useState('');

  const effectiveTeeth =
    gear.gearType === '베벨기어'
      ? metrics.equivalentTeethZv || gear.specs.teeth
      : gear.specs.teeth;

  const computedResult = useMemo(() => {
    if (mode === 'pin_to_thickness') {
      // Given Pin Dia + MOP -> Tooth Thickness (s or e)
      const s = calcThicknessFromPinAndMop(
        gear.gearType,
        metrics.transverseModule,
        effectiveTeeth,
        metrics.transversePressureAngle,
        pinDiaMm,
        mopMm
      );
      return { pin: pinDiaMm, thickness: s, mop: mopMm };
    }
    if (mode === 'thickness_to_mop') {
      // Given Pin Dia + Tooth Thickness -> Over-Pin M
      const m = calcOverPinFromThickness(
        gear.gearType,
        metrics.transverseModule,
        effectiveTeeth,
        metrics.transversePressureAngle,
        thicknessMm,
        pinDiaMm
      );
      return { pin: pinDiaMm, thickness: thicknessMm, mop: m };
    }
    // Reverse: Given Tooth Thickness + Over-Pin M -> Pin Dia
    const dp = calcPinFromThicknessAndMop(
      gear.gearType,
      metrics.transverseModule,
      effectiveTeeth,
      metrics.transversePressureAngle,
      thicknessMm,
      mopMm
    );
    return { pin: dp, thickness: thicknessMm, mop: mopMm };
  }, [mode, gear.gearType, metrics, effectiveTeeth, pinDiaMm, mopMm, thicknessMm]);

  const displayVal = (mmVal: number) =>
    unitMode === 'mm' ? roundToDecimals(mmVal, 3) : roundToDecimals(mmToIn(mmVal), 3);

  const handleSaveEntry = () => {
    const newEntry: CompensationEntry = {
      id: `cmp-${Date.now()}`,
      label: entryLabel.trim() || `보정 기록 ${gear.compEntries.length + 1}`,
      mode,
      pinDiaMm: computedResult.pin,
      toothThicknessMm: computedResult.thickness,
      mopMm: computedResult.mop,
      note: entryNote.trim(),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    onUpdateGear({ compEntries: [...gear.compEntries, newEntry] });
    setEntryNote('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                양방향 가공 보정 계산기 (PIN DIA ↔ 이두께 ↔ 오버핀)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                기준 제원: {gear.gearName} ({gear.gearType} · m={gear.specs.module}, z={gear.specs.teeth}, α={gear.specs.pressureAngle}°)
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="입력 단위 선택"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={unitMode === 'mm'}
              onClick={() => setUnitMode('mm')}
              style={unitMode === 'mm' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-3 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                unitMode === 'mm'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              입력: mm
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={unitMode === 'in'}
              onClick={() => setUnitMode('in')}
              style={unitMode === 'in' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-3 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                unitMode === 'in'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              입력: inch
            </button>
          </div>
        </div>

        {/* Calculation Mode Selector (Unified Segmented Tabs) */}
        <div
          role="tablist"
          aria-label="보정 계산 모드"
          className="grid grid-cols-1 sm:grid-cols-3 gap-1 p-1 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pin_to_thickness'}
            onClick={() => setMode('pin_to_thickness')}
            style={mode === 'pin_to_thickness' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
            className={`px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              mode === 'pin_to_thickness'
                ? 'text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-900/60'
            }`}
          >
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5 shrink-0" />
              <span>PIN DIA + 오버핀 &rarr; 이두께</span>
            </div>
            <div className="text-[11px] opacity-80 mt-0.5">PIN DIA 입력 시 치두께 출력</div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'thickness_to_mop'}
            onClick={() => setMode('thickness_to_mop')}
            style={mode === 'thickness_to_mop' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
            className={`px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              mode === 'thickness_to_mop'
                ? 'text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-900/60'
            }`}
          >
            <div className="text-xs font-bold flex items-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>PIN DIA + 이두께 &rarr; 오버핀</span>
            </div>
            <div className="text-[11px] opacity-80 mt-0.5">목표 치두께 기준 MOP/MBP 출력</div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'mop_to_pin'}
            onClick={() => setMode('mop_to_pin')}
            style={mode === 'mop_to_pin' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
            className={`px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              mode === 'mop_to_pin'
                ? 'text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-900/60'
            }`}
          >
            <div className="text-xs font-bold flex items-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>이두께 + 오버핀 &rarr; PIN DIA</span>
            </div>
            <div className="text-[11px] opacity-80 mt-0.5">역계산 (필요 측정 핀 직경 역산)</div>
          </button>
        </div>

        {/* Inputs & Dual mm / (in) Outputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* PIN DIA */}
          <div
            className={`p-4 rounded-xl border ${
              mode === 'mop_to_pin'
                ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              PIN DIA (d_p) {mode === 'mop_to_pin' ? '— 자동 역산 출력' : `— 입력 (${unitMode})`}
            </div>
            {mode === 'mop_to_pin' ? (
              <div className="text-lg font-mono-num font-bold text-blue-600 dark:text-blue-400 mt-1">
                {computedResult.pin.toFixed(4)} mm
                <div className="text-xs font-normal text-slate-500 mt-0.5">
                  ({mmToIn(computedResult.pin).toFixed(5)} in)
                </div>
              </div>
            ) : (
              <div>
                <CalcNumberInput
                  step={0.01}
                  min={0.001}
                  max={10000}
                  value={displayVal(pinDiaMm)}
                  onCommit={(v) => {
                    if (typeof v === 'number') setPinDiaMm(unitMode === 'mm' ? v : inToMm(v));
                  }}
                  onLiveChange={(v) => setPinDiaMm(unitMode === 'mm' ? v : inToMm(v))}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <div className="text-[11px] font-mono-num text-slate-500 mt-1.5">
                  {pinDiaMm.toFixed(4)} mm ({mmToIn(pinDiaMm).toFixed(5)} in)
                </div>
              </div>
            )}
          </div>

          {/* Tooth Thickness / Space Width */}
          <div
            className={`p-4 rounded-xl border ${
              mode === 'pin_to_thickness'
                ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {gear.gearType === '스플라인(IN)' ? 'Circular Space (e · 이홈폭)' : '치두께 (s · Circular Tooth)'}{' '}
              {mode === 'pin_to_thickness' ? '— 자동 계산 출력' : `— 입력 (${unitMode})`}
            </div>
            {mode === 'pin_to_thickness' ? (
              <div className="text-lg font-mono-num font-bold text-blue-600 dark:text-blue-400 mt-1">
                {computedResult.thickness.toFixed(4)} mm
                <div className="text-xs font-normal text-slate-500 mt-0.5">
                  ({mmToIn(computedResult.thickness).toFixed(5)} in)
                </div>
              </div>
            ) : (
              <div>
                <CalcNumberInput
                  step={0.01}
                  min={0.001}
                  max={10000}
                  value={displayVal(thicknessMm)}
                  onCommit={(v) => {
                    if (typeof v === 'number') setThicknessMm(unitMode === 'mm' ? v : inToMm(v));
                  }}
                  onLiveChange={(v) => setThicknessMm(unitMode === 'mm' ? v : inToMm(v))}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <div className="text-[11px] font-mono-num text-slate-500 mt-1.5">
                  {thicknessMm.toFixed(4)} mm ({mmToIn(thicknessMm).toFixed(5)} in)
                </div>
              </div>
            )}
            <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] font-mono-num text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                {gear.gearType === '스플라인(IN)' ? '치두께 (s = p − e)' : 'Circular Space (e = p − s)'}
              </span>
              <span className="font-semibold">
                {Math.max(0.001, metrics.circularPitch - computedResult.thickness).toFixed(4)} mm
              </span>
            </div>
          </div>

          {/* Over-Pin Measurement */}
          <div
            className={`p-4 rounded-xl border ${
              mode === 'thickness_to_mop'
                ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {gear.gearType === '스플라인(IN)' ? '핀간 거리 (MBP)' : '오버핀 치수 (MOP)'}{' '}
              {mode === 'thickness_to_mop' ? '— 자동 계산 출력' : `— 입력 (${unitMode})`}
            </div>
            {mode === 'thickness_to_mop' ? (
              <div className="text-lg font-mono-num font-bold text-blue-600 dark:text-blue-400 mt-1">
                {computedResult.mop.toFixed(4)} mm
                <div className="text-xs font-normal text-slate-500 mt-0.5">
                  ({mmToIn(computedResult.mop).toFixed(5)} in)
                </div>
              </div>
            ) : (
              <div>
                <CalcNumberInput
                  step={0.01}
                  min={0.001}
                  max={10000}
                  value={displayVal(mopMm)}
                  onCommit={(v) => {
                    if (typeof v === 'number') setMopMm(unitMode === 'mm' ? v : inToMm(v));
                  }}
                  onLiveChange={(v) => setMopMm(unitMode === 'mm' ? v : inToMm(v))}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <div className="text-[11px] font-mono-num text-slate-500 mt-1.5">
                  {mopMm.toFixed(4)} mm ({mmToIn(mopMm).toFixed(5)} in)
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Save Record Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <input
            type="text"
            value={entryLabel}
            onChange={(e) => setEntryLabel(e.target.value)}
            placeholder="보정 기록명 (예: 연삭 정삭 타겟)"
            className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={entryNote}
            onChange={(e) => setEntryNote(e.target.value)}
            placeholder="비고 / 보정 메모"
            className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleSaveEntry}
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>보정 기록 추가</span>
          </button>
        </div>
      </div>

      {/* Saved Compensation Records Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100">
          {gear.gearName} — 저장된 가공 보정 이력 ({gear.compEntries.length})
        </div>
        {gear.compEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            저장된 가공 보정 기록이 없습니다. 상단 계산기에서 수치를 입력 후 [+ 보정 기록 추가]를 누르세요.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2.5 px-4 text-left">항목명</th>
                  <th className="py-2.5 px-3 text-right">PIN DIA</th>
                  <th className="py-2.5 px-3 text-right">이두께 / 이홈폭</th>
                  <th className="py-2.5 px-3 text-right">오버핀 (MOP / MBP)</th>
                  <th className="py-2.5 px-3 text-left">메모</th>
                  <th className="py-2.5 px-4 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {gear.compEntries.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {c.label}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {c.pinDiaMm.toFixed(4)} mm{' '}
                      <span className="text-slate-400">({mmToIn(c.pinDiaMm).toFixed(5)} in)</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-blue-600 dark:text-blue-400">
                      {c.toothThicknessMm.toFixed(4)} mm{' '}
                      <span className="text-slate-400 font-normal">
                        ({mmToIn(c.toothThicknessMm).toFixed(5)} in)
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {c.mopMm.toFixed(4)} mm{' '}
                      <span className="text-slate-400">({mmToIn(c.mopMm).toFixed(5)} in)</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">{c.note || '-'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateGear({
                            compEntries: gear.compEntries.filter((row) => row.id !== c.id),
                          })
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
