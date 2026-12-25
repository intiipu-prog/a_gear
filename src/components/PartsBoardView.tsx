import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cog,
  Copy,
  Download,
  EyeOff,
  FileJson,
  Flame,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  GearElement,
  GearPart,
  GearType,
  PartIOInfo,
  ToolDesignEntry,
  ToolProcessType,
} from '../types/gear';
import { calculateGearMetrics } from '../utils/gearMath';
import { formatIORoleLabel, getPartGearElements } from '../utils/gearPartHelpers';
import { PartIOCompactCell } from './PartIOFields';

export type PartTabPreviewKind = 'design' | 'tool' | 'heat' | 'comp';

interface PartsBoardViewProps {
  gears: GearPart[];
  selectedGearId: string;
  onSelectPart?: (gearId: string) => void;
  onOpenDesign: (gearId: string, elementId?: string) => void;
  onOpenTool: (gearId: string, processType?: ToolProcessType) => void;
  onOpenHeat: (gearId: string) => void;
  onOpenComp: (gearId: string, elementId?: string) => void;
  onPreviewTab?: (
    gearId: string,
    kind: PartTabPreviewKind,
    options?: { elementId?: string; processType?: ToolProcessType }
  ) => void;
  onEditPart?: (gear: GearPart) => void;
  onDuplicatePart?: (gear: GearPart) => void;
  onDeletePart?: (gear: GearPart) => void;
  onReorderParts?: (fromIdx: number, toIdx: number) => void;
  onToggleExclude?: (gearId: string) => void;
  onRestoreExcluded?: (gearId: string) => void;
  onAddSubGear?: (gear: GearPart) => void;
  onRenameSubGear?: (gear: GearPart, element: GearElement) => void;
  onDuplicateSubGear?: (gear: GearPart, element: GearElement) => void;
  onDeleteSubGear?: (gear: GearPart, elementId: string) => void;
  onUpdateIO?: (gearId: string, nextIO: PartIOInfo | undefined) => void;
  onExportPartJson?: (gearId: string) => void;
  onImportPartJson?: (gearId?: string) => void;
  onDropJsonFile?: (file: File, targetGearId?: string) => void;
  onOpenAddModal?: () => void;
}

type GearTypeFilter = 'all' | GearType;
type DataPresenceFilter = 'all' | 'has_tool' | 'has_heat';
type SortMode = 'order' | 'newest' | 'partNumber' | 'name';
type GearListScope = 'all' | 'selected';

interface LinkedToolInfo {
  tool: ToolDesignEntry;
  ownerGearId: string;
  isShared: boolean;
  shortTag: string;
}

interface FlattenedGearRow {
  gear: GearPart;
  element: GearElement;
  elementIndex: number;
  totalElementsInPart: number;
  tools: LinkedToolInfo[];
  pcd: number;
  tipDia: number;
  rootDia: number;
  isBevel: boolean;
}

const GEAR_TYPE_FILTERS: Array<{ key: GearTypeFilter; label: string }> = [
  { key: 'all', label: '전체' },
  { key: '인볼루트', label: '인볼루트' },
  { key: '스플라인(EX)', label: '스플라인(EX)' },
  { key: '스플라인(IN)', label: '스플라인(IN)' },
  { key: '베벨기어', label: '베벨기어' },
];

const DATA_FILTERS: Array<{ key: DataPresenceFilter; label: string }> = [
  { key: 'all', label: '전체' },
  { key: 'has_tool', label: '공구 있음' },
  { key: 'has_heat', label: '열처리 있음' },
];

function getToolShortTag(tool: ToolDesignEntry): string {
  if (tool.toolType === 'GENERATING') {
    return tool.hobSpecs?.generatingKind || 'HOB';
  }
  if (tool.toolType === 'FORM') {
    const kind = tool.formSpecs?.processKind;
    if (kind === 'GRINDING') return 'FORM·연삭';
    if (kind === 'BROACH') return 'BROACH';
    return 'FORM';
  }
  return 'BEVEL';
}

function getGearTypeTextClass(type: GearType): string {
  switch (type) {
    case '인볼루트':
      return 'text-blue-700 dark:text-blue-300 bg-blue-50/90 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800';
    case '스플라인(EX)':
      return 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-800';
    case '스플라인(IN)':
      return 'text-violet-700 dark:text-violet-300 bg-violet-50/90 dark:bg-violet-950/50 border-violet-200/80 dark:border-violet-800';
    case '베벨기어':
      return 'text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800';
    default:
      return 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700';
  }
}

function renderGearTypeMiniIcon(type: GearType): React.ReactNode {
  if (type === '베벨기어') {
    return (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 11.5L5.2 4.5h5.6l2.7 7H2.5z" />
        <path d="M5.5 11.5L6.7 5.5M10.5 11.5L9.3 5.5M8 11.5V4.5" />
      </svg>
    );
  }
  if (type === '스플라인(EX)') {
    return (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="8" cy="8" r="3.6" />
        <path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M12.4 3.6l-1.3 1.3M4.9 11.1l-1.3 1.3" />
      </svg>
    );
  }
  if (type === '스플라인(IN)') {
    return (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="8" cy="8" r="5.8" />
        <path d="M8 2.4v2M8 11.6v2M2.4 8h2M11.6 8h2M4.1 4.1l1.4 1.4M10.5 10.5l1.4 1.4M11.9 4.1l-1.4 1.4M5.5 10.5l-1.4 1.4" />
      </svg>
    );
  }
  return <Cog className="w-3.5 h-3.5" />;
}

function countHeatOrders(gear: GearPart): number {
  const entries = gear.heatEntries || [];
  if (entries.length === 0) return 0;
  const set = new Set<string>();
  entries.forEach((e) => set.add((e.batchNo || '').trim() || '__default__'));
  return set.size;
}

export const PartsBoardView: React.FC<PartsBoardViewProps> = ({
  gears,
  selectedGearId,
  onSelectPart,
  onOpenDesign,
  onOpenTool,
  onOpenHeat,
  onOpenComp,
  onPreviewTab,
  onEditPart,
  onDuplicatePart,
  onDeletePart,
  onReorderParts,
  onToggleExclude,
  onRestoreExcluded,
  onAddSubGear,
  onRenameSubGear,
  onDuplicateSubGear,
  onDeleteSubGear,
  onUpdateIO,
  onExportPartJson,
  onImportPartJson,
  onDropJsonFile,
  onOpenAddModal,
}) => {
  // Top Gear List default = 'all' (Option 2: All Gears List Centered!)
  const [gearScope, setGearScope] = useState<GearListScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<GearTypeFilter>('all');
  const [dataFilter, setDataFilter] = useState<DataPresenceFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('order');
  const [pageSize, setPageSize] = useState<number>(15);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [dragTargetGearId, setDragTargetGearId] = useState<string | null>(null);
  const [draggingPartIndex, setDraggingPartIndex] = useState<number | null>(null);
  const [dragOverPartIndex, setDragOverPartIndex] = useState<number | null>(null);
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const gearListCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!armedDeleteId) return;
    const timer = window.setTimeout(() => setArmedDeleteId(null), 3500);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArmedDeleteId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [armedDeleteId]);

  const handleTwoClickDelete = (gear: GearPart) => {
    if (!onDeletePart) return;
    if (armedDeleteId === gear.id) {
      setArmedDeleteId(null);
      onDeletePart(gear);
    } else {
      setArmedDeleteId(gear.id);
    }
  };

  const hasDraggedFile = (e: React.DragEvent): boolean =>
    Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    projectFilter !== 'all' ||
    typeFilter !== 'all' ||
    dataFilter !== 'all';

  const canDragReorder = Boolean(onReorderParts) && sortMode === 'order' && !hasActiveFilters;

  const handleRowDragStart = (e: React.DragEvent, gearId: string, orderIndex: number) => {
    if (!canDragReorder) {
      e.preventDefault();
      return;
    }
    setDraggingPartIndex(orderIndex);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/agear-part-id', gearId);
  };

  const handleRowDragOver = (e: React.DragEvent, gearId: string, orderIndex: number) => {
    if (onDropJsonFile && hasDraggedFile(e)) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      if (dragTargetGearId !== gearId) {
        setDragTargetGearId(gearId);
      }
      return;
    }
    if (canDragReorder && draggingPartIndex !== null) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (dragOverPartIndex !== orderIndex) {
        setDragOverPartIndex(orderIndex);
      }
    }
  };

  const handleRowDragLeave = (e: React.DragEvent, gearId: string, orderIndex: number) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragTargetGearId === gearId) {
      setDragTargetGearId(null);
    }
    if (dragOverPartIndex === orderIndex) {
      setDragOverPartIndex(null);
    }
  };

  const handleRowDrop = (e: React.DragEvent, gearId: string, orderIndex: number) => {
    if (onDropJsonFile && hasDraggedFile(e)) {
      e.preventDefault();
      e.stopPropagation();
      setDragTargetGearId(null);
      const files = Array.from(e.dataTransfer.files || []);
      const jsonFile =
        files.find((f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json') ||
        files[0];
      if (jsonFile) {
        onDropJsonFile(jsonFile, gearId);
      }
      return;
    }
    if (canDragReorder && onReorderParts && draggingPartIndex !== null) {
      e.preventDefault();
      e.stopPropagation();
      if (draggingPartIndex !== orderIndex) {
        onReorderParts(draggingPartIndex, orderIndex);
      }
      setDraggingPartIndex(null);
      setDragOverPartIndex(null);
    }
  };

  const handleRowDragEnd = () => {
    setDraggingPartIndex(null);
    setDragOverPartIndex(null);
    setDragTargetGearId(null);
  };

  // Build map of all tools linked to each part (both own toolDesigns and shared appliedParts)
  const linkedToolsByPartId = useMemo(() => {
    const map = new Map<string, LinkedToolInfo[]>();
    gears.forEach((g) => map.set(g.id, []));

    gears.forEach((owner) => {
      const ownTools = owner.toolDesigns || [];
      ownTools.forEach((tool) => {
        const shortTag = getToolShortTag(tool);
        const ownerList = map.get(owner.id);
        if (ownerList && !ownerList.some((x) => x.tool.id === tool.id)) {
          ownerList.push({
            tool,
            ownerGearId: owner.id,
            isShared: false,
            shortTag,
          });
        }
        (tool.appliedParts || []).forEach((ap) => {
          if (ap.partId === owner.id) return;
          const targetList = map.get(ap.partId);
          if (targetList && !targetList.some((x) => x.tool.id === tool.id)) {
            targetList.push({
              tool,
              ownerGearId: owner.id,
              isShared: true,
              shortTag,
            });
          }
        });
      });
    });

    return map;
  }, [gears]);

  // Available projects for dropdown filter
  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    gears.forEach((g) => {
      if (g.project?.trim()) set.add(g.project.trim());
    });
    return Array.from(set);
  }, [gears]);

  // Selected part reference (fallback to first non-excluded part)
  const activeSelectedPart = useMemo(() => {
    return (
      gears.find((g) => g.id === selectedGearId) ||
      gears.find((g) => !g.excludedFromReview) ||
      gears[0] ||
      null
    );
  }, [gears, selectedGearId]);

  // Overall board counts
  const boardSummary = useMemo(() => {
    let withTools = 0;
    let withHeat = 0;
    let excluded = 0;
    let totalGearCount = 0;
    let involuteCount = 0;
    let splineCount = 0;
    let bevelCount = 0;

    gears.forEach((g) => {
      if ((linkedToolsByPartId.get(g.id)?.length || 0) > 0) withTools += 1;
      if ((g.heatEntries?.length || 0) > 0 || Boolean(g.heatImageUrl)) withHeat += 1;
      if (g.excludedFromReview) {
        excluded += 1;
        return;
      }
      const elems = getPartGearElements(g);
      totalGearCount += elems.length;
      elems.forEach((el) => {
        if (el.gearType === '인볼루트') involuteCount += 1;
        else if (el.gearType === '베벨기어') bevelCount += 1;
        else splineCount += 1;
      });
    });

    return {
      total: gears.length,
      withTools,
      withHeat,
      excluded,
      totalGearCount,
      involuteCount,
      splineCount,
      bevelCount,
    };
  }, [gears, linkedToolsByPartId]);

  // Filter & sort parts rows (Bottom List)
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indexed = gears.map((gear, index) => ({
      gear,
      orderIndex: index,
      elements: getPartGearElements(gear),
      tools: linkedToolsByPartId.get(gear.id) || [],
    }));

    const filtered = indexed.filter(({ gear, elements, tools }) => {
      if (projectFilter !== 'all' && gear.project !== projectFilter) return false;
      if (
        typeFilter !== 'all' &&
        gear.gearType !== typeFilter &&
        !elements.some((el) => el.gearType === typeFilter)
      ) {
        return false;
      }
      if (dataFilter === 'has_tool' && tools.length === 0) return false;
      if (
        dataFilter === 'has_heat' &&
        (gear.heatEntries?.length || 0) === 0 &&
        !gear.heatImageUrl
      ) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        gear.partNumber || '',
        gear.gearName || '',
        gear.project || '',
        gear.moduleName || '',
        gear.gearType || '',
        ...elements.map((el) => `${el.label} ${el.gearType}`),
        ...tools.map((t) => `${t.tool.toolName} ${t.tool.toolCode || ''} ${t.shortTag}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    if (sortMode === 'newest') {
      filtered.sort((a, b) => (b.gear.createdAt || '').localeCompare(a.gear.createdAt || ''));
    } else if (sortMode === 'partNumber') {
      filtered.sort((a, b) =>
        (a.gear.partNumber || 'zzz').localeCompare(b.gear.partNumber || 'zzz', 'ko')
      );
    } else if (sortMode === 'name') {
      filtered.sort((a, b) => (a.gear.gearName || '').localeCompare(b.gear.gearName || '', 'ko'));
    }

    return filtered;
  }, [gears, linkedToolsByPartId, projectFilter, typeFilter, dataFilter, searchQuery, sortMode]);

  // Flattened Gear List rows (Top List — default shows all active gears matching filters!)
  const gearListRows = useMemo<FlattenedGearRow[]>(() => {
    const sourceParts =
      gearScope === 'selected'
        ? activeSelectedPart
          ? [
              {
                gear: activeSelectedPart,
                elements: getPartGearElements(activeSelectedPart),
                tools: linkedToolsByPartId.get(activeSelectedPart.id) || [],
              },
            ]
          : []
        : filteredRows.filter((row) => !row.gear.excludedFromReview);

    const rows: FlattenedGearRow[] = [];
    for (const { gear, elements, tools } of sourceParts) {
      elements.forEach((el, elIdx) => {
        if (gearScope === 'all' && typeFilter !== 'all' && el.gearType !== typeFilter) {
          return;
        }
        const calc = calculateGearMetrics(el.gearType, el.specs);
        rows.push({
          gear,
          element: el,
          elementIndex: elIdx,
          totalElementsInPart: elements.length,
          tools,
          pcd: calc.pitchDiameter,
          tipDia: calc.tipDiameter,
          rootDia: calc.rootDiameter,
          isBevel: el.gearType === '베벨기어',
        });
      });
    }
    return rows;
  }, [gearScope, activeSelectedPart, filteredRows, linkedToolsByPartId, typeFilter]);

  const selectedPartGearCount = activeSelectedPart
    ? getPartGearElements(activeSelectedPart).length
    : 0;

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, projectFilter, typeFilter, dataFilter, sortMode, pageSize]);

  const effectivePageSize = pageSize === 0 ? Math.max(1, filteredRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / effectivePageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * effectivePageSize;
  const pageRows = filteredRows.slice(startIdx, startIdx + effectivePageSize);

  const resetFilters = () => {
    setSearchQuery('');
    setProjectFilter('all');
    setTypeFilter('all');
    setDataFilter('all');
    setSortMode('order');
  };

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxButtons = 5;
    let start = Math.max(1, safePage - Math.floor(maxButtons / 2));
    const end = Math.min(totalPages, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    return pages;
  }, [safePage, totalPages]);

  const handleFocusPartGears = (gearId: string) => {
    onSelectPart?.(gearId);
    setGearScope('selected');
    gearListCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <div className="space-y-4">
      {/* ===================================================================== */}
      {/* SECTION ① TOP: GEAR LIST OVERVIEW (Default: All Active Gears)          */}
      {/* ===================================================================== */}
      <section
        ref={gearListCardRef}
        aria-label="기어 리스트"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
      >
        {/* Top Gear List Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
                <Layers className="w-4 h-4 text-[#1E3A5F] dark:text-sky-400 shrink-0" />
                <span>기어 리스트</span>
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                <span>
                  검토 기어 <strong className="text-slate-800 dark:text-slate-100">{boardSummary.totalGearCount}</strong>개
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>인볼루트 {boardSummary.involuteCount}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>스플라인 {boardSummary.splineCount}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>베벨 {boardSummary.bevelCount}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Primary Scope Toggle: All Gears vs Selected Part Gears */}
              <div
                role="tablist"
                aria-label="기어 리스트 표시 범위"
                className="inline-flex items-center p-0.5 bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={gearScope === 'all'}
                  onClick={() => setGearScope('all')}
                  style={gearScope === 'all' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    gearScope === 'all'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  전체 기어 ({boardSummary.totalGearCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={gearScope === 'selected'}
                  onClick={() => setGearScope('selected')}
                  style={gearScope === 'selected' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    gearScope === 'selected'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  선택 부품만 ({selectedPartGearCount})
                </button>
              </div>

              {/* Selected Part Quick Add Gear + I/O */}
              {onAddSubGear && activeSelectedPart && (
                <button
                  type="button"
                  onClick={() => onAddSubGear(activeSelectedPart)}
                  title={`"${activeSelectedPart.gearName}" 부품에 기어 추가`}
                  className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-white rounded-lg hover:opacity-92 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>기어 추가</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Gear Type Filter + Selected Part I/O Context */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-0.5 bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {GEAR_TYPE_FILTERS.map((f) => {
                const active = typeFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setTypeFilter(f.key)}
                    style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {activeSelectedPart && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate max-w-[220px]">
                  선택 부품:{' '}
                  <strong className="text-slate-800 dark:text-slate-100">
                    {activeSelectedPart.gearName}
                  </strong>
                </span>
                {onUpdateIO && (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
                    <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      I/O
                    </span>
                    <PartIOCompactCell
                      ioInfo={activeSelectedPart.ioInfo}
                      onChange={(next) => onUpdateIO(activeSelectedPart.id, next)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Gear List Content */}
        {gearListRows.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-1.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              표시할 기어가 없습니다.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              필터 조건을 초기화하거나 하단 부품 리스트에서 부품을 선택해 기어를 추가해 주세요.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Flat Gear Table (Scrollable vertical cap so Bottom Parts List stays visible!) */}
            <div className="hidden md:block overflow-x-auto max-h-[320px] overflow-y-auto">
              <table className="w-full min-w-[960px] text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="agear-sheet-thead text-[11px] font-semibold">
                    <th className="py-2 px-2 w-10 text-center whitespace-nowrap">No.</th>
                    <th className="py-2 px-2.5 min-w-[165px] text-left whitespace-nowrap">부품명 · 품번</th>
                    <th className="py-2 px-2.5 w-[184px] text-left whitespace-nowrap">기어명 · 종류</th>
                    <th className="py-2 px-2 w-[66px] text-right whitespace-nowrap">모듈(m)</th>
                    <th className="py-2 px-2 w-[54px] text-right whitespace-nowrap">잇수(z)</th>
                    <th className="py-2 px-2 w-[90px] text-center whitespace-nowrap">α / β</th>
                    <th className="py-2 px-2 w-[82px] text-right whitespace-nowrap">P.C.D</th>
                    <th className="py-2 px-2 w-[68px] text-right whitespace-nowrap">치폭(b)</th>
                    <th className="py-2 px-2.5 w-[188px] text-center whitespace-nowrap">설계 · 관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {gearListRows.map((row, idx) => {
                    const { gear, element, elementIndex, totalElementsInPart, tools, pcd } = row;
                    const isPartSelected = gear.id === selectedGearId;
                    const isExcluded = Boolean(gear.excludedFromReview);
                    const helixVal = element.specs.helixAngle ?? 0;

                    return (
                      <tr
                        key={`${gear.id}-${element.id}`}
                        onClick={() => onSelectPart?.(gear.id)}
                        className={`transition-colors cursor-pointer ${
                          isPartSelected
                            ? 'bg-blue-50/55 dark:bg-sky-950/25'
                            : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/35'
                        }`}
                      >
                        <td className="py-2 px-2 text-center font-mono-num text-[11px] text-slate-400">
                          {idx + 1}
                        </td>

                        {/* Part Name & Part Number */}
                        <td className="py-2 px-2.5 min-w-[165px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[12px] font-bold text-slate-900 dark:text-slate-100 truncate">
                              {gear.gearName}
                            </span>
                            {isExcluded && (
                              <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                                검토제외
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                            <span className="truncate">{gear.project || '-'}</span>
                            {gear.partNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num shrink-0">{gear.partNumber}</span>
                              </>
                            )}
                          </div>
                        </td>

                        {/* Gear Element Label & Type */}
                        <td className="py-2 px-2.5 w-[184px]">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <span className="font-mono-num text-[10.5px] font-semibold text-slate-400 shrink-0">
                                #{elementIndex + 1}
                              </span>
                              <span className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {element.label}
                              </span>
                            </span>
                            <span
                              className={`px-1.5 py-[1px] rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${getGearTypeTextClass(
                                element.gearType
                              )}`}
                            >
                              {element.gearType}
                            </span>
                          </div>
                        </td>

                        {/* Module */}
                        <td className="py-2 px-2 text-right font-mono-num text-[11.5px] text-slate-700 dark:text-slate-200">
                          {Number(element.specs.module || 0).toFixed(2)}
                        </td>

                        {/* Teeth */}
                        <td className="py-2 px-2 text-right font-mono-num text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                          {element.specs.teeth}
                        </td>

                        {/* Pressure / Helix Angle */}
                        <td className="py-2 px-2 text-center font-mono-num text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {element.specs.pressureAngle}° / {helixVal}°
                        </td>

                        {/* Pitch Circle Diameter */}
                        <td className="py-2 px-2 text-right font-mono-num text-[11.5px] font-bold text-slate-900 dark:text-slate-50 whitespace-nowrap">
                          {pcd.toFixed(2)}
                        </td>

                        {/* Face Width */}
                        <td className="py-2 px-2 text-right font-mono-num text-[11.5px] text-slate-600 dark:text-slate-300">
                          {Number(element.specs.faceWidth || 0).toFixed(1)}
                        </td>

                        {/* Quick Actions */}
                        <td
                          className="py-2 px-2.5 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <div className="inline-flex items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                              <button
                                type="button"
                                disabled={isExcluded}
                                onClick={() => onOpenDesign(gear.id, element.id)}
                                style={{ backgroundColor: 'var(--agear-accent)' }}
                                title="이 기어의 기어설계 화면으로 이동"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                              >
                                <Cog className="w-3 h-3 shrink-0" />
                                <span>설계</span>
                              </button>
                              <button
                                type="button"
                                disabled={isExcluded}
                                onClick={() => onOpenTool(gear.id, tools[0]?.tool.toolType)}
                                title="이 부품의 공구설계 화면으로 이동"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                              >
                                <Wrench className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span>공구</span>
                              </button>
                            </div>

                            <div className="inline-flex items-center gap-0.5">
                              {onRenameSubGear && (
                                <button
                                  type="button"
                                  onClick={() => onRenameSubGear(gear, element)}
                                  title="기어 이름 변경"
                                  aria-label="기어 이름 변경"
                                  className="p-1 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {onDuplicateSubGear && (
                                <button
                                  type="button"
                                  onClick={() => onDuplicateSubGear(gear, element)}
                                  title="이 기어 복사"
                                  aria-label="이 기어 복사"
                                  className="p-1 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              )}
                              {onDeleteSubGear && totalElementsInPart > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteSubGear(gear, element.id)}
                                  title="이 기어 삭제"
                                  aria-label="이 기어 삭제"
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Gear List (Single-Line Compact Rows with Icons) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-[360px] overflow-y-auto">
              {gearListRows.map((row) => {
                const { gear, element, elementIndex, totalElementsInPart, tools, pcd } = row;
                const isExcluded = Boolean(gear.excludedFromReview);
                const isPartSelected = gear.id === selectedGearId;
                const moduleText = Number(element.specs.module || 0)
                  .toFixed(2)
                  .replace(/\.?0+$/, '');

                return (
                  <div
                    key={`${gear.id}-${element.id}`}
                    onClick={() => onSelectPart?.(gear.id)}
                    title={`${gear.gearName} · ${element.label} (${element.gearType}, m=${moduleText}, z=${element.specs.teeth}, PCD ${pcd.toFixed(2)})`}
                    className={`px-2.5 py-2 flex items-center gap-1.5 min-w-0 transition-colors ${
                      isPartSelected ? 'bg-blue-50/45 dark:bg-sky-950/20' : ''
                    }`}
                  >
                    {/* Compact Gear Type Icon */}
                    <span
                      title={element.gearType}
                      aria-label={element.gearType}
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-md border shrink-0 ${getGearTypeTextClass(
                        element.gearType
                      )}`}
                    >
                      {renderGearTypeMiniIcon(element.gearType)}
                    </span>

                    {/* Single-Line Part / Gear Name */}
                    <button
                      type="button"
                      disabled={isExcluded}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isExcluded) onOpenDesign(gear.id, element.id);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-1 text-left cursor-pointer disabled:cursor-default"
                    >
                      <span
                        className={`text-[12.5px] font-bold truncate ${
                          isExcluded
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {gear.gearName}
                      </span>
                      {totalElementsInPart > 1 && (
                        <span className="font-mono-num text-[10px] font-semibold text-slate-400 shrink-0">
                          #{elementIndex + 1}
                        </span>
                      )}
                      {isExcluded && (
                        <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                          제외
                        </span>
                      )}
                    </button>

                    {/* Compact Key Spec (m · z) */}
                    <span className="font-mono-num text-[10.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      m{moduleText}·z{element.specs.teeth}
                    </span>

                    {/* Iconized Quick Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isExcluded}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDesign(gear.id, element.id);
                        }}
                        aria-label="기어설계"
                        title="기어설계"
                        style={!isExcluded ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className="inline-flex items-center justify-center w-7 h-7 text-white rounded-md disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Cog className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isExcluded}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTool(gear.id, tools[0]?.tool.toolType);
                        }}
                        aria-label={tools.length > 0 ? `공구 (${tools.length})` : '공구설계'}
                        title={tools.length > 0 ? `공구 (${tools.length})` : '공구설계'}
                        className={`inline-flex items-center justify-center gap-0.5 h-7 min-w-[28px] px-1.5 rounded-md border text-[10.5px] font-mono-num font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          tools.length > 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-white dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        {tools.length > 0 && <span>{tools.length}</span>}
                      </button>
                      {onDeleteSubGear && totalElementsInPart > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSubGear(gear, element.id);
                          }}
                          aria-label="이 기어 삭제"
                          title="이 기어 삭제"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800/70 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* ===================================================================== */}
      {/* SECTION ② BOTTOM: STREAMLINED PARTS LIST (With Drag Reorder & Actions)*/}
      {/* ===================================================================== */}
      <section
        aria-label="등록 부품 리스트"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
      >
        {/* Board Header & Search/Filter Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          {/* Row 1: Board Title + Quiet Summary Stats + Search & Project/Sort */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
              <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
                등록 부품 리스트
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                <span>
                  전체 <strong className="text-slate-800 dark:text-slate-100">{boardSummary.total}</strong>건
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>
                  공구 보유 <strong className="text-slate-800 dark:text-slate-100">{boardSummary.withTools}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>
                  열처리 <strong className="text-slate-800 dark:text-slate-100">{boardSummary.withHeat}</strong>
                </span>
                {boardSummary.excluded > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-amber-700 dark:text-amber-400">
                      검토제외 {boardSummary.excluded}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search Input */}
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="품번, 부품명, 사업명 검색..."
                  className="w-full h-8 pl-8 pr-7 text-xs bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-slate-400 dark:focus:border-slate-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="검색어 지우기"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Project Select */}
              {projectOptions.length > 1 && (
                <select
                  aria-label="사업 필터"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="flex-1 sm:flex-none min-w-0 h-8 px-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 sm:max-w-[165px] truncate cursor-pointer"
                >
                  <option value="all">전체 사업 ({projectOptions.length})</option>
                  {projectOptions.map((proj) => (
                    <option key={proj} value={proj}>
                      {proj}
                    </option>
                  ))}
                </select>
              )}

              {/* Sort Select */}
              <select
                aria-label="정렬 기준"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="flex-1 sm:flex-none min-w-0 h-8 px-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 cursor-pointer"
              >
                <option value="order">기본 순번순 (드래그)</option>
                <option value="newest">최신 등록순</option>
                <option value="partNumber">품번순</option>
                <option value="name">부품명순</option>
              </select>

              {onImportPartJson && (
                <button
                  type="button"
                  onClick={() => onImportPartJson(undefined)}
                  title="부품 .json 파일을 불러와 새 부품으로 추가"
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>.json 추가</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Data Availability Filter + Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="데이터 보유 필터"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#F3F6FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full"
            >
              {DATA_FILTERS.map((df) => {
                const active = dataFilter === df.key;
                return (
                  <button
                    key={df.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDataFilter(df.key)}
                    style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {df.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {canDragReorder && (
                <span className="hidden xl:inline text-[11px] text-slate-400 dark:text-slate-500">
                  행을 드래그하여 순서를 변경할 수 있습니다
                </span>
              )}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>필터 초기화</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Excluded Notice Strip */}
        {boardSummary.excluded > 0 && (
          <div className="px-4 py-1.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              검토제외 {boardSummary.excluded}건은 상단 기어 리스트 및 설계·공구·열처리 탭에서 숨김 처리됩니다.
            </span>
          </div>
        )}

        {/* Empty Filtered Result State */}
        {filteredRows.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              조건에 일치하는 등록 부품이 없습니다.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              검색어 또는 필터 조건을 변경하거나 새 부품을 추가해 주세요.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  필터 초기화
                </button>
              )}
              {onOpenAddModal && (
                <button
                  type="button"
                  onClick={onOpenAddModal}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white rounded-md hover:opacity-90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>부품 추가</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Streamlined Parts Table (Clean & Spacious — Zero Right Cutoff) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[960px] text-left border-collapse">
                <thead>
                  <tr className="agear-sheet-thead text-[11px] font-semibold">
                    <th className="py-2 pl-2 pr-1 w-11 text-center whitespace-nowrap">No.</th>
                    <th className="py-2 px-2 w-[140px] text-left whitespace-nowrap">사업 / 모듈</th>
                    <th className="py-2 px-2 min-w-[180px] text-left whitespace-nowrap">품번 · 부품명</th>
                    <th className="py-2 px-1.5 w-[86px] text-center whitespace-nowrap">보유 기어</th>
                    <th className="py-2 px-1.5 w-[200px] text-center whitespace-nowrap">탭 정보 (팝업)</th>
                    {(onEditPart || onDuplicatePart || onToggleExclude || onDeletePart) && (
                      <th className="py-2 px-1.5 w-[176px] text-center whitespace-nowrap">관리</th>
                    )}
                    {(onExportPartJson || onImportPartJson) && (
                      <th className="py-2 px-1.5 w-[76px] text-center whitespace-nowrap">.json</th>
                    )}
                    <th className="py-2 pl-1 pr-2.5 w-[76px] text-center whitespace-nowrap">등록일</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {pageRows.map(({ gear, orderIndex, elements, tools }) => {
                    const primary = elements[0];
                    const isExcluded = Boolean(gear.excludedFromReview);
                    const isSelected = selectedGearId === gear.id;
                    const heatCount = gear.heatEntries?.length || 0;
                    const heatOrderCount = countHeatOrders(gear);
                    const hasHeat = heatCount > 0 || Boolean(gear.heatImageUrl);
                    const hasTools = tools.length > 0;
                    const ioLabel = formatIORoleLabel(gear.ioInfo);
                    const toolPreviewText = tools
                      .map((t) => `${t.shortTag}: ${t.tool.toolName}${t.isShared ? ' (공용)' : ''}`)
                      .join(', ');
                    const isDraggingThis = draggingPartIndex === orderIndex;
                    const isDropAbove =
                      canDragReorder &&
                      dragOverPartIndex === orderIndex &&
                      draggingPartIndex !== null &&
                      draggingPartIndex > orderIndex;
                    const isDropBelow =
                      canDragReorder &&
                      dragOverPartIndex === orderIndex &&
                      draggingPartIndex !== null &&
                      draggingPartIndex < orderIndex;

                    return (
                      <tr
                        key={gear.id}
                        draggable={canDragReorder}
                        onDragStart={(e) => handleRowDragStart(e, gear.id, orderIndex)}
                        onDragOver={(e) => handleRowDragOver(e, gear.id, orderIndex)}
                        onDragLeave={(e) => handleRowDragLeave(e, gear.id, orderIndex)}
                        onDrop={(e) => handleRowDrop(e, gear.id, orderIndex)}
                        onDragEnd={handleRowDragEnd}
                        onClick={() => onSelectPart?.(gear.id)}
                        className={`transition-colors cursor-pointer ${
                          isDropAbove ? 'border-t-2 border-t-blue-500' : ''
                        } ${isDropBelow ? 'border-b-2 border-b-blue-500' : ''} ${
                          isDraggingThis ? 'opacity-45' : ''
                        } ${
                          dragTargetGearId === gear.id
                            ? 'bg-blue-50/90 dark:bg-blue-950/50 ring-2 ring-inset ring-blue-500'
                            : isExcluded
                              ? 'bg-slate-50/90 dark:bg-slate-900/60 text-slate-400'
                              : isSelected
                                ? 'bg-blue-50/50 dark:bg-sky-950/25'
                                : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/35'
                        }`}
                      >
                        {/* No. + Drag Grip */}
                        <td
                          className={`py-2 pl-2 pr-1 text-center align-middle whitespace-nowrap select-none ${
                            canDragReorder ? 'cursor-grab active:cursor-grabbing' : ''
                          }`}
                          title={
                            canDragReorder
                              ? '드래그하여 위·아래 순서 변경'
                              : '기본 순번순 및 필터 해제 시 드래그 순서 변경 가능'
                          }
                        >
                          <div className="inline-flex items-center justify-center gap-0.5">
                            {canDragReorder && (
                              <GripVertical className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                            )}
                            <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {orderIndex + 1}
                            </span>
                          </div>
                        </td>

                        {/* Project / Module */}
                        <td className={`py-2 px-2 align-middle ${isExcluded ? 'opacity-65' : ''}`}>
                          <div
                            className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[132px] leading-tight"
                            title={gear.project}
                          >
                            {gear.project || '-'}
                          </div>
                          {gear.moduleName && (
                            <div
                              className="text-[10.5px] text-slate-400 dark:text-slate-500 truncate max-w-[132px] leading-tight mt-0.5"
                              title={gear.moduleName}
                            >
                              {gear.moduleName}
                            </div>
                          )}
                        </td>

                        {/* Part Number + Name */}
                        <td className="py-2 px-2 align-middle min-w-[180px]">
                          <div className="flex items-center gap-2 min-w-0">
                            {gear.productImageUrl && (
                              <img
                                src={gear.productImageUrl}
                                alt={gear.gearName}
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 object-cover bg-white dark:bg-slate-950 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              {gear.partNumber && (
                                <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                  {gear.partNumber}
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={isExcluded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isExcluded) return;
                                  onOpenDesign(gear.id, primary.id);
                                }}
                                title={
                                  isExcluded
                                    ? '검토제외 상태입니다. 검토복귀 후 열 수 있습니다.'
                                    : '클릭하여 기어설계 탭으로 이동'
                                }
                                className={`text-[12px] font-bold truncate text-left transition-colors ${
                                  isExcluded
                                    ? 'text-slate-500 dark:text-slate-400 line-through cursor-not-allowed'
                                    : 'text-slate-900 dark:text-slate-50 hover:underline cursor-pointer'
                                }`}
                              >
                                {gear.gearName}
                              </button>
                              {ioLabel && (
                                <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                                  · {ioLabel}
                                </span>
                              )}
                              {isExcluded && (
                                <span className="text-amber-700 dark:text-amber-400 text-[10.5px] font-semibold inline-flex items-center gap-0.5 shrink-0">
                                  <EyeOff className="w-3 h-3" />
                                  검토제외
                                </span>
                              )}
                              {dragTargetGearId === gear.id && (
                                <span className="text-blue-600 dark:text-blue-300 text-[10.5px] font-semibold shrink-0">
                                  · 여기에 .json 놓기
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Compact Gear Count + Add Gear (links cleanly to Top Gear List) */}
                        <td
                          className="py-2 px-1.5 text-center align-middle whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex w-[74px] items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                            <button
                              type="button"
                              onClick={() => handleFocusPartGears(gear.id)}
                              title={`상단 기어 리스트에서 "${gear.gearName}" 기어 ${elements.length}개 모아보기`}
                              className={`flex-1 inline-flex items-center justify-center py-1 text-[10.5px] font-mono-num font-semibold transition-colors cursor-pointer ${
                                isSelected && gearScope === 'selected'
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {elements.length}개
                            </button>
                            {onAddSubGear && (
                              <button
                                type="button"
                                onClick={() => onAddSubGear(gear)}
                                title={`"${gear.gearName}" 부품에 기어 추가`}
                                aria-label="부품에 기어 추가"
                                className="w-6 shrink-0 inline-flex items-center justify-center py-1 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3 shrink-0" />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Tab Info Buttons: Uniform 4-Column Grid */}
                        <td
                          className="py-2 px-1.5 text-center align-middle whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isExcluded ? (
                            <div className="inline-flex items-center gap-2">
                              <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                                검토제외됨
                              </span>
                              {(onToggleExclude || onRestoreExcluded) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onToggleExclude
                                      ? onToggleExclude(gear.id)
                                      : onRestoreExcluded?.(gear.id)
                                  }
                                  className="px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  검토 복귀
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="inline-grid grid-cols-[60px_62px_72px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewTab
                                    ? onPreviewTab(gear.id, 'design', { elementId: primary.id })
                                    : onOpenDesign(gear.id, primary.id)
                                }
                                style={{ backgroundColor: 'var(--agear-accent)' }}
                                title="기어설계 제원 팝업으로 보기"
                                className="inline-flex items-center justify-center gap-1 py-1 text-[10.5px] font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap font-mono-num cursor-pointer"
                              >
                                <Cog className="w-3 h-3 shrink-0" />
                                <span>설계{elements.length > 1 ? ` ${elements.length}` : ''}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (hasTools && onPreviewTab) {
                                    onPreviewTab(gear.id, 'tool', {
                                      processType: tools[0]?.tool.toolType,
                                    });
                                  } else {
                                    onOpenTool(gear.id, tools[0]?.tool.toolType);
                                  }
                                }}
                                title={
                                  hasTools
                                    ? `공구설계 정보 팝업으로 보기 (${toolPreviewText})`
                                    : '등록된 공구 없음 · 클릭하여 공구설계 탭으로 이동'
                                }
                                className={`inline-flex items-center justify-center gap-0.5 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap font-mono-num cursor-pointer ${
                                  hasTools
                                    ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                    : 'bg-white dark:bg-slate-950 text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-300'
                                }`}
                              >
                                <Wrench className="w-3 h-3 shrink-0" />
                                <span>{hasTools ? `공구 ${tools.length}` : '공구 -'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (hasHeat && onPreviewTab) {
                                    onPreviewTab(gear.id, 'heat');
                                  } else {
                                    onOpenHeat(gear.id);
                                  }
                                }}
                                title={
                                  hasHeat
                                    ? `열처리 변화량 팝업으로 보기 (오더 ${heatOrderCount}건 · 측정항목 ${heatCount}건)`
                                    : '등록된 열처리 데이터 없음 · 클릭하여 열처리 탭으로 이동'
                                }
                                className={`inline-flex items-center justify-center gap-0.5 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap font-mono-num cursor-pointer ${
                                  hasHeat
                                    ? 'bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                                    : 'bg-white dark:bg-slate-950 text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-300'
                                }`}
                              >
                                <Flame className="w-3 h-3 shrink-0" />
                                <span>{hasHeat ? `열처리 ${heatCount || '도면'}` : '열처리 -'}</span>
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Part Actions: 복사 · 제외 · 수정 · 삭제 */}
                        {(onEditPart || onDuplicatePart || onToggleExclude || onDeletePart) && (
                          <td
                            className="py-2 px-1.5 text-center align-middle whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex w-[166px] items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                              {onDuplicatePart && (
                                <button
                                  type="button"
                                  onClick={() => onDuplicatePart(gear)}
                                  title={`"${gear.gearName}" 부품 복사`}
                                  className="flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Copy className="w-3 h-3 shrink-0" />
                                  <span>복사</span>
                                </button>
                              )}
                              {onToggleExclude && (
                                <button
                                  type="button"
                                  aria-pressed={isExcluded}
                                  onClick={() => onToggleExclude(gear.id)}
                                  title={
                                    isExcluded
                                      ? '클릭하여 검토제외 해제 (다른 탭에 다시 표시)'
                                      : '클릭하여 검토제외 (기어설계·공구·열처리 탭에서 숨김)'
                                  }
                                  className={`flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                    isExcluded
                                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-50/60 dark:hover:bg-amber-950/30'
                                  }`}
                                >
                                  <EyeOff className="w-3 h-3 shrink-0" />
                                  <span>{isExcluded ? '복귀' : '제외'}</span>
                                </button>
                              )}
                              {onEditPart && (
                                <button
                                  type="button"
                                  onClick={() => onEditPart(gear)}
                                  title={`"${gear.gearName}" 부품 정보 수정`}
                                  className="flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/40 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3 shrink-0" />
                                  <span>수정</span>
                                </button>
                              )}
                              {onDeletePart && (
                                <button
                                  type="button"
                                  onClick={() => handleTwoClickDelete(gear)}
                                  title={
                                    armedDeleteId === gear.id
                                      ? '한 번 더 클릭하면 이 부품이 삭제됩니다'
                                      : `"${gear.gearName}" 부품 삭제 (2회 클릭 필요)`
                                  }
                                  className={`flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                    armedDeleteId === gear.id
                                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                                      : 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span>{armedDeleteId === gear.id ? '확인' : '삭제'}</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}

                        {/* Per-Part .json IN/OUT */}
                        {(onExportPartJson || onImportPartJson) && (
                          <td
                            className="py-2 px-1.5 text-center align-middle whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex w-[68px] items-stretch bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
                              {onImportPartJson && (
                                <button
                                  type="button"
                                  onClick={() => onImportPartJson(gear.id)}
                                  title={`"${gear.gearName}"에 .json 데이터 불러오기`}
                                  className="flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300 transition-colors cursor-pointer"
                                >
                                  <Upload className="w-2.5 h-2.5 shrink-0" />
                                  <span>IN</span>
                                </button>
                              )}
                              {onExportPartJson && (
                                <button
                                  type="button"
                                  onClick={() => onExportPartJson(gear.id)}
                                  title={`"${gear.gearName}" 부품 데이터를 .json 파일로 내보내기`}
                                  className="flex-1 inline-flex items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                                >
                                  <Download className="w-2.5 h-2.5 shrink-0" />
                                  <span>OUT</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}

                        {/* Created Date */}
                        <td className="py-2 pl-1 pr-2.5 text-center align-middle font-mono-num text-[10.5px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                          {gear.createdAt || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Concise Parts List */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {pageRows.map(({ gear, orderIndex, elements, tools }) => {
                const primary = elements[0];
                const isExcluded = Boolean(gear.excludedFromReview);
                const heatCount = gear.heatEntries?.length || 0;
                const hasHeat = heatCount > 0 || Boolean(gear.heatImageUrl);
                const hasTools = tools.length > 0;

                return (
                  <div
                    key={gear.id}
                    className={`p-3 space-y-2.5 ${
                      isExcluded ? 'bg-slate-50 dark:bg-slate-900/60' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        {canDragReorder && onReorderParts && (
                          <div className="flex flex-col items-center gap-0.5 shrink-0 pt-0.5">
                            <button
                              type="button"
                              disabled={orderIndex === 0}
                              onClick={() => onReorderParts(orderIndex, orderIndex - 1)}
                              aria-label="위로 이동"
                              className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={orderIndex === gears.length - 1}
                              onClick={() => onReorderParts(orderIndex, orderIndex + 1)}
                              aria-label="아래로 이동"
                              className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono-num font-bold text-slate-400">#{orderIndex + 1}</span>
                            <span className="truncate">{gear.project}</span>
                            {gear.partNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num shrink-0">{gear.partNumber}</span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isExcluded}
                            onClick={() => {
                              if (isExcluded) return;
                              onOpenDesign(gear.id, primary.id);
                            }}
                            className={`mt-0.5 text-sm font-bold text-left block truncate w-full ${
                              isExcluded
                                ? 'text-slate-500 line-through'
                                : 'text-slate-900 dark:text-slate-50'
                            }`}
                          >
                            {gear.gearName}
                          </button>
                        </div>
                      </div>

                      {onAddSubGear && (
                        <button
                          type="button"
                          onClick={() => onAddSubGear(gear)}
                          aria-label="기어 추가"
                          className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-semibold text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md bg-blue-50/50 dark:bg-blue-950/30 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>기어 {elements.length}</span>
                        </button>
                      )}
                    </div>

                    {isExcluded ? (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                          검토제외 부품
                        </span>
                        {(onToggleExclude || onRestoreExcluded) && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleExclude
                                ? onToggleExclude(gear.id)
                                : onRestoreExcluded?.(gear.id)
                            }
                            className="min-h-[36px] px-3 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            검토 복귀
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 border border-slate-200 dark:border-slate-700 rounded-md divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewTab
                              ? onPreviewTab(gear.id, 'design', { elementId: primary.id })
                              : onOpenDesign(gear.id, primary.id)
                          }
                          style={{ backgroundColor: 'var(--agear-accent)' }}
                          className="min-h-[36px] px-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          설계{elements.length > 1 ? ` ${elements.length}` : ''}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (hasTools && onPreviewTab) {
                              onPreviewTab(gear.id, 'tool', { processType: tools[0]?.tool.toolType });
                            } else {
                              onOpenTool(gear.id, tools[0]?.tool.toolType);
                            }
                          }}
                          className={`min-h-[36px] px-1.5 text-[11px] font-semibold cursor-pointer ${
                            hasTools
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-white dark:bg-slate-950 text-slate-400'
                          }`}
                        >
                          {hasTools ? `공구 ${tools.length}` : '공구 -'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (hasHeat && onPreviewTab) {
                              onPreviewTab(gear.id, 'heat');
                            } else {
                              onOpenHeat(gear.id);
                            }
                          }}
                          className={`min-h-[36px] px-1.5 text-[11px] font-semibold cursor-pointer ${
                            hasHeat
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                              : 'bg-white dark:bg-slate-950 text-slate-400'
                          }`}
                        >
                          {hasHeat ? `열처리 ${heatCount || '도면'}` : '열처리 -'}
                        </button>
                      </div>
                    )}

                    {/* Dedicated Mobile Part Management Row */}
                    {(onDuplicatePart || onToggleExclude || onEditPart || onDeletePart) && (
                      <div className="flex items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                        {onDuplicatePart && (
                          <button
                            type="button"
                            onClick={() => onDuplicatePart(gear)}
                            aria-label="부품 복사"
                            className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1 px-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 cursor-pointer"
                          >
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>복사</span>
                          </button>
                        )}
                        {onToggleExclude && (
                          <button
                            type="button"
                            aria-pressed={isExcluded}
                            onClick={() => onToggleExclude(gear.id)}
                            aria-label="검토제외 토글"
                            className={`flex-1 min-h-[34px] inline-flex items-center justify-center gap-1 px-1.5 text-[11px] font-semibold cursor-pointer ${
                              isExcluded
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <EyeOff className="w-3 h-3 shrink-0" />
                            <span>{isExcluded ? '복귀' : '제외'}</span>
                          </button>
                        )}
                        {onEditPart && (
                          <button
                            type="button"
                            onClick={() => onEditPart(gear)}
                            aria-label="부품 수정"
                            className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1 px-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>수정</span>
                          </button>
                        )}
                        {onDeletePart && (
                          <button
                            type="button"
                            onClick={() => handleTwoClickDelete(gear)}
                            aria-label="부품 삭제"
                            className={`flex-1 min-h-[34px] inline-flex items-center justify-center gap-1 px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              armedDeleteId === gear.id
                                ? 'bg-rose-600 text-white'
                                : 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            <span>{armedDeleteId === gear.id ? '확인' : '삭제'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    {(onExportPartJson || onImportPartJson) && (
                      <div className="grid grid-cols-2 border border-slate-200 dark:border-slate-700 rounded-md divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
                        {onImportPartJson && (
                          <button
                            type="button"
                            onClick={() => onImportPartJson(gear.id)}
                            className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F4F7FA] dark:bg-slate-950 cursor-pointer"
                          >
                            <Upload className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            <span>.json 불러오기</span>
                          </button>
                        )}
                        {onExportPartJson && (
                          <button
                            type="button"
                            onClick={() => onExportPartJson(gear.id)}
                            className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F4F7FA] dark:bg-slate-950 cursor-pointer"
                          >
                            <Download className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span>.json 내보내기</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Board Footer: Count Summary, Page Size & Pagination */}
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 font-mono-num">
                <span>
                  {startIdx + 1}–{Math.min(startIdx + effectivePageSize, filteredRows.length)} / 총{' '}
                  <strong className="text-slate-800 dark:text-slate-200">{filteredRows.length}</strong>건
                </span>
                <select
                  aria-label="페이지당 표시 개수"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-7 px-2 text-[11px] font-sans font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value={10}>10개씩 보기</option>
                  <option value={15}>15개씩 보기</option>
                  <option value={30}>30개씩 보기</option>
                  <option value={0}>전체 보기</option>
                </select>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="이전 페이지"
                    className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  {pageNumbers.map((p) => {
                    const active = p === safePage;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`min-w-[28px] h-7 px-2 rounded text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'text-white border-transparent'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="다음 페이지"
                    className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
