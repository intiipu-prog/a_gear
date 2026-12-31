import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  FileSpreadsheet,
  FileText,
  GripVertical,
  ImagePlus,
  Layers,
  Loader2,
  MapPin,
  MapPinOff,
  Maximize2,
  Minus,
  Palette,
  Pencil,
  Plus,
  Presentation,
  Printer,
  RotateCcw,
  Spline,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { GearPart, HeatTreatmentEntry, PinStyleSettings, ShapeAsset } from '../types/gear';
import { calculateGearMetrics } from '../utils/gearMath';
import { formatIORoleLabel, getPartGearElements, hasIOInfo } from '../utils/gearPartHelpers';
import {
  computeDefaultBadgeFromTarget,
  computeDefaultTargetFromBadge,
  hasPinLeaderCoords,
  resolvePinStyleSettings,
} from '../utils/pinStyle';
import { CalcNumberInput } from './CalcNumberInput';
import {
  HeatOrderAnalysisView,
  isHeatDeltaExceeded,
  resolveHeatToleranceThreshold,
} from './HeatOrderAnalysisView';
import { PinBadgeVisual, PinLeaderSvgLine } from './PinBadge';
import { domToCanvas } from 'modern-screenshot';
import { excelCellAttrs, handleExcelGridKeyDown } from '../utils/excelGridNav';
import {
  exportHeatReportToExcel,
  exportHeatReportToPdf,
  exportHeatReportToPpt,
} from '../utils/heatReportExport';

const HEAT_LEFT_WIDTH_STORAGE_KEY = 'agear_heat_left_width_v1';
const HEAT_LEFT_WIDTH_DEFAULT = 272;
const HEAT_LEFT_WIDTH_MIN = 216;
const HEAT_LEFT_WIDTH_MAX = 640;

interface HeatTreatmentSectionProps {
  gear: GearPart;
  allGears?: GearPart[];
  onSelectGearId?: (gearId: string) => void;
  shapes: ShapeAsset[];
  accentColor?: string;
  pinStyleSettings?: PinStyleSettings;
  onOpenPinStyleSettings?: () => void;
  onUpdateGear: (id: string, patch: Partial<GearPart>) => void;
  onOpenEditGearModal: (gear: GearPart) => void;
  onOpenProductImageModal: (gearId: string, label: string) => void;
  onOpenHeatPartImageModal: (gearId: string, label: string) => void;
  onOpenHeatEntryImageModal?: (gearId: string, heatEntryId: string, label: string) => void;
  onPreviewEntryImage?: (preview: {
    gearId: string;
    gearName: string;
    entryId: string;
    label: string;
    imageUrl: string;
  }) => void;
  onExportReport?: (format: 'PDF' | 'PPT') => Promise<void> | void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

interface OrderGroupItem {
  entry: HeatTreatmentEntry;
  pinCode: string;
  parentGroupKey: string;
  parentGroupName: string;
  subIndex: number; // 0 for parent head ("1"), 1 for "1-1", 2 for "1-2"...
  groupSize: number;
  orderIndex: number;
}

interface OrderParentGroup {
  groupKey: string;
  groupName: string;
  items: OrderGroupItem[];
}

interface OrderGroup {
  key: string; // trimmed batchNo (or '' for unassigned legacy entries)
  batchNo: string;
  changeNote: string;
  items: OrderGroupItem[];
  parentGroups: OrderParentGroup[];
}

function inferParentGroupKey(entry: HeatTreatmentEntry, fallbackIdx: number): string {
  const explicit = (entry.pinGroup || '').trim();
  if (explicit) return explicit;
  const pin = (entry.pinNo || '').trim();
  if (pin) {
    const subMatch = pin.match(/^([^-.\s]+)[-.]/);
    if (subMatch && subMatch[1]) return subMatch[1];
    return pin;
  }
  return String(fallbackIdx + 1);
}

function renumberOrderEntries(orderEntries: HeatTreatmentEntry[]): HeatTreatmentEntry[] {
  const bucketMap = new Map<string, HeatTreatmentEntry[]>();
  const bucketOrder: string[] = [];

  orderEntries.forEach((entry, idx) => {
    const key = inferParentGroupKey(entry, idx);
    if (!bucketMap.has(key)) {
      bucketMap.set(key, []);
      bucketOrder.push(key);
    }
    bucketMap.get(key)!.push(entry);
  });

  const result: HeatTreatmentEntry[] = [];
  bucketOrder.forEach((origKey, gIdx) => {
    const groupNo = String(gIdx + 1);
    const items = bucketMap.get(origKey) || [];
    const sharedGroupName =
      items.find((it) => (it.groupName || '').trim())?.groupName?.trim() || undefined;
    items.forEach((entry, subIdx) => {
      const autoPin = subIdx === 0 ? groupNo : `${groupNo}-${subIdx}`;
      const keepCustom = Boolean(entry.customPinNo && (entry.pinNo || '').trim());
      result.push({
        ...entry,
        pinGroup: groupNo,
        groupName: sharedGroupName,
        pinNo: keepCustom ? (entry.pinNo || '').trim() : autoPin,
      });
    });
  });

  return result;
}

function replaceOrderEntriesInAll(
  allEntries: HeatTreatmentEntry[],
  orderKey: string,
  transform: (orderEntries: HeatTreatmentEntry[]) => HeatTreatmentEntry[]
): HeatTreatmentEntry[] {
  const targetEntries: HeatTreatmentEntry[] = [];
  let firstInsertIdx = -1;
  const remaining: HeatTreatmentEntry[] = [];

  allEntries.forEach((row) => {
    const rowKey = (row.batchNo || '').trim();
    if (rowKey === orderKey) {
      if (firstInsertIdx === -1) firstInsertIdx = remaining.length;
      targetEntries.push(row);
    } else {
      remaining.push(row);
    }
  });

  const nextTarget = transform(targetEntries);
  if (firstInsertIdx === -1) {
    return [...remaining, ...nextTarget];
  }
  remaining.splice(firstInsertIdx, 0, ...nextTarget);
  return remaining;
}

const HeatDeltaCell: React.FC<{
  value: number | null;
  unit: 'mm' | 'μm';
  toleranceMm?: number;
  toleranceUm?: number;
}> = ({ value, unit, toleranceMm, toleranceUm }) => {
  if (value === null || !Number.isFinite(value)) {
    return <span className="text-slate-300 dark:text-slate-600 font-mono-num">-</span>;
  }
  const fixed = Math.abs(value) < 1e-9 ? '0' : value.toFixed(unit === 'mm' ? 3 : 1);
  const threshold = resolveHeatToleranceThreshold(unit, toleranceMm, toleranceUm);
  const exceeded = isHeatDeltaExceeded(value, unit, toleranceMm, toleranceUm);

  const color =
    threshold !== null
      ? exceeded
        ? 'text-red-600 dark:text-red-400 font-bold'
        : 'text-slate-600 dark:text-slate-300'
      : value > 0
      ? 'text-rose-600 dark:text-rose-400'
      : value < 0
      ? 'text-blue-600 dark:text-blue-400'
      : 'text-slate-500 dark:text-slate-400';

  return (
    <span
      title={
        exceeded && threshold !== null
          ? `허용치(±${threshold} ${unit}) 초과`
          : threshold !== null
          ? `허용치(±${threshold} ${unit}) 이내`
          : undefined
      }
      className={`font-mono-num tabular-nums ${color}`}
    >
      {value > 0 ? `+${fixed}` : fixed}
    </span>
  );
};

function formatSignedDelta(value: number | null, unit: 'mm' | 'μm'): string {
  if (value === null || !Number.isFinite(value)) return '-';
  const fixed = Math.abs(value) < 1e-9 ? '0' : value.toFixed(unit === 'mm' ? 3 : 1);
  return `${value > 0 ? `+${fixed}` : fixed} ${unit}`;
}

export const HeatTreatmentSection: React.FC<HeatTreatmentSectionProps> = ({
  gear,
  allGears,
  onSelectGearId,
  shapes,
  accentColor,
  pinStyleSettings,
  onOpenPinStyleSettings,
  onUpdateGear,
  onOpenEditGearModal,
  onOpenProductImageModal,
  onOpenHeatPartImageModal,
  onOpenHeatEntryImageModal,
  onPreviewEntryImage,
  onExportReport,
  requireUnlock,
}) => {
  const pinStyle = useMemo(
    () => resolvePinStyleSettings(pinStyleSettings),
    [pinStyleSettings]
  );

  // Active order whose pins/deltas are highlighted on the left drawing
  const [selectedOrderKey, setSelectedOrderKey] = useState<string | null>(null);
  // Draft order names keyed by current group key while editing
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({});
  // Draft change notes keyed by current group key while editing
  const [changeNoteDrafts, setChangeNoteDrafts] = useState<Record<string, string>>({});
  // Focus helper when a new order is added
  const [pendingFocusOrderKey, setPendingFocusOrderKey] = useState<string | null>(null);

  // Interactive pin placement & drag state on the drawing (sidebar + lightbox)
  const [placingEntryId, setPlacingEntryId] = useState<string | null>(null);
  const [pinPlacementMode, setPinPlacementMode] = useState<'point' | 'leader'>('point');
  const [placingDragPreview, setPlacingDragPreview] = useState<{
    targetX: number;
    targetY: number;
    badgeX: number;
    badgeY: number;
    isDraggingLeader: boolean;
  } | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [showPinLabels, setShowPinLabels] = useState<boolean>(true);
  const [partImageLightboxOpen, setPartImageLightboxOpen] = useState<boolean>(false);
  const [productImageLightboxOpen, setProductImageLightboxOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'PDF' | 'PPT' | 'EXCEL' | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const analysisPanelRef = useRef<HTMLDivElement | null>(null);

  // Right panel view switcher: 입력 시트 vs 오더별 분석
  const [viewTab, setViewTab] = useState<'sheet' | 'analysis'>('sheet');

  // Resizable left panel (부품정보 + 이미지) width on desktop (lg+)
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return HEAT_LEFT_WIDTH_DEFAULT;
    try {
      const saved = Number(window.localStorage.getItem(HEAT_LEFT_WIDTH_STORAGE_KEY));
      if (Number.isFinite(saved)) {
        return Math.min(HEAT_LEFT_WIDTH_MAX, Math.max(HEAT_LEFT_WIDTH_MIN, Math.round(saved)));
      }
    } catch {
      // ignore storage errors
    }
    return HEAT_LEFT_WIDTH_DEFAULT;
  });
  const [isLgViewport, setIsLgViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [isResizingLeft, setIsResizingLeft] = useState<boolean>(false);

  // Delta tolerance drafts (mm / μm)
  const [tolMmDraft, setTolMmDraft] = useState<string>(
    typeof gear.heatDeltaToleranceMm === 'number' && Number.isFinite(gear.heatDeltaToleranceMm)
      ? String(gear.heatDeltaToleranceMm)
      : ''
  );
  const [tolUmDraft, setTolUmDraft] = useState<string>(
    typeof gear.heatDeltaToleranceUm === 'number' && Number.isFinite(gear.heatDeltaToleranceUm)
      ? String(gear.heatDeltaToleranceUm)
      : ''
  );

  // Draft custom pin numbers keyed by entry.id
  const [pinNoDrafts, setPinNoDrafts] = useState<Record<string, string>>({});

  // Horizontal scroll state for the 3-column order viewport
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);

  // Dragging pin badge or leader target dot directly on the drawing
  const [draggingPin, setDraggingPin] = useState<{
    entryId: string;
    handle: 'badge' | 'target';
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  // Dragging item rows to reorder within an order
  const [dragRowInfo, setDragRowInfo] = useState<{ entryId: string; orderKey: string } | null>(
    null
  );

  // Draft parent group names keyed by `${orderKey}::${groupKey}`
  const [groupNameDrafts, setGroupNameDrafts] = useState<Record<string, string>>({});
  // Floating pin/group menu popover state (fixed viewport coordinates so table overflow never clips it)
  const [groupMenuState, setGroupMenuState] = useState<{
    entryId: string;
    orderKey: string;
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);
  const groupMenuRef = useRef<HTMLDivElement | null>(null);

  const imageCanvasRef = useRef<HTMLDivElement | null>(null);
  const lightboxCanvasRef = useRef<HTMLDivElement | null>(null);
  const ordersScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLElement | null>>({});
  const orderSectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const orderInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Reset transient UI state when switching parts
  useEffect(() => {
    setSelectedOrderKey(null);
    setOrderDrafts({});
    setChangeNoteDrafts({});
    setGroupNameDrafts({});
    setPinNoDrafts({});
    setGroupMenuState(null);
    setPendingFocusOrderKey(null);
    setPlacingEntryId(null);
    setPlacingDragPreview(null);
    setActiveEntryId(null);
    setHoveredEntryId(null);
    setDraggingPin(null);
    setDragRowInfo(null);
    setProductImageLightboxOpen(false);
  }, [gear.id]);

  // Keep delta tolerance drafts synced when switching gears or updating from external state
  useEffect(() => {
    setTolMmDraft(
      typeof gear.heatDeltaToleranceMm === 'number' && Number.isFinite(gear.heatDeltaToleranceMm)
        ? String(gear.heatDeltaToleranceMm)
        : ''
    );
  }, [gear.id, gear.heatDeltaToleranceMm]);

  useEffect(() => {
    setTolUmDraft(
      typeof gear.heatDeltaToleranceUm === 'number' && Number.isFinite(gear.heatDeltaToleranceUm)
        ? String(gear.heatDeltaToleranceUm)
        : ''
    );
  }, [gear.id, gear.heatDeltaToleranceUm]);

  // Track lg breakpoint so custom leftPanelWidth applies only in side-by-side desktop layout
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => setIsLgViewport(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Persist resized left panel width
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(HEAT_LEFT_WIDTH_STORAGE_KEY, String(leftPanelWidth));
    } catch {
      // ignore storage errors
    }
  }, [leftPanelWidth]);

  const handleStartResizeLeft = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isLgViewport) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftPanelWidth;
    setIsResizingLeft(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const next = Math.min(
        HEAT_LEFT_WIDTH_MAX,
        Math.max(HEAT_LEFT_WIDTH_MIN, Math.round(startW + (ev.clientX - startX)))
      );
      setLeftPanelWidth(next);
    };
    const onUp = () => {
      setIsResizingLeft(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const stepLeftPanelWidth = (delta: number) => {
    setLeftPanelWidth((prev) =>
      Math.min(HEAT_LEFT_WIDTH_MAX, Math.max(HEAT_LEFT_WIDTH_MIN, prev + delta))
    );
  };

  const commitToleranceMm = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (gear.heatDeltaToleranceMm !== undefined) {
        requireUnlock(() => {
          onUpdateGear(gear.id, { heatDeltaToleranceMm: undefined });
        }, '허용치 설정을 변경하려면 비밀번호를 입력하세요.');
      }
      setTolMmDraft('');
      return;
    }
    const parsed = Math.abs(Number(trimmed));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setTolMmDraft(
        typeof gear.heatDeltaToleranceMm === 'number' ? String(gear.heatDeltaToleranceMm) : ''
      );
      return;
    }
    if (gear.heatDeltaToleranceMm === parsed) {
      setTolMmDraft(String(parsed));
      return;
    }
    requireUnlock(() => {
      onUpdateGear(gear.id, { heatDeltaToleranceMm: parsed });
    }, '허용치 설정을 변경하려면 비밀번호를 입력하세요.');
  };

  const commitToleranceUm = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (gear.heatDeltaToleranceUm !== undefined) {
        requireUnlock(() => {
          onUpdateGear(gear.id, { heatDeltaToleranceUm: undefined });
        }, '허용치 설정을 변경하려면 비밀번호를 입력하세요.');
      }
      setTolUmDraft('');
      return;
    }
    const parsed = Math.abs(Number(trimmed));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setTolUmDraft(
        typeof gear.heatDeltaToleranceUm === 'number' ? String(gear.heatDeltaToleranceUm) : ''
      );
      return;
    }
    if (gear.heatDeltaToleranceUm === parsed) {
      setTolUmDraft(String(parsed));
      return;
    }
    requireUnlock(() => {
      onUpdateGear(gear.id, { heatDeltaToleranceUm: parsed });
    }, '허용치 설정을 변경하려면 비밀번호를 입력하세요.');
  };

  // Count how many delta values across all orders currently exceed the configured tolerance
  const toleranceStats = useMemo(() => {
    const tolMm = gear.heatDeltaToleranceMm;
    const tolUm = gear.heatDeltaToleranceUm;
    const hasAnyTolerance =
      (typeof tolMm === 'number' && Number.isFinite(tolMm) && tolMm > 0) ||
      (typeof tolUm === 'number' && Number.isFinite(tolUm) && tolUm > 0);
    if (!hasAnyTolerance) return { configured: false, exceededCells: 0 };
    let exceededCells = 0;
    gear.heatEntries.forEach((h) => {
      const b = h.beforeHT === '' ? null : Number(h.beforeHT);
      const a = h.afterHT === '' ? null : Number(h.afterHT);
      const m = h.afterMachining === '' ? null : Number(h.afterMachining);
      const dHT = b !== null && a !== null ? a - b : null;
      const dMach = a !== null && m !== null ? m - a : null;
      const dTot = b !== null && m !== null ? m - b : null;
      if (isHeatDeltaExceeded(dHT, h.unit, tolMm, tolUm)) exceededCells += 1;
      if (isHeatDeltaExceeded(dMach, h.unit, tolMm, tolUm)) exceededCells += 1;
      if (isHeatDeltaExceeded(dTot, h.unit, tolMm, tolUm)) exceededCells += 1;
    });
    return { configured: true, exceededCells };
  }, [gear.heatEntries, gear.heatDeltaToleranceMm, gear.heatDeltaToleranceUm]);

  // Close floating group/pin popover on outside click, scroll, or Escape
  useEffect(() => {
    if (!groupMenuState) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (groupMenuRef.current && !groupMenuRef.current.contains(e.target as Node)) {
        setGroupMenuState(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGroupMenuState(null);
    };
    const handleScrollOrResize = () => setGroupMenuState(null);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [groupMenuState]);

  // Group heat entries by Order / Batch No. and by Parent Group (1 -> 1, 1-1, 1-2; 2 -> 2...)
  const orderGroups = useMemo<OrderGroup[]>(() => {
    const groupMap = new Map<string, HeatTreatmentEntry[]>();
    const orderKeys: string[] = [];

    gear.heatEntries.forEach((entry) => {
      const key = (entry.batchNo || '').trim();
      if (!groupMap.has(key)) {
        groupMap.set(key, []);
        orderKeys.push(key);
      }
      groupMap.get(key)!.push(entry);
    });

    return orderKeys.map((key) => {
      const rawItems = groupMap.get(key) || [];
      const firstNote =
        rawItems.find((it) => (it.changeNote || '').trim())?.changeNote?.trim() || '';

      // Bucket entries by parent group preserving first-seen order
      const parentMap = new Map<string, HeatTreatmentEntry[]>();
      const parentOrder: string[] = [];
      rawItems.forEach((entry, idx) => {
        const pKey = inferParentGroupKey(entry, idx);
        if (!parentMap.has(pKey)) {
          parentMap.set(pKey, []);
          parentOrder.push(pKey);
        }
        parentMap.get(pKey)!.push(entry);
      });

      const parentGroups: OrderParentGroup[] = [];
      const flatItems: OrderGroupItem[] = [];

      parentOrder.forEach((origKey, gIdx) => {
        const groupNo = String(gIdx + 1);
        const rawGroupEntries = parentMap.get(origKey) || [];
        const groupName =
          rawGroupEntries.find((it) => (it.groupName || '').trim())?.groupName?.trim() || '';
        const groupItems: OrderGroupItem[] = rawGroupEntries.map((entry, subIdx) => {
          const computedPin = subIdx === 0 ? groupNo : `${groupNo}-${subIdx}`;
          const item: OrderGroupItem = {
            entry,
            orderIndex: flatItems.length,
            parentGroupKey: groupNo,
            parentGroupName: groupName,
            subIndex: subIdx,
            groupSize: rawGroupEntries.length,
            pinCode: (entry.pinNo || '').trim() || computedPin,
          };
          flatItems.push(item);
          return item;
        });
        parentGroups.push({
          groupKey: groupNo,
          groupName,
          items: groupItems,
        });
      });

      return {
        key,
        batchNo: key,
        changeNote: firstNote,
        items: flatItems,
        parentGroups,
      };
    });
  }, [gear.heatEntries]);

  // Track horizontal scroll availability on the right order lane
  const syncScrollButtons = () => {
    const el = ordersScrollRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    syncScrollButtons();
    const el = ordersScrollRef.current;
    if (!el) return;
    const onResize = () => syncScrollButtons();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [orderGroups.length, gear.id]);

  // Auto-focus & scroll newly created order column into view
  useEffect(() => {
    if (!pendingFocusOrderKey) return;
    const input = orderInputRefs.current[pendingFocusOrderKey];
    const section = orderSectionRefs.current[pendingFocusOrderKey];
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'end' });
    }
    if (input) {
      input.focus();
      input.select();
      setPendingFocusOrderKey(null);
    }
  }, [pendingFocusOrderKey, orderGroups]);

  const effectiveSelectedOrderKey = useMemo(() => {
    if (orderGroups.length === 0) return null;
    if (selectedOrderKey !== null && orderGroups.some((g) => g.key === selectedOrderKey)) {
      return selectedOrderKey;
    }
    return orderGroups[0].key;
  }, [orderGroups, selectedOrderKey]);

  const activeOrderGroup = useMemo(
    () => orderGroups.find((g) => g.key === effectiveSelectedOrderKey) || orderGroups[0] || null,
    [orderGroups, effectiveSelectedOrderKey]
  );

  const shapeUrlMap = useMemo(() => {
    const map = new Map<string, string>();
    shapes.forEach((s) => {
      if (s.id && s.dataUrl) map.set(s.id, s.dataUrl);
    });
    return map;
  }, [shapes]);

  const productImageUrl = useMemo(() => {
    if (gear.productImageUrl) return gear.productImageUrl;
    if (gear.productImageId) return shapeUrlMap.get(gear.productImageId) || '';
    return '';
  }, [gear.productImageId, gear.productImageUrl, shapeUrlMap]);

  const partImageUrl = useMemo(() => {
    if (gear.heatImageUrl) return gear.heatImageUrl;
    if (gear.heatImageId) return shapeUrlMap.get(gear.heatImageId) || '';
    return '';
  }, [gear.heatImageId, gear.heatImageUrl, shapeUrlMap]);

  const resolveEntryThumb = (entry: HeatTreatmentEntry): string => {
    if (entry.imageUrl) return entry.imageUrl;
    if (entry.imageId) return shapeUrlMap.get(entry.imageId) || '';
    return '';
  };

  // Pins shown on the left drawing correspond to the currently active order group
  const activeOrderItems = activeOrderGroup?.items || [];

  const pinnedEntries = useMemo(
    () =>
      activeOrderItems.filter(
        (x) =>
          typeof x.entry.pinX === 'number' &&
          Number.isFinite(x.entry.pinX) &&
          typeof x.entry.pinY === 'number' &&
          Number.isFinite(x.entry.pinY)
      ),
    [activeOrderItems]
  );

  const placingTarget = useMemo(() => {
    if (!placingEntryId) return null;
    for (const group of orderGroups) {
      const found = group.items.find((x) => x.entry.id === placingEntryId);
      if (found) return { ...found, orderKey: group.key };
    }
    return null;
  }, [orderGroups, placingEntryId]);

  const partElements = useMemo(() => getPartGearElements(gear), [gear]);

  const updateEntry = (entryId: string, patch: Partial<HeatTreatmentEntry>) => {
    const updated = gear.heatEntries.map((row) =>
      row.id === entryId ? { ...row, ...patch } : row
    );
    onUpdateGear(gear.id, { heatEntries: updated });
  };

  // Update pin & leader coordinates (or alert/number metadata) on target entry AND keep matching checkpoints in sibling orders aligned
  const updateEntryPinMeta = (
    entryId: string,
    patch: Partial<
      Pick<
        HeatTreatmentEntry,
        'pinX' | 'pinY' | 'pinTargetX' | 'pinTargetY' | 'pinAlert' | 'pinNo' | 'customPinNo'
      >
    >
  ) => {
    const target = gear.heatEntries.find((row) => row.id === entryId);
    if (!target) return;
    const targetPinNo = (target.pinNo || '').trim();
    const targetLabel = target.label.trim();

    const updated = gear.heatEntries.map((row) => {
      if (row.id === entryId) {
        return { ...row, ...patch };
      }
      const samePinNo = targetPinNo && (row.pinNo || '').trim() === targetPinNo;
      const sameLabel = targetLabel && row.label.trim() === targetLabel;
      if (samePinNo && sameLabel) {
        return { ...row, ...patch };
      }
      return row;
    });

    onUpdateGear(gear.id, { heatEntries: updated });
  };

  const handleCommitPinNumber = (entryId: string, rawVal: string, fallbackAutoPin: string) => {
    const trimmed = rawVal.trim().slice(0, 12);
    setPinNoDrafts((prev) => {
      if (prev[entryId] === undefined) return prev;
      const copy = { ...prev };
      delete copy[entryId];
      return copy;
    });

    const target = gear.heatEntries.find((row) => row.id === entryId);
    if (!target) return;
    const currentDisplay = (target.pinNo || '').trim() || fallbackAutoPin;

    if (!trimmed) {
      if (!target.customPinNo && currentDisplay === fallbackAutoPin) return;
      requireUnlock(() => {
        updateEntryPinMeta(entryId, { pinNo: fallbackAutoPin, customPinNo: false });
      }, '핀 번호를 자동 번호로 복원하려면 비밀번호를 입력하세요.');
      return;
    }

    if (trimmed === currentDisplay && target.customPinNo) return;

    requireUnlock(() => {
      updateEntryPinMeta(entryId, { pinNo: trimmed, customPinNo: true });
    }, '핀 번호를 변경하려면 비밀번호를 입력하세요.');
  };

  const handleAddLeaderToPin = (entry: HeatTreatmentEntry) => {
    if (typeof entry.pinX !== 'number' || typeof entry.pinY !== 'number') return;
    const targetPt = computeDefaultTargetFromBadge(entry.pinX, entry.pinY);
    requireUnlock(() => {
      updateEntryPinMeta(entry.id, {
        pinTargetX: targetPt.pinTargetX,
        pinTargetY: targetPt.pinTargetY,
      });
    }, '핀에 지시선을 추가하려면 비밀번호를 입력하세요.');
  };

  const handleRemoveLeaderFromPin = (entryId: string) => {
    requireUnlock(() => {
      updateEntryPinMeta(entryId, {
        pinTargetX: undefined,
        pinTargetY: undefined,
      });
    }, '핀의 지시선을 제거하려면 비밀번호를 입력하세요.');
  };

  const handleTogglePinAlert = (entry: HeatTreatmentEntry) => {
    requireUnlock(() => {
      updateEntryPinMeta(entry.id, { pinAlert: !entry.pinAlert });
    }, '핀 강조 상태를 변경하려면 비밀번호를 입력하세요.');
  };

  // [+ 오더추가]: Create a new order column (cloning measurement item structure, parent groups & pins from the first order)
  const handleAddOrder = () => {
    requireUnlock(() => {
      const existingKeys = new Set(orderGroups.map((g) => g.key));
      let seq = orderGroups.length + 1;
      while (existingKeys.has(`오더 ${seq}`)) {
        seq += 1;
      }
      const newOrderName = `오더 ${seq}`;
      const now = Date.now();

      const templateGroup = orderGroups[0];
      const newEntries: HeatTreatmentEntry[] =
        templateGroup && templateGroup.items.length > 0
          ? templateGroup.items.map((item, idx) => ({
              id: `ht-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
              batchNo: newOrderName,
              pinGroup: item.parentGroupKey,
              groupName: item.parentGroupName || undefined,
              pinNo: item.pinCode,
              customPinNo: item.entry.customPinNo,
              pinX: item.entry.pinX,
              pinY: item.entry.pinY,
              pinTargetX: item.entry.pinTargetX,
              pinTargetY: item.entry.pinTargetY,
              pinAlert: item.entry.pinAlert,
              label: item.entry.label,
              unit: item.entry.unit,
              requiredSpec: item.entry.requiredSpec,
              beforeHT: '',
              afterHT: '',
              afterMachining: '',
              imageId: item.entry.imageId,
              imageUrl: item.entry.imageUrl,
            }))
          : [
              {
                id: `ht-${now}-1-${Math.random().toString(36).slice(2, 5)}`,
                batchNo: newOrderName,
                pinGroup: '1',
                pinNo: '1',
                label: '측정항목 1',
                unit: 'mm',
                beforeHT: '',
                afterHT: '',
                afterMachining: '',
              },
              {
                id: `ht-${now}-2-${Math.random().toString(36).slice(2, 5)}`,
                batchNo: newOrderName,
                pinGroup: '2',
                pinNo: '2',
                label: '측정항목 2',
                unit: 'mm',
                beforeHT: '',
                afterHT: '',
                afterMachining: '',
              },
            ];

      onUpdateGear(gear.id, { heatEntries: [...gear.heatEntries, ...newEntries] });
      setSelectedOrderKey(newOrderName);
      setActiveEntryId(newEntries[0]?.id || null);
      setPendingFocusOrderKey(newOrderName);
    }, '새 오더를 추가하려면 비밀번호를 입력하세요.');
  };

  // [복사] inside a specific Order column: clone all items, parent groups, values, change note & pins right beside it
  const handleDuplicateOrder = (group: OrderGroup) => {
    requireUnlock(() => {
      const draftBatch =
        orderDrafts[group.key] !== undefined ? orderDrafts[group.key].trim().slice(0, 80) : group.key;
      const effectiveSourceNote =
        changeNoteDrafts[group.key] !== undefined
          ? changeNoteDrafts[group.key].trim().slice(0, 200)
          : group.changeNote;

      const existingKeys = new Set(orderGroups.map((g) => g.key));
      const baseLabel = draftBatch || '오더';
      let candidate = `${baseLabel} (복사)`.slice(0, 80);
      let copySeq = 2;
      while (existingKeys.has(candidate)) {
        candidate = `${baseLabel} (복사 ${copySeq})`.slice(0, 80);
        copySeq += 1;
      }

      const now = Date.now();
      const clonedEntries: HeatTreatmentEntry[] =
        group.items.length > 0
          ? group.items.map((item, idx) => ({
              id: `ht-${now}-cp${idx}-${Math.random().toString(36).slice(2, 5)}`,
              batchNo: candidate,
              changeNote: effectiveSourceNote || undefined,
              pinGroup: item.parentGroupKey,
              groupName: item.parentGroupName || undefined,
              pinNo: item.pinCode,
              customPinNo: item.entry.customPinNo,
              pinX: item.entry.pinX,
              pinY: item.entry.pinY,
              pinTargetX: item.entry.pinTargetX,
              pinTargetY: item.entry.pinTargetY,
              pinAlert: item.entry.pinAlert,
              label: item.entry.label,
              unit: item.entry.unit,
              requiredSpec: item.entry.requiredSpec,
              beforeHT: item.entry.beforeHT,
              afterHT: item.entry.afterHT,
              afterMachining: item.entry.afterMachining,
              imageId: item.entry.imageId,
              imageUrl: item.entry.imageUrl,
            }))
          : [
              {
                id: `ht-${now}-cp0-${Math.random().toString(36).slice(2, 5)}`,
                batchNo: candidate,
                changeNote: effectiveSourceNote || undefined,
                pinGroup: '1',
                pinNo: '1',
                label: '측정항목 1',
                unit: 'mm',
                beforeHT: '',
                afterHT: '',
                afterMachining: '',
              },
            ];

      // Insert right after the last entry of the source order so it appears side-by-side
      let lastSourceIdx = -1;
      gear.heatEntries.forEach((row, idx) => {
        if ((row.batchNo || '').trim() === group.key) {
          lastSourceIdx = idx;
        }
      });

      const updated = [...gear.heatEntries];
      if (lastSourceIdx >= 0) {
        updated.splice(lastSourceIdx + 1, 0, ...clonedEntries);
      } else {
        updated.push(...clonedEntries);
      }

      onUpdateGear(gear.id, { heatEntries: updated });
      setSelectedOrderKey(candidate);
      setActiveEntryId(clonedEntries[0]?.id || null);
      setPendingFocusOrderKey(candidate);
    }, '이 오더를 복사하려면 비밀번호를 입력하세요.');
  };

  // [+ 항목] inside a specific Order column: appends a new top-level parent group item
  const handleAddItemToOrder = (group: OrderGroup) => {
    requireUnlock(() => {
      const draftValue =
        orderDrafts[group.key] !== undefined ? orderDrafts[group.key].trim().slice(0, 80) : group.key;
      const effectiveBatch = draftValue;
      const effectiveChangeNote =
        changeNoteDrafts[group.key] !== undefined
          ? changeNoteDrafts[group.key].trim().slice(0, 200)
          : group.changeNote;
      const nextGroupNo = group.parentGroups.length + 1;

      const nextEntry: HeatTreatmentEntry = {
        id: `ht-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        batchNo: effectiveBatch || undefined,
        changeNote: effectiveChangeNote || undefined,
        pinGroup: String(nextGroupNo),
        pinNo: String(nextGroupNo),
        label: `측정항목 ${nextGroupNo}`,
        unit: 'mm',
        beforeHT: '',
        afterHT: '',
        afterMachining: '',
      };

      const updated = replaceOrderEntriesInAll(gear.heatEntries, group.key, (orderEntries) => {
        const synced = orderEntries.map((row) =>
          effectiveBatch !== group.key || effectiveChangeNote !== (row.changeNote || '').trim()
            ? {
                ...row,
                batchNo: effectiveBatch || undefined,
                changeNote: effectiveChangeNote || undefined,
              }
            : row
        );
        return renumberOrderEntries([...synced, nextEntry]);
      });

      onUpdateGear(gear.id, { heatEntries: updated });
      if (effectiveBatch !== group.key) {
        setOrderDrafts((prev) => {
          const copy = { ...prev };
          delete copy[group.key];
          return copy;
        });
      }
      if (changeNoteDrafts[group.key] !== undefined) {
        setChangeNoteDrafts((prev) => {
          const copy = { ...prev };
          delete copy[group.key];
          return copy;
        });
      }
      setSelectedOrderKey(effectiveBatch);
      setActiveEntryId(nextEntry.id);
    }, '열처리 측정 항목을 추가하려면 비밀번호를 입력하세요.');
  };

  // [+ 하위] Add a sub-item (1-1, 1-2, ...) under an existing parent group
  const handleAddSubItemToGroup = (group: OrderGroup, parentGroupKey: string) => {
    requireUnlock(() => {
      const targetParent = group.parentGroups.find((pg) => pg.groupKey === parentGroupKey);
      const firstEntry = targetParent?.items[0]?.entry;
      const nextSubIndex = targetParent ? targetParent.items.length : 1;
      const nextEntry: HeatTreatmentEntry = {
        id: `ht-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        batchNo: group.key || undefined,
        changeNote: group.changeNote || undefined,
        pinGroup: parentGroupKey,
        groupName: targetParent?.groupName || undefined,
        pinNo: `${parentGroupKey}-${nextSubIndex}`,
        label: `측정항목 ${parentGroupKey}-${nextSubIndex}`,
        unit: firstEntry?.unit || 'mm',
        beforeHT: '',
        afterHT: '',
        afterMachining: '',
      };

      const updated = replaceOrderEntriesInAll(gear.heatEntries, group.key, (orderEntries) => {
        // Normalize existing items first so their pinGroup keys match group.parentGroups
        const normalized = renumberOrderEntries(orderEntries);
        let insertIdx = normalized.length;
        for (let i = normalized.length - 1; i >= 0; i -= 1) {
          if ((normalized[i].pinGroup || '').trim() === parentGroupKey) {
            insertIdx = i + 1;
            break;
          }
        }
        const copy = [...normalized];
        copy.splice(insertIdx, 0, nextEntry);
        return renumberOrderEntries(copy);
      });

      onUpdateGear(gear.id, { heatEntries: updated });
      setSelectedOrderKey(group.key);
      setActiveEntryId(nextEntry.id);
      setGroupMenuState(null);
    }, '하위 측정 항목을 추가하려면 비밀번호를 입력하세요.');
  };

  // Move an entry into another parent group (e.g. item #2 -> group 1 => 1-1) or split into a new independent group
  const handleMoveEntryToParentGroup = (
    group: OrderGroup,
    entryId: string,
    targetGroupKey: string | '__NEW__'
  ) => {
    requireUnlock(() => {
      const updated = replaceOrderEntriesInAll(gear.heatEntries, group.key, (orderEntries) => {
        const normalized = renumberOrderEntries(orderEntries);
        const idx = normalized.findIndex((r) => r.id === entryId);
        if (idx < 0) return normalized;

        const targetRow = normalized[idx];
        const copy = [...normalized];

        if (targetGroupKey === '__NEW__') {
          const oldGroup = (targetRow.pinGroup || '').trim();
          const newTempKey = `__NEW_${Date.now()}`;
          const detached: HeatTreatmentEntry = {
            ...targetRow,
            pinGroup: newTempKey,
            groupName: undefined,
          };
          copy.splice(idx, 1);
          // Place the newly split group right after the old parent group
          let insertIdx = copy.length;
          for (let i = copy.length - 1; i >= 0; i -= 1) {
            if ((copy[i].pinGroup || '').trim() === oldGroup) {
              insertIdx = i + 1;
              break;
            }
          }
          copy.splice(insertIdx, 0, detached);
          return renumberOrderEntries(copy);
        }

        const destGroupName =
          normalized.find((r) => (r.pinGroup || '').trim() === targetGroupKey && (r.groupName || '').trim())
            ?.groupName || undefined;

        const moved: HeatTreatmentEntry = {
          ...targetRow,
          pinGroup: targetGroupKey,
          groupName: destGroupName,
        };
        copy.splice(idx, 1);
        let insertIdx = copy.length;
        for (let i = copy.length - 1; i >= 0; i -= 1) {
          if ((copy[i].pinGroup || '').trim() === targetGroupKey) {
            insertIdx = i + 1;
            break;
          }
        }
        copy.splice(insertIdx, 0, moved);
        return renumberOrderEntries(copy);
      });

      onUpdateGear(gear.id, { heatEntries: updated });
      setSelectedOrderKey(group.key);
      setActiveEntryId(entryId);
      setGroupMenuState(null);
    }, '측정 항목의 상위 그룹을 변경하려면 비밀번호를 입력하세요.');
  };

  // Commit edited parent group title across all items in that parent group
  const handleCommitGroupName = (
    group: OrderGroup,
    parentGroupKey: string,
    overrideName?: string
  ) => {
    const draftKey = `${group.key}::${parentGroupKey}`;
    const rawVal = overrideName !== undefined ? overrideName : groupNameDrafts[draftKey];
    if (rawVal === undefined) return;
    const trimmed = rawVal.trim().slice(0, 60);

    setGroupNameDrafts((prev) => {
      if (prev[draftKey] === undefined) return prev;
      const copy = { ...prev };
      delete copy[draftKey];
      return copy;
    });

    const currentGroup = group.parentGroups.find((pg) => pg.groupKey === parentGroupKey);
    if (trimmed === (currentGroup?.groupName || '')) return;

    requireUnlock(() => {
      const updated = replaceOrderEntriesInAll(gear.heatEntries, group.key, (orderEntries) => {
        const normalized = renumberOrderEntries(orderEntries);
        return normalized.map((row) =>
          (row.pinGroup || '').trim() === parentGroupKey
            ? { ...row, groupName: trimmed || undefined }
            : row
        );
      });
      onUpdateGear(gear.id, { heatEntries: updated });
    }, '상위 그룹명을 수정하려면 비밀번호를 입력하세요.');
  };

  const handleDeleteEntry = (group: OrderGroup, entryId: string) => {
    requireUnlock(() => {
      const updated = replaceOrderEntriesInAll(gear.heatEntries, group.key, (orderEntries) => {
        const remaining = orderEntries.filter((row) => row.id !== entryId);
        return remaining.length > 0 ? renumberOrderEntries(remaining) : [];
      });
      onUpdateGear(gear.id, { heatEntries: updated });
      if (placingEntryId === entryId) setPlacingEntryId(null);
      if (activeEntryId === entryId) setActiveEntryId(null);
      if (groupMenuState?.entryId === entryId) setGroupMenuState(null);
    }, '열처리 측정 항목을 삭제하려면 비밀번호를 입력하세요.');
  };

  const handleOpenGroupMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    entryId: string,
    orderKey: string
  ) => {
    e.stopPropagation();
    setSelectedOrderKey(orderKey);
    setActiveEntryId(entryId);
    if (groupMenuState?.entryId === entryId) {
      setGroupMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const popoverWidth = 228;
    const popoverEstHeight = 220;
    const openUp = rect.bottom + popoverEstHeight > window.innerHeight - 12 && rect.top > popoverEstHeight;
    const left = Math.max(8, Math.min(window.innerWidth - popoverWidth - 8, rect.left));
    const top = openUp ? rect.top - 6 : rect.bottom + 4;
    setGroupMenuState({ entryId, orderKey, top, left, openUp });
  };

  // Commit edited order number for an entire order column
  const handleCommitOrderName = (oldKey: string) => {
    const rawDraft = orderDrafts[oldKey];
    if (rawDraft === undefined) return;
    const trimmed = rawDraft.trim().slice(0, 80);

    setOrderDrafts((prev) => {
      const copy = { ...prev };
      delete copy[oldKey];
      return copy;
    });

    if (trimmed === oldKey) return;

    // Avoid accidental silent merge if another order already uses the same key
    if (orderGroups.some((g) => g.key === trimmed && g.key !== oldKey)) {
      return;
    }

    requireUnlock(() => {
      const updated = gear.heatEntries.map((row) =>
        (row.batchNo || '').trim() === oldKey ? { ...row, batchNo: trimmed || undefined } : row
      );
      onUpdateGear(gear.id, { heatEntries: updated });
      if (effectiveSelectedOrderKey === oldKey) {
        setSelectedOrderKey(trimmed);
      }
    }, '오더번호를 수정하려면 비밀번호를 입력하세요.');
  };

  // Commit edited 변경사항 note for an entire order column
  const handleCommitChangeNote = (group: OrderGroup) => {
    const rawDraft = changeNoteDrafts[group.key];
    if (rawDraft === undefined) return;
    const trimmed = rawDraft.trim().slice(0, 200);

    setChangeNoteDrafts((prev) => {
      const copy = { ...prev };
      delete copy[group.key];
      return copy;
    });

    if (trimmed === group.changeNote) return;

    requireUnlock(() => {
      const updated = gear.heatEntries.map((row) =>
        (row.batchNo || '').trim() === group.key
          ? { ...row, changeNote: trimmed || undefined }
          : row
      );
      onUpdateGear(gear.id, { heatEntries: updated });
    }, '오더 변경사항을 수정하려면 비밀번호를 입력하세요.');
  };

  const handleDeleteOrder = (group: OrderGroup) => {
    requireUnlock(() => {
      const remaining = gear.heatEntries.filter((row) => (row.batchNo || '').trim() !== group.key);
      onUpdateGear(gear.id, { heatEntries: remaining });
      if (effectiveSelectedOrderKey === group.key) {
        setSelectedOrderKey(null);
      }
      if (placingTarget?.orderKey === group.key) {
        setPlacingEntryId(null);
      }
    }, '이 오더의 모든 측정 항목을 삭제하려면 비밀번호를 입력하세요.');
  };

  const scrollOrdersBy = (direction: -1 | 1) => {
    const el = ordersScrollRef.current;
    if (!el) return;
    const visibleCols = el.clientWidth >= 1520 ? 3 : el.clientWidth >= 880 ? 2 : 1;
    const step = Math.max(448, Math.floor(el.clientWidth / visibleCols));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const jumpToOrder = (orderKey: string) => {
    setSelectedOrderKey(orderKey);
    const section = orderSectionRefs.current[orderKey];
    section?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  };

  const getRelativePercentFromEl = (
    el: HTMLDivElement | null,
    clientX: number,
    clientY: number
  ) => {
    const rect = el?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    return {
      x: Math.max(2, Math.min(98, Number(rawX.toFixed(2)))),
      y: Math.max(2, Math.min(98, Number(rawY.toFixed(2)))),
    };
  };

  const handleCanvasPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    canvasEl: HTMLDivElement | null
  ) => {
    if (!partImageUrl || !placingEntryId || e.button !== 0) return;
    const downPos = getRelativePercentFromEl(canvasEl, e.clientX, e.clientY);
    if (!downPos) return;
    e.preventDefault();

    const targetId = placingEntryId;
    const mode = pinPlacementMode;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let isDraggingLeader = false;
    let latestBadgeX = downPos.x;
    let latestBadgeY = downPos.y;

    const handleMove = (moveEvent: PointerEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY);
      if (!isDraggingLeader && dist < 10) return;
      isDraggingLeader = true;
      const movePos = getRelativePercentFromEl(canvasEl, moveEvent.clientX, moveEvent.clientY);
      if (!movePos) return;
      latestBadgeX = movePos.x;
      latestBadgeY = movePos.y;
      setPlacingDragPreview({
        targetX: downPos.x,
        targetY: downPos.y,
        badgeX: movePos.x,
        badgeY: movePos.y,
        isDraggingLeader: true,
      });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setPlacingDragPreview(null);

      requireUnlock(() => {
        if (isDraggingLeader) {
          updateEntryPinMeta(targetId, {
            pinX: latestBadgeX,
            pinY: latestBadgeY,
            pinTargetX: downPos.x,
            pinTargetY: downPos.y,
          });
        } else if (mode === 'leader') {
          const autoBadge = computeDefaultBadgeFromTarget(downPos.x, downPos.y);
          updateEntryPinMeta(targetId, {
            pinX: autoBadge.pinX,
            pinY: autoBadge.pinY,
            pinTargetX: downPos.x,
            pinTargetY: downPos.y,
          });
        } else {
          updateEntryPinMeta(targetId, {
            pinX: downPos.x,
            pinY: downPos.y,
            pinTargetX: undefined,
            pinTargetY: undefined,
          });
        }
        setPlacingEntryId(null);
        setActiveEntryId(targetId);
      }, '도면에 측정 항목 위치를 부착하려면 비밀번호를 입력하세요.');
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handlePinPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    entry: HeatTreatmentEntry,
    handle: 'badge' | 'target',
    canvasEl: HTMLDivElement | null
  ) => {
    e.stopPropagation();
    if (placingEntryId) return;
    setActiveEntryId(entry.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const initialX =
      handle === 'badge' ? (entry.pinX ?? 50) : (entry.pinTargetX ?? entry.pinX ?? 50);
    const initialY =
      handle === 'badge' ? (entry.pinY ?? 50) : (entry.pinTargetY ?? entry.pinY ?? 50);

    let hasMoved = false;
    let latestX = initialX;
    let latestY = initialY;

    const handleMove = (moveEvent: PointerEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
      if (!hasMoved && dist < 4) return;
      hasMoved = true;
      const pos = getRelativePercentFromEl(canvasEl, moveEvent.clientX, moveEvent.clientY);
      if (!pos) return;
      latestX = pos.x;
      latestY = pos.y;
      setDraggingPin({ entryId: entry.id, handle, x: pos.x, y: pos.y, moved: true });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setDraggingPin(null);
      if (hasMoved) {
        requireUnlock(() => {
          if (handle === 'badge') {
            updateEntryPinMeta(entry.id, { pinX: latestX, pinY: latestY });
          } else {
            updateEntryPinMeta(entry.id, { pinTargetX: latestX, pinTargetY: latestY });
          }
        }, handle === 'badge' ? '도면 핀 위치를 수정하려면 비밀번호를 입력하세요.' : '도면 지시점 위치를 수정하려면 비밀번호를 입력하세요.');
      } else if (!partImageLightboxOpen) {
        const rowEl = rowRefs.current[entry.id];
        rowEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleTogglePinPlacement = (
    entryId: string,
    orderKey: string,
    preferredMode?: 'point' | 'leader'
  ) => {
    setSelectedOrderKey(orderKey);
    if (!partImageUrl) {
      requireUnlock(() => {
        onOpenHeatPartImageModal(gear.id, `${gear.gearName} 도면`);
      }, '먼저 부품 측정 도면 그림을 등록하세요.');
      return;
    }
    if (preferredMode) {
      setPinPlacementMode(preferredMode);
    }
    if (placingEntryId === entryId && !preferredMode) {
      setPlacingEntryId(null);
      return;
    }
    setActiveEntryId(entryId);
    setPlacingEntryId(entryId);
  };

  const handleDetachPin = (entryId: string) => {
    requireUnlock(() => {
      updateEntryPinMeta(entryId, {
        pinX: undefined,
        pinY: undefined,
        pinTargetX: undefined,
        pinTargetY: undefined,
      });
      if (placingEntryId === entryId) setPlacingEntryId(null);
    }, '도면에서 항목 핀을 해제하려면 비밀번호를 입력하세요.');
  };

  const handleRemoveProductImage = () => {
    requireUnlock(() => {
      onUpdateGear(gear.id, { productImageId: undefined, productImageUrl: undefined });
      setProductImageLightboxOpen(false);
    }, '제품 이미지를 삭제하려면 비밀번호를 입력하세요.');
  };

  const handleRemovePartImage = () => {
    requireUnlock(() => {
      onUpdateGear(gear.id, { heatImageId: undefined, heatImageUrl: undefined });
      setPlacingEntryId(null);
      setPartImageLightboxOpen(false);
    }, '부품 열처리 도면 이미지를 삭제하려면 비밀번호를 입력하세요.');
  };

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  const handleExportFormat = async (format: 'PDF' | 'PPT' | 'EXCEL') => {
    if (exportingFormat) return;
    setExportMenuOpen(false);
    setExportingFormat(format);
    try {
      const exportSettings = {
        accentColor,
        pinStyleSettings,
      };
      if (format === 'EXCEL') {
        exportHeatReportToExcel(gear, shapes, exportSettings);
        return;
      }

      let analysisImageDataUrl: string | null = null;
      if (viewTab === 'analysis' && analysisPanelRef.current) {
        try {
          const canvas = await domToCanvas(analysisPanelRef.current, {
            scale: 2,
            backgroundColor: '#ffffff',
            filter: (node) =>
              !(node instanceof HTMLElement && node.dataset.exportIgnore === 'true'),
          });
          analysisImageDataUrl = canvas.toDataURL('image/png');
        } catch {
          analysisImageDataUrl = null;
        }
      }

      const exportOptions = {
        selectedOrderKey: effectiveSelectedOrderKey,
        analysisImageDataUrl,
      };

      if (format === 'PPT') {
        await exportHeatReportToPpt(gear, shapes, exportSettings, exportOptions);
      } else {
        await exportHeatReportToPdf(gear, shapes, exportSettings, exportOptions);
      }
    } catch {
      if (onExportReport && (format === 'PDF' || format === 'PPT')) {
        await onExportReport(format);
      }
    } finally {
      setExportingFormat(null);
    }
  };

  const primarySpecSummary = useMemo(() => {
    const first = partElements[0];
    if (!first) return '';
    const m = calculateGearMetrics(first.gearType, first.specs);
    return `${first.gearType} · m=${first.specs.module} · z=${first.specs.teeth} · PCD ${m.pitchDiameter.toFixed(2)}`;
  }, [partElements]);

  return (
    <div className="space-y-2">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 sm:px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        {allGears && allGears.length > 0 && onSelectGearId ? (
          <div className="relative group flex-1 min-w-[220px] max-w-full sm:max-w-[520px] h-10 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl px-3.5 transition-all">
            <div className="flex items-center justify-between gap-3 h-full pointer-events-none">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {(gear.partNumber || gear.moduleName) && (
                  <>
                    <span className="text-xs sm:text-[13px] font-mono-num font-bold text-slate-600 dark:text-slate-300 truncate max-w-[180px] shrink-0">
                      {gear.partNumber || gear.moduleName}
                    </span>
                    <span
                      aria-hidden="true"
                      className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0"
                    />
                  </>
                )}
                <span className="text-base sm:text-[19px] font-extrabold tracking-tight text-slate-900 dark:text-white truncate leading-none">
                  {gear.gearName}
                </span>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0 transition-colors" />
            </div>
            <select
              aria-label="부품 선택"
              value={gear.id}
              onChange={(e) => onSelectGearId(e.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            >
              {allGears.map((g) => (
                <option key={g.id} value={g.id}>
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
        ) : (
          <div className="flex items-center gap-2.5 min-w-0 flex-1 h-10 px-1">
            {gear.partNumber && (
              <>
                <span className="text-xs sm:text-[13px] font-mono-num font-bold text-slate-600 dark:text-slate-300 shrink-0">
                  {gear.partNumber}
                </span>
                <span aria-hidden="true" className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />
              </>
            )}
            <span className="text-base sm:text-[19px] font-extrabold tracking-tight text-slate-900 dark:text-white truncate leading-none">
              {gear.gearName}
            </span>
          </div>
        )}

        {/* Heat Treatment Part Export Actions (PPT · PDF · EXCEL) */}
        <div
          data-export-ignore="true"
          className="ml-auto flex items-center gap-1.5 shrink-0"
        >
          <span className="hidden xl:inline text-[11px] font-semibold text-slate-400 dark:text-slate-500 mr-0.5 whitespace-nowrap">
            열처리 출력
          </span>
          <button
            type="button"
            onClick={() => {
              void handleExportFormat('PPT');
            }}
            disabled={exportingFormat !== null}
            title={`${gear.gearName} 열처리 변화량 PPT 출력 (.pptx)`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100/90 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            {exportingFormat === 'PPT' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Presentation className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>PPT</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void handleExportFormat('PDF');
            }}
            disabled={exportingFormat !== null}
            title={`${gear.gearName} 열처리 변화량 PDF 출력 (.pdf)`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-rose-200/90 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/40 hover:bg-rose-100/90 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-200 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            {exportingFormat === 'PDF' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void handleExportFormat('EXCEL');
            }}
            disabled={exportingFormat !== null}
            title={`${gear.gearName} 열처리 변화량 EXCEL 출력 (.xlsx)`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100/90 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            {exportingFormat === 'EXCEL' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span>EXCEL</span>
          </button>
        </div>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col lg:flex-row divide-y lg:divide-y-0 divide-slate-200 dark:divide-slate-800">
      {/* LEFT PANEL: 부품정보 + [출력] + [+오더추가] -> [제품 이미지] + 부품명/부품번호 -> 정사각형 도면 이미지 (폭 조절 가능) */}
      <aside
        style={isLgViewport ? { width: `${leftPanelWidth}px` } : undefined}
        className="w-full lg:shrink-0"
      >
        <div className="lg:sticky lg:top-28 flex flex-col">
          {/* Row 1: 부품정보 ✎ + [출력] + [+오더추가] */}
          <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1 bg-slate-50/70 dark:bg-slate-950/60 lg:rounded-tl-xl">
            <div className="flex items-center gap-0.5 min-w-0">
              <h3 className="text-[11px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                부품정보
              </h3>
              <button
                type="button"
                onClick={() =>
                  requireUnlock(() => {
                    onOpenEditGearModal(gear);
                  }, '부품 정보를 수정하려면 비밀번호를 입력하세요.')
                }
                title="부품 정보 수정"
                className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  disabled={exportingFormat !== null}
                  title="열처리 변화량 리포트 출력 (PPT / PDF / EXCEL)"
                  className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {exportingFormat ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Printer className="w-3 h-3" />
                  )}
                  <span>{exportingFormat ? `${exportingFormat} 생성중` : '출력'}</span>
                  {!exportingFormat && <ChevronDown className="w-2.5 h-2.5 opacity-70" />}
                </button>
                {exportMenuOpen && (
                  <div
                    data-export-ignore="true"
                    className="absolute right-0 top-full mt-1 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-40"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void handleExportFormat('PPT');
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-[11.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Presentation className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>PPT 출력 (.pptx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleExportFormat('PDF');
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-[11.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>PDF 출력 (.pdf)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleExportFormat('EXCEL');
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-[11.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>EXCEL 출력 (.xlsx)</span>
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddOrder}
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10.5px] font-semibold text-white rounded-md hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                오더추가
              </button>
            </div>
          </div>

          {/* Row 2: [제품 이미지] + 부품명 / 부품번호 & 요약 */}
          <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-start gap-1.5">
            {/* Square 제품 이미지 Slot */}
            <div className="shrink-0">
              {productImageUrl ? (
                <div className="relative group w-[52px] h-[52px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setProductImageLightboxOpen(true)}
                    title="제품 이미지 확대 / 변경"
                    className="w-full h-full flex items-center justify-center p-0.5 cursor-pointer"
                  >
                    <img
                      src={productImageUrl}
                      alt={`${gear.gearName} 제품 이미지`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      requireUnlock(() => {
                        onOpenProductImageModal(gear.id, `${gear.gearName} 제품`);
                      }, '제품 이미지를 변경하려면 비밀번호를 입력하세요.');
                    }}
                    title="제품 이미지 변경"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute bottom-0.5 right-0.5 px-1 py-0.5 text-[9px] font-semibold bg-slate-900/85 text-white rounded cursor-pointer"
                  >
                    변경
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    requireUnlock(() => {
                      onOpenProductImageModal(gear.id, `${gear.gearName} 제품`);
                    }, '제품 이미지를 등록하려면 비밀번호를 입력하세요.')
                  }
                  title="제품 이미지 등록 (업로드 · Ctrl+V · 형상 보관함)"
                  className="w-[52px] h-[52px] rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 flex flex-col items-center justify-center gap-0.5 text-center transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  <span className="text-[9.5px] font-semibold leading-tight text-slate-500 dark:text-slate-400">
                    제품
                    <br />
                    이미지
                  </span>
                </button>
              )}
            </div>

            {/* Right: 부품명 / 부품번호 + 사업·모듈 + 스펙 */}
            <div className="flex-1 min-w-0 space-y-1">
              <div className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950">
                <div
                  className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 truncate"
                  title={gear.partNumber ? `${gear.gearName} / ${gear.partNumber}` : gear.gearName}
                >
                  {gear.gearName}
                  {gear.partNumber ? (
                    <span className="font-normal text-slate-400 mx-1">/</span>
                  ) : null}
                  {gear.partNumber && (
                    <span className="font-mono text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                      {gear.partNumber}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400 px-0.5">
                <span className="truncate">
                  {gear.project} · {gear.moduleName}
                </span>
                <span className="font-mono-num tabular-nums shrink-0">
                  오더 {orderGroups.length}건
                </span>
              </div>
              {primarySpecSummary && (
                <div className="text-[10px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400 truncate px-0.5">
                  {primarySpecSummary}
                  {partElements.length > 1 ? ` 외 ${partElements.length - 1}` : ''}
                </div>
              )}
              {hasIOInfo(gear.ioInfo) && (
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate px-0.5">
                  {formatIORoleLabel(gear.ioInfo)}
                </div>
              )}
            </div>
          </div>

          {/* Pin Placement Active Notice Strip */}
          {placingTarget && (
            <div className="px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/50 border-b border-blue-200 dark:border-blue-800 space-y-1.5 text-[10.5px]">
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 text-blue-700 dark:text-blue-200 min-w-0">
                  <Crosshair className="w-3 h-3 shrink-0" />
                  <span className="truncate font-medium">
                    <strong>#{placingTarget.pinCode}</strong> {placingTarget.entry.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPlacingEntryId(null);
                    setPlacingDragPreview(null);
                  }}
                  className="px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded cursor-pointer shrink-0"
                >
                  취소
                </button>
              </div>
              <div className="inline-flex w-full items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPinPlacementMode('point')}
                  style={pinPlacementMode === 'point' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                    pinPlacementMode === 'point'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <MapPin className="w-2.5 h-2.5" />
                  <span>위치 핀</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPinPlacementMode('leader')}
                  style={pinPlacementMode === 'leader' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                    pinPlacementMode === 'leader'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Spline className="w-2.5 h-2.5" />
                  <span>지시선 핀</span>
                </button>
              </div>
              <div className="text-[9.5px] text-blue-600/90 dark:text-blue-300/90 leading-tight">
                {pinPlacementMode === 'leader'
                  ? '클릭(자동 지시선) 또는 지시점→배지 드래그'
                  : '클릭하여 위치 부착 · 드래그 시 지시선 생성'}
              </div>
            </div>
          )}

          {/* Row 3: Square Drawing Canvas (이미지) */}
          <div className="p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                  이미지
                </span>
                {/* Desktop width quick adjuster */}
                <div
                  title="도면 영역 폭 조절 (우측 경계선 드래그 또는 -/+ 버튼 · 숫자 더블클릭 시 기본폭 복원)"
                  className="hidden lg:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => stepLeftPanelWidth(-40)}
                    disabled={leftPanelWidth <= HEAT_LEFT_WIDTH_MIN}
                    aria-label="이미지 폭 줄이기"
                    className="w-4 h-4 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onDoubleClick={() => setLeftPanelWidth(HEAT_LEFT_WIDTH_DEFAULT)}
                    title="더블클릭하여 기본 폭(272px) 복원"
                    className="px-1 h-4 text-[9px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400 border-x border-slate-200 dark:border-slate-800 cursor-default"
                  >
                    {leftPanelWidth}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepLeftPanelWidth(40)}
                    disabled={leftPanelWidth >= HEAT_LEFT_WIDTH_MAX}
                    aria-label="이미지 폭 넓히기"
                    className="w-4 h-4 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
              {partImageUrl && (
                <div className="flex items-center gap-0.5 shrink-0">
                  {onOpenPinStyleSettings && (
                    <button
                      type="button"
                      onClick={onOpenPinStyleSettings}
                      title="넘버링 · 지시선 스타일 설정"
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                    >
                      <Palette className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPartImageLightboxOpen(true)}
                    title="도면 크게 보기 · 핀/지시선 편집"
                    className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requireUnlock(() => {
                        onOpenHeatPartImageModal(gear.id, `${gear.gearName} 도면`);
                      }, '열처리 도면 이미지를 변경하려면 비밀번호를 입력하세요.')
                    }
                    className="px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    변경
                  </button>
                  <button
                    type="button"
                    onClick={handleRemovePartImage}
                    title="도면 이미지 삭제"
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <div
              ref={imageCanvasRef}
              onPointerDown={(e) => handleCanvasPointerDown(e, imageCanvasRef.current)}
              className={`relative w-full mx-auto aspect-square rounded-lg border overflow-hidden select-none bg-slate-50 dark:bg-slate-950 touch-none ${
                placingEntryId
                  ? 'border-blue-500 ring-2 ring-blue-500/20 cursor-crosshair'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {partImageUrl ? (
                <>
                  <img
                    src={partImageUrl}
                    alt={`${gear.gearName} 측정 위치 도면`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />

                  {/* Leader Lines SVG Layer */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none z-10"
                  >
                    {pinnedEntries.map(({ entry }) => {
                      if (!hasPinLeaderCoords(entry)) return null;
                      const isDraggingBadge =
                        draggingPin?.entryId === entry.id && draggingPin.handle === 'badge';
                      const isDraggingTarget =
                        draggingPin?.entryId === entry.id && draggingPin.handle === 'target';
                      const bx = isDraggingBadge ? draggingPin.x : (entry.pinX as number);
                      const by = isDraggingBadge ? draggingPin.y : (entry.pinY as number);
                      const tx = isDraggingTarget ? draggingPin.x : (entry.pinTargetX as number);
                      const ty = isDraggingTarget ? draggingPin.y : (entry.pinTargetY as number);
                      const isFocused =
                        activeEntryId === entry.id ||
                        hoveredEntryId === entry.id ||
                        placingEntryId === entry.id;

                      return (
                        <PinLeaderSvgLine
                          key={`ldr-${entry.id}`}
                          x1={bx}
                          y1={by}
                          x2={tx}
                          y2={ty}
                          styleSettings={pinStyle}
                          context="sidebar"
                          isAlert={Boolean(entry.pinAlert)}
                          isFocused={isFocused}
                        />
                      );
                    })}

                    {/* Live Drag Leader Preview */}
                    {placingDragPreview && placingDragPreview.isDraggingLeader && (
                      <PinLeaderSvgLine
                        x1={placingDragPreview.badgeX}
                        y1={placingDragPreview.badgeY}
                        x2={placingDragPreview.targetX}
                        y2={placingDragPreview.targetY}
                        styleSettings={pinStyle}
                        context="sidebar"
                        isFocused
                      />
                    )}
                  </svg>

                  {/* Interactive Draggable Leader Target Dots */}
                  {pinnedEntries.map(({ entry, pinCode }) => {
                    if (!hasPinLeaderCoords(entry)) return null;
                    const isDraggingTarget =
                      draggingPin?.entryId === entry.id && draggingPin.handle === 'target';
                    const tx = isDraggingTarget ? draggingPin.x : (entry.pinTargetX as number);
                    const ty = isDraggingTarget ? draggingPin.y : (entry.pinTargetY as number);

                    return (
                      <button
                        key={`tgt-${entry.id}`}
                        type="button"
                        onPointerDown={(e) =>
                          handlePinPointerDown(e, entry, 'target', imageCanvasRef.current)
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!placingEntryId) setActiveEntryId(entry.id);
                        }}
                        style={{ left: `${tx}%`, top: `${ty}%` }}
                        title={`#${pinCode} 지시점 (드래그하여 이동)`}
                        aria-label={`#${pinCode} 지시점 이동`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 z-20 w-4 h-4 rounded-full flex items-center justify-center cursor-move hover:ring-2 hover:ring-blue-400/70 touch-none bg-transparent"
                      />
                    );
                  })}

                  {/* Live Drag Badge Preview */}
                  {placingDragPreview && placingDragPreview.isDraggingLeader && placingTarget && (
                    <div
                      style={{
                        left: `${placingDragPreview.badgeX}%`,
                        top: `${placingDragPreview.badgeY}%`,
                      }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-40 opacity-90"
                    >
                      <PinBadgeVisual
                        label={placingTarget.pinCode}
                        styleSettings={pinStyle}
                        context="sidebar"
                        isFocused
                      />
                    </div>
                  )}

                  {/* Placed Measurement Callout Markers for Active Order */}
                  {pinnedEntries.map(({ entry, pinCode, parentGroupKey }) => {
                    const isDraggingBadge =
                      draggingPin?.entryId === entry.id && draggingPin.handle === 'badge';
                    const posX = isDraggingBadge ? draggingPin.x : (entry.pinX as number);
                    const posY = isDraggingBadge ? draggingPin.y : (entry.pinY as number);
                    const focusedId = hoveredEntryId || activeEntryId;
                    const focusedItem = focusedId
                      ? activeOrderItems.find((it) => it.entry.id === focusedId)
                      : null;
                    const focusedHasOwnPin =
                      focusedItem &&
                      typeof focusedItem.entry.pinX === 'number' &&
                      typeof focusedItem.entry.pinY === 'number';
                    const isParentGroupFallbackFocus =
                      Boolean(focusedItem) &&
                      !focusedHasOwnPin &&
                      focusedItem?.parentGroupKey === parentGroupKey;
                    const isFocused =
                      activeEntryId === entry.id ||
                      hoveredEntryId === entry.id ||
                      placingEntryId === entry.id ||
                      isParentGroupFallbackFocus;
                    const b = entry.beforeHT === '' ? null : Number(entry.beforeHT);
                    const a = entry.afterHT === '' ? null : Number(entry.afterHT);
                    const dHT = b !== null && a !== null ? a - b : null;
                    const flipLabelLeft = posX > 62;

                    return (
                      <div
                        key={entry.id}
                        style={{ left: `${posX}%`, top: `${posY}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                          isFocused ? 'z-30' : 'z-20'
                        }`}
                        onMouseEnter={() => setHoveredEntryId(entry.id)}
                        onMouseLeave={() => setHoveredEntryId(null)}
                      >
                        <button
                          type="button"
                          onPointerDown={(e) =>
                            handlePinPointerDown(e, entry, 'badge', imageCanvasRef.current)
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!placingEntryId) setActiveEntryId(entry.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setActiveEntryId(entry.id);
                            setPartImageLightboxOpen(true);
                          }}
                          title={`#${pinCode} ${entry.label}${
                            dHT !== null ? ` · ΔHT ${formatSignedDelta(dHT, entry.unit)}` : ''
                          } (드래그 이동 · 더블클릭 확대편집)`}
                          className={`touch-none flex items-center justify-center transition-transform cursor-grab active:cursor-grabbing ${
                            isFocused ? 'scale-110' : 'hover:scale-105'
                          }`}
                        >
                          <PinBadgeVisual
                            label={pinCode}
                            styleSettings={pinStyle}
                            context="sidebar"
                            isAlert={Boolean(entry.pinAlert)}
                            isFocused={isFocused}
                          />
                        </button>

                        {(showPinLabels || isFocused) && (
                          <div
                            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap px-1.5 py-0.5 rounded border text-[9.5px] font-semibold leading-tight shadow-xs ${
                              flipLabelLeft ? 'right-6' : 'left-6'
                            } ${
                              isFocused
                                ? 'bg-slate-900 text-white border-slate-700 dark:bg-white dark:text-slate-900 dark:border-slate-200'
                                : 'bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 border-slate-300/90 dark:border-slate-700'
                            }`}
                          >
                            <span>{entry.label}</span>
                            {dHT !== null && (
                              <span
                                className={`ml-1 font-mono-num ${
                                  isHeatDeltaExceeded(
                                    dHT,
                                    entry.unit,
                                    gear.heatDeltaToleranceMm,
                                    gear.heatDeltaToleranceUm
                                  )
                                    ? isFocused
                                      ? 'text-red-300 dark:text-red-600 font-bold'
                                      : 'text-red-600 dark:text-red-400 font-bold'
                                    : isFocused
                                    ? 'opacity-85'
                                    : resolveHeatToleranceThreshold(
                                        entry.unit,
                                        gear.heatDeltaToleranceMm,
                                        gear.heatDeltaToleranceUm
                                      ) !== null
                                    ? 'text-slate-600 dark:text-slate-300'
                                    : dHT > 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : dHT < 0
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {formatSignedDelta(dHT, entry.unit)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    requireUnlock(() => {
                      onOpenHeatPartImageModal(gear.id, `${gear.gearName} 도면`);
                    }, '열처리 도면 이미지를 추가하려면 비밀번호를 입력하세요.')
                  }
                  className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-3 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
                    <ImagePlus className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      도면 이미지 추가
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      업로드 · Ctrl+V · 형상 보관함
                    </div>
                  </div>
                </button>
              )}
            </div>

            {partImageUrl && (() => {
              const selectedPinItem = activeEntryId
                ? pinnedEntries.find((x) => x.entry.id === activeEntryId) || null
                : null;
              const selectedHasLeader = selectedPinItem
                ? hasPinLeaderCoords(selectedPinItem.entry)
                : false;
              const selectedAutoPin = selectedPinItem
                ? selectedPinItem.subIndex === 0
                  ? selectedPinItem.parentGroupKey
                  : `${selectedPinItem.parentGroupKey}-${selectedPinItem.subIndex}`
                : '';
              const selectedPinDraft = selectedPinItem
                ? pinNoDrafts[selectedPinItem.entry.id] !== undefined
                  ? pinNoDrafts[selectedPinItem.entry.id]
                  : selectedPinItem.pinCode
                : '';

              return (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setPartImageLightboxOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3 text-slate-500" />
                    <span>이미지 확대 보기</span>
                  </button>

                  {/* Quick Inspector for Selected Pinned Marker (Number Edit + Leader Toggle) */}
                  {selectedPinItem && (
                    <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 space-y-1.5">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                          선택 핀: {selectedPinItem.entry.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDetachPin(selectedPinItem.entry.id)}
                          title="도면 핀 해제"
                          className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <MapPinOff className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                          번호
                        </label>
                        <input
                          type="text"
                          value={selectedPinDraft}
                          maxLength={12}
                          onChange={(e) =>
                            setPinNoDrafts((prev) => ({
                              ...prev,
                              [selectedPinItem.entry.id]: e.target.value,
                            }))
                          }
                          onBlur={() =>
                            handleCommitPinNumber(
                              selectedPinItem.entry.id,
                              selectedPinDraft,
                              selectedAutoPin
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="w-12 h-6 px-1.5 text-center text-[10.5px] font-mono font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-blue-500 rounded text-slate-900 dark:text-slate-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            selectedHasLeader
                              ? handleRemoveLeaderFromPin(selectedPinItem.entry.id)
                              : handleAddLeaderToPin(selectedPinItem.entry)
                          }
                          style={
                            selectedHasLeader
                              ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' }
                              : undefined
                          }
                          className={`flex-1 inline-flex items-center justify-center gap-1 h-6 px-1.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                            selectedHasLeader
                              ? 'text-white shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          <Spline className="w-2.5 h-2.5" />
                          <span>{selectedHasLeader ? '지시선 제거' : '지시선 추가'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePinAlert(selectedPinItem.entry)}
                          title="NC(불합격) 강조 색상 전환"
                          className={`h-6 px-1.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                            selectedPinItem.entry.pinAlert
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:text-rose-600'
                          }`}
                        >
                          NC
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showPinLabels}
                        onChange={(e) => setShowPinLabels(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                      <span>항목명</span>
                    </label>
                    <span className="font-mono-num tabular-nums truncate">
                      {activeOrderGroup ? `${activeOrderGroup.batchNo || '기본'} · ` : ''}핀{' '}
                      {pinnedEntries.length}/{activeOrderItems.length}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </aside>

      {/* Interactive Vertical Resize Divider for Left Drawing Panel (lg+) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="도면 영역 폭 조절"
        title="좌우로 드래그하여 도면 영역 폭 조절 (더블클릭 시 기본폭 복원)"
        onPointerDown={handleStartResizeLeft}
        onDoubleClick={() => setLeftPanelWidth(HEAT_LEFT_WIDTH_DEFAULT)}
        className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 dark:border-slate-800 transition-colors select-none group ${
          isResizingLeft
            ? 'bg-blue-500/20 dark:bg-blue-500/25'
            : 'bg-slate-50/40 dark:bg-slate-950/30 hover:bg-blue-500/15 dark:hover:bg-blue-500/20'
        }`}
      >
        <div
          className={`w-[3px] h-10 rounded-full transition-colors ${
            isResizingLeft
              ? 'bg-blue-500'
              : 'bg-slate-300/80 dark:bg-slate-700 group-hover:bg-blue-500'
          }`}
        />
      </div>

      {/* RIGHT PANEL: 입력 시트 (Multi-Order Excel Board) / 오더별 분석 탭 */}
      <div className="flex-1 min-w-0 flex flex-col">
        {orderGroups.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 px-4 text-center space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                등록된 오더가 없습니다.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                왼쪽 상단의 [+ 오더추가] 버튼을 눌러 오더별 열처리 변화량을 나란히 비교하며 기록하세요.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddOrder}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              첫 오더 추가
            </button>
          </div>
        ) : (
          <>
            {/* Top Utility Bar: [입력 시트 | 오더별 분석] + 오더 점프 + 허용치(Δ) 설정 + 스크롤 */}
            <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 lg:rounded-tr-xl">
              {/* Left: View Switcher + Order Quick Jump */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                <div
                  role="tablist"
                  aria-label="열처리 보기 모드"
                  className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewTab === 'sheet'}
                    onClick={() => setViewTab('sheet')}
                    style={viewTab === 'sheet' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      viewTab === 'sheet'
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Table2 className="w-3 h-3" />
                    <span>입력 시트</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewTab === 'analysis'}
                    onClick={() => setViewTab('analysis')}
                    style={
                      viewTab === 'analysis' ? { backgroundColor: 'var(--agear-accent)' } : undefined
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      viewTab === 'analysis'
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <BarChart3 className="w-3 h-3" />
                    <span>오더별 분석</span>
                  </button>
                </div>

                {viewTab === 'sheet' && orderGroups.length > 1 && (
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      오더 {orderGroups.length}건
                    </span>
                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {orderGroups.map((g, idx) => {
                        const active = effectiveSelectedOrderKey === g.key;
                        return (
                          <button
                            key={g.key || `__JUMP_${idx}`}
                            type="button"
                            onClick={() => jumpToOrder(g.key)}
                            style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                            className={`px-2 py-0.5 text-[10.5px] font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {g.batchNo || `오더 ${idx + 1}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Delta Tolerance Thresholds (mm / μm) + Scroll Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 sm:ml-auto">
                <div
                  title="변화량(|Δ|)이 허용치 이상일 때 빨간색으로 강조 표시됩니다. μm를 비워두면 mm 기준값 × 1000으로 자동 환산 적용됩니다."
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    허용치 |Δ|
                  </span>
                  <div className="inline-flex items-center gap-0.5">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={tolMmDraft}
                      placeholder="0.2"
                      aria-label="mm 단위 변화량 허용치"
                      onChange={(e) => setTolMmDraft(e.target.value)}
                      onBlur={(e) => commitToleranceMm(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          (e.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className="w-12 h-5 px-1 text-right text-[10.5px] font-mono-num tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-red-500 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                    />
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      mm
                    </span>
                  </div>
                  <span className="text-slate-300 dark:text-slate-700">/</span>
                  <div className="inline-flex items-center gap-0.5">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={tolUmDraft}
                      placeholder={
                        typeof gear.heatDeltaToleranceMm === 'number' &&
                        gear.heatDeltaToleranceMm > 0
                          ? String(Math.round(gear.heatDeltaToleranceMm * 1000))
                          : 'μm'
                      }
                      aria-label="μm 단위 변화량 허용치"
                      onChange={(e) => setTolUmDraft(e.target.value)}
                      onBlur={(e) => commitToleranceUm(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          (e.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className="w-11 h-5 px-1 text-right text-[10.5px] font-mono-num tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-red-500 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                    />
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      μm
                    </span>
                  </div>
                  {toleranceStats.configured && toleranceStats.exceededCells > 0 && (
                    <span className="ml-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-[9.5px] font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                      초과 {toleranceStats.exceededCells}
                    </span>
                  )}
                </div>

                {viewTab === 'sheet' && (orderGroups.length > 1 || canScrollLeft || canScrollRight) && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => scrollOrdersBy(-1)}
                      disabled={!canScrollLeft}
                      aria-label="이전 오더로 스크롤"
                      title="왼쪽으로 스크롤"
                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-default cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollOrdersBy(1)}
                      disabled={!canScrollRight}
                      aria-label="다음 오더로 스크롤"
                      title="오른쪽으로 스크롤"
                      className="inline-flex items-center justify-center w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-default cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {viewTab === 'analysis' ? (
              <div ref={analysisPanelRef} className="flex-1 min-w-0">
                <HeatOrderAnalysisView
                  gear={gear}
                  orderGroups={orderGroups}
                  toleranceMm={gear.heatDeltaToleranceMm}
                  toleranceUm={gear.heatDeltaToleranceUm}
                  onJumpToOrder={(key) => {
                    setViewTab('sheet');
                    setSelectedOrderKey(key);
                    window.setTimeout(() => jumpToOrder(key), 40);
                  }}
                />
              </div>
            ) : (
            /* Multi-Order Side-by-Side Excel Board (2+ orders always visible on desktop) */
            <div
              ref={ordersScrollRef}
              onScroll={syncScrollButtons}
              data-excel-scope
              className="flex-1 flex flex-row overflow-x-auto snap-x snap-proximity divide-x divide-slate-200 dark:divide-slate-800"
            >
              {orderGroups.map((group, orderIdx) => {
                const isActiveOrder = effectiveSelectedOrderKey === group.key;
                const draftVal =
                  orderDrafts[group.key] !== undefined ? orderDrafts[group.key] : group.batchNo;
                const changeNoteDraftVal =
                  changeNoteDrafts[group.key] !== undefined
                    ? changeNoteDrafts[group.key]
                    : group.changeNote;
                const orderGridId = `heat-order-${orderIdx}`;
                const mobileOrderGridId = `heat-order-m-${orderIdx}`;
                const visualRowMap = new Map<string, number>();
                let visualRowCounter = 0;
                for (const pg of group.parentGroups) {
                  for (const it of pg.items) {
                    visualRowMap.set(it.entry.id, visualRowCounter++);
                  }
                }

                return (
                  <section
                    key={group.key || '__DEFAULT_ORDER__'}
                    ref={(el) => {
                      orderSectionRefs.current[group.key] = el;
                    }}
                    onClick={() => setSelectedOrderKey(group.key)}
                    className={`${
                      orderGroups.length === 1
                        ? 'w-full lg:w-1/2 lg:min-w-[500px]'
                        : orderGroups.length === 2
                        ? 'w-full md:w-1/2 md:min-w-[500px]'
                        : 'w-full md:w-1/2 md:min-w-[500px] min-[1800px]:w-1/3'
                    } shrink-0 snap-start flex flex-col transition-colors ${
                      isActiveOrder && orderGroups.length > 1
                        ? 'bg-slate-50/20 dark:bg-slate-800/10'
                        : ''
                    }`}
                  >
                    {/* Order Column Header: [ 오더번호 ] [ 변경사항 입력 ] [복사] [+항목] [🗑] */}
                    <div
                      className={`px-2 py-1.5 flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-1 border-b border-slate-200 dark:border-slate-800 ${
                        isActiveOrder
                          ? 'bg-slate-100/80 dark:bg-slate-950/90'
                          : 'bg-slate-50/70 dark:bg-slate-950/50'
                      }`}
                    >
                      <input
                        ref={(el) => {
                          orderInputRefs.current[group.key] = el;
                        }}
                        type="text"
                        value={draftVal}
                        maxLength={80}
                        placeholder="오더번호"
                        aria-label="오더번호"
                        onFocus={() => setSelectedOrderKey(group.key)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOrderDrafts((prev) => ({ ...prev, [group.key]: val }));
                        }}
                        onBlur={() => handleCommitOrderName(group.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            (e.currentTarget as HTMLInputElement).blur();
                          } else if (e.key === 'Escape') {
                            setOrderDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[group.key];
                              return copy;
                            });
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                        className={`flex-1 sm:flex-none min-w-[72px] sm:w-[72px] 2xl:w-[82px] shrink-0 h-7 px-1.5 text-[11px] font-mono font-bold bg-white dark:bg-slate-900 border rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none transition-colors ${
                          isActiveOrder
                            ? 'border-slate-400 dark:border-slate-600 focus:border-blue-500'
                            : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                        }`}
                      />

                      <div className="order-last sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 flex items-center gap-1">
                        <span className="hidden 2xl:inline text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          변경
                        </span>
                        <input
                          type="text"
                          value={changeNoteDraftVal}
                          maxLength={200}
                          placeholder="변경사항 입력"
                          aria-label="변경사항"
                          title={changeNoteDraftVal || '변경사항 입력'}
                          onFocus={() => setSelectedOrderKey(group.key)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setChangeNoteDrafts((prev) => ({ ...prev, [group.key]: val }));
                          }}
                          onBlur={() => handleCommitChangeNote(group)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              (e.currentTarget as HTMLInputElement).blur();
                            } else if (e.key === 'Escape') {
                              setChangeNoteDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[group.key];
                                return copy;
                              });
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="flex-1 min-w-0 h-7 px-1.5 text-[10.5px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none transition-colors"
                        />
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateOrder(group);
                          }}
                          title="이 오더 전체 복사 (측정 항목·그룹·수치·핀 위치 포함)"
                          className="inline-flex items-center gap-0.5 h-7 px-1.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          복사
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddItemToOrder(group);
                          }}
                          title="이 오더에 새 상위 그룹 측정 항목 추가"
                          className="inline-flex items-center gap-0.5 h-7 px-1.5 text-[10.5px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          항목
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteOrder(group);
                          }}
                          title="이 오더 삭제"
                          aria-label="이 오더 삭제"
                          className="inline-flex items-center justify-center w-6 h-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mobile Card Editor (< md) */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {group.parentGroups.map((pg) => {
                        const showGroupHeader = pg.items.length > 1 || Boolean(pg.groupName);
                        const gDraftKey = `${group.key}::${pg.groupKey}`;
                        const gNameDraft =
                          groupNameDrafts[gDraftKey] !== undefined
                            ? groupNameDrafts[gDraftKey]
                            : pg.groupName;

                        return (
                          <React.Fragment key={`${group.key}::m-pg-${pg.groupKey}`}>
                            {showGroupHeader && (
                              <div className="px-3 py-1.5 bg-slate-100/80 dark:bg-slate-800/55 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  <span
                                    style={{ backgroundColor: pinStyle.badgeBg, color: pinStyle.badgeText }}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold font-mono-num shrink-0"
                                  >
                                    그룹 {pg.groupKey}
                                  </span>
                                  <input
                                    type="text"
                                    value={gNameDraft}
                                    maxLength={60}
                                    placeholder="상위 그룹명 (선택)"
                                    onChange={(e) =>
                                      setGroupNameDrafts((prev) => ({
                                        ...prev,
                                        [gDraftKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => handleCommitGroupName(group, pg.groupKey)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        (e.currentTarget as HTMLInputElement).blur();
                                      }
                                    }}
                                    className="flex-1 min-w-0 px-1.5 py-0.5 text-xs font-semibold bg-transparent border border-transparent focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 rounded text-slate-800 dark:text-slate-100 outline-none"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAddSubItemToGroup(group, pg.groupKey);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-md shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  하위
                                </button>
                              </div>
                            )}

                            {pg.items.map(({ entry: h, pinCode, parentGroupKey, subIndex }) => {
                              const b = h.beforeHT === '' ? null : Number(h.beforeHT);
                              const a = h.afterHT === '' ? null : Number(h.afterHT);
                              const m = h.afterMachining === '' ? null : Number(h.afterMachining);
                              const dHT = b !== null && a !== null ? a - b : null;
                              const dMach = a !== null && m !== null ? m - a : null;
                              const dTot = b !== null && m !== null ? m - b : null;
                              const autoPin =
                                subIndex === 0 ? parentGroupKey : `${parentGroupKey}-${subIndex}`;
                              const pinDraft =
                                pinNoDrafts[h.id] !== undefined ? pinNoDrafts[h.id] : pinCode;
                              const dHTExceeded = isHeatDeltaExceeded(
                                dHT,
                                h.unit,
                                gear.heatDeltaToleranceMm,
                                gear.heatDeltaToleranceUm
                              );
                              const dMachExceeded = isHeatDeltaExceeded(
                                dMach,
                                h.unit,
                                gear.heatDeltaToleranceMm,
                                gear.heatDeltaToleranceUm
                              );
                              const dTotExceeded = isHeatDeltaExceeded(
                                dTot,
                                h.unit,
                                gear.heatDeltaToleranceMm,
                                gear.heatDeltaToleranceUm
                              );
                              const hasPin =
                                typeof h.pinX === 'number' &&
                                Number.isFinite(h.pinX) &&
                                typeof h.pinY === 'number' &&
                                Number.isFinite(h.pinY);
                              const isPlacing = placingEntryId === h.id;
                              const isSelected = activeEntryId === h.id;
                              const entryThumb = resolveEntryThumb(h);

                              return (
                                <div
                                  key={h.id}
                                  onClick={() => {
                                    setSelectedOrderKey(group.key);
                                    setActiveEntryId(h.id);
                                  }}
                                  className={`p-3 space-y-2 ${
                                    showGroupHeader
                                      ? 'border-l-2 border-l-slate-400/70 dark:border-l-slate-600'
                                      : ''
                                  } ${
                                    isPlacing
                                      ? 'bg-blue-50/80 dark:bg-blue-950/35'
                                      : isSelected
                                      ? 'bg-slate-50/80 dark:bg-slate-800/35'
                                      : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleTogglePinPlacement(h.id, group.key);
                                        }}
                                        title={
                                          isPlacing
                                            ? '배치 취소'
                                            : hasPin
                                            ? `도면 #${pinCode} 부착됨${
                                                hasPinLeaderCoords(h) ? ' (지시선)' : ''
                                              } · 클릭하여 위치 재지정`
                                            : `도면에 #${pinCode} 넘버링 핀 부착`
                                        }
                                        className="relative inline-flex items-center justify-center h-9 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                      >
                                        <PinBadgeVisual
                                          label={pinCode}
                                          styleSettings={
                                            isPlacing
                                              ? {
                                                  ...pinStyle,
                                                  badgeBg: '#2563EB',
                                                  badgeText: '#FFFFFF',
                                                  badgeBorder: '#FFFFFF',
                                                }
                                              : hasPin
                                              ? pinStyle
                                              : {
                                                  ...pinStyle,
                                                  badgeBg: subIndex > 0 ? '#EFF6FF' : '#F1F5F9',
                                                  badgeText: subIndex > 0 ? '#1D4ED8' : '#475569',
                                                  badgeBorder: subIndex > 0 ? '#93C5FD' : '#94A3B8',
                                                }
                                          }
                                          isAlert={hasPin && !isPlacing && Boolean(h.pinAlert)}
                                          isFocused={isSelected || isPlacing}
                                          sizeOverride={{ box: 22, font: 10, border: 1.5 }}
                                        />
                                        {hasPin && hasPinLeaderCoords(h) && (
                                          <span
                                            aria-hidden="true"
                                            title="지시선 연결됨"
                                            className="absolute right-0.5 bottom-1 w-2 h-2 rounded-full bg-blue-500 ring-1 ring-white dark:ring-slate-900"
                                          />
                                        )}
                                      </button>
                                      <input
                                        type="text"
                                        value={pinDraft}
                                        maxLength={12}
                                        aria-label="열처리 넘버링 직접 입력"
                                        title="넘버링 직접 수정 (Enter 확정)"
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) =>
                                          setPinNoDrafts((prev) => ({
                                            ...prev,
                                            [h.id]: e.target.value,
                                          }))
                                        }
                                        onBlur={() =>
                                          handleCommitPinNumber(h.id, pinDraft, autoPin)
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            (e.currentTarget as HTMLInputElement).blur();
                                          } else if (e.key === 'Escape') {
                                            setPinNoDrafts((prev) => {
                                              const copy = { ...prev };
                                              delete copy[h.id];
                                              return copy;
                                            });
                                            (e.currentTarget as HTMLInputElement).blur();
                                          }
                                        }}
                                        className="w-11 h-8 px-1 text-center text-xs font-mono font-bold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={(e) => handleOpenGroupMenu(e, h.id, group.key)}
                                        title="상위 그룹 변경 · 하위 항목 추가"
                                        aria-label="상위 그룹 및 핀 메뉴"
                                        className="inline-flex items-center justify-center h-8 w-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                      >
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <input
                                      type="text"
                                      value={h.label}
                                      maxLength={120}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        requireUnlock(() => updateEntry(h.id, { label: val }));
                                      }}
                                      className="flex-1 min-w-0 h-9 px-2 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-lg text-slate-900 dark:text-slate-100 outline-none"
                                    />

                                    <select
                                      value={h.unit}
                                      onChange={(e) => {
                                        const unit = e.target.value as 'mm' | 'μm';
                                        requireUnlock(() => updateEntry(h.id, { unit }));
                                      }}
                                      className="h-9 px-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 shrink-0"
                                    >
                                      <option value="mm">mm</option>
                                      <option value="μm">μm</option>
                                    </select>

                                    {entryThumb ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onPreviewEntryImage?.({
                                            gearId: gear.id,
                                            gearName: gear.gearName,
                                            entryId: h.id,
                                            label: h.label,
                                            imageUrl: entryThumb,
                                          });
                                        }}
                                        className="w-9 h-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950 cursor-pointer"
                                      >
                                        <img
                                          src={entryThumb}
                                          alt={h.label}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-contain"
                                        />
                                      </button>
                                    ) : (
                                      onOpenHeatEntryImageModal && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            requireUnlock(() => {
                                              onOpenHeatEntryImageModal(
                                                gear.id,
                                                h.id,
                                                `${gear.gearName} · ${h.label}`
                                              );
                                            }, '측정 항목 참고 이미지를 추가하려면 비밀번호를 입력하세요.');
                                          }}
                                          aria-label="항목 이미지 추가"
                                          className="inline-flex items-center justify-center w-9 h-9 shrink-0 text-slate-400 hover:text-blue-600 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                                        >
                                          <ImagePlus className="w-3.5 h-3.5" />
                                        </button>
                                      )
                                    )}

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteEntry(group, h.id);
                                      }}
                                      aria-label="항목 삭제"
                                      className="inline-flex items-center justify-center w-9 h-9 shrink-0 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                              <div className="bg-white dark:bg-slate-900">
                                <div className="px-1.5 py-0.5 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-700">
                                  요구도
                                </div>
                                <input
                                  type="text"
                                  value={h.requiredSpec ?? ''}
                                  maxLength={60}
                                  {...excelCellAttrs({
                                    grid: mobileOrderGridId,
                                    row: visualRowMap.get(h.id) ?? 0,
                                    col: 0,
                                  })}
                                  onKeyDown={(e) => handleExcelGridKeyDown(e)}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    requireUnlock(() => updateEntry(h.id, { requiredSpec: val }));
                                  }}
                                  placeholder="예: 55.30"
                                  className="w-full h-9 px-2 text-center text-xs font-mono-num tabular-nums bg-transparent border-0 rounded-none focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 outline-none"
                                />
                              </div>
                              <div className="bg-white dark:bg-slate-900">
                                <div className="px-1.5 py-0.5 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-700">
                                  열처리 전
                                </div>
                                <CalcNumberInput
                                  value={h.beforeHT}
                                  allowEmpty
                                  step={0.001}
                                  excelCell={{
                                    grid: mobileOrderGridId,
                                    row: visualRowMap.get(h.id) ?? 0,
                                    col: 1,
                                  }}
                                  onCommit={(v) =>
                                    requireUnlock(() => updateEntry(h.id, { beforeHT: v }))
                                  }
                                  placeholder="0.000"
                                  className="w-full h-9 px-2 text-right text-xs font-mono-num tabular-nums bg-transparent border-0 rounded-none focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </div>
                              <div className="bg-white dark:bg-slate-900">
                                <div className="px-1.5 py-0.5 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-700">
                                  열처리 후
                                </div>
                                <CalcNumberInput
                                  value={h.afterHT}
                                  allowEmpty
                                  step={0.001}
                                  excelCell={{
                                    grid: mobileOrderGridId,
                                    row: visualRowMap.get(h.id) ?? 0,
                                    col: 2,
                                  }}
                                  onCommit={(v) =>
                                    requireUnlock(() => updateEntry(h.id, { afterHT: v }))
                                  }
                                  placeholder="0.000"
                                  className="w-full h-9 px-2 text-right text-xs font-mono-num tabular-nums bg-transparent border-0 rounded-none focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </div>
                              <div className="bg-white dark:bg-slate-900">
                                <div className="px-1.5 py-0.5 text-center text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-700">
                                  가공 후
                                </div>
                                <CalcNumberInput
                                  value={h.afterMachining}
                                  allowEmpty
                                  step={0.001}
                                  excelCell={{
                                    grid: mobileOrderGridId,
                                    row: visualRowMap.get(h.id) ?? 0,
                                    col: 3,
                                  }}
                                  onCommit={(v) =>
                                    requireUnlock(() => updateEntry(h.id, { afterMachining: v }))
                                  }
                                  placeholder="0.000"
                                  className="w-full h-9 px-2 text-right text-xs font-mono-num tabular-nums bg-transparent border-0 rounded-none focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                              <div
                                className={`flex items-center justify-between px-2 py-1 rounded ${
                                  dHTExceeded
                                    ? 'bg-red-50 dark:bg-red-950/50 ring-1 ring-red-200 dark:ring-red-900'
                                    : 'bg-slate-50 dark:bg-slate-950'
                                }`}
                              >
                                <span className={dHTExceeded ? 'text-red-500 font-semibold' : 'text-slate-400'}>
                                  ΔHT
                                </span>
                                <span className="font-semibold">
                                  <HeatDeltaCell
                                    value={dHT}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </span>
                              </div>
                              <div
                                className={`flex items-center justify-between px-2 py-1 rounded ${
                                  dMachExceeded
                                    ? 'bg-red-50 dark:bg-red-950/50 ring-1 ring-red-200 dark:ring-red-900'
                                    : 'bg-slate-50 dark:bg-slate-950'
                                }`}
                              >
                                <span className={dMachExceeded ? 'text-red-500 font-semibold' : 'text-slate-400'}>
                                  Δ가공
                                </span>
                                <span className="font-semibold">
                                  <HeatDeltaCell
                                    value={dMach}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </span>
                              </div>
                              <div
                                className={`flex items-center justify-between px-2 py-1 rounded ${
                                  dTotExceeded
                                    ? 'bg-red-50 dark:bg-red-950/50 ring-1 ring-red-200 dark:ring-red-900'
                                    : 'bg-slate-50 dark:bg-slate-950'
                                }`}
                              >
                                <span className={dTotExceeded ? 'text-red-500 font-semibold' : 'text-slate-400'}>
                                  Δ총합
                                </span>
                                <span className="font-bold">
                                  <HeatDeltaCell
                                    value={dTot}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </span>
                              </div>
                            </div>
                                </div>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Desktop Gapless Excel Spreadsheet Table (fits 2+ orders side-by-side cleanly) */}
                    <div className="hidden md:block flex-1">
                      <table className="w-full table-fixed border-collapse text-[11px]">
                        <colgroup>
                          <col className="w-[12px]" />
                          <col className="w-[58px]" />
                          <col />
                          <col className="w-[28px]" />
                          <col className="w-[56px]" />
                          <col className="w-[50px]" />
                          <col className="w-[50px]" />
                          <col className="w-[50px]" />
                          <col className="w-[42px]" />
                          <col className="w-[42px]" />
                          <col className="w-[44px]" />
                          <col className="w-[20px]" />
                        </colgroup>
                        <thead>
                          <tr className="agear-sheet-thead text-[10px] font-semibold divide-x divide-white/15">
                            <th className="py-1.5 px-0" />
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">No.</th>
                            <th className="py-1.5 px-1 text-center whitespace-nowrap">측정 항목</th>
                            <th className="py-1.5 px-0 text-center whitespace-nowrap">단위</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">요구도</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">열처리전</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">열처리후</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">가공후</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">ΔHT</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">Δ가공</th>
                            <th className="py-1.5 px-0.5 text-center whitespace-nowrap">Δ총합</th>
                            <th className="py-1.5 px-0" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
                          {group.parentGroups.map((pg) => {
                            const showGroupHeader = pg.items.length > 1 || Boolean(pg.groupName);
                            const gDraftKey = `${group.key}::${pg.groupKey}`;
                            const gNameDraft =
                              groupNameDrafts[gDraftKey] !== undefined
                                ? groupNameDrafts[gDraftKey]
                                : pg.groupName;

                            return (
                              <React.Fragment key={`${group.key}::pg-${pg.groupKey}`}>
                                {showGroupHeader && (
                                  <tr className="bg-slate-100/80 dark:bg-slate-800/55 border-t border-slate-200 dark:border-slate-700">
                                    <td colSpan={12} className="py-1 px-1.5">
                                      <div className="flex items-center justify-between gap-1 min-w-0">
                                        <div className="flex items-center gap-1 min-w-0 flex-1">
                                          <span
                                            style={{ backgroundColor: pinStyle.badgeBg, color: pinStyle.badgeText }}
                                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold font-mono-num shrink-0"
                                          >
                                            그룹 {pg.groupKey}
                                          </span>
                                          <input
                                            type="text"
                                            value={gNameDraft}
                                            maxLength={60}
                                            placeholder="상위 그룹명 (선택)"
                                            onClick={(e) => e.stopPropagation()}
                                            onFocus={() => setSelectedOrderKey(group.key)}
                                            onChange={(e) =>
                                              setGroupNameDrafts((prev) => ({
                                                ...prev,
                                                [gDraftKey]: e.target.value,
                                              }))
                                            }
                                            onBlur={() => handleCommitGroupName(group, pg.groupKey)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                (e.currentTarget as HTMLInputElement).blur();
                                              } else if (e.key === 'Escape') {
                                                setGroupNameDrafts((prev) => {
                                                  const copy = { ...prev };
                                                  delete copy[gDraftKey];
                                                  return copy;
                                                });
                                                (e.currentTarget as HTMLInputElement).blur();
                                              }
                                            }}
                                            className="flex-1 min-w-0 px-1 py-0.5 text-[10px] font-semibold bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                                          />
                                          <span className="text-[9px] font-mono-num text-slate-400 shrink-0">
                                            {pg.items.length}건
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleAddSubItemToGroup(group, pg.groupKey);
                                          }}
                                          title={`그룹 ${pg.groupKey}에 하위 항목(${pg.groupKey}-${pg.items.length}) 추가`}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-semibold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded whitespace-nowrap shrink-0 cursor-pointer"
                                        >
                                          <Plus className="w-2.5 h-2.5" />
                                          하위
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                )}

                                {pg.items.map(({ entry: h, pinCode, parentGroupKey, subIndex }) => {
                                  const b = h.beforeHT === '' ? null : Number(h.beforeHT);
                                  const a = h.afterHT === '' ? null : Number(h.afterHT);
                                  const m = h.afterMachining === '' ? null : Number(h.afterMachining);
                                  const dHT = b !== null && a !== null ? a - b : null;
                                  const dMach = a !== null && m !== null ? m - a : null;
                                  const dTot = b !== null && m !== null ? m - b : null;
                                  const hasPin =
                                    typeof h.pinX === 'number' &&
                                    Number.isFinite(h.pinX) &&
                                    typeof h.pinY === 'number' &&
                                    Number.isFinite(h.pinY);
                                  const isPlacing = placingEntryId === h.id;
                                  const isSelected =
                                    activeEntryId === h.id ||
                                    hoveredEntryId === h.id ||
                                    groupMenuState?.entryId === h.id;
                                  const entryThumb = resolveEntryThumb(h);

                                    const visualRowIdx = visualRowMap.get(h.id) ?? 0;

                                    return (
                                      <tr
                                        key={h.id}
                                        ref={(el) => {
                                          rowRefs.current[h.id] = el;
                                        }}
                                        draggable
                                        onMouseEnter={() => setHoveredEntryId(h.id)}
                                        onMouseLeave={() => setHoveredEntryId(null)}
                                        onFocus={() => {
                                          setSelectedOrderKey(group.key);
                                          setActiveEntryId(h.id);
                                        }}
                                        onClick={() => {
                                          setSelectedOrderKey(group.key);
                                          setActiveEntryId(h.id);
                                        }}
                                        onDragStart={() =>
                                          setDragRowInfo({ entryId: h.id, orderKey: group.key })
                                        }
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={() => {
                                          if (
                                            !dragRowInfo ||
                                            dragRowInfo.entryId === h.id ||
                                            dragRowInfo.orderKey !== group.key
                                          ) {
                                            setDragRowInfo(null);
                                            return;
                                          }
                                          const draggedId = dragRowInfo.entryId;
                                          setDragRowInfo(null);
                                          requireUnlock(() => {
                                            const updated = replaceOrderEntriesInAll(
                                              gear.heatEntries,
                                              group.key,
                                              (orderEntries) => {
                                                const normalized = renumberOrderEntries(orderEntries);
                                                const fromIdx = normalized.findIndex(
                                                  (row) => row.id === draggedId
                                                );
                                                const toIdx = normalized.findIndex(
                                                  (row) => row.id === h.id
                                                );
                                                if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) {
                                                  return normalized;
                                                }
                                                const copy = [...normalized];
                                                const [moved] = copy.splice(fromIdx, 1);
                                                copy.splice(toIdx, 0, moved);
                                                return renumberOrderEntries(copy);
                                              }
                                            );
                                            onUpdateGear(gear.id, { heatEntries: updated });
                                          }, '열처리 항목 순서를 변경하려면 비밀번호를 입력하세요.');
                                        }}
                                        className={`divide-x divide-slate-200 dark:divide-slate-800 transition-colors ${
                                          isPlacing
                                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                                            : isSelected
                                            ? 'bg-blue-50/30 dark:bg-slate-800/40'
                                            : 'bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/25'
                                        }`}
                                      >
                                        {/* Drag Handle */}
                                        <td
                                          className={`p-0 h-[28px] text-center text-slate-300 dark:text-slate-600 cursor-grab align-middle ${
                                            showGroupHeader
                                              ? 'border-l-2 border-l-slate-400/70 dark:border-l-slate-600'
                                              : ''
                                          }`}
                                        >
                                          <GripVertical className="w-2.5 h-2.5 mx-auto" />
                                        </td>

                                        {/* Inspection Form Numbering: Pin Toggle + Direct Inline Numbering Edit + Group Menu */}
                                        <td className="p-0 h-[28px] text-center align-middle">
                                          {(() => {
                                            const autoPin =
                                              subIndex === 0
                                                ? parentGroupKey
                                                : `${parentGroupKey}-${subIndex}`;
                                            const pinDraft =
                                              pinNoDrafts[h.id] !== undefined
                                                ? pinNoDrafts[h.id]
                                                : pinCode;
                                            return (
                                              <div className="flex items-center justify-between h-full px-0.5 gap-0.5">
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleTogglePinPlacement(h.id, group.key);
                                                  }}
                                                  title={
                                                    isPlacing
                                                      ? '배치 취소'
                                                      : hasPin
                                                      ? `도면 #${pinCode} 부착됨${
                                                          hasPinLeaderCoords(h) ? ' (지시선)' : ''
                                                        } · 클릭하여 위치 재지정`
                                                      : `도면에 #${pinCode} 넘버링 핀 부착`
                                                  }
                                                  className={`relative inline-flex items-center justify-center w-4 h-5 rounded shrink-0 transition-colors cursor-pointer ${
                                                    isPlacing
                                                      ? 'bg-blue-600 text-white'
                                                      : hasPin
                                                      ? h.pinAlert
                                                        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                                        : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                      : 'text-slate-300 dark:text-slate-600 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                  }`}
                                                >
                                                  <MapPin className="w-3 h-3" />
                                                  {hasPin && hasPinLeaderCoords(h) && (
                                                    <span
                                                      aria-hidden="true"
                                                      className="absolute right-0 bottom-0 w-1.5 h-1.5 rounded-full bg-blue-500 ring-1 ring-white dark:ring-slate-900"
                                                    />
                                                  )}
                                                </button>
                                                <input
                                                  type="text"
                                                  value={pinDraft}
                                                  maxLength={12}
                                                  aria-label="열처리 넘버링 직접 수정"
                                                  title={`#${pinCode} 넘버링 직접 입력 (Enter 확정 · 비우면 자동 번호 복원)`}
                                                  onClick={(e) => e.stopPropagation()}
                                                  onFocus={(e) => {
                                                    setSelectedOrderKey(group.key);
                                                    setActiveEntryId(h.id);
                                                    e.currentTarget.select();
                                                  }}
                                                  onChange={(e) =>
                                                    setPinNoDrafts((prev) => ({
                                                      ...prev,
                                                      [h.id]: e.target.value,
                                                    }))
                                                  }
                                                  onBlur={() =>
                                                    handleCommitPinNumber(h.id, pinDraft, autoPin)
                                                  }
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      e.preventDefault();
                                                      (e.currentTarget as HTMLInputElement).blur();
                                                    } else if (e.key === 'Escape') {
                                                      setPinNoDrafts((prev) => {
                                                        const copy = { ...prev };
                                                        delete copy[h.id];
                                                        return copy;
                                                      });
                                                      (e.currentTarget as HTMLInputElement).blur();
                                                    }
                                                  }}
                                                  className={`w-full min-w-0 h-[21px] px-0.5 text-center text-[10px] font-mono-num font-bold rounded border transition-colors outline-none ${
                                                    hasPin
                                                      ? h.pinAlert
                                                        ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900'
                                                        : 'bg-slate-100/90 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900'
                                                      : 'bg-transparent border-transparent hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 focus:border-blue-500 focus:bg-blue-50/70 dark:focus:bg-sky-950/40'
                                                  }`}
                                                />
                                                <button
                                                  type="button"
                                                  onClick={(e) =>
                                                    handleOpenGroupMenu(e, h.id, group.key)
                                                  }
                                                  title={`#${pinCode} 그룹 ${parentGroupKey} 설정 · 하위 항목 추가`}
                                                  aria-label="상위 그룹 및 핀 메뉴"
                                                  style={
                                                    groupMenuState?.entryId === h.id
                                                      ? { backgroundColor: 'var(--agear-accent)' }
                                                      : undefined
                                                  }
                                                  className={`inline-flex items-center justify-center h-5 w-3 shrink-0 rounded transition-colors cursor-pointer ${
                                                    groupMenuState?.entryId === h.id
                                                      ? 'text-white'
                                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                  }`}
                                                >
                                                  <ChevronDown className="w-2.5 h-2.5" />
                                                </button>
                                              </div>
                                            );
                                          })()}
                                        </td>

                                {/* Measurement Item Label + optional thumbnail (gapless Excel cell) */}
                                <td className="p-0 align-middle">
                                  <div className="flex items-center h-[28px] min-w-0">
                                    {entryThumb ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onPreviewEntryImage?.({
                                            gearId: gear.id,
                                            gearName: gear.gearName,
                                            entryId: h.id,
                                            label: h.label,
                                            imageUrl: entryThumb,
                                          });
                                        }}
                                        title="항목 참고 이미지 확대"
                                        className="w-5 h-full shrink-0 border-r border-slate-100 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 flex items-center justify-center cursor-pointer"
                                      >
                                        <img
                                          src={entryThumb}
                                          alt={h.label}
                                          referrerPolicy="no-referrer"
                                          className="w-4 h-4 object-contain"
                                        />
                                      </button>
                                    ) : (
                                      onOpenHeatEntryImageModal && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            requireUnlock(() => {
                                              onOpenHeatEntryImageModal(
                                                gear.id,
                                                h.id,
                                                `${gear.gearName} · ${h.label}`
                                              );
                                            }, '측정 항목 참고 이미지를 추가하려면 비밀번호를 입력하세요.');
                                          }}
                                          title="항목별 참고 이미지 추가"
                                          className="w-4 h-full shrink-0 flex items-center justify-center text-slate-300 dark:text-slate-600 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                        >
                                          <ImagePlus className="w-2.5 h-2.5" />
                                        </button>
                                      )
                                    )}
                                    <input
                                      type="text"
                                      value={h.label}
                                      maxLength={120}
                                      title={h.label}
                                      {...excelCellAttrs({
                                        grid: orderGridId,
                                        row: visualRowIdx,
                                        col: 0,
                                      })}
                                      onKeyDown={(e) => {
                                        handleExcelGridKeyDown(e);
                                      }}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        requireUnlock(() => updateEntry(h.id, { label: val }));
                                      }}
                                      className="w-full h-full min-w-0 px-1 text-[10.5px] font-medium bg-transparent border-0 rounded-none text-slate-900 dark:text-slate-100 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none"
                                    />
                                  </div>
                                </td>

                                {/* Unit (gapless flush cell) */}
                                <td className="p-0 align-middle text-center">
                                  <select
                                    value={h.unit}
                                    title="단위 변경 (mm / μm)"
                                    onChange={(e) => {
                                      const unit = e.target.value as 'mm' | 'μm';
                                      requireUnlock(() => updateEntry(h.id, { unit }));
                                    }}
                                    className="appearance-none w-full h-[28px] px-0 text-center text-[10px] font-medium bg-slate-50/50 dark:bg-slate-950/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 border-0 rounded-none text-slate-700 dark:text-slate-200 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none cursor-pointer"
                                  >
                                    <option value="mm">mm</option>
                                    <option value="μm">μm</option>
                                  </select>
                                </td>

                                {/* Required Spec (요구도 — placed right before 열처리전) */}
                                <td className="p-0 align-middle bg-amber-50/25 dark:bg-amber-950/15">
                                  <input
                                    type="text"
                                    value={h.requiredSpec ?? ''}
                                    maxLength={60}
                                    title={h.requiredSpec || '요구도 입력 (예: 55.30±0.02)'}
                                    placeholder="-"
                                    {...excelCellAttrs({
                                      grid: orderGridId,
                                      row: visualRowIdx,
                                      col: 1,
                                    })}
                                    onKeyDown={(e) => {
                                      handleExcelGridKeyDown(e);
                                    }}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      requireUnlock(() => updateEntry(h.id, { requiredSpec: val }));
                                    }}
                                    className="w-full h-[28px] px-1 text-center text-[10.5px] font-mono-num tabular-nums bg-transparent border-0 rounded-none text-slate-800 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none"
                                  />
                                </td>

                                {/* Before HT (gapless Excel cell) */}
                                <td className="p-0 align-middle">
                                  <CalcNumberInput
                                    value={h.beforeHT}
                                    allowEmpty
                                    step={0.001}
                                    excelCell={{
                                      grid: orderGridId,
                                      row: visualRowIdx,
                                      col: 2,
                                    }}
                                    onCommit={(v) =>
                                      requireUnlock(() => updateEntry(h.id, { beforeHT: v }))
                                    }
                                    placeholder="0.000"
                                    className="w-full h-[28px] px-1 text-right text-[10.5px] font-mono-num tabular-nums bg-transparent border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none"
                                  />
                                </td>

                                {/* After HT (gapless Excel cell) */}
                                <td className="p-0 align-middle">
                                  <CalcNumberInput
                                    value={h.afterHT}
                                    allowEmpty
                                    step={0.001}
                                    excelCell={{
                                      grid: orderGridId,
                                      row: visualRowIdx,
                                      col: 3,
                                    }}
                                    onCommit={(v) =>
                                      requireUnlock(() => updateEntry(h.id, { afterHT: v }))
                                    }
                                    placeholder="0.000"
                                    className="w-full h-[28px] px-1 text-right text-[10.5px] font-mono-num tabular-nums bg-transparent border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none"
                                  />
                                </td>

                                {/* After Machining (gapless Excel cell) */}
                                <td className="p-0 align-middle">
                                  <CalcNumberInput
                                    value={h.afterMachining}
                                    allowEmpty
                                    step={0.001}
                                    excelCell={{
                                      grid: orderGridId,
                                      row: visualRowIdx,
                                      col: 4,
                                    }}
                                    onCommit={(v) =>
                                      requireUnlock(() => updateEntry(h.id, { afterMachining: v }))
                                    }
                                    placeholder="0.000"
                                    className="w-full h-[28px] px-1 text-right text-[10.5px] font-mono-num tabular-nums bg-transparent border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:bg-blue-50/70 dark:focus:bg-sky-950/40 focus:ring-1 focus:ring-inset focus:ring-blue-500 outline-none"
                                  />
                                </td>

                                {/* Deltas (read-only formula cells with tolerance alert highlight) */}
                                <td
                                  className={`p-0 px-1 h-[28px] align-middle text-right text-[10px] font-semibold whitespace-nowrap ${
                                    isHeatDeltaExceeded(
                                      dHT,
                                      h.unit,
                                      gear.heatDeltaToleranceMm,
                                      gear.heatDeltaToleranceUm
                                    )
                                      ? 'bg-red-50/95 dark:bg-red-950/45 ring-1 ring-inset ring-red-200/80 dark:ring-red-900/60'
                                      : 'bg-slate-50/45 dark:bg-slate-950/35'
                                  }`}
                                >
                                  <HeatDeltaCell
                                    value={dHT}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </td>
                                <td
                                  className={`p-0 px-1 h-[28px] align-middle text-right text-[10px] font-semibold whitespace-nowrap ${
                                    isHeatDeltaExceeded(
                                      dMach,
                                      h.unit,
                                      gear.heatDeltaToleranceMm,
                                      gear.heatDeltaToleranceUm
                                    )
                                      ? 'bg-red-50/95 dark:bg-red-950/45 ring-1 ring-inset ring-red-200/80 dark:ring-red-900/60'
                                      : 'bg-slate-50/45 dark:bg-slate-950/35'
                                  }`}
                                >
                                  <HeatDeltaCell
                                    value={dMach}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </td>
                                <td
                                  className={`p-0 px-1 h-[28px] align-middle text-right text-[10px] font-bold whitespace-nowrap ${
                                    isHeatDeltaExceeded(
                                      dTot,
                                      h.unit,
                                      gear.heatDeltaToleranceMm,
                                      gear.heatDeltaToleranceUm
                                    )
                                      ? 'bg-red-50/95 dark:bg-red-950/45 ring-1 ring-inset ring-red-200/80 dark:ring-red-900/60'
                                      : 'bg-slate-50/80 dark:bg-slate-950/55'
                                  }`}
                                >
                                  <HeatDeltaCell
                                    value={dTot}
                                    unit={h.unit}
                                    toleranceMm={gear.heatDeltaToleranceMm}
                                    toleranceUm={gear.heatDeltaToleranceUm}
                                  />
                                </td>

                                      {/* Delete Row */}
                                      <td className="p-0 h-[28px] text-center align-middle">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteEntry(group, h.id);
                                          }}
                                          title="항목 삭제"
                                          className="w-full h-full inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50/60 dark:hover:bg-rose-950/30 cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}

              {/* Quick Add 2nd Order Column Slot when only 1 order exists on desktop */}
              {orderGroups.length === 1 && (
                <div className="hidden lg:flex lg:flex-1 min-w-[240px] shrink-0 items-center justify-center p-5 bg-slate-50/30 dark:bg-slate-950/20">
                  <button
                    type="button"
                    onClick={handleAddOrder}
                    className="w-full h-full min-h-[240px] flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-blue-50/25 dark:hover:bg-blue-950/15 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                    <span className="text-xs font-semibold">오더 추가 (2개 이상 나란히 비교)</span>
                    <span className="text-[11px] opacity-75">
                      기존 측정 항목과 도면 핀 위치 자동 복사
                    </span>
                  </button>
                </div>
              )}
            </div>
            )}
          </>
        )}
      </div>

      {/* Fullscreen Interactive Lightbox for Part Drawing with Callout Pins & Leader Lines */}
      {partImageLightboxOpen && partImageUrl && (() => {
        const selectedLightboxItem =
          activeOrderItems.find((it) => it.entry.id === (placingEntryId || activeEntryId)) ||
          pinnedEntries[0] ||
          null;
        const selectedHasPin =
          selectedLightboxItem &&
          typeof selectedLightboxItem.entry.pinX === 'number' &&
          Number.isFinite(selectedLightboxItem.entry.pinX) &&
          typeof selectedLightboxItem.entry.pinY === 'number' &&
          Number.isFinite(selectedLightboxItem.entry.pinY);
        const selectedHasLeader = selectedLightboxItem
          ? hasPinLeaderCoords(selectedLightboxItem.entry)
          : false;
        const selectedAutoPin = selectedLightboxItem
          ? selectedLightboxItem.subIndex === 0
            ? selectedLightboxItem.parentGroupKey
            : `${selectedLightboxItem.parentGroupKey}-${selectedLightboxItem.subIndex}`
          : '';
        const selectedPinDraft = selectedLightboxItem
          ? pinNoDrafts[selectedLightboxItem.entry.id] !== undefined
            ? pinNoDrafts[selectedLightboxItem.entry.id]
            : selectedLightboxItem.pinCode
          : '';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4"
            onClick={() => {
              setPartImageLightboxOpen(false);
              setPlacingEntryId(null);
              setPlacingDragPreview(null);
            }}
          >
            <div
              className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Lightbox Header */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {gear.partNumber ? `[${gear.partNumber}] ` : ''}
                    {gear.gearName} · 측정 위치 도면 (핀 · 지시선 편집)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeOrderGroup ? `${activeOrderGroup.batchNo || '기본 오더'} · ` : ''}
                    부착된 측정 항목 {pinnedEntries.length}/{activeOrderItems.length}개 · 배지와 지시점을 드래그하여 자유롭게 조정하세요.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPinPlacementMode('point')}
                      style={pinPlacementMode === 'point' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        pinPlacementMode === 'point'
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <MapPin className="w-3 h-3" />
                      <span>위치 핀</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinPlacementMode('leader')}
                      style={pinPlacementMode === 'leader' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        pinPlacementMode === 'leader'
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Spline className="w-3 h-3" />
                      <span>지시선 핀</span>
                    </button>
                  </div>
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showPinLabels}
                      onChange={(e) => setShowPinLabels(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600"
                    />
                    <span>항목명</span>
                  </label>
                  {onOpenPinStyleSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setPartImageLightboxOpen(false);
                        onOpenPinStyleSettings();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5 text-slate-500" />
                      <span>스타일 설정</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPartImageLightboxOpen(false);
                      setPlacingEntryId(null);
                      setPlacingDragPreview(null);
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Body: Left Large Interactive Canvas + Right Pin List & Inspector */}
              <div className="flex-1 overflow-y-auto p-4 bg-slate-50 dark:bg-slate-950 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-8 space-y-2">
                  {placingTarget && (
                    <div className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-200">
                      <span className="font-medium">
                        <strong>#{placingTarget.pinCode} {placingTarget.entry.label}</strong> 배치 중 —{' '}
                        {pinPlacementMode === 'leader'
                          ? '지시점을 클릭하거나 지시점에서 배지 위치로 드래그하세요.'
                          : '위치를 클릭하거나 드래그하여 지시선을 생성하세요.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlacingEntryId(null);
                          setPlacingDragPreview(null);
                        }}
                        className="px-2 py-0.5 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded cursor-pointer shrink-0"
                      >
                        취소
                      </button>
                    </div>
                  )}

                  <div
                    ref={lightboxCanvasRef}
                    onPointerDown={(e) => handleCanvasPointerDown(e, lightboxCanvasRef.current)}
                    className={`relative w-full aspect-square max-h-[66vh] mx-auto bg-white dark:bg-slate-900 rounded-lg border overflow-hidden select-none touch-none ${
                      placingEntryId
                        ? 'border-blue-500 ring-2 ring-blue-500/20 cursor-crosshair'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <img
                      src={partImageUrl}
                      alt={`${gear.gearName} 도면 확대`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none"
                    />

                    {/* Leader Lines SVG Layer */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none z-10"
                    >
                      {pinnedEntries.map(({ entry }) => {
                        if (!hasPinLeaderCoords(entry)) return null;
                        const isDraggingBadge =
                          draggingPin?.entryId === entry.id && draggingPin.handle === 'badge';
                        const isDraggingTarget =
                          draggingPin?.entryId === entry.id && draggingPin.handle === 'target';
                        const bx = isDraggingBadge ? draggingPin.x : (entry.pinX as number);
                        const by = isDraggingBadge ? draggingPin.y : (entry.pinY as number);
                        const tx = isDraggingTarget ? draggingPin.x : (entry.pinTargetX as number);
                        const ty = isDraggingTarget ? draggingPin.y : (entry.pinTargetY as number);
                        const isFocused = activeEntryId === entry.id;
                        return (
                          <PinLeaderSvgLine
                            key={`lb-ldr-${entry.id}`}
                            x1={bx}
                            y1={by}
                            x2={tx}
                            y2={ty}
                            styleSettings={pinStyle}
                            context="lightbox"
                            isAlert={Boolean(entry.pinAlert)}
                            isFocused={isFocused}
                          />
                        );
                      })}
                      {placingDragPreview && placingDragPreview.isDraggingLeader && (
                        <PinLeaderSvgLine
                          x1={placingDragPreview.badgeX}
                          y1={placingDragPreview.badgeY}
                          x2={placingDragPreview.targetX}
                          y2={placingDragPreview.targetY}
                          styleSettings={pinStyle}
                          context="lightbox"
                          isFocused
                        />
                      )}
                    </svg>

                    {/* Draggable Leader Target Dots */}
                    {pinnedEntries.map(({ entry, pinCode }) => {
                      if (!hasPinLeaderCoords(entry)) return null;
                      const isDraggingTarget =
                        draggingPin?.entryId === entry.id && draggingPin.handle === 'target';
                      const tx = isDraggingTarget ? draggingPin.x : (entry.pinTargetX as number);
                      const ty = isDraggingTarget ? draggingPin.y : (entry.pinTargetY as number);
                      return (
                        <button
                          key={`lb-tgt-${entry.id}`}
                          type="button"
                          onPointerDown={(e) =>
                            handlePinPointerDown(e, entry, 'target', lightboxCanvasRef.current)
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!placingEntryId) setActiveEntryId(entry.id);
                          }}
                          style={{ left: `${tx}%`, top: `${ty}%` }}
                          title={`#${pinCode} 지시점 (드래그하여 이동)`}
                          className="absolute -translate-x-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full cursor-move hover:ring-2 hover:ring-blue-400/80 touch-none bg-transparent"
                        />
                      );
                    })}

                    {/* Live Drag Badge Preview */}
                    {placingDragPreview && placingDragPreview.isDraggingLeader && placingTarget && (
                      <div
                        style={{
                          left: `${placingDragPreview.badgeX}%`,
                          top: `${placingDragPreview.badgeY}%`,
                        }}
                        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-40 opacity-90"
                      >
                        <PinBadgeVisual
                          label={placingTarget.pinCode}
                          styleSettings={pinStyle}
                          context="lightbox"
                          isFocused
                        />
                      </div>
                    )}

                    {/* Draggable Pin Badges */}
                    {pinnedEntries.map(({ entry, pinCode }) => {
                      const isDraggingBadge =
                        draggingPin?.entryId === entry.id && draggingPin.handle === 'badge';
                      const posX = isDraggingBadge ? draggingPin.x : (entry.pinX as number);
                      const posY = isDraggingBadge ? draggingPin.y : (entry.pinY as number);
                      const isFocused = activeEntryId === entry.id;
                      const b = entry.beforeHT === '' ? null : Number(entry.beforeHT);
                      const a = entry.afterHT === '' ? null : Number(entry.afterHT);
                      const dHT = b !== null && a !== null ? a - b : null;
                      const flipLeft = posX > 65;

                      return (
                        <div
                          key={entry.id}
                          style={{ left: `${posX}%`, top: `${posY}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                            isFocused ? 'z-30' : 'z-20'
                          }`}
                        >
                          <button
                            type="button"
                            onPointerDown={(e) =>
                              handlePinPointerDown(e, entry, 'badge', lightboxCanvasRef.current)
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!placingEntryId) setActiveEntryId(entry.id);
                            }}
                            title={`#${pinCode} ${entry.label} (드래그 이동)`}
                            className={`touch-none flex items-center justify-center transition-transform cursor-grab active:cursor-grabbing ${
                              isFocused ? 'scale-110' : 'hover:scale-105'
                            }`}
                          >
                            <PinBadgeVisual
                              label={pinCode}
                              styleSettings={pinStyle}
                              context="lightbox"
                              isAlert={Boolean(entry.pinAlert)}
                              isFocused={isFocused}
                            />
                          </button>
                          {(showPinLabels || isFocused) && (
                            <div
                              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-0.5 rounded text-[11px] font-semibold shadow ${
                                flipLeft ? 'right-9' : 'left-9'
                              } ${
                                isFocused
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {entry.label}
                              {dHT !== null && (
                                <span className="ml-1.5 font-mono-num opacity-85">
                                  {formatSignedDelta(dHT, entry.unit)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Sidebar inside Lightbox: Item List + Selected Pin Controls */}
                <div className="md:col-span-4 space-y-3">
                  {/* Selected Pin Editor Card */}
                  {selectedLightboxItem ? (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2 min-w-0">
                          <PinBadgeVisual
                            label={selectedLightboxItem.pinCode}
                            styleSettings={pinStyle}
                            isAlert={Boolean(selectedLightboxItem.entry.pinAlert)}
                            sizeOverride={{ box: 22, font: 10.5, border: 1.5 }}
                          />
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {selectedLightboxItem.entry.label}
                          </span>
                        </div>
                      </div>

                      {/* Editable Pin Number */}
                      <div className="space-y-1">
                        <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                          핀 번호 (직접 변경 입력)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={selectedPinDraft}
                            maxLength={12}
                            placeholder={selectedAutoPin}
                            onChange={(e) =>
                              setPinNoDrafts((prev) => ({
                                ...prev,
                                [selectedLightboxItem.entry.id]: e.target.value,
                              }))
                            }
                            onBlur={() =>
                              handleCommitPinNumber(
                                selectedLightboxItem.entry.id,
                                selectedPinDraft,
                                selectedAutoPin
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className="flex-1 h-8 px-2.5 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleCommitPinNumber(
                                selectedLightboxItem.entry.id,
                                selectedPinDraft,
                                selectedAutoPin
                              )
                            }
                            style={{ backgroundColor: 'var(--agear-accent)' }}
                            className="h-8 px-2.5 rounded-md text-white hover:opacity-90 text-xs font-semibold cursor-pointer"
                          >
                            적용
                          </button>
                          {selectedLightboxItem.entry.customPinNo && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCommitPinNumber(
                                  selectedLightboxItem.entry.id,
                                  '',
                                  selectedAutoPin
                                )
                              }
                              title={`자동 번호(${selectedAutoPin})로 복원`}
                              className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Pin Actions */}
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePinPlacement(
                              selectedLightboxItem.entry.id,
                              activeOrderGroup?.key || '',
                              pinPlacementMode
                            )
                          }
                          className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>{selectedHasPin ? '위치 재지정' : '도면에 부착'}</span>
                        </button>

                        {selectedHasPin && (
                          <button
                            type="button"
                            onClick={() =>
                              selectedHasLeader
                                ? handleRemoveLeaderFromPin(selectedLightboxItem.entry.id)
                                : handleAddLeaderToPin(selectedLightboxItem.entry)
                            }
                            style={
                              selectedHasLeader
                                ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' }
                                : undefined
                            }
                            className={`inline-flex items-center justify-center gap-1 h-8 px-2 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                              selectedHasLeader
                                ? 'text-white shadow-xs'
                                : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-500'
                            }`}
                          >
                            <Spline className="w-3.5 h-3.5" />
                            <span>{selectedHasLeader ? '지시선 제거' : '지시선 추가'}</span>
                          </button>
                        )}

                        {selectedHasPin && (
                          <button
                            type="button"
                            onClick={() => handleTogglePinAlert(selectedLightboxItem.entry)}
                            className={`inline-flex items-center justify-center gap-1 h-8 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                              selectedLightboxItem.entry.pinAlert
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:text-rose-600'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{selectedLightboxItem.entry.pinAlert ? 'NC 해제' : 'NC 강조'}</span>
                          </button>
                        )}

                        {selectedHasPin && (
                          <button
                            type="button"
                            onClick={() => handleDetachPin(selectedLightboxItem.entry.id)}
                            className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                          >
                            <MapPinOff className="w-3.5 h-3.5" />
                            <span>핀 해제</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Active Order Measurement Items List */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      <span>측정 항목 목록</span>
                      <span className="font-mono text-slate-400">
                        {pinnedEntries.length}/{activeOrderItems.length}
                      </span>
                    </div>
                    <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {activeOrderItems.map(({ entry, pinCode }) => {
                        const isPinned =
                          typeof entry.pinX === 'number' && typeof entry.pinY === 'number';
                        const hasLdr = isPinned && hasPinLeaderCoords(entry);
                        const isSel = selectedLightboxItem?.entry.id === entry.id;
                        const isPlc = placingEntryId === entry.id;

                        return (
                          <div
                            key={entry.id}
                            onClick={() => {
                              setActiveEntryId(entry.id);
                              if (!isPinned) {
                                handleTogglePinPlacement(entry.id, activeOrderGroup?.key || '');
                              }
                            }}
                            className={`px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isPlc
                                ? 'bg-blue-50 dark:bg-blue-950/50'
                                : isSel
                                ? 'bg-slate-100/80 dark:bg-slate-800/70'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PinBadgeVisual
                                label={pinCode}
                                styleSettings={
                                  isPinned
                                    ? pinStyle
                                    : {
                                        ...pinStyle,
                                        badgeBg: '#E2E8F0',
                                        badgeText: '#475569',
                                        badgeBorder: '#CBD5E1',
                                      }
                                }
                                isAlert={isPinned && Boolean(entry.pinAlert)}
                                sizeOverride={{ box: 20, font: 9.5, border: 1.3 }}
                              />
                              <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                {entry.label}
                              </span>
                            </div>
                            <span className="text-[10px] font-semibold shrink-0 text-slate-400">
                              {isPlc
                                ? '배치중'
                                : hasLdr
                                ? '지시선'
                                : isPinned
                                ? '위치핀'
                                : '+ 부착'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Product Image Lightbox */}
      {productImageLightboxOpen && productImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setProductImageLightboxOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {gear.partNumber ? `[${gear.partNumber}] ` : ''}
                  {gear.gearName} · 제품 이미지
                </h4>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setProductImageLightboxOpen(false);
                    requireUnlock(() => {
                      onOpenProductImageModal(gear.id, `${gear.gearName} 제품`);
                    }, '제품 이미지를 변경하려면 비밀번호를 입력하세요.');
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                >
                  변경
                </button>
                <button
                  type="button"
                  onClick={handleRemoveProductImage}
                  className="px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 rounded-md cursor-pointer"
                >
                  삭제
                </button>
                <button
                  type="button"
                  onClick={() => setProductImageLightboxOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-950">
              <div className="w-full aspect-square max-h-[65vh] mx-auto bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden flex items-center justify-center p-2">
                <img
                  src={productImageUrl}
                  alt={`${gear.gearName} 제품 이미지 확대`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Floating Parent Group & Pin Menu Popover */}
      {groupMenuState && (() => {
        const targetOrder = orderGroups.find((g) => g.key === groupMenuState.orderKey);
        const targetItem = targetOrder?.items.find((it) => it.entry.id === groupMenuState.entryId);
        if (!targetOrder || !targetItem) return null;

        const targetPg = targetOrder.parentGroups.find(
          (pg) => pg.groupKey === targetItem.parentGroupKey
        );
        const hasPin =
          typeof targetItem.entry.pinX === 'number' &&
          Number.isFinite(targetItem.entry.pinX) &&
          typeof targetItem.entry.pinY === 'number' &&
          Number.isFinite(targetItem.entry.pinY);
        const hasLeader = hasPin && hasPinLeaderCoords(targetItem.entry);
        const autoPinCode =
          targetItem.subIndex === 0
            ? targetItem.parentGroupKey
            : `${targetItem.parentGroupKey}-${targetItem.subIndex}`;
        const pinNoVal =
          pinNoDrafts[targetItem.entry.id] !== undefined
            ? pinNoDrafts[targetItem.entry.id]
            : targetItem.pinCode;
        const gDraftKey = `${targetOrder.key}::${targetItem.parentGroupKey}`;
        const gNameVal =
          groupNameDrafts[gDraftKey] !== undefined
            ? groupNameDrafts[gDraftKey]
            : targetItem.parentGroupName;

        return (
          <div
            ref={groupMenuRef}
            style={{
              top: groupMenuState.top,
              left: groupMenuState.left,
              transform: groupMenuState.openUp ? 'translateY(-100%)' : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-50 w-[244px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2.5 space-y-2 text-[11px]"
          >
            <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1 font-bold text-slate-800 dark:text-slate-100">
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>항목 #{targetItem.pinCode} 핀 · 그룹</span>
              </div>
              <button
                type="button"
                onClick={() => setGroupMenuState(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 0. Direct Editable Pin Number */}
            <div className="space-y-1">
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                핀 번호 변경 입력
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={pinNoVal}
                  maxLength={12}
                  placeholder={autoPinCode}
                  onChange={(e) =>
                    setPinNoDrafts((prev) => ({
                      ...prev,
                      [targetItem.entry.id]: e.target.value,
                    }))
                  }
                  onBlur={() =>
                    handleCommitPinNumber(targetItem.entry.id, pinNoVal, autoPinCode)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitPinNumber(
                        targetItem.entry.id,
                        (e.currentTarget as HTMLInputElement).value,
                        autoPinCode
                      );
                      setGroupMenuState(null);
                    }
                  }}
                  className="flex-1 min-w-0 h-7 px-2 text-[11px] font-mono font-bold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    handleCommitPinNumber(targetItem.entry.id, pinNoVal, autoPinCode);
                    setGroupMenuState(null);
                  }}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="h-7 px-2 rounded-md text-white hover:opacity-90 text-[10.5px] font-semibold cursor-pointer shrink-0"
                >
                  적용
                </button>
                {targetItem.entry.customPinNo && (
                  <button
                    type="button"
                    onClick={() => {
                      handleCommitPinNumber(targetItem.entry.id, '', autoPinCode);
                      setGroupMenuState(null);
                    }}
                    title={`자동 번호(${autoPinCode})로 복원`}
                    className="h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* 1. Quick Add Sub-item under current parent group */}
            <button
              type="button"
              onClick={() => handleAddSubItemToGroup(targetOrder, targetItem.parentGroupKey)}
              className="w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                그룹 {targetItem.parentGroupKey} 하위 추가 ({targetItem.parentGroupKey}-
                {targetPg?.items.length ?? 1})
              </span>
            </button>

            {/* 2. Reassign to another parent group or split into a new group */}
            <div className="space-y-1">
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                소속 상위 그룹 변경
              </div>
              <div className="flex flex-wrap gap-1">
                {targetOrder.parentGroups.map((pg) => {
                  const isCurrent = pg.groupKey === targetItem.parentGroupKey;
                  return (
                    <button
                      key={pg.groupKey}
                      type="button"
                      disabled={isCurrent}
                      onClick={() =>
                        handleMoveEntryToParentGroup(targetOrder, targetItem.entry.id, pg.groupKey)
                      }
                      title={
                        pg.groupName ? `그룹 ${pg.groupKey}: ${pg.groupName}` : `그룹 ${pg.groupKey}`
                      }
                      style={
                        isCurrent
                          ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' }
                          : undefined
                      }
                      className={`h-6 min-w-[26px] px-1.5 rounded text-[10.5px] font-mono-num font-bold border transition-colors ${
                        isCurrent
                          ? 'text-white cursor-default'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 cursor-pointer'
                      }`}
                    >
                      {pg.groupKey}
                    </button>
                  );
                })}
                {targetItem.groupSize > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      handleMoveEntryToParentGroup(targetOrder, targetItem.entry.id, '__NEW__')
                    }
                    className="h-6 px-1.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 hover:text-blue-600 cursor-pointer"
                  >
                    + 새 그룹 분리
                  </button>
                )}
              </div>
            </div>

            {/* 3. Parent Group Name */}
            <div className="space-y-1">
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                그룹 {targetItem.parentGroupKey} 이름 (헤더 표시)
              </label>
              <input
                type="text"
                value={gNameVal}
                maxLength={60}
                placeholder="예: 내경부, 기어 치형"
                onChange={(e) =>
                  setGroupNameDrafts((prev) => ({
                    ...prev,
                    [gDraftKey]: e.target.value,
                  }))
                }
                onBlur={() => handleCommitGroupName(targetOrder, targetItem.parentGroupKey)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommitGroupName(
                      targetOrder,
                      targetItem.parentGroupKey,
                      (e.currentTarget as HTMLInputElement).value
                    );
                    setGroupMenuState(null);
                  }
                }}
                className="w-full h-7 px-2 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded-md text-slate-900 dark:text-slate-100 outline-none"
              />
            </div>

            {/* 4. Drawing Pin & Leader Actions */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setGroupMenuState(null);
                    handleTogglePinPlacement(targetItem.entry.id, targetOrder.key, 'point');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-semibold cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                  <span>{hasPin ? '위치 변경' : '위치 핀'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupMenuState(null);
                    if (hasPin) {
                      if (hasLeader) {
                        handleRemoveLeaderFromPin(targetItem.entry.id);
                      } else {
                        handleAddLeaderToPin(targetItem.entry);
                      }
                    } else {
                      handleTogglePinPlacement(targetItem.entry.id, targetOrder.key, 'leader');
                    }
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1 h-7 px-1.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                    hasLeader
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-500'
                  }`}
                >
                  <Spline className="w-3 h-3" />
                  <span>{hasLeader ? '지시선 제거' : hasPin ? '지시선 추가' : '지시선 핀'}</span>
                </button>
              </div>
              {hasPin && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleTogglePinAlert(targetItem.entry);
                    }}
                    className={`flex-1 inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      targetItem.entry.pinAlert
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:text-rose-600'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>{targetItem.entry.pinAlert ? 'NC 강조 해제' : 'NC 강조 색상'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGroupMenuState(null);
                      handleDetachPin(targetItem.entry.id);
                    }}
                    title="도면 핀 해제"
                    className="inline-flex items-center justify-center gap-0.5 h-7 px-2 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-[10.5px] font-semibold cursor-pointer"
                  >
                    <MapPinOff className="w-3 h-3" />
                    <span>해제</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}
      </div>
    </div>
  );
};
