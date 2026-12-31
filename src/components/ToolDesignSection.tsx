import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  BevelCutterMethod,
  BevelMemberType,
  BevelPinionFlankMode,
  BevelToolSpecs,
  FormProcessKind,
  FormToolSpecs,
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  GeneratingToolKind,
  HobCutType,
  HobToolSpecs,
  ShaperCutterType,
  ToolDesignEntry,
  ToolLinkedGearSnapshot,
  ToolProcessType,
} from '../types/gear';
import { calcThicknessFromPinAndMop } from '../utils/gearMath';
import { getPartGearElements } from '../utils/gearPartHelpers';
import {
  createRecommendedBevelSpecs,
  createRecommendedFormSpecs,
  simulateBevelCutting,
  simulateFormCutting,
} from '../utils/formBevelSimulation';
import {
  computeHobToothThicknessForCut,
  computeRecommendedHobLeadAngle,
  computeRecommendedProtuberanceByHeight,
  computeRecommendedStockByModule,
  createLinkedGearSnapshot,
  createRecommendedHobSpecs,
  recommendShaperCutterDefaults,
  simulateHobGeneration,
} from '../utils/hobSimulation';
import { BevelToolDrawingSvg } from './BevelToolDrawingSvg';
import { BevelToolSimulation } from './BevelToolSimulation';
import { CalcNumberInput } from './CalcNumberInput';
import { FormToolDrawingSvg } from './FormToolDrawingSvg';
import { FormToolSimulation } from './FormToolSimulation';
import { HobGenerationPreview } from './HobGenerationPreview';
import { HobSimulationModal } from './HobSimulationModal';
import { HobToolDrawingSvg } from './HobToolDrawingSvg';
import { ToolApplyOtherGearModal } from './ToolApplyOtherGearModal';
import { ToolDrawingExpandModal } from './ToolDrawingExpandModal';
import { ToothOverlayData, ToothProfileOverlayModal } from './ToothProfileOverlayModal';
import {
  ProtuberanceOverlayData,
  ProtuberanceOverlayModal,
} from './ProtuberanceOverlayModal';
import { ProtuberanceGuideModal } from './ProtuberanceGuideModal';
import {
  MachiningPassReviewModal,
  computeGeneratingEqualAreaPasses,
} from './MachiningPassReviewModal';

export const TOOL_PROCESS_TABS: ToolProcessType[] = ['GENERATING', 'FORM', 'BEVEL_FORM'];

export const TOOL_PROCESS_LABELS: Record<ToolProcessType, string> = {
  GENERATING: '치절(호브)',
  FORM: '성형(FORM)',
  BEVEL_FORM: '베벨(BEVEL)',
};

const TOOL_PROCESS_CODE_PREFIX: Record<ToolProcessType, string> = {
  GENERATING: 'GEN',
  FORM: 'FORM',
  BEVEL_FORM: 'BEVEL',
};

interface ToolDesignSectionProps {
  gears: GearPart[];
  selectedGearId: string;
  onSelectGearId: (id: string) => void;
  onUpdateGear: (id: string, patch: Partial<GearPart>) => void;
  toolProcessTab: ToolProcessType;
  onChangeToolProcessTab: (tab: ToolProcessType) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

interface IndexedToolDesign {
  gear: GearPart;
  tool: ToolDesignEntry;
}

function formatSigned3(val: number): string {
  const clean = Math.abs(val) < 1e-6 ? 0 : val;
  return `${clean > 0 ? '+' : ''}${clean.toFixed(3)}`;
}

function formatModuleVal(m: number): string {
  if (!Number.isFinite(m)) return '0.000';
  return Math.abs(m * 1000 - Math.round(m * 1000)) > 1e-4 ? m.toFixed(4) : m.toFixed(3);
}

function snapshotKey(s: ToolLinkedGearSnapshot): string {
  return `${s.partId}::${s.elementId}`;
}

const TOOL_CELL_INPUT_CLASS =
  'w-full h-full min-h-[25px] px-1.5 text-[11px] font-mono-num tabular-nums text-right bg-transparent focus:bg-blue-50/50 dark:focus:bg-sky-950/35 outline-none text-slate-900 dark:text-slate-100';

const TOOL_CELL_AMBER_INPUT_CLASS =
  'w-full h-full min-h-[25px] px-1.5 text-[11px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/25 focus:bg-amber-100/70 dark:focus:bg-amber-950/45 outline-none text-slate-900 dark:text-slate-100';

interface ToolSpecCellProps {
  label: React.ReactNode;
  title?: string;
  extra?: React.ReactNode;
  amber?: boolean;
  shaded?: boolean;
  colSpan2?: boolean;
  valueWidth?: 'default' | 'wide';
  children: React.ReactNode;
}

const ToolSpecCell: React.FC<ToolSpecCellProps> = ({
  label,
  title,
  extra,
  amber,
  shaded,
  colSpan2,
  valueWidth = 'default',
  children,
}) => (
  <div
    className={`grid ${
      valueWidth === 'wide'
        ? 'grid-cols-[minmax(0,1fr)_96px]'
        : 'grid-cols-[minmax(0,1fr)_74px]'
    } items-stretch min-h-[26px] min-w-0 ${
      shaded
        ? 'bg-slate-50/70 dark:bg-slate-950/70'
        : 'bg-white dark:bg-slate-900'
    } ${colSpan2 ? 'col-span-2' : ''}`}
  >
    <div
      title={title}
      className={`min-w-0 flex items-center justify-between gap-1 px-1.5 border-r border-slate-200 dark:border-slate-800 ${
        amber
          ? 'bg-amber-50/70 dark:bg-amber-950/30'
          : 'bg-slate-50/75 dark:bg-slate-900/70'
      }`}
    >
      <span
        className={`text-[10.5px] font-semibold truncate whitespace-nowrap ${
          amber
            ? 'text-amber-700 dark:text-amber-400'
            : shaded
            ? 'text-slate-500 dark:text-slate-400'
            : 'text-slate-700 dark:text-slate-200'
        }`}
      >
        {label}
      </span>
      {extra}
    </div>
    <div className="min-w-0 flex items-stretch">{children}</div>
  </div>
);

export const ToolDesignSection: React.FC<ToolDesignSectionProps> = ({
  gears,
  selectedGearId,
  onSelectGearId,
  onUpdateGear,
  toolProcessTab,
  onChangeToolProcessTab,
  requireUnlock,
}) => {
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [applyOtherGearOpen, setApplyOtherGearOpen] = useState(false);
  const [drawingModalOpen, setDrawingModalOpen] = useState(false);
  const [toothOverlayOpen, setToothOverlayOpen] = useState(false);
  const [protoOverlayOpen, setProtoOverlayOpen] = useState(false);
  const [protoGuideOpen, setProtoGuideOpen] = useState(false);

  // Collapsible card sections in Tool Design (기어 재원 / 공구 정보 / 공구 도면)
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>({});
  const toggleCard = (key: string) =>
    setCollapsedCards((prev) => ({ ...prev, [key]: !prev[key] }));

  // OPD Change Machining Simulation target OPD (null = synced to current simulated OPD)
  const [opdSimTarget, setOpdSimTarget] = useState<number | null>(null);

  // 등면적 가공 PASS 검토 팝업 (GENERATING & FORM 공용)
  const [machiningReviewOpen, setMachiningReviewOpen] = useState(false);

  // Tracks selectedGearId when user picks a part from top "대상:" dropdown that has no registered tool yet
  const [unmatchedSelectedGearId, setUnmatchedSelectedGearId] = useState<string>('');
  const pendingAppliedPartKeyRef = useRef<string>('');

  // Active applied part preview index (0 = primary linkedGear, 1+ = appliedParts[idx - 1])
  const [activeAppliedPartKey, setActiveAppliedPartKey] = useState<string>('');
  // Inline [+ 적용 부품 추가] picker state
  const [addPartPickerOpen, setAddPartPickerOpen] = useState(false);
  const [pickerGearId, setPickerGearId] = useState<string>('');
  const [pickerElementId, setPickerElementId] = useState<string>('');

  // [+ 공구 추가] Dual-Mode Modal State (Tab 1: 등록 공구 목록 / Tab 2: 새 공구 생성)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalTab, setAddModalTab] = useState<'list' | 'create'>('list');
  const [addModalListTab, setAddModalListTab] = useState<ToolProcessType>('GENERATING');
  const [addModalListBevelMember, setAddModalListBevelMember] = useState<BevelMemberType>('PINION');
  const [addModalSearch, setAddModalSearch] = useState<string>('');
  const [modalGearId, setModalGearId] = useState<string>('');
  const [modalElementId, setModalElementId] = useState<string>('');
  const [modalToolType, setModalToolType] = useState<ToolProcessType>('GENERATING');
  const [modalToolName, setModalToolName] = useState<string>('');
  const [modalToolCode, setModalToolCode] = useState<string>('');
  const [modalCutType, setModalCutType] = useState<HobCutType>('finishing');
  const [modalStock, setModalStock] = useState<number>(0.08);
  const [bevelMemberTab, setBevelMemberTab] = useState<BevelMemberType>('PINION');
  const [modalBevelMember, setModalBevelMember] = useState<BevelMemberType>('PINION');
  const [modalBevelMethod, setModalBevelMethod] = useState<BevelCutterMethod>('FACE_MILLING');
  const [modalBevelFlank, setModalBevelFlank] = useState<BevelPinionFlankMode>('OB');

  const resolveBevelMemberType = (tool: ToolDesignEntry): BevelMemberType => {
    if (tool.bevelSpecs?.memberType === 'GEAR') return 'GEAR';
    if (tool.bevelSpecs?.memberType === 'PINION') return 'PINION';
    const name = `${tool.toolName || ''} ${tool.linkedGear?.gearName || ''}`.toLowerCase();
    if (/pinion|피니언/.test(name)) return 'PINION';
    if (/ring|wheel|링기어|기어/.test(name) && !/베벨기어/.test(name)) return 'GEAR';
    return 'PINION';
  };

  const bevelMemberCounts = useMemo<Record<BevelMemberType, number>>(() => {
    const counts: Record<BevelMemberType, number> = { PINION: 0, GEAR: 0 };
    gears.forEach((g) => {
      (g.toolDesigns || []).forEach((t) => {
        if (t.toolType === 'BEVEL_FORM') {
          counts[resolveBevelMemberType(t)] += 1;
        }
      });
    });
    return counts;
  }, [gears]);

  // Flatten all tool designs for the active process tab (filtered by Pinion/Gear on BEVEL tab)
  const allTabTools = useMemo<IndexedToolDesign[]>(() => {
    const list: IndexedToolDesign[] = [];
    gears.forEach((gear) => {
      (gear.toolDesigns || []).forEach((tool) => {
        if (tool.toolType !== toolProcessTab) return;
        if (toolProcessTab === 'BEVEL_FORM' && resolveBevelMemberType(tool) !== bevelMemberTab) {
          return;
        }
        list.push({ gear, tool });
      });
    });
    return list;
  }, [gears, toolProcessTab, bevelMemberTab]);

  const tabCounts = useMemo<Record<ToolProcessType, number>>(() => {
    const counts: Record<ToolProcessType, number> = {
      GENERATING: 0,
      FORM: 0,
      BEVEL_FORM: 0,
    };
    gears.forEach((g) => {
      (g.toolDesigns || []).forEach((t) => {
        if (counts[t.toolType] !== undefined) counts[t.toolType] += 1;
      });
    });
    return counts;
  }, [gears]);

  const totalToolCount = tabCounts.GENERATING + tabCounts.FORM + tabCounts.BEVEL_FORM;

  // Filtered tool list inside [+ 공구 추가] popup modal
  const modalListedTools = useMemo<IndexedToolDesign[]>(() => {
    const q = addModalSearch.trim().toLowerCase();
    const list: IndexedToolDesign[] = [];
    gears.forEach((gear) => {
      (gear.toolDesigns || []).forEach((tool) => {
        if (tool.toolType !== addModalListTab) return;
        if (
          addModalListTab === 'BEVEL_FORM' &&
          resolveBevelMemberType(tool) !== addModalListBevelMember
        ) {
          return;
        }
        if (q) {
          const hay = [
            tool.toolName,
            tool.toolCode,
            tool.linkedGear.gearName,
            tool.linkedGear.partNumber,
            gear.gearName,
            gear.partNumber,
            gear.project,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return;
        }
        list.push({ gear, tool });
      });
    });
    return list;
  }, [gears, addModalListTab, addModalListBevelMember, addModalSearch]);

  // Active tool entry: prefer selectedToolId, else first tool belonging to selectedGearId, else first in tab
  const activeEntry = useMemo<IndexedToolDesign | null>(() => {
    if (allTabTools.length === 0) return null;
    const exact = allTabTools.find((item) => item.tool.id === selectedToolId);
    if (exact) return exact;
    const byGear = allTabTools.find((item) => item.gear.id === selectedGearId);
    return byGear || allTabTools[0];
  }, [allTabTools, selectedToolId, selectedGearId]);

  const unmatchedSelectedGear = useMemo<GearPart | null>(() => {
    if (!unmatchedSelectedGearId || unmatchedSelectedGearId !== selectedGearId) return null;
    const g = gears.find((item) => item.id === unmatchedSelectedGearId);
    if (!g) return null;
    // If gear now has a tool (primary or applied), do not stay in unmatched state
    if ((g.toolDesigns || []).length > 0) return null;
    const hasApplied = gears.some((other) =>
      (other.toolDesigns || []).some((t) =>
        (t.appliedParts || []).some((ap) => ap.partId === g.id)
      )
    );
    return hasApplied ? null : g;
  }, [unmatchedSelectedGearId, selectedGearId, gears]);

  // Sync active tool on mount & whenever user switches target gear via the top "대상:" dropdown
  const prevSelectedGearIdRef = useRef<string>('');
  useEffect(() => {
    if (prevSelectedGearIdRef.current === selectedGearId) return;
    prevSelectedGearIdRef.current = selectedGearId;
    if (!selectedGearId) {
      setUnmatchedSelectedGearId('');
      return;
    }

    // 1) Check current process tab: primary owner first
    const inCurrentPrimary = allTabTools.find((item) => item.gear.id === selectedGearId);
    if (inCurrentPrimary) {
      setUnmatchedSelectedGearId('');
      pendingAppliedPartKeyRef.current = '';
      setActiveAppliedPartKey('');
      setSelectedToolId(inCurrentPrimary.tool.id);
      return;
    }

    // 2) Check current process tab: appliedParts member
    for (const item of allTabTools) {
      const matchedAp = (item.tool.appliedParts || []).find((ap) => ap.partId === selectedGearId);
      if (matchedAp) {
        const key = snapshotKey(matchedAp);
        setUnmatchedSelectedGearId('');
        pendingAppliedPartKeyRef.current = key;
        setActiveAppliedPartKey(key);
        setSelectedToolId(item.tool.id);
        return;
      }
    }

    // 3) Check target gear's own tools across all process tabs
    const targetGear = gears.find((g) => g.id === selectedGearId);
    const firstOwnTool = targetGear?.toolDesigns?.[0];
    if (targetGear && firstOwnTool) {
      setUnmatchedSelectedGearId('');
      pendingAppliedPartKeyRef.current = '';
      setActiveAppliedPartKey('');
      if (firstOwnTool.toolType !== toolProcessTab) {
        onChangeToolProcessTab(firstOwnTool.toolType);
      }
      if (firstOwnTool.toolType === 'BEVEL_FORM') {
        setBevelMemberTab(resolveBevelMemberType(firstOwnTool));
      }
      setSelectedToolId(firstOwnTool.id);
      return;
    }

    // 4) Check appliedParts across all gears & process tabs
    for (const g of gears) {
      for (const t of g.toolDesigns || []) {
        const matchedAp = (t.appliedParts || []).find((ap) => ap.partId === selectedGearId);
        if (matchedAp) {
          const key = snapshotKey(matchedAp);
          setUnmatchedSelectedGearId('');
          pendingAppliedPartKeyRef.current = key;
          setActiveAppliedPartKey(key);
          if (t.toolType !== toolProcessTab) {
            onChangeToolProcessTab(t.toolType);
          }
          if (t.toolType === 'BEVEL_FORM') {
            setBevelMemberTab(resolveBevelMemberType(t));
          }
          setSelectedToolId(t.id);
          return;
        }
      }
    }

    // 5) Selected part has no registered tool yet -> show dedicated empty state for this part
    setUnmatchedSelectedGearId(selectedGearId);
  }, [selectedGearId, allTabTools, gears, toolProcessTab, onChangeToolProcessTab]);

  // Reset applied-part selection, picker, FORM sub-tab & OPD simulation target when switching active tool
  useEffect(() => {
    if (pendingAppliedPartKeyRef.current) {
      setActiveAppliedPartKey(pendingAppliedPartKeyRef.current);
      pendingAppliedPartKeyRef.current = '';
    } else {
      setActiveAppliedPartKey('');
    }
    setAddPartPickerOpen(false);
    setOpdSimTarget(null);
    setMachiningReviewOpen(false);
  }, [activeEntry?.tool.id]);

  // Visible (non-excluded) gear IDs
  const visibleGearIdSet = useMemo(() => new Set(gears.map((g) => g.id)), [gears]);

  // All applied parts on the active tool (primary linkedGear + any visible extra appliedParts)
  const appliedPartList = useMemo<ToolLinkedGearSnapshot[]>(() => {
    if (!activeEntry) return [];
    const primary = activeEntry.tool.linkedGear;
    const extras = (activeEntry.tool.appliedParts || []).filter(
      (ap) => snapshotKey(ap) !== snapshotKey(primary) && visibleGearIdSet.has(ap.partId)
    );
    return [primary, ...extras];
  }, [activeEntry, visibleGearIdSet]);

  // Currently focused applied part snapshot
  const activeSnapshot = useMemo<ToolLinkedGearSnapshot | null>(() => {
    if (appliedPartList.length === 0) return null;
    if (activeAppliedPartKey) {
      const found = appliedPartList.find((ap) => snapshotKey(ap) === activeAppliedPartKey);
      if (found) return found;
    }
    return appliedPartList[0];
  }, [appliedPartList, activeAppliedPartKey]);

  // Live gear & element corresponding to activeSnapshot (used for simulation & sync)
  const activeTargetLive = useMemo<{
    gear: GearPart;
    elementId: string;
    gearType: GearType;
    specs: GearDesignSpecs;
  } | null>(() => {
    if (!activeEntry || !activeSnapshot) return null;
    const matchedGear = gears.find((g) => g.id === activeSnapshot.partId) || activeEntry.gear;
    const els = getPartGearElements(matchedGear);
    const matchedEl = els.find((el) => el.id === activeSnapshot.elementId) || els[0];
    if (!matchedEl) return null;
    return {
      gear: matchedGear,
      elementId: matchedEl.id,
      gearType: matchedEl.gearType,
      specs: matchedEl.specs,
    };
  }, [gears, activeEntry, activeSnapshot]);

  // Live gear element corresponding to the primary owner tool (for hob spec reset)
  const primaryLiveElement = useMemo(() => {
    if (!activeEntry) return null;
    const els = getPartGearElements(activeEntry.gear);
    return els.find((el) => el.id === activeEntry.tool.elementId) || els[0] || null;
  }, [activeEntry]);

  const activeHob = activeEntry?.tool.hobSpecs;

  // Effective FORM & BEVEL specs (auto-derived fallback for legacy tools without saved sub-specs)
  const activeFormSpecs = useMemo<FormToolSpecs | null>(() => {
    if (!activeEntry || activeEntry.tool.toolType !== 'FORM' || !activeTargetLive) return null;
    if (activeEntry.tool.formSpecs) return activeEntry.tool.formSpecs;
    return createRecommendedFormSpecs(activeTargetLive.gearType, activeTargetLive.specs);
  }, [activeEntry, activeTargetLive]);

  const activeBevelSpecs = useMemo<BevelToolSpecs | null>(() => {
    if (!activeEntry || activeEntry.tool.toolType !== 'BEVEL_FORM' || !activeTargetLive) return null;
    if (activeEntry.tool.bevelSpecs) {
      const saved = activeEntry.tool.bevelSpecs;
      return {
        ...saved,
        memberType: saved.memberType ?? resolveBevelMemberType(activeEntry.tool),
        pinionFlankMode: saved.pinionFlankMode ?? 'OB',
        obCutterRadius: saved.obCutterRadius ?? saved.cutterRadius,
        ibCutterRadius: saved.ibCutterRadius ?? saved.cutterRadius,
        obRadialOffset: saved.obRadialOffset ?? saved.radialOffset,
        ibRadialOffset: saved.ibRadialOffset ?? saved.radialOffset,
      };
    }
    return createRecommendedBevelSpecs(
      activeTargetLive.gearType,
      activeTargetLive.specs,
      'finishing',
      undefined,
      bevelMemberTab
    );
  }, [activeEntry, activeTargetLive, bevelMemberTab]);

  // Live simulation preview for GENERATING, FORM, and BEVEL
  const hobLivePreview = useMemo(() => {
    if (!activeEntry || activeEntry.tool.toolType !== 'GENERATING' || !activeHob || !activeTargetLive) {
      return null;
    }
    return simulateHobGeneration(activeHob, activeTargetLive.gearType, activeTargetLive.specs);
  }, [activeEntry, activeHob, activeTargetLive]);

  const formLivePreview = useMemo(() => {
    if (!activeEntry || activeEntry.tool.toolType !== 'FORM' || !activeFormSpecs || !activeTargetLive) {
      return null;
    }
    return simulateFormCutting(activeFormSpecs, activeTargetLive.gearType, activeTargetLive.specs);
  }, [activeEntry, activeFormSpecs, activeTargetLive]);

  const bevelLivePreview = useMemo(() => {
    if (!activeEntry || activeEntry.tool.toolType !== 'BEVEL_FORM' || !activeBevelSpecs || !activeTargetLive) {
      return null;
    }
    return simulateBevelCutting(activeBevelSpecs, activeTargetLive.gearType, activeTargetLive.specs);
  }, [activeEntry, activeBevelSpecs, activeTargetLive]);

  const generatingEqualArea = useMemo(() => {
    if (
      !activeEntry ||
      activeEntry.tool.toolType !== 'GENERATING' ||
      !activeHob ||
      !activeTargetLive ||
      !hobLivePreview
    ) {
      return null;
    }
    return computeGeneratingEqualAreaPasses({
      hobSpecs: activeHob,
      gearType: activeTargetLive.gearType,
      genWholeDepth: hobLivePreview.genWholeDepth,
      genTipDia: hobLivePreview.genTipDia,
      genRootDia: hobLivePreview.genRootDia,
      genSpaceWidthNormal: hobLivePreview.genSpaceWidthNormal,
      passes: activeHob.passes ?? 3,
    });
  }, [activeEntry, activeHob, activeTargetLive, hobLivePreview]);

  // Reset OPD simulation target when applied part or radial shift / cutType changes
  useEffect(() => {
    setOpdSimTarget(null);
  }, [
    activeAppliedPartKey,
    activeHob?.cutType,
    activeHob?.radialShift,
    activeHob?.hobToothThickness,
    activeFormSpecs?.cutType,
    activeFormSpecs?.radialInfeed,
    activeFormSpecs?.tipWidth,
  ]);

  // Paired Finishing vs Roughing process thickness / OPD / Span comparison (for 공정 치형 두께 계산 table)
  const processThicknessComparison = useMemo(() => {
    if (
      !activeEntry ||
      activeEntry.tool.toolType !== 'GENERATING' ||
      !activeHob ||
      !activeTargetLive ||
      !hobLivePreview
    ) {
      return null;
    }
    const isInternal = activeTargetLive.gearType === '스플라인(IN)';
    const liveBacklash = activeTargetLive.specs.backlash ?? 0;
    const stock = Number.isFinite(activeHob.stockPerFlank)
      ? Math.max(0, activeHob.stockPerFlank)
      : computeRecommendedStockByModule(activeHob.module);

    const baseFinishS0 = computeHobToothThicknessForCut(
      activeHob.module,
      liveBacklash,
      'finishing',
      0
    );

    const buildComparison = (
      finishSim: ReturnType<typeof simulateHobGeneration>,
      roughSim: ReturnType<typeof simulateHobGeneration>
    ) => {
      const finishDim = isInternal
        ? finishSim.genSpaceWidthNormal
        : finishSim.genToothThicknessNormal;
      const roughDim = isInternal
        ? roughSim.genSpaceWidthNormal
        : roughSim.genToothThicknessNormal;
      return {
        isInternal,
        stock,
        finishThickness: finishDim,
        roughThickness: roughDim,
        deltaThickness: roughDim - finishDim,
        finishOpd: finishSim.genOverPin,
        roughOpd: roughSim.genOverPin,
        deltaOpd: roughSim.genOverPin - finishSim.genOverPin,
        finishSpanWk: finishSim.genSpanWk,
        roughSpanWk: roughSim.genSpanWk,
        deltaSpanWk: roughSim.genSpanWk - finishSim.genSpanWk,
        finishRootDia: finishSim.targetRootDia,
        roughRootDia: roughSim.genRootDia,
        deltaRootDia: roughSim.genRootDia - finishSim.targetRootDia,
        measurePinDia: finishSim.measurePinDia,
        finishSim,
        roughSim,
      };
    };

    const mEff = Math.max(0.1, Number(activeHob.module) || Number(activeTargetLive.specs.module) || 2);
    const zEff = Math.max(6, Math.round(Number(activeTargetLive.specs.teeth) || 20));
    const betaEff = Math.max(0, Math.min(45, Math.abs(Number(activeTargetLive.specs.helixAngle) || 0)));
    const cosBetaEff = Math.max(0.2, Math.cos((betaEff * Math.PI) / 180));
    const rpEff = ((mEff / cosBetaEff) * zEff) / 2;
    const xEff = Number(activeTargetLive.specs.profileShift) || 0;
    const targetRootR = Math.max(0.5, hobLivePreview.targetRootRadius);
    const targetFinishHa0 = isInternal
      ? Math.max(0.2 * mEff, targetRootR - rpEff - xEff * mEff)
      : Math.max(0.2 * mEff, rpEff + xEff * mEff - targetRootR);

    if (activeHob.cutType === 'finishing') {
      const needsCleanFinish =
        Math.abs(hobLivePreview.genRootDia - hobLivePreview.targetRootDia) > 0.001 ||
        Math.abs(Number(activeHob.radialShift) || 0) > 1e-5;
      const finishSim = needsCleanFinish
        ? simulateHobGeneration(
            {
              ...activeHob,
              cutType: 'finishing',
              stockPerFlank: 0,
              protuberance: 0,
              protuberanceHeight: 0,
              hobToothThickness: baseFinishS0,
              hobAddendum: targetFinishHa0,
              radialShift: 0,
            },
            activeTargetLive.gearType,
            activeTargetLive.specs
          )
        : hobLivePreview;
      const roughS0 = Math.max(activeHob.module * 0.25, activeHob.hobToothThickness - 2 * stock);
      const roughSim = simulateHobGeneration(
        {
          ...activeHob,
          cutType: 'roughing',
          stockPerFlank: stock,
          hobToothThickness: roughS0,
        },
        activeTargetLive.gearType,
        activeTargetLive.specs
      );
      return buildComparison(finishSim, roughSim);
    }

    const finishSim = simulateHobGeneration(
      {
        ...activeHob,
        cutType: 'finishing',
        stockPerFlank: 0,
        protuberance: 0,
        protuberanceHeight: 0,
        hobToothThickness: baseFinishS0,
        hobAddendum: targetFinishHa0,
        radialShift: 0,
      },
      activeTargetLive.gearType,
      activeTargetLive.specs
    );
    const roughSim = hobLivePreview;
    return buildComparison(finishSim, roughSim);
  }, [activeEntry, activeHob, activeTargetLive, hobLivePreview]);

  // KEYIN handler 1: User keys roughing tooth thickness (or space width for internal) -> solve stockPerFlank -> sync OPD & Span
  const handleRoughThicknessKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !processThicknessComparison) return;
    const rawDiff = processThicknessComparison.isInternal
      ? processThicknessComparison.finishThickness - val
      : val - processThicknessComparison.finishThickness;
    const nextStock = Math.max(0, Math.round((rawDiff / 2) * 10000) / 10000);
    updateHobSpecs({
      stockPerFlank: nextStock,
      autoSyncThickness: true,
    });
  };

  // KEYIN handler 2: User keys roughing expected OPD (M.O.P or M_Ri) -> inverse-solve tooth thickness/space -> solve stockPerFlank
  const handleRoughOpdKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !processThicknessComparison ||
      !activeHob ||
      !activeTargetLive
    ) {
      return;
    }
    const m = Math.max(0.1, Number(activeHob.module) || Number(activeTargetLive.specs.module) || 2);
    const z = Math.max(6, Math.round(Number(activeTargetLive.specs.teeth) || 20));
    const alphaNDeg = Math.max(
      10,
      Math.min(45, Number(activeHob.pressureAngle) || Number(activeTargetLive.specs.pressureAngle) || 20)
    );
    const betaDeg = Math.max(0, Math.min(45, Math.abs(Number(activeTargetLive.specs.helixAngle) || 0)));
    const cosBeta = Math.max(0.2, Math.cos((betaDeg * Math.PI) / 180));
    const mt = m / cosBeta;
    const alphaTDeg = (Math.atan(Math.tan((alphaNDeg * Math.PI) / 180) / cosBeta) * 180) / Math.PI;

    const solvedTransverseDim = calcThicknessFromPinAndMop(
      activeTargetLive.gearType,
      mt,
      z,
      alphaTDeg,
      processThicknessComparison.measurePinDia,
      val
    );
    const solvedNormalDim = solvedTransverseDim * cosBeta;
    if (!Number.isFinite(solvedNormalDim)) return;

    const rawDiff = processThicknessComparison.isInternal
      ? processThicknessComparison.finishThickness - solvedNormalDim
      : solvedNormalDim - processThicknessComparison.finishThickness;
    const nextStock = Math.max(0, Math.round((rawDiff / 2) * 10000) / 10000);
    updateHobSpecs({
      stockPerFlank: nextStock,
      autoSyncThickness: true,
    });
  };

  // KEYIN handler 3: User keys roughing span Wk (걸치기) -> inverse-solve stockPerFlank -> sync 치두께 & 예상 OPD
  const handleRoughSpanWkKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !processThicknessComparison ||
      !activeHob ||
      !activeTargetLive
    ) {
      return;
    }
    const alphaNDeg = Math.max(
      10,
      Math.min(45, Number(activeHob.pressureAngle) || Number(activeTargetLive.specs.pressureAngle) || 20)
    );
    const cosAlphaN = Math.max(0.2, Math.cos((alphaNDeg * Math.PI) / 180));
    const deltaS = (val - processThicknessComparison.finishSpanWk) / cosAlphaN;
    const nextStock = Math.max(0, Math.round((deltaS / 2) * 10000) / 10000);
    updateHobSpecs({
      stockPerFlank: nextStock,
      autoSyncThickness: true,
    });
  };

  // KEYIN handler 4: User keys roughing root diameter df (치저경) -> solve exact hobAddendum ha0
  const handleRoughRootDiaKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !processThicknessComparison ||
      !activeHob ||
      !activeTargetLive
    ) {
      return;
    }
    const m = Math.max(0.1, Number(activeHob.module) || Number(activeTargetLive.specs.module) || 2);
    const z = Math.max(6, Math.round(Number(activeTargetLive.specs.teeth) || 20));
    const betaDeg = Math.max(0, Math.min(45, Math.abs(Number(activeTargetLive.specs.helixAngle) || 0)));
    const cosBeta = Math.max(0.2, Math.cos((betaDeg * Math.PI) / 180));
    const rp = ((m / cosBeta) * z) / 2;
    const xShift = Number(activeTargetLive.specs.profileShift) || 0;
    const radialShift = Number(activeHob.radialShift) || 0;
    const rawHa0 = processThicknessComparison.isInternal
      ? val / 2 - rp - xShift * m + radialShift
      : rp + xShift * m + radialShift - val / 2;
    if (!Number.isFinite(rawHa0)) return;
    const clampedHa0 = Math.max(0.2 * m, Math.min(6 * m, Math.round(rawHa0 * 10000) / 10000));
    updateHobSpecs({ hobAddendum: clampedHa0 });
  };

  // Paired Finishing vs Roughing process thickness / OPD / Span / Root comparison for FORM tools
  const formProcessThicknessComparison = useMemo(() => {
    if (
      !activeEntry ||
      activeEntry.tool.toolType !== 'FORM' ||
      !activeFormSpecs ||
      !activeTargetLive ||
      !formLivePreview
    ) {
      return null;
    }
    const isInternal = activeTargetLive.gearType === '스플라인(IN)';
    const stock = Number.isFinite(activeFormSpecs.stockPerFlank)
      ? Math.max(0, activeFormSpecs.stockPerFlank)
      : computeRecommendedStockByModule(activeFormSpecs.module);

    const buildComp = (
      finishSim: ReturnType<typeof simulateFormCutting>,
      roughSim: ReturnType<typeof simulateFormCutting>
    ) => {
      const finishDim = isInternal
        ? finishSim.genSpaceWidthNormal
        : finishSim.genToothThicknessNormal;
      const roughDim = isInternal
        ? roughSim.genSpaceWidthNormal
        : roughSim.genToothThicknessNormal;
      return {
        isInternal,
        stock,
        finishThickness: finishDim,
        roughThickness: roughDim,
        deltaThickness: roughDim - finishDim,
        finishOpd: finishSim.genOverPin,
        roughOpd: roughSim.genOverPin,
        deltaOpd: roughSim.genOverPin - finishSim.genOverPin,
        finishSpanWk: finishSim.genSpanWk,
        roughSpanWk: roughSim.genSpanWk,
        deltaSpanWk: roughSim.genSpanWk - finishSim.genSpanWk,
        finishRootDia: finishSim.targetRootDia,
        roughRootDia: roughSim.genRootDia,
        deltaRootDia: roughSim.genRootDia - finishSim.targetRootDia,
        measurePinDia: finishSim.measurePinDia,
        finishSim,
        roughSim,
      };
    };

    if (activeFormSpecs.cutType === 'finishing') {
      const hasInfeedDelta = Math.abs(Number(activeFormSpecs.radialInfeed) || 0) > 1e-5;
      const finishSim = hasInfeedDelta
        ? simulateFormCutting(
            {
              ...activeFormSpecs,
              cutType: 'finishing',
              stockPerFlank: 0,
              radialInfeed: 0,
            },
            activeTargetLive.gearType,
            activeTargetLive.specs
          )
        : formLivePreview;
      const roughSim = simulateFormCutting(
        {
          ...activeFormSpecs,
          cutType: 'roughing',
          stockPerFlank: stock,
        },
        activeTargetLive.gearType,
        activeTargetLive.specs
      );
      return buildComp(finishSim, roughSim);
    }

    const finishSim = simulateFormCutting(
      {
        ...activeFormSpecs,
        cutType: 'finishing',
        stockPerFlank: 0,
        radialInfeed: 0,
      },
      activeTargetLive.gearType,
      activeTargetLive.specs
    );
    return buildComp(finishSim, formLivePreview);
  }, [activeEntry, activeFormSpecs, activeTargetLive, formLivePreview]);

  const handleFormRoughThicknessKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !formProcessThicknessComparison) return;
    const rawDiff = formProcessThicknessComparison.isInternal
      ? formProcessThicknessComparison.finishThickness - val
      : val - formProcessThicknessComparison.finishThickness;
    const nextStock = Math.max(0, Math.round((rawDiff / 2) * 10000) / 10000);
    updateFormSpecs({ stockPerFlank: nextStock, autoSyncProfile: true });
  };

  const handleFormRoughOpdKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !formProcessThicknessComparison ||
      !activeFormSpecs ||
      !activeTargetLive
    ) {
      return;
    }
    const m = Math.max(0.1, Number(activeFormSpecs.module) || Number(activeTargetLive.specs.module) || 2);
    const z = Math.max(6, Math.round(Number(activeTargetLive.specs.teeth) || 20));
    const alphaNDeg = Math.max(
      10,
      Math.min(45, Number(activeFormSpecs.pressureAngle) || Number(activeTargetLive.specs.pressureAngle) || 20)
    );
    const betaDeg = Math.max(0, Math.min(45, Math.abs(Number(activeTargetLive.specs.helixAngle) || 0)));
    const cosBeta = Math.max(0.2, Math.cos((betaDeg * Math.PI) / 180));
    const mt = m / cosBeta;
    const alphaTDeg = (Math.atan(Math.tan((alphaNDeg * Math.PI) / 180) / cosBeta) * 180) / Math.PI;

    const solvedTransverseDim = calcThicknessFromPinAndMop(
      activeTargetLive.gearType,
      mt,
      z,
      alphaTDeg,
      formProcessThicknessComparison.measurePinDia,
      val
    );
    const solvedNormalDim = solvedTransverseDim * cosBeta;
    if (!Number.isFinite(solvedNormalDim)) return;

    const rawDiff = formProcessThicknessComparison.isInternal
      ? formProcessThicknessComparison.finishThickness - solvedNormalDim
      : solvedNormalDim - formProcessThicknessComparison.finishThickness;
    const nextStock = Math.max(0, Math.round((rawDiff / 2) * 10000) / 10000);
    updateFormSpecs({ stockPerFlank: nextStock, autoSyncProfile: true });
  };

  const handleFormRoughSpanWkKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !formProcessThicknessComparison ||
      !activeFormSpecs ||
      !activeTargetLive
    ) {
      return;
    }
    const alphaNDeg = Math.max(
      10,
      Math.min(45, Number(activeFormSpecs.pressureAngle) || Number(activeTargetLive.specs.pressureAngle) || 20)
    );
    const cosAlphaN = Math.max(0.2, Math.cos((alphaNDeg * Math.PI) / 180));
    const deltaS = (val - formProcessThicknessComparison.finishSpanWk) / cosAlphaN;
    const nextStock = Math.max(0, Math.round((deltaS / 2) * 10000) / 10000);
    updateFormSpecs({ stockPerFlank: nextStock, autoSyncProfile: true });
  };

  const handleFormRoughRootDiaKeyIn = (val: number | '') => {
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      !formProcessThicknessComparison ||
      !activeFormSpecs
    ) {
      return;
    }
    const targetRootRadius = formProcessThicknessComparison.finishRootDia / 2;
    const nextRadialInfeed = formProcessThicknessComparison.isInternal
      ? targetRootRadius - val / 2
      : val / 2 - targetRootRadius;
    if (!Number.isFinite(nextRadialInfeed)) return;
    const clamped = Math.max(-5, Math.min(5, Math.round(nextRadialInfeed * 10000) / 10000));
    updateFormSpecs({ radialInfeed: clamped });
  };

  // Paired Finishing vs Roughing process thickness / slot / point width / depth comparison for BEVEL tools
  const bevelProcessThicknessComparison = useMemo(() => {
    if (
      !activeEntry ||
      activeEntry.tool.toolType !== 'BEVEL_FORM' ||
      !activeBevelSpecs ||
      !activeTargetLive ||
      !bevelLivePreview
    ) {
      return null;
    }
    const stock = Number.isFinite(activeBevelSpecs.stockPerFlank)
      ? Math.max(0, activeBevelSpecs.stockPerFlank)
      : computeRecommendedStockByModule(activeTargetLive.specs.module);

    const buildComp = (
      finishSim: ReturnType<typeof simulateBevelCutting>,
      roughSim: ReturnType<typeof simulateBevelCutting>,
      finishPw: number,
      roughPw: number
    ) => ({
      stock,
      activeFlankMode: roughSim.activeFlankMode,
      finishThickness: finishSim.genMeanChordalThickness,
      roughThickness: roughSim.genMeanChordalThickness,
      deltaThickness: roughSim.genMeanChordalThickness - finishSim.genMeanChordalThickness,
      finishSlot: finishSim.meanSlotWidth,
      roughSlot: roughSim.meanSlotWidth,
      deltaSlot: roughSim.meanSlotWidth - finishSim.meanSlotWidth,
      finishPointWidth: finishPw,
      roughPointWidth: roughPw,
      deltaPointWidth: roughPw - finishPw,
      finishDepth: finishSim.targetWholeDepth,
      roughDepth: roughSim.genWholeDepth,
      deltaDepth: roughSim.genWholeDepth - finishSim.targetWholeDepth,
      finishSim,
      roughSim,
    });

    const finishRec = createRecommendedBevelSpecs(
      activeTargetLive.gearType,
      activeTargetLive.specs,
      'finishing',
      0,
      activeBevelSpecs.memberType,
      activeBevelSpecs.cutterMethod,
      activeBevelSpecs.pinionFlankMode
    );
    const roughRec = createRecommendedBevelSpecs(
      activeTargetLive.gearType,
      activeTargetLive.specs,
      'roughing',
      stock,
      activeBevelSpecs.memberType,
      activeBevelSpecs.cutterMethod,
      activeBevelSpecs.pinionFlankMode
    );

    if (activeBevelSpecs.cutType === 'finishing') {
      const finishSim = bevelLivePreview;
      const roughSim = simulateBevelCutting(
        {
          ...activeBevelSpecs,
          cutType: 'roughing',
          stockPerFlank: stock,
          pointWidth: roughRec.pointWidth,
        },
        activeTargetLive.gearType,
        activeTargetLive.specs
      );
      return buildComp(finishSim, roughSim, activeBevelSpecs.pointWidth, roughRec.pointWidth);
    }

    const finishSim = simulateBevelCutting(
      {
        ...activeBevelSpecs,
        cutType: 'finishing',
        stockPerFlank: 0,
        pointWidth: finishRec.pointWidth,
      },
      activeTargetLive.gearType,
      activeTargetLive.specs
    );
    return buildComp(finishSim, bevelLivePreview, finishRec.pointWidth, activeBevelSpecs.pointWidth);
  }, [activeEntry, activeBevelSpecs, activeTargetLive, bevelLivePreview]);

  // Unified Finishing vs Roughing Tooth Profile Overlay Data for ToothProfileOverlayModal
  const activeToothOverlayData = useMemo<ToothOverlayData | null>(() => {
    if (!activeEntry || !activeSnapshot) return null;
    const partLabel = `${activeSnapshot.partNumber ? `[${activeSnapshot.partNumber}] ` : ''}${activeSnapshot.gearName}`;

    if (activeEntry.tool.toolType === 'GENERATING' && activeHob && processThicknessComparison) {
      const { finishSim, roughSim } = processThicknessComparison;
      const visualTipR = Math.max(
        finishSim.tipRadius,
        ...finishSim.generatedSectorPath.map((p) => p.y),
        ...roughSim.generatedSectorPath.map((p) => p.y)
      );
      return {
        modeLabel: `GENERATING · ${activeHob.generatingKind ?? 'HOB'}${processThicknessComparison.isInternal ? ' (내치)' : ''}`,
        toolName: activeEntry.tool.toolName,
        partLabel,
        isInternal: false,
        module: activeHob.module,
        cutType: activeHob.cutType,
        stock: processThicknessComparison.stock,
        pitchRadius: finishSim.pitchRadius,
        tipRadius: visualTipR,
        finishRootRadius: finishSim.rootBottomPoint.y,
        roughRootRadius: roughSim.rootBottomPoint.y,
        tifRadius: finishSim.tifPointRight.y,
        transversePitch: finishSim.transversePitch,
        finishProfile: finishSim.generatedSectorPath,
        roughProfile: roughSim.generatedSectorPath,
        stockPolygons: roughSim.stockPolygons,
        metrics: [
          {
            label: processThicknessComparison.isInternal ? '치홈폭 (e)' : '치두께 (s)',
            finishVal: processThicknessComparison.finishThickness.toFixed(3),
            roughVal: processThicknessComparison.roughThickness.toFixed(3),
            deltaVal: formatSigned3(processThicknessComparison.deltaThickness),
          },
          {
            label: processThicknessComparison.isInternal ? '예상 핀간 (M_Ri)' : '예상 OPD',
            finishVal: processThicknessComparison.finishOpd.toFixed(3),
            roughVal: processThicknessComparison.roughOpd.toFixed(3),
            deltaVal: formatSigned3(processThicknessComparison.deltaOpd),
          },
          {
            label: '걸치기 (Wk)',
            finishVal: processThicknessComparison.finishSpanWk.toFixed(3),
            roughVal: processThicknessComparison.roughSpanWk.toFixed(3),
            deltaVal: formatSigned3(processThicknessComparison.deltaSpanWk),
          },
          {
            label: '치저경 (df)',
            finishVal: processThicknessComparison.finishRootDia.toFixed(3),
            roughVal: processThicknessComparison.roughRootDia.toFixed(3),
            deltaVal: formatSigned3(processThicknessComparison.deltaRootDia),
          },
        ],
      };
    }

    if (activeEntry.tool.toolType === 'FORM' && activeFormSpecs && formProcessThicknessComparison) {
      const { finishSim, roughSim } = formProcessThicknessComparison;
      const visualTipR = Math.max(
        finishSim.tipRadius,
        ...finishSim.generatedSectorPath.map((p) => p.y),
        ...roughSim.generatedSectorPath.map((p) => p.y)
      );
      const kindLabel =
        activeFormSpecs.processKind === 'GRINDING'
          ? '연삭 휠'
          : activeFormSpecs.processKind === 'BROACH'
            ? '브로치'
            : '밀링 커터';
      return {
        modeLabel: `FORM · ${kindLabel}${formProcessThicknessComparison.isInternal ? ' (내치)' : ''}`,
        toolName: activeEntry.tool.toolName,
        partLabel,
        isInternal: false,
        module: activeFormSpecs.module,
        cutType: activeFormSpecs.cutType,
        stock: formProcessThicknessComparison.stock,
        pitchRadius: finishSim.pitchRadius,
        tipRadius: visualTipR,
        finishRootRadius: finishSim.rootBottomPoint.y,
        roughRootRadius: roughSim.rootBottomPoint.y,
        tifRadius: finishSim.tifPointRight.y,
        transversePitch: finishSim.transversePitch,
        finishProfile: finishSim.generatedSectorPath,
        roughProfile: roughSim.generatedSectorPath,
        stockPolygons: roughSim.stockPolygons,
        metrics: [
          {
            label: formProcessThicknessComparison.isInternal ? '치홈폭 (e)' : '치두께 (s)',
            finishVal: formProcessThicknessComparison.finishThickness.toFixed(3),
            roughVal: formProcessThicknessComparison.roughThickness.toFixed(3),
            deltaVal: formatSigned3(formProcessThicknessComparison.deltaThickness),
          },
          {
            label: formProcessThicknessComparison.isInternal ? '예상 핀간 (M_Ri)' : '예상 OPD',
            finishVal: formProcessThicknessComparison.finishOpd.toFixed(3),
            roughVal: formProcessThicknessComparison.roughOpd.toFixed(3),
            deltaVal: formatSigned3(formProcessThicknessComparison.deltaOpd),
          },
          {
            label: '걸치기 (Wk)',
            finishVal: formProcessThicknessComparison.finishSpanWk.toFixed(3),
            roughVal: formProcessThicknessComparison.roughSpanWk.toFixed(3),
            deltaVal: formatSigned3(formProcessThicknessComparison.deltaSpanWk),
          },
          {
            label: '치저경 (df)',
            finishVal: formProcessThicknessComparison.finishRootDia.toFixed(3),
            roughVal: formProcessThicknessComparison.roughRootDia.toFixed(3),
            deltaVal: formatSigned3(formProcessThicknessComparison.deltaRootDia),
          },
        ],
      };
    }

    if (
      activeEntry.tool.toolType === 'BEVEL_FORM' &&
      activeBevelSpecs &&
      bevelProcessThicknessComparison
    ) {
      const { finishSim, roughSim } = bevelProcessThicknessComparison;
      return {
        modeLabel: `BEVEL · ${finishSim.memberType === 'GEAR' ? '기어' : '피니언'} (${finishSim.activeFlankMode})`,
        toolName: activeEntry.tool.toolName,
        partLabel,
        isInternal: false,
        module: finishSim.meanModule,
        cutType: activeBevelSpecs.cutType,
        stock: bevelProcessThicknessComparison.stock,
        pitchRadius: finishSim.meanPitchRadius,
        tipRadius: finishSim.meanTipRadius,
        finishRootRadius: finishSim.genMeanRootRadius,
        roughRootRadius: roughSim.genMeanRootRadius,
        transversePitch: Math.PI * finishSim.meanModule,
        finishProfile: finishSim.generatedSectorPath,
        roughProfile: roughSim.generatedSectorPath,
        stockPolygons: roughSim.stockPolygons,
        metrics: [
          {
            label: '현치두께 (smn)',
            finishVal: bevelProcessThicknessComparison.finishThickness.toFixed(3),
            roughVal: bevelProcessThicknessComparison.roughThickness.toFixed(3),
            deltaVal: formatSigned3(bevelProcessThicknessComparison.deltaThickness),
          },
          {
            label: '평균 치홈폭',
            finishVal: bevelProcessThicknessComparison.finishSlot.toFixed(3),
            roughVal: bevelProcessThicknessComparison.roughSlot.toFixed(3),
            deltaVal: formatSigned3(bevelProcessThicknessComparison.deltaSlot),
          },
          {
            label: '선단폭 (Pw)',
            finishVal: bevelProcessThicknessComparison.finishPointWidth.toFixed(3),
            roughVal: bevelProcessThicknessComparison.roughPointWidth.toFixed(3),
            deltaVal: formatSigned3(bevelProcessThicknessComparison.deltaPointWidth),
          },
          {
            label: '전치높이 (hw)',
            finishVal: bevelProcessThicknessComparison.finishDepth.toFixed(3),
            roughVal: bevelProcessThicknessComparison.roughDepth.toFixed(3),
            deltaVal: formatSigned3(bevelProcessThicknessComparison.deltaDepth),
          },
        ],
      };
    }

    return null;
  }, [
    activeEntry,
    activeSnapshot,
    activeHob,
    activeFormSpecs,
    activeBevelSpecs,
    processThicknessComparison,
    formProcessThicknessComparison,
    bevelProcessThicknessComparison,
  ]);

  // Protuberance vs Standard vs Finishing Target Overlay Data (for GENERATING tools)
  const activeProtuberanceOverlayData = useMemo<ProtuberanceOverlayData | null>(() => {
    if (
      !activeEntry ||
      activeEntry.tool.toolType !== 'GENERATING' ||
      !activeHob ||
      !activeSnapshot ||
      !activeTargetLive ||
      !hobLivePreview ||
      !processThicknessComparison
    ) {
      return null;
    }

    const partLabel = `${activeSnapshot.partNumber ? `[${activeSnapshot.partNumber}] ` : ''}${activeSnapshot.gearName}`;
    const pr = Math.max(0, Number(activeHob.protuberance) || 0);
    const hPr =
      pr > 0
        ? Math.max(
            0,
            Number(activeHob.protuberanceHeight) || Number((activeHob.module * 0.35).toFixed(3))
          )
        : 0;
    const stock = processThicknessComparison.stock;

    const standardSim =
      pr <= 1e-5
        ? hobLivePreview
        : simulateHobGeneration(
            {
              ...activeHob,
              protuberance: 0,
              protuberanceHeight: 0,
            },
            activeTargetLive.gearType,
            activeTargetLive.specs
          );
    const protoSim = hobLivePreview;
    const finishTargetSim = processThicknessComparison.finishSim;

    // Exact shaded undercut polygon between protuberance contour and standard (pr=0) contour
    const protoUndercutPolygons: { x: number; y: number }[][] =
      pr > 1e-5 &&
      protoSim.generatedSectorPath.length > 1 &&
      standardSim.generatedSectorPath.length > 1
        ? [
            [
              ...protoSim.generatedSectorPath,
              ...[...standardSim.generatedSectorPath].reverse(),
            ],
          ]
        : [];

    // Estimate maximum lateral root undercut depth on center-right tooth root
    let maxUndercutDepthMm = 0;
    let maxUndercutPoint: { x: number; y: number } | null = null;
    if (pr > 1e-5) {
      const halfPitchX = protoSim.transversePitch * 0.45;
      const stdRight = standardSim.generatedSectorPath
        .filter((p) => p.x >= 0 && p.x <= halfPitchX && p.y > 0)
        .map((p) => ({ x: p.x, y: p.y, r: Math.hypot(p.x, p.y), ang: Math.atan2(p.x, p.y) }))
        .sort((a, b) => a.r - b.r);

      const interpStdAng = (r: number): number | null => {
        if (stdRight.length < 2) return null;
        if (r < stdRight[0].r || r > stdRight[stdRight.length - 1].r) return null;
        for (let i = 0; i < stdRight.length - 1; i += 1) {
          const a = stdRight[i];
          const b = stdRight[i + 1];
          if (r >= a.r && r <= b.r) {
            const t = Math.abs(b.r - a.r) > 1e-9 ? (r - a.r) / (b.r - a.r) : 0;
            return a.ang + (b.ang - a.ang) * t;
          }
        }
        return null;
      };

      const protoRight = protoSim.generatedSectorPath.filter(
        (p) => p.x >= 0 && p.x <= halfPitchX && p.y > 0 && Math.hypot(p.x, p.y) <= protoSim.pitchRadius
      );
      for (const p of protoRight) {
        const r = Math.hypot(p.x, p.y);
        const stdAng = interpStdAng(r);
        if (stdAng === null) continue;
        const depth = (Math.atan2(p.x, p.y) - stdAng) * r;
        if (depth > maxUndercutDepthMm) {
          maxUndercutDepthMm = depth;
          maxUndercutPoint = p;
        }
      }
      if (!maxUndercutPoint) {
        maxUndercutPoint = protoSim.tifPointRight;
        maxUndercutDepthMm = pr;
      }
    }

    const visualTipR = Math.max(
      finishTargetSim.tipRadius,
      ...standardSim.generatedSectorPath.map((p) => p.y),
      ...protoSim.generatedSectorPath.map((p) => p.y)
    );

    const tifDelta = protoSim.genTifDia - standardSim.genTifDia;
    const tifExceedsTarget = protoSim.genTifDia > protoSim.targetTifDia + 0.02;
    const notchMargin = pr - stock;

    return {
      modeLabel: `GENERATING · ${activeHob.generatingKind ?? 'HOB'}${processThicknessComparison.isInternal ? ' (내치)' : ''}`,
      toolName: activeEntry.tool.toolName,
      partLabel,
      module: activeHob.module,
      cutType: activeHob.cutType,
      stock,
      protuberance: pr,
      protuberanceHeight: hPr,
      hobAddendum: activeHob.hobAddendum,
      hobTipRadius: activeHob.tipRadius,
      pressureAngle: activeHob.pressureAngle,
      pitchRadius: protoSim.pitchRadius,
      tipRadius: visualTipR,
      rootRadius: protoSim.rootBottomPoint.y,
      finishRootRadius: finishTargetSim.rootBottomPoint.y,
      targetTifRadius: protoSim.targetTifRadius,
      standardTifRadius: standardSim.genTifRadius,
      protoTifRadius: protoSim.genTifRadius,
      transversePitch: protoSim.transversePitch,
      standardProfile: standardSim.generatedSectorPath,
      protoProfile: protoSim.generatedSectorPath,
      finishTargetProfile: finishTargetSim.generatedSectorPath,
      protoUndercutPolygons,
      flankStockPolygons: activeHob.cutType === 'roughing' ? standardSim.stockPolygons : [],
      maxUndercutPoint,
      maxUndercutDepthMm,
      metrics: [
        {
          label: '프로튜버런스 (pr / h_pr)',
          standardVal: '0.000 / 0.000',
          protoVal: `${pr.toFixed(3)} / ${hPr.toFixed(3)}`,
          deltaVal: pr > 1e-5 ? `언더컷 ${maxUndercutDepthMm.toFixed(3)} mm` : '미적용',
          highlight: pr > 1e-5 ? 'ok' : undefined,
        },
        {
          label: 'TIF 경 (mm)',
          standardVal: standardSim.genTifDia.toFixed(3),
          protoVal: protoSim.genTifDia.toFixed(3),
          deltaVal: `${formatSigned3(tifDelta)} (목표 ${protoSim.targetTifDia.toFixed(3)})`,
          highlight: tifExceedsTarget ? 'danger' : 'ok',
        },
        {
          label: '최소 필렛 반경 R_f (mm)',
          standardVal: standardSim.minRootFilletRadius.toFixed(3),
          protoVal: protoSim.minRootFilletRadius.toFixed(3),
          deltaVal: formatSigned3(protoSim.minRootFilletRadius - standardSim.minRootFilletRadius),
        },
        {
          label: '치저경 df (mm)',
          standardVal: standardSim.genRootDia.toFixed(3),
          protoVal: protoSim.genRootDia.toFixed(3),
          deltaVal: `${formatSigned3(protoSim.genRootDia - finishTargetSim.targetRootDia)} (목표 ${finishTargetSim.targetRootDia.toFixed(3)})`,
        },
        {
          label: '연삭 단차 여유 (pr - STOCK)',
          standardVal: `STOCK ${stock.toFixed(3)}`,
          protoVal: `pr ${pr.toFixed(3)}`,
          deltaVal:
            pr <= 1e-5
              ? '프로튜버런스 미적용'
              : notchMargin >= 0.015
                ? `${formatSigned3(notchMargin)} · 단차 방지 양호`
                : notchMargin >= -0.001
                  ? `${formatSigned3(notchMargin)} · 여유 경계`
                  : `${formatSigned3(notchMargin)} · 연삭 단차 주의`,
          highlight:
            pr <= 1e-5
              ? undefined
              : notchMargin >= 0.015
                ? 'ok'
                : notchMargin >= -0.001
                  ? 'warn'
                  : 'danger',
        },
      ],
    };
  }, [
    activeEntry,
    activeHob,
    activeSnapshot,
    activeTargetLive,
    hobLivePreview,
    processThicknessComparison,
  ]);

  const handleBevelRoughThicknessKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !bevelProcessThicknessComparison) return;
    const factor = bevelProcessThicknessComparison.activeFlankMode === 'BOTH' ? 2 : 1;
    const rawDiff = val - bevelProcessThicknessComparison.finishThickness;
    const nextStock = Math.max(0, Math.round((rawDiff / factor) * 10000) / 10000);
    updateBevelSpecs({ stockPerFlank: nextStock, autoSyncBlade: true });
  };

  const handleBevelRoughSlotKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !bevelProcessThicknessComparison) return;
    const factor = bevelProcessThicknessComparison.activeFlankMode === 'BOTH' ? 2 : 1;
    const rawDiff = bevelProcessThicknessComparison.finishSlot - val;
    const nextStock = Math.max(0, Math.round((rawDiff / factor) * 10000) / 10000);
    updateBevelSpecs({ stockPerFlank: nextStock, autoSyncBlade: true });
  };

  const handleBevelRoughPointWidthKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !bevelProcessThicknessComparison) return;
    updateBevelSpecs({
      pointWidth: Math.max(0.1, Math.round(val * 10000) / 10000),
      autoSyncBlade: false,
    });
  };

  const handleBevelRoughDepthKeyIn = (val: number | '') => {
    if (typeof val !== 'number' || !Number.isFinite(val) || !activeBevelSpecs) return;
    const offset =
      bevelLivePreview?.activeFlankMode === 'OB'
        ? Number(activeBevelSpecs.obRadialOffset ?? activeBevelSpecs.radialOffset ?? 0)
        : bevelLivePreview?.activeFlankMode === 'IB'
          ? Number(activeBevelSpecs.ibRadialOffset ?? activeBevelSpecs.radialOffset ?? 0)
          : Number(activeBevelSpecs.radialOffset ?? 0);
    const nextDepth = Math.max(0.5, Math.round((val + offset) * 10000) / 10000);
    updateBevelSpecs({ cuttingDepth: nextDepth });
  };

  // OPD Change Machining Simulation (solves exact radial shift ΔE for desired OPD and previews all resulting gear metrics)
  const opdChangeSim = useMemo(() => {
    if (!activeEntry || !activeTargetLive) return null;
    const isInternal = activeTargetLive.gearType === '스플라인(IN)';

    if (activeEntry.tool.toolType === 'GENERATING' && activeHob && hobLivePreview) {
      const baseShift = activeHob.radialShift || 0;
      const baseOpd = hobLivePreview.genOverPin;
      const desiredOpd = opdSimTarget !== null ? opdSimTarget : Number(baseOpd.toFixed(3));
      const isModified = Math.abs(desiredOpd - baseOpd) > 0.0005;

      let solvedShift = baseShift;
      let simRes = hobLivePreview;

      if (isModified) {
        const evalShift = (shiftVal: number) =>
          simulateHobGeneration(
            { ...activeHob, radialShift: shiftVal },
            activeTargetLive.gearType,
            activeTargetLive.specs
          );
        // Secant / finite-difference Newton solver (4 steps -> sub-micron precision)
        let sCur = baseShift;
        let fCur = baseOpd - desiredOpd;
        for (let iter = 0; iter < 5; iter += 1) {
          if (Math.abs(fCur) < 0.0002) break;
          const eps = 0.02;
          const probe = evalShift(Math.max(-5, Math.min(5, sCur + eps)));
          const slope = (probe.genOverPin - (fCur + desiredOpd)) / eps;
          if (!Number.isFinite(slope) || Math.abs(slope) < 1e-4) break;
          const sNext = Math.max(-5, Math.min(5, sCur - fCur / slope));
          if (Math.abs(sNext - sCur) < 1e-5) {
            sCur = sNext;
            break;
          }
          sCur = sNext;
          simRes = evalShift(sCur);
          fCur = simRes.genOverPin - desiredOpd;
        }
        solvedShift = Math.round(sCur * 10000) / 10000;
        simRes = evalShift(solvedShift);
      }

      return {
        kind: 'GENERATING' as const,
        isInternal,
        baseShift,
        solvedShift,
        deltaShift: solvedShift - baseShift,
        baseOpd,
        desiredOpd,
        isModified,
        baseRootDia: hobLivePreview.genRootDia,
        simRootDia: simRes.genRootDia,
        targetRootDia: hobLivePreview.targetRootDia,
        baseTifDia: hobLivePreview.genTifDia,
        simTifDia: simRes.genTifDia,
        hasUndercut: simRes.hasUndercut,
        simOpd: simRes.genOverPin,
        baseDim: isInternal
          ? hobLivePreview.genSpaceWidthNormal
          : hobLivePreview.genToothThicknessNormal,
        simDim: isInternal ? simRes.genSpaceWidthNormal : simRes.genToothThicknessNormal,
        baseSpanWk: hobLivePreview.genSpanWk,
        simSpanWk: simRes.genSpanWk,
        spanTeethK: simRes.spanTeethK,
        baseStock: hobLivePreview.actualStockPerFlank,
        simStock: simRes.actualStockPerFlank,
        simMinR: simRes.minRootFilletRadius,
        baseWholeDepth: hobLivePreview.genWholeDepth,
        simWholeDepth: simRes.genWholeDepth,
      };
    }

    if (activeEntry.tool.toolType === 'FORM' && activeFormSpecs && formLivePreview) {
      const baseShift = activeFormSpecs.radialInfeed || 0;
      const baseOpd = formLivePreview.genOverPin;
      const desiredOpd = opdSimTarget !== null ? opdSimTarget : Number(baseOpd.toFixed(3));
      const isModified = Math.abs(desiredOpd - baseOpd) > 0.0005;

      let solvedShift = baseShift;
      let simRes = formLivePreview;

      if (isModified) {
        const evalShift = (shiftVal: number) =>
          simulateFormCutting(
            { ...activeFormSpecs, radialInfeed: shiftVal },
            activeTargetLive.gearType,
            activeTargetLive.specs
          );
        let sCur = baseShift;
        let fCur = baseOpd - desiredOpd;
        for (let iter = 0; iter < 5; iter += 1) {
          if (Math.abs(fCur) < 0.0002) break;
          const eps = 0.02;
          const probe = evalShift(Math.max(-5, Math.min(5, sCur + eps)));
          const slope = (probe.genOverPin - (fCur + desiredOpd)) / eps;
          if (!Number.isFinite(slope) || Math.abs(slope) < 1e-4) break;
          const sNext = Math.max(-5, Math.min(5, sCur - fCur / slope));
          if (Math.abs(sNext - sCur) < 1e-5) {
            sCur = sNext;
            break;
          }
          sCur = sNext;
          simRes = evalShift(sCur);
          fCur = simRes.genOverPin - desiredOpd;
        }
        solvedShift = Math.round(sCur * 10000) / 10000;
        simRes = evalShift(solvedShift);
      }

      return {
        kind: 'FORM' as const,
        isInternal,
        baseShift,
        solvedShift,
        deltaShift: solvedShift - baseShift,
        baseOpd,
        desiredOpd,
        isModified,
        baseRootDia: formLivePreview.genRootDia,
        simRootDia: simRes.genRootDia,
        targetRootDia: formLivePreview.targetRootDia,
        baseTifDia: formLivePreview.genWholeDepth,
        simTifDia: simRes.genWholeDepth,
        hasUndercut: false,
        simOpd: simRes.genOverPin,
        baseDim: isInternal
          ? formLivePreview.genSpaceWidthNormal
          : formLivePreview.genToothThicknessNormal,
        simDim: isInternal ? simRes.genSpaceWidthNormal : simRes.genToothThicknessNormal,
        baseSpanWk: formLivePreview.genSpanWk,
        simSpanWk: simRes.genSpanWk,
        spanTeethK: simRes.spanTeethK,
        baseStock: formLivePreview.actualStockPerFlank,
        simStock: simRes.actualStockPerFlank,
        simMinR: simRes.minRootFilletRadius,
        baseWholeDepth: formLivePreview.genWholeDepth,
        simWholeDepth: simRes.genWholeDepth,
      };
    }

    return null;
  }, [activeEntry, activeTargetLive, activeHob, hobLivePreview, activeFormSpecs, formLivePreview, opdSimTarget]);

  const buildDefaultToolName = (
    proc: ToolProcessType,
    gearName: string,
    elLabel: string | undefined,
    multiEl: boolean,
    bevelMember: BevelMemberType,
    bevelMethod: BevelCutterMethod,
    bevelFlank: BevelPinionFlankMode
  ) => {
    const elSuffix = multiEl && elLabel ? ` (${elLabel})` : '';
    if (proc === 'BEVEL_FORM') {
      const memberTag =
        bevelMember === 'PINION'
          ? bevelMethod === 'FACE_MILLING'
            ? `피니언-${bevelFlank}`
            : '피니언'
          : '기어';
      return `BEVEL(${memberTag})-${gearName}${elSuffix}`;
    }
    return `${TOOL_PROCESS_LABELS[proc]}-${gearName}${elSuffix}`;
  };

  // Open [+ 공구 추가] dual-mode popup (Tab 1: 등록 공구 목록 선택, Tab 2: 새 공구 생성)
  const openAddToolModal = (initialTab?: 'list' | 'create') => {
    setAddModalListTab(toolProcessTab);
    setAddModalListBevelMember(bevelMemberTab);
    setAddModalSearch('');
    setAddModalTab(initialTab ?? (totalToolCount > 0 ? 'list' : 'create'));

    const preferredGear =
      toolProcessTab === 'BEVEL_FORM'
        ? gears.find((g) => g.id === selectedGearId && g.gearType === '베벨기어') ||
          gears.find((g) => g.gearType === '베벨기어') ||
          gears.find((g) => g.id === selectedGearId) ||
          gears[0]
        : gears.find((g) => g.id === selectedGearId) || gears[0];

    if (preferredGear) {
      const els = getPartGearElements(preferredGear);
      const firstEl = els[0];
      const recStock = computeRecommendedStockByModule(firstEl?.specs.module || 2);
      const codePrefix = TOOL_PROCESS_CODE_PREFIX[toolProcessTab];
      const initMember: BevelMemberType = bevelMemberTab;
      const initMethod: BevelCutterMethod = 'FACE_MILLING';
      const initFlank: BevelPinionFlankMode = 'OB';
      setModalGearId(preferredGear.id);
      setModalElementId(firstEl?.id || '');
      setModalToolType(toolProcessTab);
      setModalBevelMember(initMember);
      setModalBevelMethod(initMethod);
      setModalBevelFlank(initFlank);
      setModalCutType('finishing');
      setModalStock(recStock);
      setModalToolName(
        buildDefaultToolName(
          toolProcessTab,
          preferredGear.gearName,
          firstEl?.label,
          els.length > 1,
          initMember,
          initMethod,
          initFlank
        )
      );
      setModalToolCode(
        `${codePrefix}${
          toolProcessTab === 'BEVEL_FORM'
            ? initMember === 'PINION'
              ? `-P${initFlank}`
              : '-G'
            : ''
        }-M${(firstEl?.specs.module || 2).toFixed(2).replace(/\.00$/, '')}`
      );
    }

    setAddModalOpen(true);
  };

  // Modal selected gear & element preview
  const modalGear = gears.find((g) => g.id === modalGearId) || gears[0] || null;
  const modalElements = useMemo(
    () => (modalGear ? getPartGearElements(modalGear) : []),
    [modalGear]
  );
  const modalElement =
    modalElements.find((el) => el.id === modalElementId) || modalElements[0] || null;
  const modalGearSnapshot = useMemo(
    () => (modalGear && modalElement ? createLinkedGearSnapshot(modalGear, modalElement) : null),
    [modalGear, modalElement]
  );

  // Picker gear & element for [+ 적용 부품 추가]
  const pickerGear = gears.find((g) => g.id === pickerGearId) || gears[0] || null;
  const pickerElements = useMemo(
    () => (pickerGear ? getPartGearElements(pickerGear) : []),
    [pickerGear]
  );
  const pickerElement =
    pickerElements.find((el) => el.id === pickerElementId) || pickerElements[0] || null;

  const handleCreateToolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalGear || !modalElement || !modalGearSnapshot) return;
    requireUnlock(() => {
      const existingList = modalGear.toolDesigns || [];
      if (existingList.length >= 30) return;

      const today = new Date().toISOString().slice(0, 10);
      const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const defaultStock = modalStock || computeRecommendedStockByModule(modalElement.specs.module);
      const hobSpecs: HobToolSpecs | undefined =
        modalToolType === 'GENERATING'
          ? createRecommendedHobSpecs(
              modalElement.gearType,
              modalElement.specs,
              modalCutType,
              modalCutType === 'roughing' ? defaultStock : computeRecommendedStockByModule(modalElement.specs.module)
            )
          : undefined;

      // Preserve default reference stock on finishing tools so STOCK(두께) & 황삭 OPD comparison works immediately
      if (hobSpecs && modalCutType === 'finishing') {
        hobSpecs.stockPerFlank = defaultStock;
      }

      const formSpecs: FormToolSpecs | undefined =
        modalToolType === 'FORM'
          ? createRecommendedFormSpecs(
              modalElement.gearType,
              modalElement.specs,
              modalCutType,
              defaultStock
            )
          : undefined;

      const bevelSpecs: BevelToolSpecs | undefined =
        modalToolType === 'BEVEL_FORM'
          ? createRecommendedBevelSpecs(
              modalElement.gearType,
              modalElement.specs,
              modalCutType,
              defaultStock,
              modalBevelMember,
              modalBevelMethod,
              modalBevelFlank
            )
          : undefined;

      const newTool: ToolDesignEntry = {
        id,
        toolType: modalToolType,
        toolName:
          modalToolName.trim().slice(0, 120) ||
          `${TOOL_PROCESS_LABELS[modalToolType]}-${modalGear.gearName}`,
        toolCode: modalToolCode.trim().slice(0, 80),
        elementId: modalElement.id,
        linkedGear: modalGearSnapshot,
        hobSpecs,
        formSpecs,
        bevelSpecs,
        note: '',
        createdAt: today,
        updatedAt: today,
      };

      onUpdateGear(modalGear.id, {
        toolDesigns: [...existingList, newTool],
      });
      setUnmatchedSelectedGearId('');
      prevSelectedGearIdRef.current = modalGear.id;
      onSelectGearId(modalGear.id);
      onChangeToolProcessTab(modalToolType);
      if (modalToolType === 'BEVEL_FORM') {
        setBevelMemberTab(modalBevelMember);
      }
      setSelectedToolId(id);
      setAddModalOpen(false);
    }, '새 공구 설계를 추가하려면 비밀번호를 입력하세요.');
  };

  const updateActiveTool = (
    updater: (tool: ToolDesignEntry) => ToolDesignEntry,
    unlockDesc = '공구 설계 정보를 수정하려면 비밀번호를 입력하세요.'
  ) => {
    if (!activeEntry) return;
    requireUnlock(() => {
      const today = new Date().toISOString().slice(0, 10);
      const nextList = (activeEntry.gear.toolDesigns || []).map((t) =>
        t.id === activeEntry.tool.id ? { ...updater(t), updatedAt: today } : t
      );
      onUpdateGear(activeEntry.gear.id, { toolDesigns: nextList });
    }, unlockDesc);
  };

  const updateHobSpecs = (patch: Partial<HobToolSpecs>) => {
    if (!activeEntry?.tool.hobSpecs) return;
    updateActiveTool((tool) => {
      const prev = tool.hobSpecs!;
      const next: HobToolSpecs = { ...prev, ...patch };

      // Keep lead angle synchronized if module / starts / outerDia / hobAddendum changed
      if (
        patch.module !== undefined ||
        patch.starts !== undefined ||
        patch.outerDia !== undefined ||
        patch.hobAddendum !== undefined
      ) {
        if (patch.leadAngle === undefined) {
          next.leadAngle = computeRecommendedHobLeadAngle(
            next.module,
            next.starts,
            next.outerDia,
            next.hobAddendum
          );
        }
      }

      const liveBacklash = activeTargetLive?.specs.backlash ?? primaryLiveElement?.specs.backlash ?? 0;

      // Ensure roughing has a positive stock when switching into roughing
      if (patch.cutType === 'roughing' && prev.cutType !== 'roughing' && next.stockPerFlank <= 0) {
        next.stockPerFlank = computeRecommendedStockByModule(next.module);
      }

      // Keep hobToothThickness synced when cutType / stockPerFlank / module changes
      if (
        (patch.cutType !== undefined ||
          patch.stockPerFlank !== undefined ||
          patch.module !== undefined) &&
        patch.hobToothThickness === undefined &&
        next.autoSyncThickness !== false
      ) {
        const effStock = next.cutType === 'roughing' ? next.stockPerFlank : 0;
        next.hobToothThickness = computeHobToothThicknessForCut(
          next.module,
          liveBacklash,
          next.cutType,
          effStock
        );
      }

      return { ...tool, hobSpecs: next };
    });
  };

  const updateFormSpecs = (patch: Partial<FormToolSpecs>) => {
    if (!activeEntry || !activeFormSpecs || !activeTargetLive) return;
    updateActiveTool((tool) => {
      const prev = tool.formSpecs || activeFormSpecs;
      const next: FormToolSpecs = { ...prev, ...patch };
      if (patch.cutType === 'roughing' && prev.cutType !== 'roughing' && next.stockPerFlank <= 0) {
        next.stockPerFlank = computeRecommendedStockByModule(next.module);
      }
      if (
        (patch.cutType !== undefined ||
          patch.stockPerFlank !== undefined ||
          patch.module !== undefined ||
          patch.pressureAngle !== undefined) &&
        patch.tipWidth === undefined &&
        next.autoSyncProfile !== false
      ) {
        const rec = createRecommendedFormSpecs(
          activeTargetLive.gearType,
          { ...activeTargetLive.specs, module: next.module, pressureAngle: next.pressureAngle },
          next.cutType,
          next.stockPerFlank,
          next.processKind
        );
        next.tipWidth = rec.tipWidth;
      }
      return { ...tool, formSpecs: next };
    });
  };

  const updateBevelSpecs = (patch: Partial<BevelToolSpecs>) => {
    if (!activeEntry || !activeBevelSpecs || !activeTargetLive) return;
    if (patch.memberType) {
      setBevelMemberTab(patch.memberType);
    }
    updateActiveTool((tool) => {
      const prev = tool.bevelSpecs || activeBevelSpecs;
      const next: BevelToolSpecs = { ...prev, ...patch };
      // Ensure pinion Face Mill always has a valid OB/IB flank mode
      if (
        (next.memberType ?? 'PINION') === 'PINION' &&
        next.cutterMethod === 'FACE_MILLING' &&
        !next.pinionFlankMode
      ) {
        next.pinionFlankMode = 'OB';
      }
      if (patch.cutType === 'roughing' && prev.cutType !== 'roughing' && next.stockPerFlank <= 0) {
        next.stockPerFlank = computeRecommendedStockByModule(activeTargetLive.specs.module);
      }
      if (
        (patch.cutType !== undefined ||
          patch.stockPerFlank !== undefined ||
          patch.innerBladeAngle !== undefined ||
          patch.outerBladeAngle !== undefined) &&
        patch.pointWidth === undefined &&
        next.autoSyncBlade !== false
      ) {
        const rec = createRecommendedBevelSpecs(
          activeTargetLive.gearType,
          activeTargetLive.specs,
          next.cutType,
          next.stockPerFlank,
          next.memberType,
          next.cutterMethod,
          next.pinionFlankMode
        );
        next.pointWidth = rec.pointWidth;
      }
      return { ...tool, bevelSpecs: next };
    });
  };

  const handleOpenAddPartPicker = () => {
    if (!activeEntry || gears.length === 0) return;
    const defaultG = gears.find((g) => g.id !== activeEntry.gear.id) || gears[0];
    const els = getPartGearElements(defaultG);
    setPickerGearId(defaultG.id);
    setPickerElementId(els[0]?.id || '');
    setAddPartPickerOpen((prev) => !prev);
  };

  const handleConfirmAddAppliedPart = () => {
    if (!activeEntry || !pickerGear || !pickerElement) return;
    const snap = createLinkedGearSnapshot(pickerGear, pickerElement);
    const key = snapshotKey(snap);
    if (appliedPartList.some((ap) => snapshotKey(ap) === key)) {
      setActiveAppliedPartKey(key);
      setAddPartPickerOpen(false);
      return;
    }
    updateActiveTool((tool) => {
      const prevExtras = tool.appliedParts || [];
      if (prevExtras.length >= 19) return tool;
      return {
        ...tool,
        appliedParts: [...prevExtras, snap],
      };
    }, '적용 부품을 추가하려면 비밀번호를 입력하세요.');
    setActiveAppliedPartKey(key);
    setAddPartPickerOpen(false);
  };

  const handleRegisterAppliedPartFromModal = (part: GearPart, element: GearElement) => {
    if (!activeEntry) return;
    const snap = createLinkedGearSnapshot(part, element);
    const key = snapshotKey(snap);
    if (appliedPartList.some((ap) => snapshotKey(ap) === key)) {
      setActiveAppliedPartKey(key);
      return;
    }
    updateActiveTool((tool) => {
      const prevExtras = tool.appliedParts || [];
      if (prevExtras.length >= 19) return tool;
      return {
        ...tool,
        appliedParts: [...prevExtras, snap],
      };
    }, '적용 부품을 추가하려면 비밀번호를 입력하세요.');
    setActiveAppliedPartKey(key);
  };

  const handleRemoveAppliedPart = (targetSnap: ToolLinkedGearSnapshot) => {
    if (!activeEntry) return;
    const targetKey = snapshotKey(targetSnap);
    if (targetKey === snapshotKey(activeEntry.tool.linkedGear)) return;
    updateActiveTool((tool) => ({
      ...tool,
      appliedParts: (tool.appliedParts || []).filter((ap) => snapshotKey(ap) !== targetKey),
    }), '적용 부품을 목록에서 제거하려면 비밀번호를 입력하세요.');
    if (activeAppliedPartKey === targetKey) {
      setActiveAppliedPartKey('');
    }
  };

  const handleDuplicateTool = (item: IndexedToolDesign) => {
    requireUnlock(() => {
      const existingList = item.gear.toolDesigns || [];
      if (existingList.length >= 30) return;
      const today = new Date().toISOString().slice(0, 10);
      const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cloned: ToolDesignEntry = {
        ...item.tool,
        id,
        toolName: `${item.tool.toolName} (복사)`.slice(0, 120),
        linkedGear: { ...item.tool.linkedGear },
        appliedParts: item.tool.appliedParts ? item.tool.appliedParts.map((ap) => ({ ...ap })) : undefined,
        hobSpecs: item.tool.hobSpecs ? { ...item.tool.hobSpecs } : undefined,
        formSpecs: item.tool.formSpecs ? { ...item.tool.formSpecs } : undefined,
        bevelSpecs: item.tool.bevelSpecs ? { ...item.tool.bevelSpecs } : undefined,
        createdAt: today,
        updatedAt: today,
      };
      onUpdateGear(item.gear.id, { toolDesigns: [...existingList, cloned] });
      setSelectedToolId(id);
    }, '공구 설계를 복사하려면 비밀번호를 입력하세요.');
  };

  const handleDeleteTool = (item: IndexedToolDesign) => {
    requireUnlock(() => {
      const nextList = (item.gear.toolDesigns || []).filter((t) => t.id !== item.tool.id);
      onUpdateGear(item.gear.id, { toolDesigns: nextList });
      if (selectedToolId === item.tool.id) {
        setSelectedToolId('');
      }
    }, '공구 설계를 삭제하려면 비밀번호를 입력하세요.');
  };

  const handleResyncGearSnapshot = () => {
    if (!activeEntry || !primaryLiveElement) return;
    updateActiveTool((tool) => {
      const nextPrimary = createLinkedGearSnapshot(activeEntry.gear, primaryLiveElement);
      const nextExtras = (tool.appliedParts || []).map((ap) => {
        const g = gears.find((item) => item.id === ap.partId);
        if (!g) return ap;
        const el = getPartGearElements(g).find((item) => item.id === ap.elementId);
        return el ? createLinkedGearSnapshot(g, el) : ap;
      });
      return {
        ...tool,
        linkedGear: nextPrimary,
        appliedParts: nextExtras.length > 0 ? nextExtras : undefined,
      };
    }, '연동된 기어 기본 정보를 최신 제원으로 업데이트하려면 비밀번호를 입력하세요.');
  };

  const handleResetRecommendedHob = () => {
    if (!activeEntry || !activeEntry.tool.hobSpecs || !activeTargetLive) return;
    const cutType = activeEntry.tool.hobSpecs.cutType;
    const stock = activeEntry.tool.hobSpecs.stockPerFlank;
    const prevKind = activeEntry.tool.hobSpecs.generatingKind;
    const recStock = stock > 0 ? stock : computeRecommendedStockByModule(activeTargetLive.specs.module);
    updateActiveTool((tool) => {
      const recommended = createRecommendedHobSpecs(
        activeTargetLive.gearType,
        activeTargetLive.specs,
        cutType,
        cutType === 'roughing' ? recStock : 0
      );
      if (prevKind) {
        recommended.generatingKind = prevKind;
      }
      if (prevKind === 'SHP') {
        const shp = recommendShaperCutterDefaults(
          activeTargetLive.gearType,
          activeTargetLive.specs,
          recommended.hobAddendum
        );
        recommended.outerDia = shp.outerDia;
        recommended.boreDia = shp.boreDia;
        recommended.hobLength = shp.cutterWidth;
        recommended.shaperCutterType = shp.shaperCutterType;
        recommended.shaperTeeth = shp.shaperTeeth;
        recommended.shaperTopAngle = shp.shaperTopAngle;
        recommended.shaperSideClearance = shp.shaperSideClearance;
        recommended.shaperReliefStroke = shp.shaperReliefStroke;
      }
      if (cutType === 'finishing') {
        recommended.stockPerFlank = recStock;
      }
      return {
        ...tool,
        linkedGear: primaryLiveElement
          ? createLinkedGearSnapshot(activeEntry.gear, primaryLiveElement)
          : tool.linkedGear,
        hobSpecs: recommended,
      };
    }, '공구 재원을 추천 치수로 초기화하려면 비밀번호를 입력하세요.');
  };

  const handleResetRecommendedForm = () => {
    if (!activeEntry || !activeFormSpecs || !activeTargetLive) return;
    const cutType = activeFormSpecs.cutType;
    const stock = activeFormSpecs.stockPerFlank;
    const recStock = stock > 0 ? stock : computeRecommendedStockByModule(activeTargetLive.specs.module);
    updateActiveTool((tool) => ({
      ...tool,
      linkedGear: primaryLiveElement
        ? createLinkedGearSnapshot(activeEntry.gear, primaryLiveElement)
        : tool.linkedGear,
      formSpecs: createRecommendedFormSpecs(
        activeTargetLive.gearType,
        activeTargetLive.specs,
        cutType,
        recStock,
        activeFormSpecs.processKind
      ),
    }), 'FORM 공구 재원을 추천 치수로 초기화하려면 비밀번호를 입력하세요.');
  };

  const handleResetRecommendedBevel = () => {
    if (!activeEntry || !activeBevelSpecs || !activeTargetLive) return;
    const cutType = activeBevelSpecs.cutType;
    const stock = activeBevelSpecs.stockPerFlank;
    const recStock = stock > 0 ? stock : computeRecommendedStockByModule(activeTargetLive.specs.module);
    updateActiveTool((tool) => ({
      ...tool,
      linkedGear: primaryLiveElement
        ? createLinkedGearSnapshot(activeEntry.gear, primaryLiveElement)
        : tool.linkedGear,
      bevelSpecs: createRecommendedBevelSpecs(
        activeTargetLive.gearType,
        activeTargetLive.specs,
        cutType,
        recStock,
        activeBevelSpecs.memberType ?? bevelMemberTab,
        activeBevelSpecs.cutterMethod,
        activeBevelSpecs.pinionFlankMode ?? 'OB'
      ),
    }), 'BEVEL 공구 재원을 추천 치수로 초기화하려면 비밀번호를 입력하세요.');
  };

  const activeProcessLabel = TOOL_PROCESS_LABELS[toolProcessTab];

  const activeGeneratingKind: GeneratingToolKind =
    activeHob?.generatingKind ?? (activeTargetLive?.gearType === '스플라인(IN)' ? 'SKYVING' : 'HOB');
  const genToolPrefix =
    activeGeneratingKind === 'SHP'
      ? '셰이퍼'
      : activeGeneratingKind === 'SKYVING'
        ? '스카이빙'
        : '호브';
  const isTargetInternal = activeTargetLive?.gearType === '스플라인(IN)';

  const renderOpdChangeSimCard = () => {
    if (!opdChangeSim) return null;
    const deltaRootFromBase = opdChangeSim.simRootDia - opdChangeSim.baseRootDia;
    const deltaRootFromTarget = opdChangeSim.simRootDia - opdChangeSim.targetRootDia;
    const deltaTifFromBase = opdChangeSim.simTifDia - opdChangeSim.baseTifDia;
    const deltaOpdFromBase = opdChangeSim.simOpd - opdChangeSim.baseOpd;
    const deltaDimFromBase = opdChangeSim.simDim - opdChangeSim.baseDim;
    return (
      <div className="flex flex-col rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/25 dark:bg-rose-950/15 p-1.5 space-y-1.5 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-1 pb-1 border-b border-rose-200/80 dark:border-rose-900/60">
          <div className="flex items-center gap-1 min-w-0">
            <Sliders className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
            <h4 className="text-[11px] font-bold text-rose-800 dark:text-rose-300 truncate">
              OPD 변경 시뮬레이션
            </h4>
          </div>
          {opdChangeSim.isModified && (
            <button
              type="button"
              onClick={() => setOpdSimTarget(null)}
              className="px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded hover:bg-rose-50 cursor-pointer shrink-0"
            >
              초기화
            </button>
          )}
        </div>

        {/* Target OPD input + Quick ± step controls (2-row layout prevents horizontal clipping) */}
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
              {opdChangeSim.isInternal ? '목표 핀간' : '목표 OPD'}
            </span>
            <CalcNumberInput
              min={1}
              max={2000}
              step={0.01}
              value={Number(opdChangeSim.desiredOpd.toFixed(3))}
              onCommit={(val) => {
                if (typeof val === 'number' && Number.isFinite(val)) {
                  setOpdSimTarget(val);
                }
              }}
              aria-label="시뮬레이션 목표 OPD 입력"
              className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] font-mono-num tabular-nums font-bold text-right bg-white dark:bg-slate-950 border border-rose-300 dark:border-rose-800 focus:border-blue-500 rounded text-rose-700 dark:text-rose-300 outline-none"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[-0.05, -0.02, 0.02, 0.05].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  setOpdSimTarget(Number((opdChangeSim.desiredOpd + delta).toFixed(3)))
                }
                title={`목표 OPD ${delta > 0 ? `+${delta}` : delta} mm`}
                className="py-0.5 text-[9.5px] font-mono font-semibold text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-700 cursor-pointer transition-colors"
              >
                {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
              </button>
            ))}
          </div>
        </div>

        {/* Impact Summary Table */}
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/80 overflow-hidden flex-1">
          <table className="w-full text-[10px] border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/90 text-[9px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-0.5 px-1.5 text-left font-semibold">항목</th>
                <th className="py-0.5 px-1.5 text-right font-semibold">변경 후</th>
                <th className="py-0.5 px-1.5 text-right font-semibold">변화 Δ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono-num tabular-nums">
              <tr className={opdChangeSim.isModified ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''}>
                <td className="py-0.5 px-1.5 font-sans font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  절입 ΔE
                </td>
                <td className="py-0.5 px-1.5 text-right font-bold text-rose-700 dark:text-rose-300">
                  {formatSigned3(opdChangeSim.solvedShift)}
                </td>
                <td className="py-0.5 px-1.5 text-right text-amber-700 dark:text-amber-400 font-semibold">
                  {formatSigned3(opdChangeSim.deltaShift)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  치저경 df
                </td>
                <td className="py-0.5 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                  {opdChangeSim.simRootDia.toFixed(3)}
                </td>
                <td
                  className={`py-0.5 px-1.5 text-right ${
                    Math.abs(deltaRootFromTarget) > 0.15
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {formatSigned3(deltaRootFromBase)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {opdChangeSim.kind === 'GENERATING' ? 'TIF 경' : '절삭깊이'}
                </td>
                <td
                  className={`py-0.5 px-1.5 text-right font-bold ${
                    opdChangeSim.hasUndercut
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {opdChangeSim.simTifDia.toFixed(3)}
                </td>
                <td className="py-0.5 px-1.5 text-right text-slate-500 dark:text-slate-400">
                  {opdChangeSim.hasUndercut ? (
                    <span className="text-rose-600 font-sans font-bold">언더컷</span>
                  ) : (
                    formatSigned3(deltaTifFromBase)
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {opdChangeSim.isInternal ? '핀간 M_Ri' : 'OPD'}
                </td>
                <td className="py-0.5 px-1.5 text-right font-bold text-blue-700 dark:text-blue-300">
                  {opdChangeSim.simOpd.toFixed(3)}
                </td>
                <td className="py-0.5 px-1.5 text-right font-semibold text-blue-600 dark:text-blue-400">
                  {formatSigned3(deltaOpdFromBase)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {opdChangeSim.isInternal ? '치홈폭 eₙ' : '치두께 sₙ'}
                </td>
                <td className="py-0.5 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                  {opdChangeSim.simDim.toFixed(3)}
                </td>
                <td className="py-0.5 px-1.5 text-right text-slate-500 dark:text-slate-400">
                  {formatSigned3(deltaDimFromBase)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Wk / ST
                </td>
                <td className="py-0.5 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                  {opdChangeSim.simSpanWk.toFixed(3)}
                </td>
                <td className="py-0.5 px-1.5 text-right font-semibold text-amber-600 dark:text-amber-400">
                  {formatSigned3(opdChangeSim.simStock)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Apply simulated radial shift ΔE back to active tool */}
        {opdChangeSim.isModified && (
          <button
            type="button"
            onClick={() => {
              if (opdChangeSim.kind === 'GENERATING') {
                updateHobSpecs({ radialShift: opdChangeSim.solvedShift });
              } else {
                updateFormSpecs({ radialInfeed: opdChangeSim.solvedShift });
              }
              setOpdSimTarget(null);
            }}
            className="w-full py-1 px-2 text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer whitespace-nowrap truncate"
          >
            절입 ΔE ({formatSigned3(opdChangeSim.solvedShift)}mm) 공구 적용
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {/* Top Bar: Unified Part Selector (PartNumber first) + Tool Process Sub-Tabs (GENERATING · FORM · BEVEL) + Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 sm:px-3 py-2 flex flex-col lg:flex-row lg:flex-wrap lg:items-center gap-2 lg:gap-2.5">
        {gears.length > 0 && (() => {
          const activePart = gears.find((g) => g.id === selectedGearId) || gears[0];
          return (
            <>
              <div className="relative group flex items-center gap-2.5 h-10 px-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors min-w-0 w-full lg:flex-1 lg:min-w-[300px] lg:max-w-[540px]">
                {(activePart.partNumber || activePart.moduleName) && (
                  <>
                    <span className="font-mono-num text-xs sm:text-[13px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                      {activePart.partNumber || activePart.moduleName}
                    </span>
                    <span aria-hidden="true" className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />
                  </>
                )}
                <span className="text-base sm:text-[19px] leading-none font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                  {activePart.gearName}
                </span>
                <ChevronDown className="w-4 h-4 ml-auto text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors shrink-0" />

                <select
                  aria-label="부품 선택"
                  value={activePart.id}
                  onChange={(e) => onSelectGearId(e.target.value)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                >
                  {gears.map((g) => (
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
            </>
          );
        })()}

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div
            role="tablist"
            aria-label="공구 방식 선택"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full"
          >
            {TOOL_PROCESS_TABS.map((proc) => {
              const active = toolProcessTab === proc;
              const count = tabCounts[proc];
              return (
                <button
                  key={proc}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setUnmatchedSelectedGearId('');
                    onChangeToolProcessTab(proc);
                    // Keep top "대상:" dropdown synced with the first matching tool in this process tab
                    const nextMatch = (() => {
                      for (const g of gears) {
                        for (const t of g.toolDesigns || []) {
                          if (t.toolType !== proc) continue;
                          if (proc === 'BEVEL_FORM' && resolveBevelMemberType(t) !== bevelMemberTab) {
                            continue;
                          }
                          if (g.id === selectedGearId) return { gear: g, tool: t };
                        }
                      }
                      for (const g of gears) {
                        for (const t of g.toolDesigns || []) {
                          if (t.toolType !== proc) continue;
                          if (proc === 'BEVEL_FORM' && resolveBevelMemberType(t) !== bevelMemberTab) {
                            continue;
                          }
                          return { gear: g, tool: t };
                        }
                      }
                      return null;
                    })();
                    if (nextMatch) {
                      setSelectedToolId(nextMatch.tool.id);
                      if (nextMatch.gear.id !== selectedGearId) {
                        prevSelectedGearIdRef.current = nextMatch.gear.id;
                        onSelectGearId(nextMatch.gear.id);
                      }
                    }
                  }}
                  style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{TOOL_PROCESS_LABELS[proc]}</span>
                  {count > 0 && (
                    <span
                      className={`font-mono-num text-[10.5px] ${
                        active ? 'opacity-80' : 'text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {toolProcessTab === 'BEVEL_FORM' && (
            <>
              <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-slate-200 dark:bg-slate-700" />
              <div
                role="tablist"
                aria-label="BEVEL 피니언/기어 구분"
                className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {(
                  [
                    { key: 'PINION', label: '피니언 (Pinion)' },
                    { key: 'GEAR', label: '기어 (Gear)' },
                  ] as Array<{ key: BevelMemberType; label: string }>
                ).map((m) => {
                  const activeM = bevelMemberTab === m.key;
                  const mCount = bevelMemberCounts[m.key];
                  return (
                    <button
                      key={m.key}
                      type="button"
                      role="tab"
                      aria-selected={activeM}
                      onClick={() => {
                        setUnmatchedSelectedGearId('');
                        setBevelMemberTab(m.key);
                        for (const g of gears) {
                          const found = (g.toolDesigns || []).find(
                            (t) => t.toolType === 'BEVEL_FORM' && resolveBevelMemberType(t) === m.key
                          );
                          if (found) {
                            setSelectedToolId(found.id);
                            if (g.id !== selectedGearId) {
                              prevSelectedGearIdRef.current = g.id;
                              onSelectGearId(g.id);
                            }
                            break;
                          }
                        }
                      }}
                      style={activeM ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        activeM
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span>{m.label}</span>
                      {mCount > 0 && (
                        <span
                          className={`font-mono-num text-[10.5px] ${
                            activeM ? 'opacity-80' : 'text-slate-400'
                          }`}
                        >
                          {mCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 lg:ml-auto shrink-0">
          <button
            type="button"
            disabled={gears.length === 0 && totalToolCount === 0}
            onClick={() => openAddToolModal()}
            title="등록된 공구 목록 선택 및 새 공구 추가"
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>공구 추가</span>
          </button>
          <button
            type="button"
            disabled={!activeEntry || Boolean(unmatchedSelectedGear)}
            onClick={() => {
              if (activeEntry) handleDeleteTool(activeEntry);
            }}
            title={
              activeEntry && !unmatchedSelectedGear
                ? `현재 선택된 공구(${activeEntry.tool.toolName}) 삭제`
                : '삭제할 공구가 없습니다'
            }
            className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>삭제</span>
          </button>
        </div>
      </div>

      {/* Unmatched Selected Part State (when user picks a part with no registered tool from top "대상:" dropdown) */}
      {unmatchedSelectedGear ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-blue-300 dark:border-blue-800 rounded-xl py-9 px-6 text-center space-y-3">
          <Wrench className="w-9 h-9 mx-auto text-blue-400 dark:text-blue-500" />
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              {unmatchedSelectedGear.partNumber && (
                <span className="font-bold">[{unmatchedSelectedGear.partNumber}]</span>
              )}
              <span>{unmatchedSelectedGear.gearName}</span>
              <span>·</span>
              <span>{unmatchedSelectedGear.gearType}</span>
              <span>·</span>
              <span>m={formatModuleVal(unmatchedSelectedGear.specs.module)}</span>
              <span>·</span>
              <span>z={unmatchedSelectedGear.specs.teeth}</span>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              선택한 부품에 등록된 공구 설계가 없습니다
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              [{unmatchedSelectedGear.gearName}] 부품의 공구를 새로 추가하거나, 기존에 등록된 다른 부품의 공구 목록을 확인할 수 있습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => openAddToolModal('create')}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{unmatchedSelectedGear.gearName} 공구 추가</span>
            </button>
            {totalToolCount > 0 && (
              <button
                type="button"
                onClick={() => openAddToolModal('list')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                <span>기존 등록 공구 선택 ({totalToolCount})</span>
              </button>
            )}
          </div>
        </div>
      ) : allTabTools.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl py-11 px-6 text-center space-y-2.5">
          <Wrench className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              [
              {toolProcessTab === 'BEVEL_FORM'
                ? `BEVEL · ${bevelMemberTab === 'PINION' ? '피니언' : '기어'}`
                : activeProcessLabel}
              ] 등록된 공구 설계가 없습니다
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {toolProcessTab === 'GENERATING'
                ? '상단 [+ 공구 추가] 버튼으로 대상 부품을 선택하면 기어 재원이 자동 저장되고, 추천 GENERATING 공구 재원과 창성 시뮬레이션이 활성화됩니다.'
                : toolProcessTab === 'BEVEL_FORM'
                ? bevelMemberTab === 'PINION'
                  ? '베벨 피니언 공구를 추가하세요. Face Mill 선택 시 OB(볼록면)와 IB(오목면) 단면 가공을 각각 설정하고 시뮬레이션할 수 있습니다.'
                  : '베벨 기어(링기어) 공구를 추가하면 Face Mill / Face Hob / Formate 공구 재원 및 커터·치홈 시뮬레이션을 확인할 수 있습니다.'
                : '상단 [+ 공구 추가] 버튼으로 대상 부품과 연동된 FORM(성형) 공구 재원 및 치홈·축방향 시뮬레이션을 시작할 수 있습니다.'}
            </p>
          </div>
          {gears.length > 0 && (
            <button
              type="button"
              onClick={() => openAddToolModal('create')}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {toolProcessTab === 'BEVEL_FORM'
                  ? `BEVEL ${bevelMemberTab === 'PINION' ? '피니언' : '기어'} 공구 추가`
                  : `${activeProcessLabel} 공구 추가`}
              </span>
            </button>
          )}
        </div>
      ) : toolProcessTab === 'GENERATING' && activeEntry && activeHob && activeSnapshot ? (
        /* =====================================================================
           GENERATING TAB: 3-COLUMN UNIFIED WORKBENCH
           Col 1 (~22.5%): Tool List + 적용 부품 추가 + 기어 재원 + 가공구분 + 공정 치형 두께 계산
           Col 2 (~31.5%): 공구 정보 (~10% 축소, 접기 가능, HOB/SHP/SKYVING) + 공구 도면
           Col 3 (~46.0%): 예상 기어 결과 (좌) + OPD 변경 시뮬레이션 (우) + 창성 화면
           ===================================================================== */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.05)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.28)] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(232px,2.5fr)_minmax(305px,3.6fr)_minmax(490px,5.9fr)] items-stretch">
          {/* COLUMN 1: Applied Part / Gear Specs / Cut Type / STOCK / Expected OPD */}
          <div className="flex flex-col min-w-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800">
            {/* 적용 부품 추가 + 기어 재원 + 가공 구분 + STOCK + 예상 OPD */}
            <div className="flex-1 p-3 flex flex-col gap-2">
              {/* Header: [적용 부품 추가]  <--->  [기어정보 동기화] */}
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenAddPartPicker}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>적용 부품 추가</span>
                </button>

                <button
                  type="button"
                  onClick={handleResyncGearSnapshot}
                  title="부품의 최신 기어설계 제원으로 저장된 기어 정보를 갱신합니다."
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>기어정보 동기화</span>
                </button>
              </div>

              {/* Inline Add Applied Part Picker */}
              {addPartPickerOpen && pickerGear && (
                <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/25 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                      이 공구를 적용할 부품 선택
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddPartPickerOpen(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <select
                    value={pickerGear.id}
                    onChange={(e) => {
                      const g = gears.find((item) => item.id === e.target.value);
                      if (!g) return;
                      setPickerGearId(g.id);
                      setPickerElementId(getPartGearElements(g)[0]?.id || '');
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                  >
                    {gears.map((g, idx) => (
                      <option key={g.id} value={g.id}>
                        {idx + 1}. {g.partNumber ? `[${g.partNumber}] ` : ''}
                        {g.gearName}
                      </option>
                    ))}
                  </select>
                  {pickerElements.length > 1 && (
                    <select
                      value={pickerElement?.id || ''}
                      onChange={(e) => setPickerElementId(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                    >
                      {pickerElements.map((el, idx) => (
                        <option key={el.id} value={el.id}>
                          #{idx + 1} {el.label} ({el.gearType}, m={el.specs.module}, z={el.specs.teeth})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleConfirmAddAppliedPart}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="w-full py-1.5 text-xs font-semibold text-white rounded hover:opacity-90 cursor-pointer"
                  >
                    적용 부품 등록
                  </button>
                </div>
              )}

              {/* Applied Parts Selector Tabs (when 2+ parts share this tool) */}
              {appliedPartList.length > 1 && (
                <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {appliedPartList.map((ap, idx) => {
                    const key = snapshotKey(ap);
                    const isCurrent = snapshotKey(activeSnapshot) === key;
                    return (
                      <div
                        key={key}
                        style={isCurrent ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`inline-flex items-center rounded-md text-[11px] font-semibold transition-colors ${
                          isCurrent
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveAppliedPartKey(key)}
                          className="px-2 py-0.5 truncate max-w-[140px] cursor-pointer"
                        >
                          {ap.gearName}
                        </button>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveAppliedPart(ap)}
                            title="적용 부품 제외"
                            className="pr-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 기어 재원 Box (접기 지원) */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                <div className="px-2 py-1 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-1.5">
                  <span className="text-[10.5px] font-bold text-slate-800 dark:text-slate-100 shrink-0">
                    기어 재원
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate flex-1 text-right">
                    {activeSnapshot.gearName}
                    {activeSnapshot.partNumber ? ` / ${activeSnapshot.partNumber}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCard('genGearSpecs')}
                    title={collapsedCards.genGearSpecs ? '기어 재원 펼치기' : '기어 재원 접기'}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer shrink-0"
                  >
                    {collapsedCards.genGearSpecs ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronUp className="w-3 h-3" />
                    )}
                  </button>
                </div>
                {collapsedCards.genGearSpecs ? (
                  <div className="px-2 py-1 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {activeSnapshot.gearType} · m={formatModuleVal(activeSnapshot.module)} · z={activeSnapshot.teeth} · PCD {activeSnapshot.pitchDia.toFixed(2)}
                  </div>
                ) : (
                <div className="p-2 grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10.5px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">종류</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {activeSnapshot.gearType}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">모듈 m</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatModuleVal(activeSnapshot.module)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">잇수 z</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.teeth}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">압력각 α</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.pressureAngle.toFixed(2)}°
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">비틀림 β</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.helixAngle.toFixed(2)}°
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">전위 x</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.profileShift.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">P.C.D</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.pitchDia.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">{isTargetInternal ? '내경 da' : '외경 da'}</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.outerDia.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">목표 df</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.rootDia.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">목표 TIF</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.tifDia.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">{isTargetInternal ? '치홈폭 e' : '치두께 s'}</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.toothThickness.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">측정핀 dp</span>
                    <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {activeSnapshot.measurePinDia.toFixed(3)}
                    </span>
                  </div>
                </div>
                )}
              </div>

              {/* GENERATING 가공 구분 (완성 / 황삭) */}
              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
                  GENERATING 가공 구분 (완성 / 황삭)
                </label>
                <div className="grid grid-cols-2 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                  <button
                    type="button"
                    onClick={() => updateHobSpecs({ cutType: 'finishing' })}
                    style={activeHob.cutType === 'finishing' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activeHob.cutType === 'finishing'
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    완성 (Finishing)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateHobSpecs({ cutType: 'roughing' })}
                    className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activeHob.cutType === 'roughing'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    황삭 (Roughing)
                  </button>
                </div>
              </div>

              {/* 공정 치형 두께 계산 (STOCK + 완성/황삭/차이 4열 테이블) */}
              {processThicknessComparison && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      공정 치형 두께 계산
                    </span>
                    <button
                      type="button"
                      onClick={() => setToothOverlayOpen(true)}
                      title="완성 / 황삭 치형 단면 중첩 비교"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Layers className="w-3 h-3" />
                      <span>단면 중첩</span>
                    </button>
                    <div className="relative w-[74px] shrink-0" title="편측 STOCK (mm)">
                      <CalcNumberInput
                        min={0}
                        max={2}
                        step={0.01}
                        value={processThicknessComparison.stock}
                        onCommit={(val) =>
                          updateHobSpecs({
                            stockPerFlank:
                              typeof val === 'number'
                                ? Math.max(0, Math.round(val * 10000) / 10000)
                                : 0,
                            autoSyncThickness: true,
                          })
                        }
                        aria-label="편측 STOCK (mm)"
                        className={`w-full pr-6 pl-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right rounded-md border outline-none ${
                          activeHob.cutType === 'roughing'
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-slate-900 dark:text-slate-100'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                        }`}
                      />
                      <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400">
                        mm
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
                    <table className="w-full table-fixed border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-cyan-900 dark:bg-cyan-950 text-white">
                          <th className="w-[22%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                            구 분
                          </th>
                          <th className="w-[25%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                            완성
                          </th>
                          <th className="w-[29%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                            황삭
                          </th>
                          <th className="w-[24%] py-1.5 px-1 text-center font-bold">
                            차이
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-700 font-mono-num tabular-nums">
                        {/* Row 1: 치두께 / 치홈폭 (황삭 KEYIN · 4항목 상호 연동) */}
                        <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                          <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                            {processThicknessComparison.isInternal ? '치홈폭' : '치두께'}
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                            {processThicknessComparison.finishThickness.toFixed(3)}
                          </td>
                          <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                            <CalcNumberInput
                              min={0.1}
                              max={100}
                              step={0.01}
                              value={Number(processThicknessComparison.roughThickness.toFixed(3))}
                              onCommit={handleRoughThicknessKeyIn}
                              aria-label="황삭 치두께 입력"
                              title="황삭 치두께/치홈폭 직접 입력 (STOCK · 예상 OPD · 걸치기 상호 연동)"
                              className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-amber-700 dark:text-amber-400">
                            {formatSigned3(processThicknessComparison.deltaThickness)}
                          </td>
                        </tr>

                        {/* Row 2: 예상 OPD / 핀간 (황삭 KEYIN · 4항목 상호 연동) */}
                        <tr className="bg-white dark:bg-slate-900/40">
                          <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 leading-tight">
                            {processThicknessComparison.isInternal ? (
                              <>
                                예상
                                <br />
                                핀간
                              </>
                            ) : (
                              <>
                                예상
                                <br />
                                OPD
                              </>
                            )}
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                            {processThicknessComparison.finishOpd.toFixed(3)}
                          </td>
                          <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                            <CalcNumberInput
                              min={1}
                              max={2000}
                              step={0.01}
                              value={Number(processThicknessComparison.roughOpd.toFixed(3))}
                              onCommit={handleRoughOpdKeyIn}
                              aria-label="황삭 예상 OPD 입력"
                              title="황삭 예상 OPD 직접 입력 (치두께 · STOCK · 걸치기 상호 연동)"
                              className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-blue-700 dark:text-blue-300 outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-blue-700 dark:text-blue-400">
                            {formatSigned3(processThicknessComparison.deltaOpd)}
                          </td>
                        </tr>

                        {/* Row 3: 걸치기 Wk (황삭 KEYIN · 4항목 상호 연동) */}
                        <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                          <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                            걸치기
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                            {processThicknessComparison.finishSpanWk.toFixed(3)}
                          </td>
                          <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                            <CalcNumberInput
                              min={0.5}
                              max={2000}
                              step={0.01}
                              value={Number(processThicknessComparison.roughSpanWk.toFixed(3))}
                              onCommit={handleRoughSpanWkKeyIn}
                              aria-label="황삭 걸치기 치수 입력"
                              title="황삭 걸치기 치수(Wk) 직접 입력 (STOCK · 치두께 · 예상 OPD 상호 연동)"
                              className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-slate-700 dark:text-slate-300">
                            {formatSigned3(processThicknessComparison.deltaSpanWk)}
                          </td>
                        </tr>

                        {/* Row 4: 치저경 df (황삭 KEYIN · 호브 치끝 높이 ha0 연동) */}
                        <tr className="bg-white dark:bg-slate-900/40">
                          <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                            치저경
                          </td>
                          <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                            {processThicknessComparison.finishRootDia.toFixed(3)}
                          </td>
                          <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                            <CalcNumberInput
                              min={1}
                              max={3000}
                              step={0.01}
                              value={Number(processThicknessComparison.roughRootDia.toFixed(3))}
                              onCommit={handleRoughRootDiaKeyIn}
                              aria-label="황삭 치저경 입력"
                              title="황삭 치저경(df) 직접 입력 (호브 치끝 높이 h_a0 자동 연동)"
                              className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                            />
                          </td>
                          <td
                            className={`py-1 px-1 text-right font-semibold ${
                              Math.abs(processThicknessComparison.deltaRootDia) > 0.005
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {formatSigned3(processThicknessComparison.deltaRootDia)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* COLUMN 2: 공구 정보 (~10% 축소, 접기 가능, HOB/SHP/SKYVING) + 공구 도면 */}
          <div className="p-3 flex flex-col gap-2 min-w-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800">
            {/* Header: Row 1 [공구 정보 + 접기 + 이름/번호] <---> [다른기어적용], Row 2 [동기화/추천치수] <---> [HOB|SHP|SKYVING] */}
            <div className="space-y-1.5 pb-1.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleCard('genToolInfo')}
                    title={collapsedCards.genToolInfo ? '공구 정보 펼치기' : '공구 정보 접기'}
                    className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded cursor-pointer shrink-0"
                  >
                    {collapsedCards.genToolInfo ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    공구 정보
                  </h3>
                  <input
                    type="text"
                    value={activeEntry.tool.toolName}
                    maxLength={120}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateActiveTool((t) => ({ ...t, toolName: v }));
                    }}
                    aria-label="공구명"
                    className="text-xs font-bold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 outline-none text-slate-800 dark:text-slate-100 min-w-0 flex-1 max-w-[140px] truncate"
                  />
                  <input
                    type="text"
                    value={activeEntry.tool.toolCode || ''}
                    maxLength={80}
                    placeholder="공구번호"
                    onChange={(e) => {
                      const v = e.target.value;
                      updateActiveTool((t) => ({ ...t, toolCode: v }));
                    }}
                    aria-label="공구번호"
                    className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 w-20 shrink-0"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setApplyOtherGearOpen(true)}
                  title="현재 공구로 다른 기어를 가공했을 때의 결과를 시뮬레이션합니다."
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>다른기어적용</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleResyncGearSnapshot}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span>기어정보 동기화</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetRecommendedHob}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>추천치수 재적용</span>
                  </button>
                </div>

                {/* GENERATING 공구 종류 선택 (HOB / SHP / SKYVING) */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 gap-0.5 shrink-0"
                  role="tablist"
                  aria-label="GENERATING 공구 종류 선택"
                >
                  {(['HOB', 'SHP', 'SKYVING'] as GeneratingToolKind[]).map((kind) => {
                    const active = activeGeneratingKind === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          if (kind === 'SHP' && activeGeneratingKind !== 'SHP' && activeTargetLive) {
                            const shp = recommendShaperCutterDefaults(
                              activeTargetLive.gearType,
                              activeTargetLive.specs,
                              activeHob.hobAddendum
                            );
                            const needsBodyAdapt =
                              activeHob.shaperTeeth === undefined || activeHob.hobLength >= 55;
                            updateHobSpecs({
                              generatingKind: 'SHP',
                              shaperCutterType: activeHob.shaperCutterType ?? shp.shaperCutterType,
                              shaperTeeth: activeHob.shaperTeeth ?? shp.shaperTeeth,
                              shaperTopAngle: activeHob.shaperTopAngle ?? shp.shaperTopAngle,
                              shaperSideClearance:
                                activeHob.shaperSideClearance ?? shp.shaperSideClearance,
                              shaperReliefStroke:
                                activeHob.shaperReliefStroke ?? shp.shaperReliefStroke,
                              ...(needsBodyAdapt
                                ? {
                                    outerDia: shp.outerDia,
                                    boreDia: shp.boreDia,
                                    hobLength: shp.cutterWidth,
                                  }
                                : {}),
                            });
                          } else {
                            updateHobSpecs({ generatingKind: kind });
                          }
                        }}
                        style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                          active
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {kind}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {collapsedCards.genToolInfo ? (
              <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[10.5px] font-mono tabular-nums text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1.5">
                <span>
                  <strong className="text-blue-700 dark:text-blue-300">{activeGeneratingKind}</strong> · mₙ={formatModuleVal(activeHob.module)} · α={activeHob.pressureAngle.toFixed(1)}° ·{' '}
                  {activeGeneratingKind === 'SHP'
                    ? `z₀=${activeHob.shaperTeeth ?? Math.max(12, Math.round(activeHob.outerDia / Math.max(0.4, activeHob.module)))} · ${
                        activeHob.shaperCutterType === 'shank'
                          ? '생크형'
                          : activeHob.shaperCutterType === 'bell'
                            ? '벨형'
                            : '디스크형'
                      }`
                    : `Ø${activeHob.outerDia}×L${activeHob.hobLength}`}
                </span>
                <span>
                  s₀={activeHob.hobToothThickness.toFixed(3)} · ΔE={formatSigned3(activeHob.radialShift)}
                </span>
              </div>
            ) : (
            <>
            {/* GENERATING Dimensions Input Grid (Compact 2-col Excel-cell sheet) */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800">
                <ToolSpecCell label="모듈(mₙ)" title={`${genToolPrefix} 모듈 mₙ (mm)`}>
                  <CalcNumberInput
                    min={0.1}
                    max={30}
                    step={0.0001}
                    decimals={4}
                    value={activeHob.module}
                    excelCell={{ grid: 'tool-gen', row: 0, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        module:
                          typeof val === 'number'
                            ? Math.round(val * 10000) / 10000
                            : activeHob.module,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell label="압력각(αₙ)" title="압력각 αₙ (°)">
                  <CalcNumberInput
                    min={10}
                    max={45}
                    step={0.1}
                    value={activeHob.pressureAngle}
                    excelCell={{ grid: 'tool-gen', row: 0, col: 1 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        pressureAngle: typeof val === 'number' ? val : activeHob.pressureAngle,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell label="외경(Dₐ)" title={`${genToolPrefix} 외경 Dₐ (mm)`}>
                  <CalcNumberInput
                    min={10}
                    max={400}
                    step={1}
                    value={activeHob.outerDia}
                    excelCell={{ grid: 'tool-gen', row: 1, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        outerDia: typeof val === 'number' ? val : activeHob.outerDia,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell
                  label={
                    activeGeneratingKind === 'SHP' && activeHob.shaperCutterType === 'shank' ? (
                      <>
                        생크경(d<sub>s</sub>)
                      </>
                    ) : (
                      <>
                        내경(d<sub>b</sub>)
                      </>
                    )
                  }
                  title={
                    activeGeneratingKind === 'SHP' && activeHob.shaperCutterType === 'shank'
                      ? '생크 셰이퍼 커터 생크 외경 d_s (mm)'
                      : '내경 / 아버경 d_b (mm)'
                  }
                >
                  <CalcNumberInput
                    min={6}
                    max={120}
                    step={0.25}
                    value={activeHob.boreDia}
                    excelCell={{ grid: 'tool-gen', row: 1, col: 1 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        boreDia: typeof val === 'number' ? val : activeHob.boreDia,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell
                  label={
                    activeGeneratingKind === 'HOB'
                      ? '전장(L)'
                      : activeGeneratingKind === 'SHP'
                        ? '커터폭(L)'
                        : '폭(L)'
                  }
                  title={
                    activeGeneratingKind === 'HOB'
                      ? '호브 전장 L (mm)'
                      : activeGeneratingKind === 'SHP'
                        ? '셰이퍼 커터 폭 Width (mm)'
                        : `${genToolPrefix} 폭 L (mm)`
                  }
                >
                  <CalcNumberInput
                    min={10}
                    max={400}
                    step={1}
                    value={activeHob.hobLength}
                    excelCell={{ grid: 'tool-gen', row: 2, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        hobLength: typeof val === 'number' ? val : activeHob.hobLength,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                {activeGeneratingKind === 'SHP' ? (
                  <>
                    <ToolSpecCell
                      label="커터형식"
                      title="기어 셰이퍼 커터 형식 (DIN 1825 디스크형 / DIN 1828 생크형 / DIN 1826 벨형)"
                      valueWidth="wide"
                    >
                      <div className="inline-flex items-stretch w-full divide-x divide-slate-200 dark:divide-slate-800">
                        {(
                          [
                            { id: 'disc', label: '디스크' },
                            { id: 'shank', label: '생크' },
                            { id: 'bell', label: '벨형' },
                          ] as Array<{ id: ShaperCutterType; label: string }>
                        ).map((opt) => {
                          const curType = activeHob.shaperCutterType ?? 'disc';
                          const isAct = curType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateHobSpecs({ shaperCutterType: opt.id })}
                              style={
                                isAct ? { backgroundColor: 'var(--agear-accent)' } : undefined
                              }
                              className={`flex-1 px-1 text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                isAct
                                  ? 'text-white'
                                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </ToolSpecCell>

                    <ToolSpecCell
                      label={
                        <>
                          커터잇수(z<sub>0</sub>)
                        </>
                      }
                      title="피니언 셰이퍼 커터 잇수 z₀ (변경 시 피치경·외경 자동 연동)"
                    >
                      <CalcNumberInput
                        min={8}
                        max={120}
                        step={1}
                        decimals={0}
                        value={
                          activeHob.shaperTeeth ??
                          Math.max(12, Math.round(activeHob.outerDia / Math.max(0.4, activeHob.module)))
                        }
                        excelCell={{ grid: 'tool-gen', row: 3, col: 0 }}
                        onCommit={(val) => {
                          const nextZ =
                            typeof val === 'number'
                              ? Math.max(8, Math.min(120, Math.round(val)))
                              : activeHob.shaperTeeth ?? 24;
                          const betaRad =
                            ((activeTargetLive?.specs.helixAngle || 0) * Math.PI) / 180;
                          const mt = activeHob.module / Math.max(0.5, Math.cos(betaRad));
                          const nextOuter = Math.round((nextZ * mt + 2 * activeHob.hobAddendum) * 1000) / 1000;
                          updateHobSpecs({
                            shaperTeeth: nextZ,
                            outerDia: nextOuter,
                          });
                        }}
                        className={TOOL_CELL_INPUT_CLASS}
                      />
                    </ToolSpecCell>

                    <ToolSpecCell
                      label="피치경/방향"
                      title="셰이퍼 커터 피치경 d₀ (= m_t × z₀) 및 비틀림 방향"
                      valueWidth="wide"
                    >
                      <div className="flex items-stretch w-full divide-x divide-slate-200 dark:divide-slate-800">
                        <span className="flex-1 min-w-0 px-1.5 flex items-center justify-end text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200 bg-slate-50/60 dark:bg-slate-900/40">
                          {(() => {
                            const z0 =
                              activeHob.shaperTeeth ??
                              Math.max(
                                12,
                                Math.round(activeHob.outerDia / Math.max(0.4, activeHob.module))
                              );
                            const betaRad =
                              ((activeTargetLive?.specs.helixAngle || 0) * Math.PI) / 180;
                            const d0 = (z0 * activeHob.module) / Math.max(0.5, Math.cos(betaRad));
                            return `Ø${d0.toFixed(2)}`;
                          })()}
                        </span>
                        <div className="inline-flex items-stretch shrink-0">
                          {(['RH', 'LH'] as const).map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() => updateHobSpecs({ hand: h })}
                              style={
                                activeHob.hand === h
                                  ? { backgroundColor: 'var(--agear-accent)' }
                                  : undefined
                              }
                              className={`px-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                activeHob.hand === h
                                  ? 'text-white'
                                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {h}
                            </button>
                          ))}
                        </div>
                      </div>
                    </ToolSpecCell>

                    <ToolSpecCell
                      label="상면/측면각"
                      title="상면 경사각(Top Angle, °) / 측면 여유각(Side Clearance, °)"
                      valueWidth="wide"
                    >
                      <div className="flex items-stretch w-full divide-x divide-slate-200 dark:divide-slate-800">
                        <CalcNumberInput
                          min={0}
                          max={15}
                          step={0.5}
                          decimals={1}
                          value={activeHob.shaperTopAngle ?? 5.0}
                          onCommit={(val) =>
                            updateHobSpecs({
                              shaperTopAngle:
                                typeof val === 'number' ? val : activeHob.shaperTopAngle ?? 5.0,
                            })
                          }
                          className={`${TOOL_CELL_INPUT_CLASS} flex-1 min-w-0`}
                        />
                        <CalcNumberInput
                          min={0}
                          max={10}
                          step={0.25}
                          decimals={1}
                          value={activeHob.shaperSideClearance ?? 2.0}
                          onCommit={(val) =>
                            updateHobSpecs({
                              shaperSideClearance:
                                typeof val === 'number'
                                  ? val
                                  : activeHob.shaperSideClearance ?? 2.0,
                            })
                          }
                          className={`${TOOL_CELL_INPUT_CLASS} flex-1 min-w-0`}
                        />
                      </div>
                    </ToolSpecCell>

                    <ToolSpecCell
                      label="복귀후퇴량"
                      title="상승 복귀 행정(Return Stroke) 시 커터 반경방향 후퇴량 Relief (mm)"
                    >
                      <CalcNumberInput
                        min={0}
                        max={3}
                        step={0.1}
                        decimals={2}
                        value={activeHob.shaperReliefStroke ?? 0.5}
                        onCommit={(val) =>
                          updateHobSpecs({
                            shaperReliefStroke:
                              typeof val === 'number' ? val : activeHob.shaperReliefStroke ?? 0.5,
                          })
                        }
                        className={TOOL_CELL_INPUT_CLASS}
                      />
                    </ToolSpecCell>
                  </>
                ) : (
                  <>
                    <ToolSpecCell label="줄수/방향" title="줄수 z₀ / 방향" valueWidth="wide">
                      <div className="flex items-stretch w-full divide-x divide-slate-200 dark:divide-slate-800">
                        <select
                          value={activeHob.starts}
                          onChange={(e) => updateHobSpecs({ starts: Number(e.target.value) })}
                          className="flex-1 min-w-0 px-1 text-[11px] font-mono bg-transparent text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                        >
                          {[1, 2, 3, 4].map((n) => (
                            <option key={n} value={n}>
                              {n}줄
                            </option>
                          ))}
                        </select>
                        <div className="inline-flex items-stretch shrink-0">
                          {(['RH', 'LH'] as const).map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() => updateHobSpecs({ hand: h })}
                              style={
                                activeHob.hand === h
                                  ? { backgroundColor: 'var(--agear-accent)' }
                                  : undefined
                              }
                              className={`px-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                activeHob.hand === h
                                  ? 'text-white'
                                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {h}
                            </button>
                          ))}
                        </div>
                      </div>
                    </ToolSpecCell>

                    <ToolSpecCell label="홈수" title="홈수 (Gashes)">
                      <CalcNumberInput
                        min={4}
                        max={32}
                        step={1}
                        decimals={0}
                        value={activeHob.gashes}
                        excelCell={{ grid: 'tool-gen', row: 3, col: 0 }}
                        onCommit={(val) =>
                          updateHobSpecs({
                            gashes:
                              typeof val === 'number'
                                ? Math.max(4, Math.round(val))
                                : activeHob.gashes,
                          })
                        }
                        className={TOOL_CELL_INPUT_CLASS}
                      />
                    </ToolSpecCell>

                    <ToolSpecCell label="리드각(γ₀)" title="리드각 γ₀ (°)">
                      <CalcNumberInput
                        min={0.1}
                        max={30}
                        step={0.01}
                        value={activeHob.leadAngle}
                        excelCell={{ grid: 'tool-gen', row: 3, col: 1 }}
                        onCommit={(val) =>
                          updateHobSpecs({
                            leadAngle: typeof val === 'number' ? val : activeHob.leadAngle,
                          })
                        }
                        className={TOOL_CELL_INPUT_CLASS}
                      />
                    </ToolSpecCell>
                  </>
                )}

                <ToolSpecCell label="치끝R(ρₐ₀)" title="치끝 R ρₐ₀ (mm)">
                  <CalcNumberInput
                    min={0.01}
                    max={10}
                    step={0.005}
                    value={activeHob.tipRadius}
                    excelCell={{ grid: 'tool-gen', row: 4, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        tipRadius: typeof val === 'number' ? val : activeHob.tipRadius,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell label="치끝(hₐ₀)" title="치끝 높이 hₐ₀ (mm)">
                  <CalcNumberInput
                    min={0.1}
                    max={40}
                    step={0.001}
                    value={activeHob.hobAddendum}
                    excelCell={{ grid: 'tool-gen', row: 4, col: 1 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        hobAddendum: typeof val === 'number' ? val : activeHob.hobAddendum,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell
                  label={
                    <>
                      치뿌리(h<sub>f0</sub>)
                    </>
                  }
                  title="치뿌리 높이 h_f0 (mm)"
                >
                  <CalcNumberInput
                    min={0.1}
                    max={40}
                    step={0.001}
                    value={activeHob.hobDedendum}
                    excelCell={{ grid: 'tool-gen', row: 5, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        hobDedendum: typeof val === 'number' ? val : activeHob.hobDedendum,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell label="전치높이(h₀)" title="전치높이 h₀ (mm)" shaded>
                  <div className="w-full h-full px-1.5 flex items-center justify-end text-[11px] font-mono-num tabular-nums text-slate-600 dark:text-slate-300">
                    {(activeHob.hobAddendum + activeHob.hobDedendum).toFixed(3)}
                  </div>
                </ToolSpecCell>

                <ToolSpecCell
                  label="치두께(s₀)"
                  title="기준 치두께 s₀ (mm)"
                  extra={
                    <label className="inline-flex items-center gap-0.5 text-[9.5px] text-slate-400 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={activeHob.autoSyncThickness !== false}
                        onChange={(e) => updateHobSpecs({ autoSyncThickness: e.target.checked })}
                        className="w-3 h-3 rounded border-slate-300"
                      />
                      <span>자동</span>
                    </label>
                  }
                >
                  <CalcNumberInput
                    min={0.1}
                    max={60}
                    step={0.001}
                    value={activeHob.hobToothThickness}
                    excelCell={{ grid: 'tool-gen', row: 6, col: 0 }}
                    onCommit={(val) =>
                      updateHobSpecs({
                        hobToothThickness:
                          typeof val === 'number' ? val : activeHob.hobToothThickness,
                        autoSyncThickness: false,
                      })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell label="절입(ΔE)" title="절입 보정 ΔE (mm)">
                  <CalcNumberInput
                    min={-5}
                    max={5}
                    step={0.005}
                    value={activeHob.radialShift}
                    excelCell={{ grid: 'tool-gen', row: 6, col: 1 }}
                    onCommit={(val) =>
                      updateHobSpecs({ radialShift: typeof val === 'number' ? val : 0 })
                    }
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>

                <ToolSpecCell
                  label="프로튜버런스(pr)"
                  title="호브 치끝 프로튜버런스 돌출량 (mm) — 이뿌리 언더컷 형성"
                  extra={
                    <button
                      type="button"
                      onClick={() => setProtoGuideOpen(true)}
                      title="프로튜버런스 추가 항목 · 도식 안내 보기"
                      className="inline-flex items-center justify-center w-4 h-4 rounded text-violet-600 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer shrink-0 transition-colors"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                    </button>
                  }
                >
                  <CalcNumberInput
                    min={0}
                    max={1}
                    step={0.005}
                    value={activeHob.protuberance}
                    excelCell={{ grid: 'tool-gen', row: 7, col: 0 }}
                    onCommit={(val) => {
                      const p = typeof val === 'number' ? Math.max(0, val) : 0;
                      updateHobSpecs({
                        protuberance: p,
                        protuberanceHeight:
                          p > 0 && activeHob.protuberanceHeight <= 0
                            ? Number((activeHob.module * 0.35).toFixed(3))
                            : activeHob.protuberanceHeight,
                      });
                    }}
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>
                <ToolSpecCell
                  label="돌출높이(h_pr)"
                  title="호브 치끝으로부터 프로튜버런스 경사 높이 (mm) — 높이 입력 시 돌출량(pr) 초기 추천값 자동 적용"
                >
                  <CalcNumberInput
                    min={0}
                    max={Math.max(2, activeHob.hobAddendum * 0.85)}
                    step={0.01}
                    value={activeHob.protuberanceHeight}
                    excelCell={{ grid: 'tool-gen', row: 7, col: 1 }}
                    onCommit={(val) => {
                      const hPr = typeof val === 'number' ? Math.max(0, val) : 0;
                      const autoPr =
                        hPr > 0 && activeHob.protuberance <= 0
                          ? computeRecommendedProtuberanceByHeight(
                              hPr,
                              activeHob.module,
                              activeHob.pressureAngle,
                              activeHob.stockPerFlank
                            )
                          : activeHob.protuberance;
                      updateHobSpecs({
                        protuberanceHeight: hPr,
                        protuberance: autoPr,
                      });
                    }}
                    className={TOOL_CELL_INPUT_CLASS}
                  />
                </ToolSpecCell>
              </div>
            </div>

            {/* Compact Note Line */}
            <div>
              <input
                type="text"
                maxLength={2000}
                value={activeEntry.tool.note || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  updateActiveTool((t) => ({ ...t, note: val }));
                }}
                placeholder="공구 메모 / 코팅·절삭조건 비고 (예: TiAlN, Vc=140 m/min)"
                className="w-full px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 placeholder:text-slate-400 outline-none focus:border-blue-500"
              />
            </div>

            </>
            )}

            {/* 공구 도면 (Live Parametric CAD SVG · 접기 + 확대 + 프로튜버런스 중첩 + 가공검토 팝업 지원) */}
            <div className="space-y-1 pt-1.5 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 min-w-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => toggleCard('genToolDrawing')}
                      title={collapsedCards.genToolDrawing ? '공구 도면 펼치기' : '공구 도면 접기'}
                      className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded cursor-pointer"
                    >
                      {collapsedCards.genToolDrawing ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <h4 className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      공구 도면 ({activeGeneratingKind})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setProtoOverlayOpen(true)}
                      title="프로튜버런스(Protuberance) 적용 시 가공 결과를 표준 공구 및 완성 치형과 단면 중첩 비교"
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer transition-colors whitespace-nowrap ${
                        activeHob.protuberance > 0
                          ? 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border-violet-300 dark:border-violet-700 hover:bg-violet-100 dark:hover:bg-violet-900/50'
                          : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:bg-violet-50 dark:hover:bg-violet-950/30 hover:text-violet-700 dark:hover:text-violet-300 hover:border-violet-200 dark:hover:border-violet-800'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      <span>
                        {activeHob.protuberance > 0
                          ? `프로튜버런스 (${activeHob.protuberance.toFixed(2)})`
                          : '프로튜버런스 중첩'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProtoGuideOpen(true)}
                      title="프로튜버런스(Protuberance) 추가 항목 및 도식 안내 팝업"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 hover:border-violet-300 dark:hover:border-violet-700 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>도식</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMachiningReviewOpen(true)}
                    title="등면적 가공 PASS 계산 및 엑셀 내보내기 팝업 열기"
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold text-white rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <Sliders className="w-3 h-3" />
                    <span>가공검토</span>
                    <span className="font-mono-num text-[9.5px] opacity-85">
                      {activeHob.passes ?? 3}P
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {activeGeneratingKind === 'SHP'
                      ? `z₀=${activeHob.shaperTeeth ?? Math.max(12, Math.round(activeHob.outerDia / Math.max(0.4, activeHob.module)))} · Ø${activeHob.outerDia} × W${activeHob.hobLength} · ${
                          activeHob.shaperCutterType === 'shank' ? 'd_s' : 'd_b'
                        } Ø${activeHob.boreDia}`
                      : `Ø${activeHob.outerDia} × L${activeHob.hobLength} · d_b Ø${activeHob.boreDia}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDrawingModalOpen(true)}
                    title="공구 도면 크게 보기 (확대/이동)"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer transition-colors"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>확대</span>
                  </button>
                </div>
              </div>
              {!collapsedCards.genToolDrawing && (
                <div
                  onClick={() => setDrawingModalOpen(true)}
                  title="클릭하여 공구 도면 확대 보기"
                  className="cursor-zoom-in transition-opacity hover:opacity-95"
                >
                  <HobToolDrawingSvg hobSpecs={activeHob} />
                </div>
              )}
            </div>
          </div>

          {/* COLUMN 3: 예상 기어 결과 (좌) + OPD 변경 가공 시뮬레이션 (우) + 창성 화면 */}
          <div className="p-3 flex flex-col gap-2 min-w-0">
            {/* 3-A. 예상 기어 결과 (폭 축소) + 우측 OPD 변경 가공 시뮬레이션 */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(220px,1.02fr)_minmax(215px,0.98fr)] gap-2 items-stretch">
              <div className="flex flex-col space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    예상 기어 결과
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {activeSnapshot.gearName} ·{' '}
                    {activeHob.cutType === 'roughing' ? '황삭' : '완성'}
                  </span>
                </div>

                {hobLivePreview && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden flex-1">
                    <table className="w-full text-[10px] border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/70 text-[9px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-0.5 px-1.5 text-left font-semibold">항목</th>
                          <th className="py-0.5 px-1.5 text-right font-semibold">예상</th>
                          <th className="py-0.5 px-1.5 text-right font-semibold">목표 / Δ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            치저경 df
                          </td>
                          <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                            {hobLivePreview.genRootDia.toFixed(3)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {hobLivePreview.targetRootDia.toFixed(3)}{' '}
                            <span
                              className={
                                Math.abs(hobLivePreview.deltaRootDia) > 0.15
                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                  : ''
                              }
                            >
                              ({formatSigned3(hobLivePreview.deltaRootDia)})
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            TIF 경
                          </td>
                          <td
                            className={`py-1 px-1.5 text-right font-bold ${
                              hobLivePreview.hasUndercut
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {hobLivePreview.genTifDia.toFixed(3)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {hobLivePreview.hasUndercut ? (
                              <span className="text-rose-600 dark:text-rose-400 font-sans font-semibold">
                                언더컷
                              </span>
                            ) : (
                              `${hobLivePreview.targetTifDia.toFixed(3)} (${formatSigned3(
                                hobLivePreview.deltaTifDia
                              )})`
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {isTargetInternal ? '핀간 M_Ri' : 'OPD'}
                          </td>
                          <td className="py-1 px-1.5 text-right font-bold text-blue-700 dark:text-blue-300">
                            {hobLivePreview.genOverPin.toFixed(3)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {hobLivePreview.targetOverPin.toFixed(3)} (
                            {formatSigned3(hobLivePreview.deltaOverPin)})
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {isTargetInternal ? '치홈폭 eₙ' : '치두께 sₙ'}
                          </td>
                          <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                            {(isTargetInternal
                              ? hobLivePreview.genSpaceWidthNormal
                              : hobLivePreview.genToothThicknessNormal
                            ).toFixed(3)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {isTargetInternal
                              ? `sₙ ${hobLivePreview.genToothThicknessNormal.toFixed(3)}`
                              : `eₙ ${hobLivePreview.genSpaceWidthNormal.toFixed(3)}`}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            Wk (k={hobLivePreview.spanTeethK})
                          </td>
                          <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                            {hobLivePreview.genSpanWk.toFixed(3)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatSigned3(hobLivePreview.deltaSpanWk)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            STOCK / R
                          </td>
                          <td className="py-1 px-1.5 text-right font-bold text-amber-600 dark:text-amber-400">
                            {formatSigned3(hobLivePreview.actualStockPerFlank)}
                          </td>
                          <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            R {hobLivePreview.minRootFilletRadius.toFixed(3)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Right Side: OPD 변경 가공 시뮬레이션 */}
              {renderOpdChangeSimCard()}
            </div>

            {/* 3-B. 창성 화면 (Live Interactive Generation Canvas) */}
            {hobLivePreview && (
              <div className="flex-1 flex flex-col min-h-0 pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100">
                    창성 화면
                  </h4>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    h={hobLivePreview.genWholeDepth.toFixed(3)} · da={hobLivePreview.genTipDia.toFixed(3)}
                  </span>
                </div>

                <HobGenerationPreview
                  hobSpecs={activeHob}
                  gearType={activeTargetLive?.gearType}
                  gearSpecs={activeTargetLive?.specs}
                  sim={hobLivePreview}
                  onOpenFullModal={() => setSimModalOpen(true)}
                  pairedOverlayProfile={
                    processThicknessComparison
                      ? activeHob.cutType === 'finishing'
                        ? processThicknessComparison.roughSim.generatedSectorPath
                        : processThicknessComparison.finishSim.generatedSectorPath
                      : undefined
                  }
                  pairedStockPolygons={processThicknessComparison?.roughSim.stockPolygons}
                  pairedStock={processThicknessComparison?.stock}
                />
              </div>
            )}
          </div>
        </div>
        </div>
      ) : (
        /* =====================================================================
           FORM & BEVEL TAB: 3-COLUMN UNIFIED WORKBENCH (IDENTICAL TO GENERATING)
           Col 1 (~22.5%): 공구 목록 + 적용 부품 추가 + 기어 재원 + 가공구분 + 공정 치형 두께 계산
           Col 2 (~31.5%): 공구 정보 (접기 지원) + 공구 도면 (확대 지원)
           Col 3 (~46.0%): 예상 가공 결과 + OPD 변경 시뮬레이션 + 실시간 시뮬레이션 화면
           ===================================================================== */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.05)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.28)] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(232px,2.5fr)_minmax(305px,3.6fr)_minmax(490px,5.9fr)] items-stretch">
          {/* COLUMN 1: Applied Part / Gear Specs / Cut Type / 공정 치형 두께 계산 */}
          <div className="flex flex-col min-w-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800">
            {/* 적용 부품 추가 + 기어 재원 + 가공 구분 + 공정 치형 두께 계산 */}
            {activeEntry && activeSnapshot && (
              <div className="flex-1 p-3 flex flex-col gap-2">
                {/* Header: [적용 부품 추가] <---> [기어정보 동기화] */}
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenAddPartPicker}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>적용 부품 추가</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResyncGearSnapshot}
                    title="부품의 최신 기어설계 제원으로 저장된 기어 정보를 갱신합니다."
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>기어정보 동기화</span>
                  </button>
                </div>

                {/* Inline Add Applied Part Picker */}
                {addPartPickerOpen && pickerGear && (
                  <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                        이 공구를 적용할 부품 선택
                      </span>
                      <button
                        type="button"
                        onClick={() => setAddPartPickerOpen(false)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <select
                      value={pickerGear.id}
                      onChange={(e) => {
                        const g = gears.find((item) => item.id === e.target.value);
                        if (!g) return;
                        setPickerGearId(g.id);
                        setPickerElementId(getPartGearElements(g)[0]?.id || '');
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                    >
                      {gears.map((g, idx) => (
                        <option key={g.id} value={g.id}>
                          {idx + 1}. {g.partNumber ? `[${g.partNumber}] ` : ''}
                          {g.gearName}
                        </option>
                      ))}
                    </select>
                    {pickerElements.length > 1 && (
                      <select
                        value={pickerElement?.id || ''}
                        onChange={(e) => setPickerElementId(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                      >
                        {pickerElements.map((el, idx) => (
                          <option key={el.id} value={el.id}>
                            #{idx + 1} {el.label} ({el.gearType}, m={el.specs.module}, z={el.specs.teeth})
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={handleConfirmAddAppliedPart}
                      style={{ backgroundColor: 'var(--agear-accent)' }}
                      className="w-full py-1.5 text-xs font-semibold text-white rounded hover:opacity-90 cursor-pointer"
                    >
                      적용 부품 등록
                    </button>
                  </div>
                )}

                {/* Applied Parts Selector Tabs (when 2+ parts share this tool) */}
                {appliedPartList.length > 1 && (
                  <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {appliedPartList.map((ap, idx) => {
                      const key = snapshotKey(ap);
                      const isCurrent = snapshotKey(activeSnapshot) === key;
                      return (
                        <div
                          key={key}
                          style={isCurrent ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                          className={`inline-flex items-center rounded-md text-[11px] font-semibold transition-colors ${
                            isCurrent
                              ? 'text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveAppliedPartKey(key)}
                            className="px-2 py-0.5 truncate max-w-[140px] cursor-pointer"
                          >
                            {ap.gearName}
                          </button>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAppliedPart(ap)}
                              title="적용 부품 제외"
                              className="pr-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 기어 재원 Box (접기 지원 · GENERATING과 동일 12항목) */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                  <div className="px-2 py-1 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-1.5">
                    <span className="text-[10.5px] font-bold text-slate-800 dark:text-slate-100 shrink-0">
                      기어 재원
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate flex-1 text-right">
                      {activeSnapshot.gearName}
                      {activeSnapshot.partNumber ? ` / ${activeSnapshot.partNumber}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleCard('fbGearSpecs')}
                      title={collapsedCards.fbGearSpecs ? '기어 재원 펼치기' : '기어 재원 접기'}
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer shrink-0"
                    >
                      {collapsedCards.fbGearSpecs ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronUp className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  {collapsedCards.fbGearSpecs ? (
                    <div className="px-2 py-1 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {activeSnapshot.gearType} · m={formatModuleVal(activeSnapshot.module)} · z={activeSnapshot.teeth} · PCD {activeSnapshot.pitchDia.toFixed(2)}
                    </div>
                  ) : (
                    <div className="p-2 grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10.5px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">종류</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {activeSnapshot.gearType}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">모듈 m</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatModuleVal(activeSnapshot.module)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">잇수 z</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.teeth}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">압력각 α</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.pressureAngle.toFixed(2)}°
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">비틀림 β</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.helixAngle.toFixed(2)}°
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">전위 x</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.profileShift.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">P.C.D</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.pitchDia.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">{isTargetInternal ? '내경 da' : '외경 da'}</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.outerDia.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">목표 df</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.rootDia.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">목표 TIF</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.tifDia.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">{isTargetInternal ? '치홈폭 e' : '치두께 s'}</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.toothThickness.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">측정핀 dp</span>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {activeSnapshot.measurePinDia.toFixed(3)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 가공 구분 (완성 / 황삭) */}
                {activeEntry.tool.toolType === 'FORM' && activeFormSpecs && (
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
                      FORM 가공 구분 (완성 / 황삭)
                    </label>
                    <div className="grid grid-cols-2 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                      <button
                        type="button"
                        onClick={() => updateFormSpecs({ cutType: 'finishing' })}
                        style={activeFormSpecs.cutType === 'finishing' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          activeFormSpecs.cutType === 'finishing'
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        완성 (Finishing)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFormSpecs({ cutType: 'roughing' })}
                        className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          activeFormSpecs.cutType === 'roughing'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        황삭 (Roughing)
                      </button>
                    </div>
                  </div>
                )}

                {activeEntry.tool.toolType === 'BEVEL_FORM' && activeBevelSpecs && (
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
                      BEVEL 가공 구분 (완성 / 황삭)
                    </label>
                    <div className="grid grid-cols-2 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                      <button
                        type="button"
                        onClick={() => updateBevelSpecs({ cutType: 'finishing' })}
                        style={activeBevelSpecs.cutType === 'finishing' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          activeBevelSpecs.cutType === 'finishing'
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        완성 (Finishing)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBevelSpecs({ cutType: 'roughing' })}
                        className={`py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          activeBevelSpecs.cutType === 'roughing'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        황삭 (Roughing)
                      </button>
                    </div>
                  </div>
                )}

                {/* FORM 공정 치형 두께 계산 (STOCK + 완성/황삭/차이 4열 테이블) */}
                {activeEntry.tool.toolType === 'FORM' && activeFormSpecs && formProcessThicknessComparison && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10.5px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        공정 치형 두께 계산
                      </span>
                      <button
                        type="button"
                        onClick={() => setToothOverlayOpen(true)}
                        title="완성 / 황삭 치형 단면 중첩 비교"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <Layers className="w-3 h-3" />
                        <span>단면 중첩</span>
                      </button>
                      <div className="relative w-[74px] shrink-0" title="편측 STOCK (mm)">
                        <CalcNumberInput
                          min={0}
                          max={2}
                          step={0.01}
                          value={formProcessThicknessComparison.stock}
                          onCommit={(val) =>
                            updateFormSpecs({
                              stockPerFlank:
                                typeof val === 'number'
                                  ? Math.max(0, Math.round(val * 10000) / 10000)
                                  : 0,
                              autoSyncProfile: true,
                            })
                          }
                          aria-label="편측 STOCK (mm)"
                          className={`w-full pr-6 pl-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right rounded-md border outline-none ${
                            activeFormSpecs.cutType === 'roughing'
                              ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-slate-900 dark:text-slate-100'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        />
                        <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400">
                          mm
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
                      <table className="w-full table-fixed border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-cyan-900 dark:bg-cyan-950 text-white">
                            <th className="w-[22%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                              구 분
                            </th>
                            <th className="w-[25%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                              완성
                            </th>
                            <th className="w-[29%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                              황삭
                            </th>
                            <th className="w-[24%] py-1.5 px-1 text-center font-bold">
                              차이
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-700 font-mono-num tabular-nums">
                          <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                            <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                              {formProcessThicknessComparison.isInternal ? '치홈폭' : '치두께'}
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                              {formProcessThicknessComparison.finishThickness.toFixed(3)}
                            </td>
                            <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                              <CalcNumberInput
                                min={0.1}
                                max={100}
                                step={0.01}
                                value={Number(formProcessThicknessComparison.roughThickness.toFixed(3))}
                                onCommit={handleFormRoughThicknessKeyIn}
                                aria-label="FORM 황삭 치두께 입력"
                                className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                              />
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-amber-700 dark:text-amber-400">
                              {formatSigned3(formProcessThicknessComparison.deltaThickness)}
                            </td>
                          </tr>

                          <tr className="bg-white dark:bg-slate-900/40">
                            <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 leading-tight">
                              {formProcessThicknessComparison.isInternal ? (
                                <>
                                  예상
                                  <br />
                                  핀간
                                </>
                              ) : (
                                <>
                                  예상
                                  <br />
                                  OPD
                                </>
                              )}
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                              {formProcessThicknessComparison.finishOpd.toFixed(3)}
                            </td>
                            <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                              <CalcNumberInput
                                min={1}
                                max={2000}
                                step={0.01}
                                value={Number(formProcessThicknessComparison.roughOpd.toFixed(3))}
                                onCommit={handleFormRoughOpdKeyIn}
                                aria-label="FORM 황삭 예상 OPD 입력"
                                className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-blue-700 dark:text-blue-300 outline-none"
                              />
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-blue-700 dark:text-blue-400">
                              {formatSigned3(formProcessThicknessComparison.deltaOpd)}
                            </td>
                          </tr>

                          <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                            <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                              걸치기
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                              {formProcessThicknessComparison.finishSpanWk.toFixed(3)}
                            </td>
                            <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                              <CalcNumberInput
                                min={0.5}
                                max={2000}
                                step={0.01}
                                value={Number(formProcessThicknessComparison.roughSpanWk.toFixed(3))}
                                onCommit={handleFormRoughSpanWkKeyIn}
                                aria-label="FORM 황삭 걸치기 치수 입력"
                                className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                              />
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-slate-700 dark:text-slate-300">
                              {formatSigned3(formProcessThicknessComparison.deltaSpanWk)}
                            </td>
                          </tr>

                          <tr className="bg-white dark:bg-slate-900/40">
                            <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                              치저경
                            </td>
                            <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                              {formProcessThicknessComparison.finishRootDia.toFixed(3)}
                            </td>
                            <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                              <CalcNumberInput
                                min={1}
                                max={3000}
                                step={0.01}
                                value={Number(formProcessThicknessComparison.roughRootDia.toFixed(3))}
                                onCommit={handleFormRoughRootDiaKeyIn}
                                aria-label="FORM 황삭 치저경 입력"
                                className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                              />
                            </td>
                            <td
                              className={`py-1 px-1 text-right font-semibold ${
                                Math.abs(formProcessThicknessComparison.deltaRootDia) > 0.005
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {formatSigned3(formProcessThicknessComparison.deltaRootDia)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* BEVEL 공정 치형 두께 계산 (STOCK + 완성/황삭/차이 4열 테이블) */}
                {activeEntry.tool.toolType === 'BEVEL_FORM' &&
                  activeBevelSpecs &&
                  bevelProcessThicknessComparison && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          공정 치형 두께 계산
                        </span>
                        <button
                          type="button"
                          onClick={() => setToothOverlayOpen(true)}
                          title="완성 / 황삭 치형 단면 중첩 비교"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          <Layers className="w-3 h-3" />
                          <span>단면 중첩</span>
                        </button>
                        <div className="relative w-[74px] shrink-0" title="편측 STOCK (mm)">
                          <CalcNumberInput
                            min={0}
                            max={2}
                            step={0.01}
                            value={bevelProcessThicknessComparison.stock}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                stockPerFlank:
                                  typeof val === 'number'
                                    ? Math.max(0, Math.round(val * 10000) / 10000)
                                    : 0,
                                autoSyncBlade: true,
                              })
                            }
                            aria-label="BEVEL 편측 STOCK (mm)"
                            className={`w-full pr-6 pl-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right rounded-md border outline-none ${
                              activeBevelSpecs.cutType === 'roughing'
                                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-slate-900 dark:text-slate-100'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                            }`}
                          />
                          <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400">
                            mm
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
                        <table className="w-full table-fixed border-collapse text-[10.5px]">
                          <thead>
                            <tr className="bg-cyan-900 dark:bg-cyan-950 text-white">
                              <th className="w-[22%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                                구 분
                              </th>
                              <th className="w-[25%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                                완성
                              </th>
                              <th className="w-[29%] py-1.5 px-1 text-center font-bold border-r border-cyan-800/80">
                                황삭
                              </th>
                              <th className="w-[24%] py-1.5 px-1 text-center font-bold">
                                차이
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-700 font-mono-num tabular-nums">
                            <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                              <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                현치두께
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                                {bevelProcessThicknessComparison.finishThickness.toFixed(3)}
                              </td>
                              <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                                <CalcNumberInput
                                  min={0.1}
                                  max={100}
                                  step={0.01}
                                  value={Number(bevelProcessThicknessComparison.roughThickness.toFixed(3))}
                                  onCommit={handleBevelRoughThicknessKeyIn}
                                  aria-label="BEVEL 황삭 현치두께 입력"
                                  className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-amber-700 dark:text-amber-400">
                                {formatSigned3(bevelProcessThicknessComparison.deltaThickness)}
                              </td>
                            </tr>

                            <tr className="bg-white dark:bg-slate-900/40">
                              <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                치홈폭
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                                {bevelProcessThicknessComparison.finishSlot.toFixed(3)}
                              </td>
                              <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                                <CalcNumberInput
                                  min={0.1}
                                  max={100}
                                  step={0.01}
                                  value={Number(bevelProcessThicknessComparison.roughSlot.toFixed(3))}
                                  onCommit={handleBevelRoughSlotKeyIn}
                                  aria-label="BEVEL 황삭 치홈폭 입력"
                                  className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-blue-700 dark:text-blue-300 outline-none"
                                />
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-blue-700 dark:text-blue-400">
                                {formatSigned3(bevelProcessThicknessComparison.deltaSlot)}
                              </td>
                            </tr>

                            <tr className="bg-slate-100/80 dark:bg-slate-900/70">
                              <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                선단폭
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                                {bevelProcessThicknessComparison.finishPointWidth.toFixed(3)}
                              </td>
                              <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                                <CalcNumberInput
                                  min={0.1}
                                  max={50}
                                  step={0.01}
                                  value={Number(bevelProcessThicknessComparison.roughPointWidth.toFixed(3))}
                                  onCommit={handleBevelRoughPointWidthKeyIn}
                                  aria-label="BEVEL 황삭 선단폭 입력"
                                  className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-slate-700 dark:text-slate-300">
                                {formatSigned3(bevelProcessThicknessComparison.deltaPointWidth)}
                              </td>
                            </tr>

                            <tr className="bg-white dark:bg-slate-900/40">
                              <td className="py-1 px-1 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                전치높이
                              </td>
                              <td className="py-1 px-1 text-right font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">
                                {bevelProcessThicknessComparison.finishDepth.toFixed(3)}
                              </td>
                              <td className="p-0.5 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                                <CalcNumberInput
                                  min={0.5}
                                  max={100}
                                  step={0.01}
                                  value={Number(bevelProcessThicknessComparison.roughDepth.toFixed(3))}
                                  onCommit={handleBevelRoughDepthKeyIn}
                                  aria-label="BEVEL 황삭 전치높이 입력"
                                  className="w-full px-1 py-0.5 text-[10.5px] font-mono-num tabular-nums font-bold text-right bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/80 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </td>
                              <td
                                className={`py-1 px-1 text-right font-semibold ${
                                  Math.abs(bevelProcessThicknessComparison.deltaDepth) > 0.005
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {formatSigned3(bevelProcessThicknessComparison.deltaDepth)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* COLUMN 2: 공구 정보 (접기 지원) + 공구 도면 (확대 지원) */}
          {activeEntry && activeSnapshot && (
            <div className="p-3 flex flex-col gap-2 min-w-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800">
              {/* Header: Row 1 [접기 + 공구 정보 + 이름/번호] <---> [다른기어적용], Row 2 [동기화/추천치수] <---> [FORM 탭] */}
              <div className="space-y-1.5 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleCard('fbToolInfo')}
                      title={collapsedCards.fbToolInfo ? '공구 정보 펼치기' : '공구 정보 접기'}
                      className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded cursor-pointer shrink-0"
                    >
                      {collapsedCards.fbToolInfo ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      공구 정보
                    </h3>
                    <input
                      type="text"
                      value={activeEntry.tool.toolName}
                      maxLength={120}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateActiveTool((t) => ({ ...t, toolName: v }));
                      }}
                      aria-label="공구명"
                      className="text-xs font-bold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 outline-none text-slate-800 dark:text-slate-100 min-w-0 flex-1 max-w-[155px] truncate"
                    />
                    <input
                      type="text"
                      value={activeEntry.tool.toolCode || ''}
                      maxLength={80}
                      placeholder="공구번호"
                      onChange={(e) => {
                        const v = e.target.value;
                        updateActiveTool((t) => ({ ...t, toolCode: v }));
                      }}
                      aria-label="공구번호"
                      className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 w-20 shrink-0"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setApplyOtherGearOpen(true)}
                    title="현재 공구로 다른 기어를 가공했을 때의 결과를 시뮬레이션합니다."
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>다른기어적용</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleResyncGearSnapshot}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>기어정보 동기화</span>
                    </button>
                    <button
                      type="button"
                      onClick={
                        activeEntry.tool.toolType === 'BEVEL_FORM'
                          ? handleResetRecommendedBevel
                          : handleResetRecommendedForm
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>추천치수 재적용</span>
                    </button>
                  </div>

                  {activeEntry.tool.toolType === 'FORM' && activeFormSpecs && (
                    <button
                      type="button"
                      onClick={() => setMachiningReviewOpen(true)}
                      title="등면적 가공 PASS 계산 및 엑셀 내보내기 팝업 열기"
                      style={{ backgroundColor: 'var(--agear-accent)' }}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10.5px] font-semibold text-white rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                    >
                      <Sliders className="w-3 h-3" />
                      <span>가공검토</span>
                      <span className="font-mono-num text-[9.5px] opacity-85">
                        {activeFormSpecs.passes}P
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {collapsedCards.fbToolInfo ? (
                  <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[10.5px] font-mono tabular-nums text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1.5">
                    {activeEntry.tool.toolType === 'FORM' && activeFormSpecs ? (
                      <>
                        <span>
                          <strong>{activeFormSpecs.processKind}</strong> · m={formatModuleVal(activeFormSpecs.module)} · Ø{activeFormSpecs.cutterOuterDia}×W{activeFormSpecs.cutterWidth}
                        </span>
                        <span>
                          s_tip={activeFormSpecs.tipWidth.toFixed(3)} · ΔE={formatSigned3(activeFormSpecs.radialInfeed)}
                        </span>
                      </>
                    ) : activeBevelSpecs ? (
                      <>
                        <span>
                          <strong>{activeBevelSpecs.cutterMethod}</strong> · rc={activeBevelSpecs.cutterRadius} · Pw={activeBevelSpecs.pointWidth.toFixed(3)}
                        </span>
                        <span>
                          hw={activeBevelSpecs.cuttingDepth.toFixed(3)} · ΔE={formatSigned3(activeBevelSpecs.radialOffset)}
                        </span>
                      </>
                    ) : null}
                  </div>
                ) : (
                <>

                {/* FORM Tool Parameter Inputs */}
                {activeEntry.tool.toolType === 'FORM' && activeFormSpecs && (
                  <>
                    {/* Compact Process Kind Selector */}
                    <div className="grid grid-cols-3 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                      {(
                        [
                          { key: 'MILLING', label: '밀링 커터' },
                          { key: 'GRINDING', label: '연삭 휠' },
                          { key: 'BROACH', label: '브로치' },
                        ] as Array<{ key: FormProcessKind; label: string }>
                      ).map((item) => {
                        const isActive = activeFormSpecs.processKind === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => updateFormSpecs({ processKind: item.key })}
                            style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`py-0.5 text-[10.5px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* FORM Numeric Specs Grid (Compact 2-col Excel-cell sheet) */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800">
                        <ToolSpecCell label="모듈(m)" title="공구 모듈 m (mm)">
                          <CalcNumberInput
                            min={0.1}
                            max={30}
                            step={0.0001}
                            decimals={4}
                            value={activeFormSpecs.module}
                            excelCell={{ grid: 'tool-form', row: 0, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                module:
                                  typeof val === 'number'
                                    ? Math.round(val * 10000) / 10000
                                    : activeFormSpecs.module,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="압력각(α)" title="압력각 α (°)">
                          <CalcNumberInput
                            min={10}
                            max={45}
                            step={0.1}
                            value={activeFormSpecs.pressureAngle}
                            excelCell={{ grid: 'tool-form', row: 0, col: 1 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                pressureAngle:
                                  typeof val === 'number' ? val : activeFormSpecs.pressureAngle,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="외경(D)" title="공구 외경 D (mm)">
                          <CalcNumberInput
                            min={10}
                            max={600}
                            step={1}
                            value={activeFormSpecs.cutterOuterDia}
                            excelCell={{ grid: 'tool-form', row: 1, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                cutterOuterDia:
                                  typeof val === 'number' ? val : activeFormSpecs.cutterOuterDia,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label={
                            <>
                              내경(d<sub>b</sub>)
                            </>
                          }
                          title="내경 / 아버경 d_b (mm)"
                        >
                          <CalcNumberInput
                            min={6}
                            max={200}
                            step={0.5}
                            value={activeFormSpecs.boreDia}
                            excelCell={{ grid: 'tool-form', row: 1, col: 1 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                boreDia: typeof val === 'number' ? val : activeFormSpecs.boreDia,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="공구폭(W)" title="공구 폭 W (mm)">
                          <CalcNumberInput
                            min={1}
                            max={150}
                            step={0.1}
                            value={activeFormSpecs.cutterWidth}
                            excelCell={{ grid: 'tool-form', row: 2, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                cutterWidth:
                                  typeof val === 'number' ? val : activeFormSpecs.cutterWidth,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="날수/패스" title="날수 Z_c / 패스 수" valueWidth="wide">
                          <div className="grid grid-cols-2 w-full divide-x divide-slate-200 dark:divide-slate-800">
                            <CalcNumberInput
                              min={1}
                              max={60}
                              step={1}
                              decimals={0}
                              value={activeFormSpecs.flutes}
                              title="날수 Z_c"
                              excelCell={{ grid: 'tool-form', row: 2, col: 1 }}
                              onCommit={(val) =>
                                updateFormSpecs({
                                  flutes:
                                    typeof val === 'number'
                                      ? Math.max(1, Math.round(val))
                                      : activeFormSpecs.flutes,
                                })
                              }
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                            <CalcNumberInput
                              min={1}
                              max={12}
                              step={1}
                              decimals={0}
                              value={activeFormSpecs.passes}
                              title="패스 수"
                              excelCell={{ grid: 'tool-form', row: 2, col: 2 }}
                              onCommit={(val) =>
                                updateFormSpecs({
                                  passes:
                                    typeof val === 'number'
                                      ? Math.max(1, Math.round(val))
                                      : activeFormSpecs.passes,
                                })
                              }
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                          </div>
                        </ToolSpecCell>

                        <ToolSpecCell
                          label={
                            <>
                              치형깊이(h<sub>c</sub>)
                            </>
                          }
                          title="치형 깊이 h_c (mm)"
                        >
                          <CalcNumberInput
                            min={0.2}
                            max={60}
                            step={0.01}
                            value={activeFormSpecs.profileDepth}
                            excelCell={{ grid: 'tool-form', row: 3, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                profileDepth:
                                  typeof val === 'number' ? val : activeFormSpecs.profileDepth,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label={
                            <>
                              선단폭(s<sub>t</sub>)
                            </>
                          }
                          title="선단폭 s_tip (mm)"
                          extra={
                            <label className="inline-flex items-center gap-0.5 text-[9.5px] text-slate-400 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={activeFormSpecs.autoSyncProfile !== false}
                                onChange={(e) =>
                                  updateFormSpecs({ autoSyncProfile: e.target.checked })
                                }
                                className="w-3 h-3 rounded border-slate-300"
                              />
                              <span>자동</span>
                            </label>
                          }
                        >
                          <CalcNumberInput
                            min={0.05}
                            max={40}
                            step={0.005}
                            value={activeFormSpecs.tipWidth}
                            excelCell={{ grid: 'tool-form', row: 3, col: 1 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                tipWidth:
                                  typeof val === 'number' ? val : activeFormSpecs.tipWidth,
                                autoSyncProfile: false,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label={
                            <>
                              선단R(r<sub>t</sub>)
                            </>
                          }
                          title="선단 R r_tip (mm)"
                        >
                          <CalcNumberInput
                            min={0.02}
                            max={10}
                            step={0.005}
                            value={activeFormSpecs.tipRadius}
                            excelCell={{ grid: 'tool-form', row: 4, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                tipRadius:
                                  typeof val === 'number' ? val : activeFormSpecs.tipRadius,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="STOCK" title="편측 STOCK (mm)" amber>
                          <CalcNumberInput
                            min={0}
                            max={2}
                            step={0.005}
                            value={activeFormSpecs.stockPerFlank}
                            excelCell={{ grid: 'tool-form', row: 4, col: 1 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                stockPerFlank: typeof val === 'number' ? Math.max(0, val) : 0,
                                autoSyncProfile: true,
                              })
                            }
                            className={TOOL_CELL_AMBER_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="절입(ΔE)" title="절입 보정 ΔE (mm)">
                          <CalcNumberInput
                            min={-5}
                            max={5}
                            step={0.005}
                            value={activeFormSpecs.radialInfeed}
                            excelCell={{ grid: 'tool-form', row: 5, col: 0 }}
                            onCommit={(val) =>
                              updateFormSpecs({
                                radialInfeed: typeof val === 'number' ? val : 0,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label="절삭깊이(h)"
                          title="유효 절삭깊이 h (mm)"
                          shaded
                          extra={
                            <button
                              type="button"
                              onClick={() => setMachiningReviewOpen(true)}
                              title="유효 절삭깊이 h를 등면적 패스로 분할한 깊이 H 팝업을 엽니다."
                              className="px-1 py-0 text-[9px] font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer shrink-0"
                            >
                              검토→
                            </button>
                          }
                        >
                          <div className="w-full h-full px-1.5 flex items-center justify-end text-[11px] font-mono-num tabular-nums text-slate-600 dark:text-slate-300">
                            {formLivePreview ? formLivePreview.genWholeDepth.toFixed(3) : '-'}
                          </div>
                        </ToolSpecCell>
                      </div>
                    </div>
                  </>
                )}

                {/* BEVEL Tool Parameter Inputs */}
                {activeEntry.tool.toolType === 'BEVEL_FORM' && activeBevelSpecs && (
                  <>
                    {/* Compact Member Type + Cutter Method Row */}
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)] gap-1.5">
                      <div className="grid grid-cols-2 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                        {(
                          [
                            { key: 'PINION', label: '피니언' },
                            { key: 'GEAR', label: '기어' },
                          ] as Array<{ key: BevelMemberType; label: string }>
                        ).map((m) => {
                          const isActive = (activeBevelSpecs.memberType ?? bevelMemberTab) === m.key;
                          return (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => updateBevelSpecs({ memberType: m.key })}
                              style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`py-0.5 text-[10.5px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                isActive
                                  ? 'text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                        {(
                          [
                            { key: 'FACE_MILLING', label: 'Face Mill' },
                            { key: 'FACE_HOBBING', label: 'Face Hob' },
                            { key: 'FORMATE', label: 'Formate' },
                          ] as Array<{ key: BevelCutterMethod; label: string }>
                        ).map((item) => {
                          const isActive = activeBevelSpecs.cutterMethod === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => updateBevelSpecs({ cutterMethod: item.key })}
                              style={isActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`py-0.5 text-[10.5px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                isActive
                                  ? 'text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Pinion + Face Mill: Compact OB / IB Single-Side Cutting Panel */}
                    {(activeBevelSpecs.memberType ?? bevelMemberTab) === 'PINION' &&
                    activeBevelSpecs.cutterMethod === 'FACE_MILLING' ? (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                        <div className="px-2 py-1 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate">
                            피니언 단면 (OB/IB)
                          </span>
                          <div className="inline-flex items-center p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateBevelSpecs({ pinionFlankMode: 'OB' })}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors cursor-pointer ${
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? 'bg-violet-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                              }`}
                            >
                              OB (볼록)
                            </button>
                            <button
                              type="button"
                              onClick={() => updateBevelSpecs({ pinionFlankMode: 'IB' })}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors cursor-pointer ${
                                activeBevelSpecs.pinionFlankMode === 'IB'
                                  ? 'bg-rose-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                              }`}
                            >
                              IB (오목)
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-px bg-slate-200 dark:bg-slate-800">
                          <div className="grid grid-cols-[minmax(0,1fr)_56px] items-stretch min-h-[25px] bg-white dark:bg-slate-900">
                            <span
                              className={`flex items-center px-1.5 text-[10px] font-semibold border-r border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/70 truncate ${
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? 'text-violet-700 dark:text-violet-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {(activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB' ? 'rc OB' : 'rc IB'}
                            </span>
                            <CalcNumberInput
                              min={10}
                              max={400}
                              step={0.1}
                              value={
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? activeBevelSpecs.obCutterRadius ?? activeBevelSpecs.cutterRadius
                                  : activeBevelSpecs.ibCutterRadius ?? activeBevelSpecs.cutterRadius
                              }
                              onCommit={(val) => {
                                const nextRc =
                                  typeof val === 'number' ? val : activeBevelSpecs.cutterRadius;
                                if ((activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB') {
                                  updateBevelSpecs({ obCutterRadius: nextRc });
                                } else {
                                  updateBevelSpecs({ ibCutterRadius: nextRc });
                                }
                              }}
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                          </div>

                          <div className="grid grid-cols-[minmax(0,1fr)_52px] items-stretch min-h-[25px] bg-white dark:bg-slate-900">
                            <span
                              className={`flex items-center px-1.5 text-[10px] font-semibold border-r border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/70 truncate ${
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? 'text-violet-700 dark:text-violet-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {(activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB' ? 'αo (°)' : 'αi (°)'}
                            </span>
                            <CalcNumberInput
                              min={10}
                              max={40}
                              step={0.1}
                              value={
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? activeBevelSpecs.outerBladeAngle
                                  : activeBevelSpecs.innerBladeAngle
                              }
                              onCommit={(val) => {
                                if ((activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB') {
                                  updateBevelSpecs({
                                    outerBladeAngle:
                                      typeof val === 'number'
                                        ? val
                                        : activeBevelSpecs.outerBladeAngle,
                                  });
                                } else {
                                  updateBevelSpecs({
                                    innerBladeAngle:
                                      typeof val === 'number'
                                        ? val
                                        : activeBevelSpecs.innerBladeAngle,
                                  });
                                }
                              }}
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                          </div>

                          <div className="grid grid-cols-[minmax(0,1fr)_52px] items-stretch min-h-[25px] bg-white dark:bg-slate-900">
                            <span
                              className={`flex items-center px-1.5 text-[10px] font-semibold border-r border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/70 truncate ${
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? 'text-violet-700 dark:text-violet-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              ΔE
                            </span>
                            <CalcNumberInput
                              min={-5}
                              max={5}
                              step={0.005}
                              value={
                                (activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB'
                                  ? activeBevelSpecs.obRadialOffset ?? activeBevelSpecs.radialOffset
                                  : activeBevelSpecs.ibRadialOffset ?? activeBevelSpecs.radialOffset
                              }
                              onCommit={(val) => {
                                const nextOff = typeof val === 'number' ? val : 0;
                                if ((activeBevelSpecs.pinionFlankMode ?? 'OB') === 'OB') {
                                  updateBevelSpecs({ obRadialOffset: nextOff });
                                } else {
                                  updateBevelSpecs({ ibRadialOffset: nextOff });
                                }
                              }}
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                        <span className="truncate">
                          {(activeBevelSpecs.memberType ?? bevelMemberTab) === 'GEAR'
                            ? '기어 · 양면 동시 가공 (Spread-Blade / Duplex)'
                            : `피니언 (${
                                activeBevelSpecs.cutterMethod === 'FACE_HOBBING'
                                  ? 'Face Hob'
                                  : 'Formate'
                              }) · 양면 동시 가공`}
                        </span>
                        <span className="font-mono text-[9.5px] text-slate-400 shrink-0">IB+OB</span>
                      </div>
                    )}

                    {/* BEVEL Numeric Specs Grid (Compact 2-col Excel-cell sheet) */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800">
                        <ToolSpecCell label="커터반경(rc)" title="커터 반경 rc (mm)">
                          <CalcNumberInput
                            min={10}
                            max={400}
                            step={0.1}
                            value={activeBevelSpecs.cutterRadius}
                            excelCell={{ grid: 'tool-bevel', row: 0, col: 0 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                cutterRadius:
                                  typeof val === 'number' ? val : activeBevelSpecs.cutterRadius,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="블레이드(Nb)" title="블레이드 그룹 Nb">
                          <CalcNumberInput
                            min={2}
                            max={48}
                            step={1}
                            decimals={0}
                            value={activeBevelSpecs.bladeGroups}
                            excelCell={{ grid: 'tool-bevel', row: 0, col: 1 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                bladeGroups:
                                  typeof val === 'number'
                                    ? Math.max(2, Math.round(val))
                                    : activeBevelSpecs.bladeGroups,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label="스파이럴(βm)"
                          title="스파이럴각 βm (°) / 방향"
                          valueWidth="wide"
                        >
                          <div className="flex items-stretch w-full divide-x divide-slate-200 dark:divide-slate-800">
                            <CalcNumberInput
                              min={0}
                              max={50}
                              step={0.5}
                              value={activeBevelSpecs.spiralAngle}
                              title="스파이럴각 βm (°)"
                              excelCell={{ grid: 'tool-bevel', row: 1, col: 0 }}
                              onCommit={(val) =>
                                updateBevelSpecs({
                                  spiralAngle:
                                    typeof val === 'number' ? val : activeBevelSpecs.spiralAngle,
                                })
                              }
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                            <div className="inline-flex items-stretch shrink-0">
                              {(['RH', 'LH'] as const).map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => updateBevelSpecs({ handOfSpiral: h })}
                                  style={
                                    activeBevelSpecs.handOfSpiral === h
                                      ? { backgroundColor: 'var(--agear-accent)' }
                                      : undefined
                                  }
                                  className={`px-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                    activeBevelSpecs.handOfSpiral === h
                                      ? 'text-white'
                                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {h}
                                </button>
                              ))}
                            </div>
                          </div>
                        </ToolSpecCell>

                        <ToolSpecCell
                          label="선단폭(Pw)"
                          title="선단폭 Pw (mm)"
                          extra={
                            <label className="inline-flex items-center gap-0.5 text-[9.5px] text-slate-400 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={activeBevelSpecs.autoSyncBlade !== false}
                                onChange={(e) =>
                                  updateBevelSpecs({ autoSyncBlade: e.target.checked })
                                }
                                className="w-3 h-3 rounded border-slate-300"
                              />
                              <span>자동</span>
                            </label>
                          }
                        >
                          <CalcNumberInput
                            min={0.1}
                            max={30}
                            step={0.01}
                            value={activeBevelSpecs.pointWidth}
                            excelCell={{ grid: 'tool-bevel', row: 1, col: 1 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                pointWidth:
                                  typeof val === 'number' ? val : activeBevelSpecs.pointWidth,
                                autoSyncBlade: false,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="내측각(αi)" title="내측 블레이드각 αi (°)">
                          <CalcNumberInput
                            min={10}
                            max={40}
                            step={0.1}
                            value={activeBevelSpecs.innerBladeAngle}
                            excelCell={{ grid: 'tool-bevel', row: 2, col: 0 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                innerBladeAngle:
                                  typeof val === 'number'
                                    ? val
                                    : activeBevelSpecs.innerBladeAngle,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="외측각(αo)" title="외측 블레이드각 αo (°)">
                          <CalcNumberInput
                            min={10}
                            max={40}
                            step={0.1}
                            value={activeBevelSpecs.outerBladeAngle}
                            excelCell={{ grid: 'tool-bevel', row: 2, col: 1 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                outerBladeAngle:
                                  typeof val === 'number'
                                    ? val
                                    : activeBevelSpecs.outerBladeAngle,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="코너R(re)" title="코너 R re (mm)">
                          <CalcNumberInput
                            min={0.05}
                            max={10}
                            step={0.01}
                            value={activeBevelSpecs.edgeRadius}
                            excelCell={{ grid: 'tool-bevel', row: 3, col: 0 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                edgeRadius:
                                  typeof val === 'number' ? val : activeBevelSpecs.edgeRadius,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="절삭깊이(hw)" title="절삭 깊이 hw (mm)">
                          <CalcNumberInput
                            min={0.5}
                            max={50}
                            step={0.01}
                            value={activeBevelSpecs.cuttingDepth}
                            excelCell={{ grid: 'tool-bevel', row: 3, col: 1 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                cuttingDepth:
                                  typeof val === 'number' ? val : activeBevelSpecs.cuttingDepth,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="피치각(δ)" title="피치원추각 δ (°)">
                          <CalcNumberInput
                            min={5}
                            max={85}
                            step={0.1}
                            value={activeBevelSpecs.pitchConeAngle}
                            excelCell={{ grid: 'tool-bevel', row: 4, col: 0 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                pitchConeAngle:
                                  typeof val === 'number'
                                    ? val
                                    : activeBevelSpecs.pitchConeAngle,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="원추거리(Re)" title="외측 원추거리 Re (mm)">
                          <CalcNumberInput
                            min={10}
                            max={600}
                            step={0.1}
                            value={activeBevelSpecs.outerConeDistance}
                            excelCell={{ grid: 'tool-bevel', row: 4, col: 1 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                outerConeDistance:
                                  typeof val === 'number'
                                    ? val
                                    : activeBevelSpecs.outerConeDistance,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell label="치폭(b)" title="치폭 b (mm)">
                          <CalcNumberInput
                            min={2}
                            max={200}
                            step={0.1}
                            value={activeBevelSpecs.faceWidth}
                            excelCell={{ grid: 'tool-bevel', row: 5, col: 0 }}
                            onCommit={(val) =>
                              updateBevelSpecs({
                                faceWidth:
                                  typeof val === 'number' ? val : activeBevelSpecs.faceWidth,
                              })
                            }
                            className={TOOL_CELL_INPUT_CLASS}
                          />
                        </ToolSpecCell>

                        <ToolSpecCell
                          label="STOCK/ΔE"
                          title="편측 STOCK (mm) / 절입 보정 ΔE (mm)"
                          amber
                          valueWidth="wide"
                        >
                          <div className="grid grid-cols-2 w-full divide-x divide-slate-200 dark:divide-slate-800">
                            <CalcNumberInput
                              min={0}
                              max={2}
                              step={0.005}
                              value={activeBevelSpecs.stockPerFlank}
                              title="편측 STOCK (mm)"
                              excelCell={{ grid: 'tool-bevel', row: 5, col: 1 }}
                              onCommit={(val) =>
                                updateBevelSpecs({
                                  stockPerFlank: typeof val === 'number' ? Math.max(0, val) : 0,
                                  autoSyncBlade: true,
                                })
                              }
                              className={TOOL_CELL_AMBER_INPUT_CLASS}
                            />
                            <CalcNumberInput
                              min={-5}
                              max={5}
                              step={0.005}
                              value={activeBevelSpecs.radialOffset}
                              title="절입 보정 ΔE (mm)"
                              excelCell={{ grid: 'tool-bevel', row: 5, col: 2 }}
                              onCommit={(val) =>
                                updateBevelSpecs({
                                  radialOffset: typeof val === 'number' ? val : 0,
                                })
                              }
                              className={TOOL_CELL_INPUT_CLASS}
                            />
                          </div>
                        </ToolSpecCell>
                      </div>
                    </div>
                  </>
                )}

                {/* Compact Note Line */}
                <div className="pt-0.5">
                  <input
                    type="text"
                    maxLength={2000}
                    value={activeEntry.tool.note || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateActiveTool((t) => ({ ...t, note: val }));
                    }}
                    placeholder={`${activeProcessLabel} 공구 사양 / 코팅·절삭조건 메모`}
                    className="w-full px-2.5 py-1.5 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 placeholder:text-slate-400 outline-none focus:border-blue-500"
                  />
                </div>
                </>
                )}

                {/* 공구 도면 (Live Parametric CAD SVG · 접기 + 확대 지원) */}
                <div className="space-y-1 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleCard('fbToolDrawing')}
                        title={collapsedCards.fbToolDrawing ? '공구 도면 펼치기' : '공구 도면 접기'}
                        className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded cursor-pointer"
                      >
                        {collapsedCards.fbToolDrawing ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <h4 className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                        공구 도면 (
                        {activeEntry.tool.toolType === 'FORM' && activeFormSpecs
                          ? activeFormSpecs.processKind === 'GRINDING'
                            ? '연삭 휠'
                            : activeFormSpecs.processKind === 'BROACH'
                              ? '브로치'
                              : '밀링 커터'
                          : activeBevelSpecs?.cutterMethod === 'FACE_HOBBING'
                            ? 'Face Hob'
                            : activeBevelSpecs?.cutterMethod === 'FORMATE'
                              ? 'Formate'
                              : 'Face Mill'}
                        )
                      </h4>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {activeEntry.tool.toolType === 'FORM' && activeFormSpecs
                          ? `Ø${activeFormSpecs.cutterOuterDia} × W${activeFormSpecs.cutterWidth} · d_b Ø${activeFormSpecs.boreDia}`
                          : activeBevelSpecs
                            ? `rc=${activeBevelSpecs.cutterRadius} · Pw=${activeBevelSpecs.pointWidth.toFixed(2)}`
                            : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDrawingModalOpen(true)}
                        title="공구 도면 크게 보기 (확대/이동)"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer transition-colors"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>확대</span>
                      </button>
                    </div>
                  </div>
                  {!collapsedCards.fbToolDrawing && (
                    <div
                      onClick={() => setDrawingModalOpen(true)}
                      title="클릭하여 공구 도면 확대 보기"
                      className="cursor-zoom-in transition-opacity hover:opacity-95"
                    >
                      {activeEntry.tool.toolType === 'FORM' && activeFormSpecs ? (
                        <FormToolDrawingSvg formSpecs={activeFormSpecs} sim={formLivePreview} />
                      ) : activeBevelSpecs ? (
                        <BevelToolDrawingSvg bevelSpecs={activeBevelSpecs} sim={bevelLivePreview} />
                      ) : null}
                    </div>
                  )}
                </div>
            </div>
          )}

          {/* COLUMN 3: 예상 가공 결과 + OPD 변경 시뮬레이션 + 실시간 시뮬레이션 화면 */}
          {activeEntry && activeSnapshot && (
            <div className="p-3 flex flex-col gap-2.5 min-w-0">
              {/* FORM Results (narrowed left) + OPD Change Simulation (right) & Simulation Canvas */}
              {activeEntry.tool.toolType === 'FORM' && activeFormSpecs && formLivePreview && (
                <>
                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(220px,1.02fr)_minmax(215px,0.98fr)] gap-2 items-stretch">
                    <div className="flex flex-col space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-200 dark:border-slate-800">
                        <h3 className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          예상 가공 결과 (FORM)
                        </h3>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {activeSnapshot.gearName} ·{' '}
                          {activeFormSpecs.cutType === 'roughing' ? '황삭' : '완성'} · {activeFormSpecs.passes}P
                        </span>
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden flex-1">
                        <table className="w-full text-[10px] border-collapse">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-950/70 text-[9px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                              <th className="py-0.5 px-1.5 text-left font-semibold">항목</th>
                              <th className="py-0.5 px-1.5 text-right font-semibold">예상</th>
                              <th className="py-0.5 px-1.5 text-right font-semibold">목표 / Δ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                            <tr>
                              <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                치저경 df
                              </td>
                              <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                                {formLivePreview.genRootDia.toFixed(3)}
                              </td>
                              <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formLivePreview.targetRootDia.toFixed(3)} ({formatSigned3(formLivePreview.deltaRootDia)})
                              </td>
                            </tr>
                            <tr>
                              <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {isTargetInternal ? '핀간 M_Ri' : 'OPD'}
                              </td>
                              <td className="py-1 px-1.5 text-right font-bold text-blue-700 dark:text-blue-300">
                                {formLivePreview.genOverPin.toFixed(3)}
                              </td>
                              <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formLivePreview.targetOverPin.toFixed(3)} ({formatSigned3(formLivePreview.deltaOverPin)})
                              </td>
                            </tr>
                            <tr>
                              <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {isTargetInternal ? '치홈폭 eₙ' : '치두께 sₙ'}
                              </td>
                              <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                                {(isTargetInternal
                                  ? formLivePreview.genSpaceWidthNormal
                                  : formLivePreview.genToothThicknessNormal
                                ).toFixed(3)}
                              </td>
                              <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {isTargetInternal
                                  ? `sₙ ${formLivePreview.genToothThicknessNormal.toFixed(3)}`
                                  : `eₙ ${formLivePreview.genSpaceWidthNormal.toFixed(3)}`}
                              </td>
                            </tr>
                            <tr>
                              <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                Wk (k={formLivePreview.spanTeethK})
                              </td>
                              <td className="py-1 px-1.5 text-right font-bold text-slate-900 dark:text-slate-100">
                                {formLivePreview.genSpanWk.toFixed(3)}
                              </td>
                              <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formatSigned3(formLivePreview.deltaSpanWk)}
                              </td>
                            </tr>
                            <tr>
                              <td className="py-1 px-1.5 font-sans font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                STOCK / R
                              </td>
                              <td className="py-1 px-1.5 text-right font-bold text-amber-600 dark:text-amber-400">
                                {formatSigned3(formLivePreview.actualStockPerFlank)}
                              </td>
                              <td className="py-1 px-1.5 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                R {formLivePreview.minRootFilletRadius.toFixed(3)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Right Side: OPD 변경 가공 시뮬레이션 */}
                    {renderOpdChangeSimCard()}
                  </div>

                  <div className="flex-1 flex flex-col min-h-0 pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100">
                        FORM 가공 시뮬레이션
                      </h4>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        Ø{activeFormSpecs.cutterOuterDia} × W{activeFormSpecs.cutterWidth} · h={formLivePreview.genWholeDepth.toFixed(3)}
                      </span>
                    </div>
                    <FormToolSimulation
                      formSpecs={activeFormSpecs}
                      sim={formLivePreview}
                      gearType={activeTargetLive?.gearType}
                      gearSpecs={activeTargetLive?.specs}
                      onChangeProcessKind={(processKind) => updateFormSpecs({ processKind })}
                      pairedOverlayProfile={
                        formProcessThicknessComparison
                          ? activeFormSpecs.cutType === 'finishing'
                            ? formProcessThicknessComparison.roughSim.generatedSectorPath
                            : formProcessThicknessComparison.finishSim.generatedSectorPath
                          : undefined
                      }
                      pairedStockPolygons={formProcessThicknessComparison?.roughSim.stockPolygons}
                      pairedStock={formProcessThicknessComparison?.stock}
                    />
                  </div>
                </>
              )}

              {/* BEVEL Results & Simulation */}
              {activeEntry.tool.toolType === 'BEVEL_FORM' && activeBevelSpecs && bevelLivePreview && (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        예상 가공 결과 (BEVEL · {bevelLivePreview.memberType === 'GEAR' ? '기어' : '피니언'})
                      </h3>
                      <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {bevelLivePreview.activeFlankMode === 'OB'
                          ? 'OB (Convex)'
                          : bevelLivePreview.activeFlankMode === 'IB'
                          ? 'IB (Concave)'
                          : '양면 (IB+OB)'}{' '}
                        · {activeBevelSpecs.cutType === 'roughing' ? '황삭' : '완성'} · rc={bevelLivePreview.cutterRadiusMm}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <table className="w-full text-[10.5px] border-collapse">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950/70 text-[9.5px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <th className="py-1 px-2 text-left font-semibold">항목</th>
                            <th className="py-1 px-2 text-right font-semibold">예상 가공</th>
                            <th className="py-1 px-2 text-right font-semibold">목표 / 비고</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                          <tr>
                            <td className="py-1 px-2 font-sans font-medium text-slate-700 dark:text-slate-300">
                              대상 / 가공면
                            </td>
                            <td
                              className={`py-1 px-2 text-right font-sans font-bold ${
                                bevelLivePreview.activeFlankMode === 'OB'
                                  ? 'text-violet-700 dark:text-violet-300'
                                  : bevelLivePreview.activeFlankMode === 'IB'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {bevelLivePreview.memberType === 'GEAR' ? '기어' : '피니언'} ·{' '}
                              {bevelLivePreview.activeFlankMode === 'OB'
                                ? 'OB (볼록)'
                                : bevelLivePreview.activeFlankMode === 'IB'
                                ? 'IB (오목)'
                                : '양면 동시'}
                            </td>
                            <td className="py-1 px-2 text-right text-slate-500 dark:text-slate-400">
                              {bevelLivePreview.activeFlankMode === 'OB'
                                ? `αo ${bevelLivePreview.activeBladeAngleDeg.toFixed(1)}°`
                                : bevelLivePreview.activeFlankMode === 'IB'
                                ? `αi ${bevelLivePreview.activeBladeAngleDeg.toFixed(1)}°`
                                : `α ${bevelLivePreview.activeBladeAngleDeg.toFixed(1)}°`}{' '}
                              · rc {bevelLivePreview.cutterRadiusMm.toFixed(1)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2 font-sans font-medium text-slate-700 dark:text-slate-300">
                              절삭 전치높이 (hw)
                            </td>
                            <td className="py-1 px-2 text-right font-bold text-slate-900 dark:text-slate-100">
                              {bevelLivePreview.genWholeDepth.toFixed(3)}
                            </td>
                            <td className="py-1 px-2 text-right text-slate-500 dark:text-slate-400">
                              {bevelLivePreview.targetWholeDepth.toFixed(3)} ({formatSigned3(bevelLivePreview.deltaWholeDepth)})
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2 font-sans font-medium text-slate-700 dark:text-slate-300">
                              평균 현치두께 (smn)
                            </td>
                            <td className="py-1 px-2 text-right font-bold text-blue-700 dark:text-blue-300">
                              {bevelLivePreview.genMeanChordalThickness.toFixed(3)}
                            </td>
                            <td className="py-1 px-2 text-right text-slate-500 dark:text-slate-400">
                              {bevelLivePreview.targetMeanChordalThickness.toFixed(3)} ({formatSigned3(bevelLivePreview.deltaChordalThickness)})
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2 font-sans font-medium text-slate-700 dark:text-slate-300">
                              치홈폭 (Toe / Mean / Heel)
                            </td>
                            <td className="py-1 px-2 text-right font-bold text-slate-900 dark:text-slate-100">
                              {bevelLivePreview.meanSlotWidth.toFixed(3)}
                            </td>
                            <td className="py-1 px-2 text-right text-slate-500 dark:text-slate-400">
                              {bevelLivePreview.toeSlotWidth.toFixed(2)} / {bevelLivePreview.heelSlotWidth.toFixed(2)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1 px-2 font-sans font-medium text-slate-700 dark:text-slate-300">
                              편측 STOCK / 원추각 δ
                            </td>
                            <td className="py-1 px-2 text-right font-bold text-amber-600 dark:text-amber-400">
                              {formatSigned3(bevelLivePreview.actualStockPerFlank)}
                            </td>
                            <td className="py-1 px-2 text-right text-slate-500 dark:text-slate-400">
                              δ {bevelLivePreview.pitchConeAngleDeg.toFixed(2)}° / δf {bevelLivePreview.rootConeAngleDeg.toFixed(2)}°
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col min-h-0 pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100">
                        BEVEL 가공 시뮬레이션
                      </h4>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        mm={bevelLivePreview.meanModule.toFixed(3)} · βm={bevelLivePreview.spiralAngleDeg}° ({bevelLivePreview.handOfSpiral})
                      </span>
                    </div>
                    <BevelToolSimulation
                      bevelSpecs={activeBevelSpecs}
                      sim={bevelLivePreview}
                      onChangePinionFlankMode={(mode) => updateBevelSpecs({ pinionFlankMode: mode })}
                      pairedOverlayProfile={
                        bevelProcessThicknessComparison
                          ? activeBevelSpecs.cutType === 'finishing'
                            ? bevelProcessThicknessComparison.roughSim.generatedSectorPath
                            : bevelProcessThicknessComparison.finishSim.generatedSectorPath
                          : undefined
                      }
                      pairedStockPolygons={bevelProcessThicknessComparison?.roughSim.stockPolygons}
                      pairedStock={bevelProcessThicknessComparison?.stock}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        </div>
      )}

      {/* [+ 공구 추가] Dual-Mode Modal (등록 공구 목록 선택 + 새 공구 생성) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
            {/* Modal Header + Dual Tabs */}
            <div className="px-5 pt-3.5 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    공구 목록 · 추가
                  </h3>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {addModalTab === 'list'
                      ? '등록된 공구를 검색·선택하거나 복사·삭제할 수 있습니다.'
                      : '대상 부품을 선택하면 기어 기본 정보가 저장되고 추천 치수가 자동 입력됩니다.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg gap-0.5">
                <button
                  type="button"
                  onClick={() => setAddModalTab('list')}
                  style={addModalTab === 'list' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    addModalTab === 'list'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  등록 공구 목록 ({totalToolCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAddModalTab('create')}
                  style={addModalTab === 'create' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    addModalTab === 'create'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>새 공구 생성</span>
                </button>
              </div>
            </div>

            {addModalTab === 'list' ? (
              <div className="flex flex-col flex-1 min-h-0">
                {/* Filter Bar: Process Tabs + BEVEL Member Filter + Search */}
                <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                      {TOOL_PROCESS_TABS.map((proc) => {
                        const active = addModalListTab === proc;
                        return (
                          <button
                            key={proc}
                            type="button"
                            onClick={() => setAddModalListTab(proc)}
                            style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                              active
                                ? 'text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            <span>{TOOL_PROCESS_LABELS[proc]}</span>
                            <span className={`font-mono-num text-[10px] ${active ? 'opacity-80' : 'text-slate-400'}`}>
                              {tabCounts[proc]}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {addModalListTab === 'BEVEL_FORM' && (
                      <div className="inline-flex items-center gap-0.5 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                        {(
                          [
                            { key: 'PINION', label: '피니언' },
                            { key: 'GEAR', label: '기어' },
                          ] as Array<{ key: BevelMemberType; label: string }>
                        ).map((m) => {
                          const active = addModalListBevelMember === m.key;
                          return (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => setAddModalListBevelMember(m.key)}
                              style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                                active
                                  ? 'text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              <span>{m.label}</span>
                              <span className={`font-mono-num text-[10px] ${active ? 'opacity-80' : 'text-slate-400'}`}>
                                {bevelMemberCounts[m.key]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="relative flex-1 min-w-[170px] max-w-[240px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={addModalSearch}
                      onChange={(e) => setAddModalSearch(e.target.value)}
                      placeholder="공구명 · 부품명 · 품번 검색"
                      className="w-full pl-8 pr-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Scrollable Tool List */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 max-h-[390px]">
                  {modalListedTools.length === 0 ? (
                    <div className="py-12 px-6 text-center space-y-2">
                      <Wrench className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {addModalSearch.trim()
                          ? '검색 조건과 일치하는 공구가 없습니다.'
                          : `${TOOL_PROCESS_LABELS[addModalListTab]} 등록 공구가 없습니다.`}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModalToolType(addModalListTab);
                          if (addModalListTab === 'BEVEL_FORM') {
                            setModalBevelMember(addModalListBevelMember);
                          }
                          setAddModalTab('create');
                        }}
                        style={{ backgroundColor: 'var(--agear-accent)' }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>새 공구 생성하기</span>
                      </button>
                    </div>
                  ) : (
                    modalListedTools.map((item) => {
                      const isSelected = activeEntry?.tool.id === item.tool.id;
                      const kindTag =
                        item.tool.toolType === 'GENERATING'
                          ? item.tool.hobSpecs?.generatingKind ??
                            (item.tool.linkedGear.gearType === '스플라인(IN)' ? 'SKYVING' : 'HOB')
                          : item.tool.toolType === 'FORM'
                            ? item.tool.formSpecs?.processKind === 'GRINDING'
                              ? 'GRIND'
                              : item.tool.formSpecs?.processKind === 'BROACH'
                                ? 'BROACH'
                                : 'MILL'
                            : resolveBevelMemberType(item.tool) === 'PINION' &&
                                item.tool.bevelSpecs?.cutterMethod === 'FACE_MILLING'
                              ? item.tool.bevelSpecs?.pinionFlankMode === 'IB'
                                ? 'IB'
                                : 'OB'
                              : item.tool.bevelSpecs?.cutterMethod === 'FACE_HOBBING'
                                ? 'FH'
                                : item.tool.bevelSpecs?.cutterMethod === 'FORMATE'
                                  ? 'FMT'
                                  : 'FM';
                      const cutLabel =
                        item.tool.toolType === 'GENERATING'
                          ? item.tool.hobSpecs?.cutType === 'roughing'
                            ? `황삭 · STOCK ${item.tool.hobSpecs.stockPerFlank.toFixed(3)}`
                            : '완성'
                          : item.tool.toolType === 'FORM'
                            ? item.tool.formSpecs?.cutType === 'roughing'
                              ? `황삭 · STOCK ${item.tool.formSpecs.stockPerFlank.toFixed(3)}`
                              : '완성'
                            : item.tool.bevelSpecs?.cutType === 'roughing'
                              ? `황삭 · STOCK ${item.tool.bevelSpecs.stockPerFlank.toFixed(3)}`
                              : '완성';

                      return (
                        <div
                          key={item.tool.id}
                          onClick={() => {
                            setUnmatchedSelectedGearId('');
                            if (item.tool.toolType !== toolProcessTab) {
                              onChangeToolProcessTab(item.tool.toolType);
                            }
                            if (item.tool.toolType === 'BEVEL_FORM') {
                              setBevelMemberTab(resolveBevelMemberType(item.tool));
                            }
                            prevSelectedGearIdRef.current = item.gear.id;
                            setSelectedToolId(item.tool.id);
                            onSelectGearId(item.gear.id);
                            setAddModalOpen(false);
                          }}
                          className={`px-5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/80 dark:bg-blue-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                                {kindTag}
                              </span>
                              <span
                                className={`text-xs font-bold truncate ${
                                  isSelected
                                    ? 'text-blue-700 dark:text-blue-300'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {item.tool.toolName}
                              </span>
                              {item.tool.toolCode && (
                                <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                                  {item.tool.toolCode}
                                </span>
                              )}
                              {isSelected && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9.5px] font-bold shrink-0">
                                  <Check className="w-2.5 h-2.5" />
                                  <span>선택됨</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="truncate">
                                {item.tool.linkedGear.partNumber
                                  ? `[${item.tool.linkedGear.partNumber}] `
                                  : ''}
                                {item.tool.linkedGear.gearName}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700">·</span>
                              <span className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
                                {item.tool.linkedGear.gearType} · m={formatModuleVal(item.tool.linkedGear.module)} · z=
                                {item.tool.linkedGear.teeth} · {cutLabel}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateTool(item);
                              }}
                              title="공구 복사"
                              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTool(item);
                              }}
                              title="공구 삭제"
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Modal Footer (List Tab) */}
                <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    표시 {modalListedTools.length}건 · 항목을 클릭하면 즉시 적용됩니다
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(false)}
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      닫기
                    </button>
                    {gears.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAddModalTab('create')}
                        style={{ backgroundColor: 'var(--agear-accent)' }}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>새 공구 생성</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : modalGear ? (
              <form
                onSubmit={handleCreateToolSubmit}
                className="flex flex-col flex-1 min-h-0"
              >
                <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Tool Type Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  공구 방식
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {TOOL_PROCESS_TABS.map((proc) => (
                    <button
                      key={proc}
                      type="button"
                      onClick={() => {
                        setModalToolType(proc);
                        setModalToolName(
                          buildDefaultToolName(
                            proc,
                            modalGear.gearName,
                            modalElement?.label,
                            modalElements.length > 1,
                            modalBevelMember,
                            modalBevelMethod,
                            modalBevelFlank
                          )
                        );
                        setModalToolCode(
                          `${TOOL_PROCESS_CODE_PREFIX[proc]}${
                            proc === 'BEVEL_FORM'
                              ? modalBevelMember === 'PINION'
                                ? `-P${modalBevelFlank}`
                                : '-G'
                              : ''
                          }-M${(modalElement?.specs.module || 2).toFixed(2).replace(/\.00$/, '')}`
                        );
                      }}
                      style={modalToolType === proc ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' } : undefined}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        modalToolType === proc
                          ? 'text-white shadow-xs'
                          : 'bg-[#F4F7FA] dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {TOOL_PROCESS_LABELS[proc]}
                    </button>
                  ))}
                </div>
              </div>

              {/* BEVEL-specific Member (피니언/기어), Method, and Pinion Face Mill OB/IB Selector */}
              {modalToolType === 'BEVEL_FORM' && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        BEVEL 구분 (피니언 / 기어)
                      </label>
                      <div className="grid grid-cols-2 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg gap-0.5">
                        {(
                          [
                            { key: 'PINION', label: '피니언 (Pinion)' },
                            { key: 'GEAR', label: '기어 (Gear)' },
                          ] as Array<{ key: BevelMemberType; label: string }>
                        ).map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => {
                              setModalBevelMember(m.key);
                              setModalToolName(
                                buildDefaultToolName(
                                  'BEVEL_FORM',
                                  modalGear.gearName,
                                  modalElement?.label,
                                  modalElements.length > 1,
                                  m.key,
                                  modalBevelMethod,
                                  modalBevelFlank
                                )
                              );
                            }}
                            style={modalBevelMember === m.key ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                              modalBevelMember === m.key
                                ? 'text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        BEVEL 가공 방식
                      </label>
                      <div className="grid grid-cols-3 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg gap-0.5">
                        {(
                          [
                            { key: 'FACE_MILLING', label: 'Face Mill' },
                            { key: 'FACE_HOBBING', label: 'Face Hob' },
                            { key: 'FORMATE', label: 'Formate' },
                          ] as Array<{ key: BevelCutterMethod; label: string }>
                        ).map((cm) => (
                          <button
                            key={cm.key}
                            type="button"
                            onClick={() => {
                              setModalBevelMethod(cm.key);
                              setModalToolName(
                                buildDefaultToolName(
                                  'BEVEL_FORM',
                                  modalGear.gearName,
                                  modalElement?.label,
                                  modalElements.length > 1,
                                  modalBevelMember,
                                  cm.key,
                                  modalBevelFlank
                                )
                              );
                            }}
                            style={modalBevelMethod === cm.key ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`py-1 text-[10.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                              modalBevelMethod === cm.key
                                ? 'text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {cm.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {modalBevelMember === 'PINION' && modalBevelMethod === 'FACE_MILLING' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        피니언 Face Mill 가공면 (OB / IB)
                      </label>
                      <div className="grid grid-cols-2 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setModalBevelFlank('OB');
                            setModalToolName(
                              buildDefaultToolName(
                                'BEVEL_FORM',
                                modalGear.gearName,
                                modalElement?.label,
                                modalElements.length > 1,
                                modalBevelMember,
                                modalBevelMethod,
                                'OB'
                              )
                            );
                          }}
                          className={`py-1 text-[11px] font-bold rounded cursor-pointer ${
                            modalBevelFlank === 'OB'
                              ? 'bg-violet-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          OB 가공 (외측 · Convex)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModalBevelFlank('IB');
                            setModalToolName(
                              buildDefaultToolName(
                                'BEVEL_FORM',
                                modalGear.gearName,
                                modalElement?.label,
                                modalElements.length > 1,
                                modalBevelMember,
                                modalBevelMethod,
                                'IB'
                              )
                            );
                          }}
                          className={`py-1 text-[11px] font-bold rounded cursor-pointer ${
                            modalBevelFlank === 'IB'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          IB 가공 (내측 · Concave)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Part & Gear Element Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    대상 부품 선택
                  </label>
                  <select
                    value={modalGear.id}
                    onChange={(e) => {
                      const nextG = gears.find((g) => g.id === e.target.value);
                      if (!nextG) return;
                      const els = getPartGearElements(nextG);
                      const firstEl = els[0];
                      setModalGearId(nextG.id);
                      setModalElementId(firstEl?.id || '');
                      setModalStock(computeRecommendedStockByModule(firstEl?.specs.module || 2));
                      setModalToolName(
                        `${TOOL_PROCESS_LABELS[modalToolType]}-${nextG.gearName}${
                          els.length > 1 && firstEl ? ` (${firstEl.label})` : ''
                        }`
                      );
                      setModalToolCode(
                        `${TOOL_PROCESS_CODE_PREFIX[modalToolType]}-M${(
                          firstEl?.specs.module || 2
                        )
                          .toFixed(2)
                          .replace(/\.00$/, '')}`
                      );
                    }}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {gears.map((g, idx) => (
                      <option key={g.id} value={g.id}>
                        {idx + 1}. {g.partNumber ? `[${g.partNumber}] ` : ''}
                        {g.gearName} ({g.project})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    부품 내 기어 선택
                  </label>
                  <select
                    value={modalElement?.id || ''}
                    onChange={(e) => {
                      const el = modalElements.find((item) => item.id === e.target.value);
                      if (!el) return;
                      setModalElementId(el.id);
                      setModalStock(computeRecommendedStockByModule(el.specs.module));
                      setModalToolName(
                        `${TOOL_PROCESS_LABELS[modalToolType]}-${modalGear.gearName}${
                          modalElements.length > 1 ? ` (${el.label})` : ''
                        }`
                      );
                      setModalToolCode(
                        `${TOOL_PROCESS_CODE_PREFIX[modalToolType]}-M${el.specs.module
                          .toFixed(2)
                          .replace(/\.00$/, '')}`
                      );
                    }}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {modalElements.map((el, idx) => (
                      <option key={el.id} value={el.id}>
                        #{idx + 1} {el.label} ({el.gearType}, m={el.specs.module}, z={el.specs.teeth})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Linked Gear Auto-Saved Preview */}
              {modalGearSnapshot && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    기본 저장되는 기어 정보
                  </div>
                  <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {modalGearSnapshot.gearType} · m={modalGearSnapshot.module.toFixed(3)} · z=
                    {modalGearSnapshot.teeth} · α={modalGearSnapshot.pressureAngle.toFixed(2)}° · β=
                    {modalGearSnapshot.helixAngle.toFixed(2)}° · x=
                    {modalGearSnapshot.profileShift.toFixed(3)} · PCD=
                    {modalGearSnapshot.pitchDia.toFixed(3)} · df={modalGearSnapshot.rootDia.toFixed(3)}
                  </div>
                </div>
              )}

              {/* Tool Name & Code */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    공구명
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={modalToolName}
                    onChange={(e) => setModalToolName(e.target.value)}
                    placeholder="예: GENERATING-Input Shaft"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    공구번호 (선택)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={modalToolCode}
                    onChange={(e) => setModalToolCode(e.target.value)}
                    placeholder="예: GEN-M2.0-01"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Cut Type (완성 / 황삭 + 정삭량 STOCK) for GENERATING, FORM, and BEVEL */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {TOOL_PROCESS_LABELS[modalToolType]} 가공 구분
                    </label>
                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setModalCutType('finishing')}
                        style={modalCutType === 'finishing' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          modalCutType === 'finishing'
                            ? 'text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        완성 (Finishing)
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalCutType('roughing')}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          modalCutType === 'roughing'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        황삭 (Roughing)
                      </button>
                    </div>
                  </div>

                  <div className="w-44">
                    <label className="block text-xs font-bold text-amber-700 dark:text-amber-400 mb-1">
                      STOCK(두께, 편측 mm)
                    </label>
                    <CalcNumberInput
                      min={0}
                      max={2}
                      step={0.005}
                      value={modalStock}
                      onCommit={(val) => setModalStock(typeof val === 'number' ? val : 0.08)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num font-bold text-right bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex justify-end gap-2 shrink-0">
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
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
              >
                공구 생성
              </button>
            </div>
              </form>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                먼저 [부품] 탭에서 대상 부품을 등록해 주세요.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen HOB Generating Profile Simulation Popup Modal */}
      {simModalOpen && activeEntry && activeHob && activeTargetLive && activeSnapshot && (
        <HobSimulationModal
          isOpen={simModalOpen}
          toolName={activeEntry.tool.toolName}
          hobSpecs={activeHob}
          gearType={activeTargetLive.gearType}
          gearSpecs={activeTargetLive.specs}
          linkedGear={activeSnapshot}
          onClose={() => setSimModalOpen(false)}
        />
      )}

      {/* 다른 기어 적용 시뮬레이션 모달 */}
      {applyOtherGearOpen && activeEntry && (
        <ToolApplyOtherGearModal
          isOpen={applyOtherGearOpen}
          tool={activeEntry.tool}
          hobSpecs={activeHob}
          formSpecs={activeFormSpecs}
          bevelSpecs={activeBevelSpecs}
          gears={gears}
          currentPartId={activeEntry.tool.linkedGear.partId}
          currentElementId={activeEntry.tool.linkedGear.elementId}
          onRegisterAppliedPart={handleRegisterAppliedPartFromModal}
          onClose={() => setApplyOtherGearOpen(false)}
        />
      )}

      {/* 공구 도면 확대 모달 (GENERATING / FORM / BEVEL 공용) */}
      {drawingModalOpen && activeEntry && (
        <ToolDrawingExpandModal
          open={drawingModalOpen}
          onClose={() => setDrawingModalOpen(false)}
          title={
            activeEntry.tool.toolType === 'GENERATING'
              ? `공구 도면 (${activeGeneratingKind}) · ${activeEntry.tool.toolName}`
              : activeEntry.tool.toolType === 'FORM'
                ? `FORM 공구 도면 · ${activeEntry.tool.toolName}`
                : `BEVEL 공구 도면 · ${activeEntry.tool.toolName}`
          }
          subtitle={
            activeEntry.tool.toolType === 'GENERATING' && activeHob
              ? `mₙ=${formatModuleVal(activeHob.module)} · αₙ=${activeHob.pressureAngle.toFixed(1)}° · Ø${activeHob.outerDia} × L${activeHob.hobLength}`
              : activeEntry.tool.toolType === 'FORM' && activeFormSpecs
                ? `m=${formatModuleVal(activeFormSpecs.module)} · α=${activeFormSpecs.pressureAngle.toFixed(1)}° · Ø${activeFormSpecs.cutterOuterDia} × W${activeFormSpecs.cutterWidth}`
                : activeBevelSpecs
                  ? `${activeBevelSpecs.cutterMethod} · rc=${activeBevelSpecs.cutterRadius}mm · Pw=${activeBevelSpecs.pointWidth.toFixed(3)}mm`
                  : ''
          }
          specItems={
            activeEntry.tool.toolType === 'GENERATING' && activeHob
              ? [
                  { label: '외경 D₀', value: `Ø${activeHob.outerDia} mm` },
                  { label: '전장 L', value: `${activeHob.hobLength} mm` },
                  { label: '내경 d_b', value: `Ø${activeHob.boreDia} mm` },
                  { label: '치끝 높이 h_a0', value: `${activeHob.hobAddendum.toFixed(3)} mm` },
                  { label: '치뿌리 높이 h_f0', value: `${activeHob.hobDedendum.toFixed(3)} mm` },
                  { label: '기준 치두께 s₀', value: `${activeHob.hobToothThickness.toFixed(3)} mm` },
                ]
              : activeEntry.tool.toolType === 'FORM' && activeFormSpecs
                ? [
                    { label: '공구 외경 D', value: `Ø${activeFormSpecs.cutterOuterDia} mm` },
                    { label: '공구 폭 W', value: `${activeFormSpecs.cutterWidth} mm` },
                    { label: '내경 d_b', value: `Ø${activeFormSpecs.boreDia} mm` },
                    { label: '치형 깊이 h_c', value: `${activeFormSpecs.profileDepth.toFixed(3)} mm` },
                    { label: '선단폭 s_tip', value: `${activeFormSpecs.tipWidth.toFixed(3)} mm` },
                    { label: '선단 R r_tip', value: `R${activeFormSpecs.tipRadius.toFixed(3)} mm` },
                  ]
                : activeBevelSpecs
                  ? [
                      { label: '커터 반경 rc', value: `${activeBevelSpecs.cutterRadius} mm` },
                      { label: '블레이드 수', value: `${activeBevelSpecs.bladeGroups}개` },
                      { label: '내/외 블레이드각', value: `${activeBevelSpecs.innerBladeAngle}° / ${activeBevelSpecs.outerBladeAngle}°` },
                      { label: '선단폭 Pw', value: `${activeBevelSpecs.pointWidth.toFixed(3)} mm` },
                      { label: '절삭 깊이 h_w', value: `${activeBevelSpecs.cuttingDepth.toFixed(3)} mm` },
                      { label: '스파이럴각 βm', value: `${activeBevelSpecs.spiralAngle}° (${activeBevelSpecs.handOfSpiral})` },
                    ]
                  : []
          }
        >
          {activeEntry.tool.toolType === 'GENERATING' && activeHob ? (
            <HobToolDrawingSvg hobSpecs={activeHob} />
          ) : activeEntry.tool.toolType === 'FORM' && activeFormSpecs ? (
            <FormToolDrawingSvg formSpecs={activeFormSpecs} sim={formLivePreview} />
          ) : activeBevelSpecs ? (
            <BevelToolDrawingSvg bevelSpecs={activeBevelSpecs} sim={bevelLivePreview} />
          ) : null}
        </ToolDrawingExpandModal>
      )}

      {/* 완성 / 황삭 치형 단면 중첩 비교 모달 (GENERATING / FORM / BEVEL 공용) */}
      {toothOverlayOpen && activeToothOverlayData && activeEntry && (
        <ToothProfileOverlayModal
          isOpen={toothOverlayOpen}
          data={activeToothOverlayData}
          onChangeCutType={(cutType) => {
            if (activeEntry.tool.toolType === 'GENERATING') {
              updateHobSpecs({ cutType });
            } else if (activeEntry.tool.toolType === 'FORM') {
              updateFormSpecs({ cutType });
            } else if (activeEntry.tool.toolType === 'BEVEL_FORM') {
              updateBevelSpecs({ cutType });
            }
          }}
          onChangeStock={(stockVal) => {
            const rounded = Math.max(0, Math.round(stockVal * 10000) / 10000);
            if (activeEntry.tool.toolType === 'GENERATING') {
              updateHobSpecs({ stockPerFlank: rounded, autoSyncThickness: true });
            } else if (activeEntry.tool.toolType === 'FORM') {
              updateFormSpecs({ stockPerFlank: rounded, autoSyncProfile: true });
            } else if (activeEntry.tool.toolType === 'BEVEL_FORM') {
              updateBevelSpecs({ stockPerFlank: rounded, autoSyncBlade: true });
            }
          }}
          onClose={() => setToothOverlayOpen(false)}
        />
      )}

      {/* 프로튜버런스 (Protuberance) 가공 결과 단면 중첩 비교 모달 (GENERATING) */}
      {protoOverlayOpen && activeProtuberanceOverlayData && activeEntry && (
        <ProtuberanceOverlayModal
          isOpen={protoOverlayOpen}
          data={activeProtuberanceOverlayData}
          onChangeProtuberance={(pr, height) => {
            updateHobSpecs({
              protuberance: Math.max(0, pr),
              ...(height !== undefined ? { protuberanceHeight: Math.max(0, height) } : {}),
            });
          }}
          onChangeProtuberanceHeight={(hPr) => {
            const cleanH = Math.max(0, hPr);
            const autoPr =
              cleanH > 0 && activeHob && activeHob.protuberance <= 0
                ? computeRecommendedProtuberanceByHeight(
                    cleanH,
                    activeHob.module,
                    activeHob.pressureAngle,
                    activeHob.stockPerFlank
                  )
                : undefined;
            updateHobSpecs({
              protuberanceHeight: cleanH,
              ...(autoPr !== undefined ? { protuberance: autoPr } : {}),
            });
          }}
          onChangeStock={(stockVal) => {
            const rounded = Math.max(0, Math.round(stockVal * 10000) / 10000);
            updateHobSpecs({ stockPerFlank: rounded, autoSyncThickness: true });
          }}
          onOpenGuide={() => setProtoGuideOpen(true)}
          onClose={() => setProtoOverlayOpen(false)}
        />
      )}

      {/* 프로튜버런스 (Protuberance) 추가 항목 · 도식 안내 팝업 (GENERATING) */}
      {protoGuideOpen && activeHob && (
        <ProtuberanceGuideModal
          isOpen={protoGuideOpen}
          hobSpecs={activeHob}
          onApplyRecommended={(pr, hPr) => {
            updateHobSpecs({
              protuberance: Math.max(0, pr),
              protuberanceHeight: Math.max(0, hPr),
            });
          }}
          onOpenOverlay={() => setProtoOverlayOpen(true)}
          onClose={() => setProtoGuideOpen(false)}
        />
      )}

      {/* 등면적 가공 PASS 검토 팝업 (GENERATING & FORM 공용 · 엑셀 내보내기 지원) */}
      {machiningReviewOpen &&
        activeEntry &&
        activeTargetLive &&
        activeEntry.tool.toolType === 'GENERATING' &&
        activeHob &&
        generatingEqualArea && (
          <MachiningPassReviewModal
            isOpen={machiningReviewOpen}
            onClose={() => setMachiningReviewOpen(false)}
            processLabel={`GENERATING · ${activeGeneratingKind}`}
            partNumber={activeTargetLive.gear.partNumber}
            gearName={activeTargetLive.gear.gearName}
            toolName={activeEntry.tool.toolName}
            toolCode={activeEntry.tool.toolCode}
            gearType={activeTargetLive.gearType}
            moduleVal={Number(activeHob.module) || Number(activeTargetLive.specs.module) || 2}
            teeth={Number(activeTargetLive.specs.teeth) || 20}
            pressureAngle={
              Number(activeHob.pressureAngle) || Number(activeTargetLive.specs.pressureAngle) || 20
            }
            cutTypeLabel={activeHob.cutType === 'roughing' ? '황삭 (Roughing)' : '완성 (Finishing)'}
            passes={activeHob.passes ?? 3}
            onChangePasses={(next) => updateHobSpecs({ passes: next })}
            genWholeDepth={generatingEqualArea.genWholeDepth}
            totalCutAreaMm2={generatingEqualArea.totalCutAreaMm2}
            genTipDia={generatingEqualArea.genTipDia}
            genRootDia={generatingEqualArea.genRootDia}
            tipWidthMm={generatingEqualArea.tipWidthMm}
            equalAreaPasses={generatingEqualArea.equalAreaPasses}
          />
        )}

      {machiningReviewOpen &&
        activeEntry &&
        activeTargetLive &&
        activeEntry.tool.toolType === 'FORM' &&
        activeFormSpecs &&
        formLivePreview && (
          <MachiningPassReviewModal
            isOpen={machiningReviewOpen}
            onClose={() => setMachiningReviewOpen(false)}
            processLabel={`FORM · ${
              activeFormSpecs.processKind === 'MILLING'
                ? '밀링 커터'
                : activeFormSpecs.processKind === 'GRINDING'
                ? '연삭 휠'
                : '브로치'
            }`}
            partNumber={activeTargetLive.gear.partNumber}
            gearName={activeTargetLive.gear.gearName}
            toolName={activeEntry.tool.toolName}
            toolCode={activeEntry.tool.toolCode}
            gearType={activeTargetLive.gearType}
            moduleVal={
              Number(activeFormSpecs.module) || Number(activeTargetLive.specs.module) || 2
            }
            teeth={Number(activeTargetLive.specs.teeth) || 20}
            pressureAngle={
              Number(activeFormSpecs.pressureAngle) ||
              Number(activeTargetLive.specs.pressureAngle) ||
              20
            }
            cutTypeLabel={
              activeFormSpecs.cutType === 'roughing' ? '황삭 (Roughing)' : '완성 (Finishing)'
            }
            passes={activeFormSpecs.passes}
            onChangePasses={(next) => updateFormSpecs({ passes: next })}
            genWholeDepth={formLivePreview.genWholeDepth}
            totalCutAreaMm2={formLivePreview.totalCutAreaMm2}
            genTipDia={formLivePreview.genTipDia}
            genRootDia={formLivePreview.genRootDia}
            tipWidthMm={activeFormSpecs.tipWidth || 0.4}
            equalAreaPasses={formLivePreview.equalAreaPasses}
          />
        )}
    </div>
  );
};
