import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  FileSpreadsheet,
  GitCompareArrows,
  Layers,
  RotateCcw,
  ScanLine,
  X,
} from 'lucide-react';
import {
  BevelGearSpecs,
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearFeatureFocusKey,
  GearFineTuneSpecs,
  GearPart,
  GearType,
} from '../types/gear';
import {
  formatDegMin,
  GearCalculatedMetrics,
  inToMm,
  mmToIn,
  parseDegMinInput,
} from '../utils/gearMath';
import {
  evaluateMathExpression,
  exceedsPlainDecimalLimit,
  formatFixedDecimals,
  roundToDecimals,
} from '../utils/mathEval';
import { CalcNumberInput } from './CalcNumberInput';
import {
  ExcelCellCoord,
  excelCellAttrs,
  handleExcelGridKeyDown,
} from '../utils/excelGridNav';

const GEAR_TYPES: GearType[] = ['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어'];

interface BevelGearDesignGridProps {
  gear: GearPart;
  specs: GearDesignSpecs;
  metrics: GearCalculatedMetrics;
  resolvedLineStyles: DiameterLineStyleMap;
  focusedFeatures: GearFeatureFocusKey[];
  showMathLogic: boolean;
  processSimActive: boolean;
  bevelReviewThickness: number | null;
  bevelReviewDepth: number | null;
  onChangeType: (gt: GearType) => void;
  onUpdateGear: (patch: Partial<GearPart>) => void;
  onToggleFocusFeature: (key: GearFeatureFocusKey) => void;
  onToggleMathLogic: () => void;
  onOpenCompareModal: () => void;
  onOpenScanModal: () => void;
  onOpenImportModal: () => void;
  onToggleProcessSim: () => void;
  onChangeBevelReview: (field: 'thickness' | 'depth', val: number | null) => void;
  onResetBevelReview: () => void;
}

/**
 * Angle input that accepts degrees-minutes (e.g. "71°13'", "71 13", "71:13"),
 * decimal degrees ("71.217"), or math expressions ("71 + 13/60").
 */
const DegMinInputCell: React.FC<{
  value?: number;
  placeholderDeg: number;
  minDeg?: number;
  maxDeg?: number;
  required?: boolean;
  widthClass?: string;
  flush?: boolean;
  excelCell?: ExcelCellCoord;
  onCommit: (nextDeg: number | undefined) => void;
}> = ({
  value,
  placeholderDeg,
  minDeg = 0,
  maxDeg = 179.9,
  required = false,
  widthClass = 'w-[74px]',
  flush = true,
  excelCell,
  onCommit,
}) => {
  const hasVal = typeof value === 'number' && Number.isFinite(value);
  const [text, setText] = useState<string>(hasVal ? formatDegMin(value) : '');
  const [focused, setFocused] = useState(false);
  const skipBlurRef = useRef(false);

  useEffect(() => {
    if (!focused) {
      setText(hasVal ? formatDegMin(value as number) : '');
    }
  }, [value, hasVal, focused]);

  const commit = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (!required) {
        if (hasVal) {
          onCommit(undefined);
        }
      } else {
        setText(hasVal ? formatDegMin(value as number) : formatDegMin(placeholderDeg));
      }
      return;
    }
    const dms = parseDegMinInput(trimmed);
    const parsed = dms !== null ? dms : evaluateMathExpression(trimmed);
    if (parsed !== null && Number.isFinite(parsed) && parsed >= minDeg && parsed <= maxDeg) {
      const rounded = Number(parsed.toFixed(4));
      setText(formatDegMin(rounded));
      if (!hasVal || Math.abs((value as number) - rounded) > 1e-6) {
        onCommit(rounded);
      }
    } else {
      setText(hasVal ? formatDegMin(value as number) : required ? formatDegMin(placeholderDeg) : '');
    }
  };

  return (
    <div className={flush ? 'relative flex items-stretch w-full h-full min-h-[25px]' : 'relative inline-flex items-center'}>
      <input
        type="text"
        {...excelCellAttrs(excelCell)}
        value={text}
        placeholder={formatDegMin(placeholderDeg)}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocused(false);
          if (skipBlurRef.current) {
            skipBlurRef.current = false;
            return;
          }
          commit();
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            skipBlurRef.current = true;
            setText(hasVal ? formatDegMin(value as number) : '');
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        title="도·분(71°13' 또는 71 13), 소수점 도(71.217), 수식 입력 지원 · ↑↓←→/Enter 이동"
        className={
          flush
            ? `w-full h-full min-h-[25px] text-right font-mono-num text-[11px] border-0 rounded-none focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35 transition-colors ${
                hasVal && !required
                  ? 'pl-1 pr-4 bg-sky-50/80 dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'px-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400'
              }`
            : `${widthClass} h-[22px] text-right font-mono-num text-[11px] rounded border focus:outline-none ${
                hasVal && !required
                  ? 'pl-1.5 pr-4 bg-sky-50/80 dark:bg-sky-950/40 border-[#1E3A5F]/40 dark:border-sky-600 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'px-1.5 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400'
              }`
        }
      />
      {hasVal && !required && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            skipBlurRef.current = true;
            onCommit(undefined);
            setText('');
          }}
          title="이론 자동계산값으로 복원"
          className="absolute right-0.5 top-1/2 -translate-y-1/2 text-blue-400 hover:text-rose-500 cursor-pointer"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

/**
 * Optional numeric override input with math-expression support and clear-to-auto button.
 */
const OptionalCalcInput: React.FC<{
  value?: number;
  placeholder: string;
  decimals?: number;
  allowZero?: boolean;
  widthClass?: string;
  flush?: boolean;
  excelCell?: ExcelCellCoord;
  onCommit: (nextVal: number | undefined) => void;
}> = ({
  value,
  placeholder,
  decimals = 3,
  allowZero = false,
  widthClass = 'w-[68px]',
  flush = true,
  excelCell,
  onCommit,
}) => {
  const hasVal =
    typeof value === 'number' && Number.isFinite(value) && (allowZero ? value >= 0 : value > 0);
  const formattedVal = hasVal ? formatFixedDecimals(value as number, decimals) : '';
  const [text, setText] = useState<string>(formattedVal);
  const [focused, setFocused] = useState(false);
  const skipBlurRef = useRef(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!focused) {
      setText(formattedVal);
    }
  }, [formattedVal, focused]);

  const commit = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const trimmed = text.trim();
    if (!trimmed) {
      if (hasVal) {
        onCommit(undefined);
      }
      return;
    }
    const stripped = trimmed.replace(/\s*(?:mm|in|inch|["″])$/i, '').trim();
    const parsed = evaluateMathExpression(stripped);
    if (parsed !== null && Number.isFinite(parsed) && (allowZero ? parsed >= 0 : parsed > 0)) {
      const rounded = roundToDecimals(parsed, decimals);
      setText(formatFixedDecimals(rounded, decimals));
      if (!hasVal || Math.abs((value as number) - rounded) > 1e-6) {
        onCommit(rounded);
      }
    } else {
      setText(formattedVal);
    }
  };

  return (
    <div className={flush ? 'relative flex items-stretch w-full h-full min-h-[25px]' : 'relative inline-flex items-center'}>
      <input
        type="text"
        inputMode="decimal"
        {...excelCellAttrs(excelCell)}
        value={focused ? text : formattedVal}
        placeholder={placeholder}
        onFocus={(e) => {
          skipBlurRef.current = false;
          dirtyRef.current = false;
          setText(formattedVal);
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const nextText = e.target.value;
          if (
            nextText.length === text.length + 1 &&
            exceedsPlainDecimalLimit(nextText, decimals)
          ) {
            return;
          }
          dirtyRef.current = true;
          setText(nextText);
        }}
        onBlur={() => {
          setFocused(false);
          if (skipBlurRef.current) {
            skipBlurRef.current = false;
            dirtyRef.current = false;
            return;
          }
          commit();
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            skipBlurRef.current = true;
            dirtyRef.current = false;
            setText(formattedVal);
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        title="숫자(소수점 3자리) 또는 수식(+ - * /) 입력 가능 · ↑↓←→/Enter 이동"
        className={
          flush
            ? `w-full h-full min-h-[25px] text-right font-mono-num text-[11px] border-0 rounded-none focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35 transition-colors ${
                hasVal
                  ? 'pl-1 pr-4 bg-sky-50/80 dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'px-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400'
              }`
            : `${widthClass} h-[22px] text-right font-mono-num text-[11px] rounded border focus:outline-none ${
                hasVal
                  ? 'pl-1.5 pr-4 bg-sky-50/80 dark:bg-sky-950/40 border-[#1E3A5F]/40 dark:border-sky-600 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                  : 'px-1.5 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400'
              }`
        }
      />
      {hasVal && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            skipBlurRef.current = true;
            onCommit(undefined);
            setText('');
          }}
          title="입력값 초기화"
          className="absolute right-0.5 top-1/2 -translate-y-1/2 text-blue-400 hover:text-rose-500 cursor-pointer"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

const BevelCell: React.FC<{
  label: string;
  title?: string;
  dotColor?: string;
  isFocused?: boolean;
  onClickLabel?: () => void;
  children: React.ReactNode;
}> = ({ label, title, dotColor, isFocused, onClickLabel, children }) => (
  <div
    className={`grid grid-cols-[minmax(0,1fr)_68px] items-stretch min-h-[26px] min-w-0 transition-colors ${
      isFocused ? 'bg-blue-50/90 dark:bg-blue-950/35' : 'bg-white dark:bg-slate-900'
    }`}
    title={title}
  >
    <div
      className={`min-w-0 flex items-center px-1.5 border-r border-slate-200 dark:border-slate-800 ${
        isFocused ? 'bg-blue-50/90 dark:bg-blue-950/35' : 'bg-slate-50/75 dark:bg-slate-900/70'
      }`}
    >
      {onClickLabel ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={onClickLabel}
          className="inline-flex items-center gap-1 text-left min-w-0 cursor-pointer group"
        >
          {dotColor && (
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
          )}
          <span
            className={`text-[11px] font-semibold truncate whitespace-nowrap ${
              isFocused
                ? 'text-blue-700 dark:text-blue-300 underline decoration-blue-400 underline-offset-2'
                : 'text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400'
            }`}
          >
            {label}
          </span>
        </button>
      ) : (
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate whitespace-nowrap">
          {label}
        </span>
      )}
    </div>
    <div className="min-w-0 flex items-stretch">{children}</div>
  </div>
);

export const BevelGearDesignGrid: React.FC<BevelGearDesignGridProps> = ({
  gear,
  specs,
  metrics,
  resolvedLineStyles,
  focusedFeatures,
  showMathLogic,
  processSimActive,
  bevelReviewThickness,
  bevelReviewDepth,
  onChangeType,
  onUpdateGear,
  onToggleFocusFeature,
  onToggleMathLogic,
  onOpenCompareModal,
  onOpenScanModal,
  onOpenImportModal,
  onToggleProcessSim,
  onChangeBevelReview,
  onResetBevelReview,
}) => {
  const bs: BevelGearSpecs = specs.bevelSpecs || {};
  const calc = metrics.bevelCalcDefaults || {
    pitchAngleDeg: metrics.pitchConeAngleDeg ?? 45,
    rootAngleDeg: metrics.rootAngleDeg ?? 40,
    faceAngleDeg: metrics.faceAngleDeg ?? 50,
    outerConeDistance: metrics.outerConeDistance ?? 50,
    outsideDiameter: metrics.tipDiameter,
    normalChordalThickness: metrics.normalChordalThickness ?? metrics.toothThickness,
  };

  const mateTeethSafe = Math.max(4, Math.round(Number(specs.mateTeeth) || specs.teeth));
  const gearRatio = mateTeethSafe / Math.max(1, specs.teeth);
  const handOfSpiral: 'RH' | 'LH' = bs.handOfSpiral === 'LH' ? 'LH' : 'RH';
  const cutterUnit: 'inch' | 'mm' = bs.cutterRadiusUnit === 'mm' ? 'mm' : 'inch';
  const edgeUnit: 'inch' | 'mm' = bs.minWheelEdgeRadiusUnit === 'mm' ? 'mm' : 'inch';

  const updateSpec = <K extends keyof GearDesignSpecs>(key: K, val: GearDesignSpecs[K]) => {
    onUpdateGear({ specs: { ...specs, [key]: val } });
  };

  const updateBevel = (patch: Partial<BevelGearSpecs>) => {
    const merged: BevelGearSpecs = { ...bs, ...patch };
    // Prune undefined / empty keys
    (Object.keys(merged) as Array<keyof BevelGearSpecs>).forEach((k) => {
      if (merged[k] === undefined || merged[k] === '') {
        delete merged[k];
      }
    });
    const nextBacklash =
      typeof merged.backlashMin === 'number' && typeof merged.backlashMax === 'number'
        ? Number(((merged.backlashMin + merged.backlashMax) / 2).toFixed(4))
        : typeof merged.backlashMin === 'number'
        ? merged.backlashMin
        : typeof merged.backlashMax === 'number'
        ? merged.backlashMax
        : specs.backlash;

    onUpdateGear({
      specs: {
        ...specs,
        backlash: nextBacklash,
        bevelSpecs: Object.keys(merged).length > 0 ? merged : undefined,
      },
    });
  };

  const updateFineTune = (key: keyof GearFineTuneSpecs, val: number | undefined) => {
    const nextFt: GearFineTuneSpecs = { ...(specs.fineTune || {}) };
    if (val === undefined) {
      delete nextFt[key];
    } else {
      nextFt[key] = val;
    }
    onUpdateGear({
      specs: {
        ...specs,
        fineTune: Object.keys(nextFt).length > 0 ? nextFt : undefined,
      },
    });
  };

  const bevelOverrideCount = [
    bs.pitchAngleDeg,
    bs.rootAngleDeg,
    bs.faceAngleDeg,
    bs.outerConeDistance,
    bs.outsideDiameter,
    specs.fineTune?.addendum,
    specs.fineTune?.dedendum,
    specs.fineTune?.gearDepth,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v !== 0).length;

  const handleResetConeOverrides = () => {
    const nextBevel = { ...bs };
    delete nextBevel.pitchAngleDeg;
    delete nextBevel.rootAngleDeg;
    delete nextBevel.faceAngleDeg;
    delete nextBevel.outerConeDistance;
    delete nextBevel.outsideDiameter;

    const nextFt = { ...(specs.fineTune || {}) };
    delete nextFt.addendum;
    delete nextFt.dedendum;
    delete nextFt.gearDepth;
    delete nextFt.rootDia;
    delete nextFt.tipDia;
    delete nextFt.outerDia;

    onUpdateGear({
      specs: {
        ...specs,
        bevelSpecs: Object.keys(nextBevel).length > 0 ? nextBevel : undefined,
        fineTune: Object.keys(nextFt).length > 0 ? nextFt : undefined,
      },
    });
  };

  const toggleCutterUnit = (nextUnit: 'inch' | 'mm') => {
    if (nextUnit === cutterUnit) return;
    if (typeof bs.cutterRadius === 'number' && Number.isFinite(bs.cutterRadius) && bs.cutterRadius > 0) {
      const converted =
        nextUnit === 'mm'
          ? Number(inToMm(bs.cutterRadius).toFixed(3))
          : Number(mmToIn(bs.cutterRadius).toFixed(4));
      updateBevel({ cutterRadiusUnit: nextUnit, cutterRadius: converted });
    } else {
      updateBevel({ cutterRadiusUnit: nextUnit });
    }
  };

  const toggleEdgeUnit = (nextUnit: 'inch' | 'mm') => {
    if (nextUnit === edgeUnit) return;
    if (
      typeof bs.minWheelEdgeRadius === 'number' &&
      Number.isFinite(bs.minWheelEdgeRadius) &&
      bs.minWheelEdgeRadius > 0
    ) {
      const converted =
        nextUnit === 'mm'
          ? Number(inToMm(bs.minWheelEdgeRadius).toFixed(3))
          : Number(mmToIn(bs.minWheelEdgeRadius).toFixed(4));
      updateBevel({ minWheelEdgeRadiusUnit: nextUnit, minWheelEdgeRadius: converted });
    } else {
      updateBevel({ minWheelEdgeRadiusUnit: nextUnit });
    }
  };

  const baseChordal = metrics.normalChordalThickness ?? metrics.toothThickness;
  const baseDepth = metrics.gearDepth;
  const activeReviewChordal = bevelReviewThickness ?? baseChordal;
  const activeReviewDepth = bevelReviewDepth ?? baseDepth;
  const hasBevelReviewDiff =
    Math.abs(activeReviewChordal - baseChordal) > 1e-5 ||
    Math.abs(activeReviewDepth - baseDepth) > 1e-5;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.05)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.28)] overflow-hidden">
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 items-stretch">
      {/* ==================== COL 1: 기어종류 + 베벨 기본 정보 ==================== */}
      <div className="flex flex-col min-w-0 border-b xl:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800">
        {/* 기어종류 */}
        <div className="p-3 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
            <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
              기어종류
            </h3>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenCompareModal}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 cursor-pointer"
                title="상대방 기어와 겹쳐서 치형·크기·맞물림 비교"
              >
                <GitCompareArrows className="w-3 h-3" style={{ color: 'var(--agear-accent)' }} />
                <span>기어 비교</span>
              </button>
              <button
                type="button"
                onClick={onOpenScanModal}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 cursor-pointer"
                title="베벨기어 도면/제원표 이미지 붙여넣기(Ctrl+V) OCR 자동 스캔"
              >
                <ScanLine className="w-3 h-3" style={{ color: 'var(--agear-accent)' }} />
                <span>재원 스캔</span>
              </button>
              <button
                type="button"
                onClick={onOpenImportModal}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 cursor-pointer"
                title="엑셀, 스프레드시트, 텍스트 일괄 입력"
              >
                <FileSpreadsheet className="w-3 h-3" style={{ color: 'var(--agear-accent)' }} />
                <span>엑셀·텍스트</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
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
                  className={`py-1 px-1 text-[11px] font-semibold rounded border transition-colors truncate ${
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

        {/* 기본 정보 (베벨기어 전용 — 인볼루트와 동일한 밀착 엑셀 셀) */}
        <div className="p-3 pt-2.5 flex-1 flex flex-col justify-between space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                기본 정보 (베벨)
              </h3>
              <span className="text-[10.5px] font-mono text-slate-400">
                Spiral Bevel · ↑↓ 이동
              </span>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {/* SUMMARY N (full-width flush top row) */}
              <div className="grid grid-cols-[88px_minmax(0,1fr)] items-stretch min-h-[26px] border-b border-slate-200 dark:border-slate-800">
                <span className="flex items-center px-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-50/75 dark:bg-slate-900/70 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  SUMMARY N
                </span>
                <input
                  type="text"
                  {...excelCellAttrs({ grid: 'bevel-basic', row: 0, col: 0 })}
                  value={bs.summaryNo ?? ''}
                  placeholder="예: SEE NOTE 18"
                  onChange={(e) => updateBevel({ summaryNo: e.target.value })}
                  onKeyDown={(e) => {
                    handleExcelGridKeyDown(e);
                  }}
                  className="w-full h-full min-h-[25px] px-2 text-right text-[11px] font-mono bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                />
              </div>

              <div className="grid grid-cols-2 gap-px bg-slate-200 dark:bg-slate-800">
                <BevelCell label="모듈(m)" title="대단 정면 모듈 (Module, mm · 소수점 4자리) — D.P와 상호 연동">
                  <CalcNumberInput
                    value={specs.module}
                    step={0.1}
                    min={0.2}
                    decimals={4}
                    excelCell={{ grid: 'bevel-basic', row: 1, col: 0 }}
                    onCommit={(v) => {
                      if (typeof v === 'number' && v > 0) updateSpec('module', roundToDecimals(v, 4));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>
                <BevelCell label="D.P" title="Diametral Pitch (25.4 / m) — 변경 시 모듈 자동 반영">
                  <CalcNumberInput
                    value={metrics.diametralPitch}
                    step={0.5}
                    min={0.5}
                    excelCell={{ grid: 'bevel-basic', row: 1, col: 1 }}
                    onCommit={(v) => {
                      if (typeof v === 'number' && v > 0) updateSpec('module', roundToDecimals(25.4 / v, 4));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>

                <BevelCell label="잇수(z₁)" title="NUMBER OF TEETH (z₁)">
                  <CalcNumberInput
                    value={specs.teeth}
                    step={1}
                    min={5}
                    integer
                    excelCell={{ grid: 'bevel-basic', row: 2, col: 0 }}
                    onCommit={(v) => {
                      if (typeof v === 'number') updateSpec('teeth', Math.max(5, Math.round(v)));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>
                <BevelCell label="상대잇수(z₂)" title="상대 기어 잇수 (z₂) — 피치원추각 자동 산출 기준">
                  <CalcNumberInput
                    value={mateTeethSafe}
                    step={1}
                    min={5}
                    integer
                    excelCell={{ grid: 'bevel-basic', row: 2, col: 1 }}
                    onCommit={(v) => {
                      if (typeof v === 'number') updateSpec('mateTeeth', Math.max(5, Math.round(v)));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>

                <BevelCell label="압력각(α)" title="PRESSURE ANGLE (도·분 입력 지원, 예: 20°00')">
                  <DegMinInputCell
                    value={specs.pressureAngle}
                    placeholderDeg={20}
                    minDeg={10}
                    maxDeg={45}
                    required
                    flush
                    excelCell={{ grid: 'bevel-basic', row: 3, col: 0 }}
                    onCommit={(deg) => {
                      if (deg !== undefined && deg >= 10 && deg <= 45) {
                        updateSpec('pressureAngle', deg);
                      }
                    }}
                  />
                </BevelCell>
                <BevelCell
                  label="축교차각(Σ)"
                  title="Shaft Angle / 축교차각 (Σ, 1°~179° — 도·분 또는 소수점 도 입력)"
                >
                  <DegMinInputCell
                    value={specs.shaftAngle ?? 90}
                    placeholderDeg={90}
                    minDeg={1}
                    maxDeg={179}
                    required
                    flush
                    excelCell={{ grid: 'bevel-basic', row: 3, col: 1 }}
                    onCommit={(deg) => {
                      if (deg !== undefined && deg >= 1 && deg <= 179) {
                        updateSpec('shaftAngle', deg);
                      }
                    }}
                  />
                </BevelCell>

                <BevelCell label="비틀림(βm)" title="MEAN SPIRAL ANGLE (도·분 입력 지원, 예: 30°00')">
                  <DegMinInputCell
                    value={specs.helixAngle}
                    placeholderDeg={0}
                    minDeg={0}
                    maxDeg={55}
                    required
                    flush
                    excelCell={{ grid: 'bevel-basic', row: 4, col: 0 }}
                    onCommit={(deg) => {
                      if (deg !== undefined && deg >= 0 && deg <= 55) {
                        updateSpec('helixAngle', deg);
                      }
                    }}
                  />
                </BevelCell>
                <BevelCell label="방향(Hand)" title="HAND OF SPIRAL — RH(우비틀림) / LH(좌비틀림)">
                  <div className="grid grid-cols-2 w-full h-full min-h-[25px] divide-x divide-slate-200 dark:divide-slate-700">
                    {(['RH', 'LH'] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => updateBevel({ handOfSpiral: h })}
                        style={handOfSpiral === h ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                        className={`h-full text-[10px] font-bold cursor-pointer transition-colors ${
                          handOfSpiral === h
                            ? 'text-white'
                            : 'bg-white dark:bg-slate-950 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </BevelCell>

                <BevelCell
                  label="P.C.D"
                  title="PITCH DIAMETER (d = m × z) — 클릭 시 부문 보기 포커스"
                  dotColor={resolvedLineStyles.pcd.color}
                  isFocused={focusedFeatures.includes('pcd')}
                  onClickLabel={() => onToggleFocusFeature('pcd')}
                >
                  <div className="w-full h-full min-h-[25px] flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100">
                    {metrics.pitchDiameter.toFixed(3)}
                  </div>
                </BevelCell>
                <BevelCell label="기어비(i)" title="기어비 (z₂ / z₁)">
                  <div className="w-full h-full min-h-[25px] flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                    {gearRatio.toFixed(3)}
                  </div>
                </BevelCell>

                <BevelCell label="치폭(Tx)" title="FACE WIDTH (Tx, mm)">
                  <CalcNumberInput
                    value={specs.faceWidth}
                    step={1}
                    min={1}
                    excelCell={{ grid: 'bevel-basic', row: 6, col: 0 }}
                    onCommit={(v) => {
                      if (typeof v === 'number') updateSpec('faceWidth', Math.max(1, v));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>
                <BevelCell label="치폭공차" title="FACE WIDTH 공차 (예: ±0.100)">
                  <input
                    type="text"
                    {...excelCellAttrs({ grid: 'bevel-basic', row: 6, col: 1 })}
                    value={bs.faceWidthTol ?? ''}
                    placeholder="±0.100"
                    onChange={(e) => updateBevel({ faceWidthTol: e.target.value })}
                    onKeyDown={(e) => {
                      handleExcelGridKeyDown(e);
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>

                <BevelCell label="축내경" title="블랭크 축 내경 (Bore, mm)">
                  <CalcNumberInput
                    value={specs.boreDiameter}
                    step={1}
                    min={0}
                    excelCell={{ grid: 'bevel-basic', row: 7, col: 0 }}
                    onCommit={(v) => {
                      if (typeof v === 'number') updateSpec('boreDiameter', Math.max(0, v));
                    }}
                    className="w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
                  />
                </BevelCell>
                <BevelCell label="등가잇수(zv)" title="Back Cone 등가 평기어 잇수 (z / cos δ)">
                  <div className="w-full h-full min-h-[25px] flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                    {(metrics.equivalentTeethZv ?? specs.teeth).toFixed(1)}
                  </div>
                </BevelCell>
              </div>
            </div>
          </div>

          <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">
              베벨 전용 모드 · 원통기어 항목(B.C.D · 전위x · TIF/SAP · Pin/걸치기) 자동 제외
            </p>
            <button
              type="button"
              onClick={onToggleMathLogic}
              className="flex items-center justify-between w-full text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <span className="inline-flex items-center gap-1">
                <Cpu className="w-3 h-3" style={{ color: 'var(--agear-accent)' }} />
                <span>적용된 베벨 설계 수학 모델</span>
              </span>
              {showMathLogic ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            {showMathLogic && (
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[10px] leading-relaxed text-slate-600 dark:text-slate-300 space-y-0.5 font-mono">
                <div>• 피치각: δ = atan(sinΣ / (z₂/z₁ + cosΣ))</div>
                <div>• 외경: Nx = d + 2·ha·cosδ / 원추거리: Px = d / (2·sinδ)</div>
                <div>• 블랭크 끝각(αx)·뿌리각(γx): ISO 23509 / Gleason 독립 입력</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== COL 2: 원추각 · 치형 치수 ==================== */}
      <div className="p-3 flex flex-col justify-between min-w-0 border-b xl:border-b-0 xl:border-r border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <div className="flex items-center gap-1 min-w-0">
              <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
                원추각 · 치형 치수
              </h3>
              {bevelOverrideCount > 0 && (
                <span className="text-[10.5px] font-mono font-semibold" style={{ color: 'var(--agear-accent)' }}>
                  ({bevelOverrideCount})
                </span>
              )}
            </div>
            {bevelOverrideCount > 0 && (
              <button
                type="button"
                onClick={handleResetConeOverrides}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10.5px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                title="원추각 및 치수 직접 입력값 초기화 (이론 자동계산으로 복원)"
              >
                <RotateCcw className="w-3 h-3" />
                <span>초기화</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full table-fixed text-[11px] border-collapse">
              <colgroup>
                <col className="w-[41%]" />
                <col className="w-[32%]" />
                <col className="w-[27%]" />
              </colgroup>
              <thead>
                <tr className="agear-sheet-thead text-[10px] font-semibold">
                  <th className="py-1.5 px-1.5 text-center border-r border-white/15">항목</th>
                  <th className="py-1.5 px-1.5 text-center border-r border-white/15">도면 입력값</th>
                  <th className="py-1.5 px-1.5 text-center">환산 / 참고</th>
                </tr>
              </thead>
              <tbody>
                {/* PITCH ANGLE βx */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden" title="PITCH ANGLE (βx / δ)">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">피치각</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">βx</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <DegMinInputCell
                      value={bs.pitchAngleDeg}
                      placeholderDeg={calc.pitchAngleDeg}
                      minDeg={0.1}
                      maxDeg={179}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 0, col: 0 }}
                      onCommit={(deg) => updateBevel({ pitchAngleDeg: deg })}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                      {(metrics.pitchConeAngleDeg ?? calc.pitchAngleDeg).toFixed(3)}°
                    </div>
                  </td>
                </tr>

                {/* ROOT ANGLE γx */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden" title="ROOT ANGLE (γx / δf)">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">뿌리각</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">γx</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <DegMinInputCell
                      value={bs.rootAngleDeg}
                      placeholderDeg={calc.rootAngleDeg}
                      minDeg={-30}
                      maxDeg={179}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 1, col: 0 }}
                      onCommit={(deg) => updateBevel({ rootAngleDeg: deg })}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                      {(metrics.rootAngleDeg ?? calc.rootAngleDeg).toFixed(3)}°
                    </div>
                  </td>
                </tr>

                {/* FACE ANGLE OF BLANK αx */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td
                    className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                    title="FACE ANGLE OF BLANK (αx / δa) — Gleason 규격상 이론값과 독립 입력"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">블랭크끝각</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">αx</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <DegMinInputCell
                      value={bs.faceAngleDeg}
                      placeholderDeg={calc.faceAngleDeg}
                      minDeg={0.1}
                      maxDeg={179.9}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 2, col: 0 }}
                      onCommit={(deg) => updateBevel({ faceAngleDeg: deg })}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                      {(metrics.faceAngleDeg ?? calc.faceAngleDeg).toFixed(3)}°
                    </div>
                  </td>
                </tr>

                {/* ADDENDUM */}
                <tr className="excel-nav-row border-t-2 border-t-slate-300 dark:border-t-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden" title="ADDENDUM (ha, mm)">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Addendum</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">ha</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <OptionalCalcInput
                      value={specs.fineTune?.addendum}
                      placeholder={metrics.fineTuneDefaults.addendum.toFixed(3)}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 3, col: 0 }}
                      onCommit={(v) => updateFineTune('addendum', v)}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/60 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200">
                      {mmToIn(metrics.addendum).toFixed(4)}″
                    </div>
                  </td>
                </tr>

                {/* DEDENDUM */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden" title="DEDENDUM (hf, mm)">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Dedendum</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">hf</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <OptionalCalcInput
                      value={specs.fineTune?.dedendum}
                      placeholder={metrics.fineTuneDefaults.dedendum.toFixed(3)}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 4, col: 0 }}
                      onCommit={(v) => updateFineTune('dedendum', v)}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/60 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200">
                      {mmToIn(metrics.dedendum).toFixed(4)}″
                    </div>
                  </td>
                </tr>

                {/* WHOLE DEPTH */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden" title="전치높이 (h = ha + hf)">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">치고</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">h</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <OptionalCalcInput
                      value={specs.fineTune?.gearDepth}
                      placeholder={(metrics.addendum + metrics.dedendum).toFixed(3)}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 5, col: 0 }}
                      onCommit={(v) => updateFineTune('gearDepth', v)}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/60 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200">
                      {mmToIn(metrics.gearDepth).toFixed(4)}″
                    </div>
                  </td>
                </tr>

                {/* OUTSIDE DIAMETER Nx */}
                <tr
                  className={`excel-nav-row border-t border-slate-200 dark:border-slate-800 ${
                    focusedFeatures.includes('tipDia')
                      ? 'bg-sky-50/80 dark:bg-sky-950/30'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <td
                    className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                    title="OUTSIDE DIAMETER (REF., Nx = d + 2·ha·cosδ)"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onToggleFocusFeature('tipDia')}
                      className="inline-flex items-center gap-1 cursor-pointer group"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: resolvedLineStyles.tipDia.color }}
                      />
                      <span className="font-semibold text-slate-800 dark:text-slate-100 group-hover:text-[#1E3A5F]">
                        외경
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">Nx</span>
                    </button>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <OptionalCalcInput
                      value={bs.outsideDiameter}
                      placeholder={calc.outsideDiameter.toFixed(3)}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 6, col: 0 }}
                      onCommit={(v) => updateBevel({ outsideDiameter: v })}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/60 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200">
                      {mmToIn(metrics.tipDiameter).toFixed(4)}″
                    </div>
                  </td>
                </tr>

                {/* OUTER CONE DISTANCE Px */}
                <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td
                    className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                    title="OUTER CONE DISTANCE (REF., Px = d / 2sinδ)"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">외부원추거리</span>
                    <span className="ml-1 text-[10px] font-mono text-slate-400">Px</span>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <OptionalCalcInput
                      value={bs.outerConeDistance}
                      placeholder={calc.outerConeDistance.toFixed(3)}
                      flush
                      excelCell={{ grid: 'bevel-cone', row: 7, col: 0 }}
                      onCommit={(v) => updateBevel({ outerConeDistance: v })}
                    />
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/60 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200">
                      {mmToIn(metrics.outerConeDistance ?? calc.outerConeDistance).toFixed(4)}″
                    </div>
                  </td>
                </tr>

                {/* ROOT DIA (AUTO-CALCULATED REF FROM ROOT ANGLE γx) */}
                <tr
                  className={`border-t border-slate-200 dark:border-slate-800 ${
                    focusedFeatures.includes('rootDia')
                      ? 'bg-blue-50/90 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <td
                    className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                    title="뿌리각(γx) 기반 자동 환산 치저경 (별도 입력 불필요)"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onToggleFocusFeature('rootDia')}
                      className="inline-flex items-center gap-1 cursor-pointer group"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: resolvedLineStyles.rootDia.color }}
                      />
                      <span className="font-semibold text-slate-700 dark:text-slate-200 group-hover:text-blue-600">
                        치저경(참고)
                      </span>
                    </button>
                  </td>
                  <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                    <div
                      title="상단 뿌리각(γx) 및 Dedendum(hf) 기준 자동 계산값"
                      className="w-full h-full flex items-center justify-end px-1.5 text-[11px] font-mono-num font-semibold bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300"
                    >
                      {metrics.fineTuneDefaults.rootDia.toFixed(3)}
                    </div>
                  </td>
                  <td className="h-[25px] p-0 whitespace-nowrap">
                    <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num bg-slate-50/75 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                      {mmToIn(metrics.fineTuneDefaults.rootDia).toFixed(4)}″
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <p className="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500 leading-tight truncate">
          각도는 도·분(71°13&apos; / 71 13) 또는 소수점 도 입력 · 미입력 시 자동계산
        </p>
      </div>

      {/* ==================== COL 3: 가공 · 치두께 사양 + 상대 기어 참조 ==================== */}
      <div className="p-3 flex flex-col justify-between space-y-2 min-w-0 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800">
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                가공 · 치두께 사양
              </h3>
              <span className="text-[10.5px] font-mono text-slate-400">mm / inch</span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full table-fixed text-[11px] border-collapse">
                <colgroup>
                  <col className="w-[46%]" />
                  <col className="w-[27%]" />
                  <col className="w-[27%]" />
                </colgroup>
                <thead>
                  <tr className="agear-sheet-thead text-[10px] font-semibold">
                    <th className="py-1.5 px-1.5 text-center border-r border-white/15">항목</th>
                    <th className="py-1.5 px-1.5 text-center border-r border-white/15">입력값</th>
                    <th className="py-1.5 px-1.5 text-center">범위 / 환산</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Normal Backlash Min ~ Max */}
                  <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td
                      className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                      title="CONTRIBUTION TO NORMAL BACKLASH (법선 백래시 분담량, mm min ~ max)"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">법선 백래시</span>
                      <span className="ml-1 text-[9.5px] font-mono text-slate-400">mm</span>
                    </td>
                    <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                      <OptionalCalcInput
                        value={bs.backlashMin}
                        placeholder="0.150"
                        decimals={3}
                        allowZero
                        flush
                        excelCell={{ grid: 'bevel-mach', row: 0, col: 0 }}
                        onCommit={(v) => updateBevel({ backlashMin: v })}
                      />
                    </td>
                    <td className="h-[25px] p-0">
                      <OptionalCalcInput
                        value={bs.backlashMax}
                        placeholder="0.200"
                        decimals={3}
                        allowZero
                        flush
                        excelCell={{ grid: 'bevel-mach', row: 0, col: 1 }}
                        onCommit={(v) => updateBevel({ backlashMax: v })}
                      />
                    </td>
                  </tr>

                  {/* Normal Chordal Thickness at Mean Face */}
                  <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td
                      className="h-[25px] px-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                      title="NORMAL CHORDAL THICKNESS AT MEAN FACE (평균치폭 현치두께, Ref.)"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">평균 현치두께</span>
                    </td>
                    <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                      <OptionalCalcInput
                        value={bs.normalChordalThickness}
                        placeholder={calc.normalChordalThickness.toFixed(3)}
                        decimals={3}
                        flush
                        excelCell={{ grid: 'bevel-mach', row: 1, col: 0 }}
                        onCommit={(v) => updateBevel({ normalChordalThickness: v })}
                      />
                    </td>
                    <td className="h-[25px] p-0 whitespace-nowrap">
                      <div className="w-full h-full flex items-center justify-end px-1.5 text-[10.5px] font-mono-num font-semibold bg-amber-50/90 dark:bg-amber-900/35 text-amber-950 dark:text-amber-200">
                        {mmToIn(baseChordal).toFixed(4)}″
                      </div>
                    </td>
                  </tr>

                  {/* Cutter and Grinding Wheel Radius */}
                  <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td
                      className="h-[25px] px-1.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                      title="CUTTER AND GRINDING WHEEL RADIUS (Gleason 커터 / 연삭숫돌 반경)"
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">커터·숫돌 R</span>
                        <div className="inline-flex rounded overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                          {(['inch', 'mm'] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              tabIndex={-1}
                              onClick={() => toggleCutterUnit(u)}
                              style={cutterUnit === u ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`px-1 py-0 text-[9px] font-bold leading-[15px] cursor-pointer ${
                                cutterUnit === u
                                  ? 'text-white'
                                  : 'bg-slate-50 dark:bg-slate-950 text-slate-500'
                              }`}
                            >
                              {u === 'inch' ? 'in' : 'mm'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </td>
                    <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                      <OptionalCalcInput
                        value={bs.cutterRadius}
                        placeholder={cutterUnit === 'inch' ? '5.250' : '133.350'}
                        decimals={3}
                        flush
                        excelCell={{ grid: 'bevel-mach', row: 2, col: 0 }}
                        onCommit={(v) => updateBevel({ cutterRadius: v, cutterRadiusUnit: cutterUnit })}
                      />
                    </td>
                    <td className="h-[25px] p-0 whitespace-nowrap">
                      <div className="w-full h-full flex items-center justify-end px-1.5 text-[10px] font-mono-num bg-slate-50/75 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                        {typeof bs.cutterRadius === 'number' && bs.cutterRadius > 0
                          ? cutterUnit === 'inch'
                            ? `${inToMm(bs.cutterRadius).toFixed(2)}mm`
                            : `${mmToIn(bs.cutterRadius).toFixed(3)}″`
                          : 'Gleason'}
                      </div>
                    </td>
                  </tr>

                  {/* Min Grinding Wheel Edge Radius */}
                  <tr className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td
                      className="h-[25px] px-1.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap overflow-hidden"
                      title="MINIMUM GRINDING WHEEL EDGE RADIUS (최소 숫돌 에지 반경)"
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">최소 에지 R</span>
                        <div className="inline-flex rounded overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                          {(['inch', 'mm'] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              tabIndex={-1}
                              onClick={() => toggleEdgeUnit(u)}
                              style={edgeUnit === u ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                              className={`px-1 py-0 text-[9px] font-bold leading-[15px] cursor-pointer ${
                                edgeUnit === u
                                  ? 'text-white'
                                  : 'bg-slate-50 dark:bg-slate-950 text-slate-500'
                              }`}
                            >
                              {u === 'inch' ? 'in' : 'mm'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </td>
                    <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                      <OptionalCalcInput
                        value={bs.minWheelEdgeRadius}
                        placeholder={edgeUnit === 'inch' ? '0.065' : '1.651'}
                        decimals={3}
                        flush
                        excelCell={{ grid: 'bevel-mach', row: 3, col: 0 }}
                        onCommit={(v) =>
                          updateBevel({ minWheelEdgeRadius: v, minWheelEdgeRadiusUnit: edgeUnit })
                        }
                      />
                    </td>
                    <td className="h-[25px] p-0 whitespace-nowrap">
                      <div className="w-full h-full flex items-center justify-end px-1.5 text-[10px] font-mono-num bg-slate-50/75 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                        {typeof bs.minWheelEdgeRadius === 'number' && bs.minWheelEdgeRadius > 0
                          ? edgeUnit === 'inch'
                            ? `${inToMm(bs.minWheelEdgeRadius).toFixed(2)}mm`
                            : `${mmToIn(bs.minWheelEdgeRadius).toFixed(3)}″`
                          : '이뿌리 R'}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 상대 기어 참조 (베벨 쌍 — 인볼루트 '상대 기어 참조'와 동일 구조) */}
          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                베벨 쌍 기하 참조
              </span>
              <span className="text-[10px] font-mono text-slate-400">자동 계산</span>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-200 dark:divide-slate-800 text-[11px]">
              <div className="grid grid-cols-[1fr_72px_54px] items-stretch">
                <span className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                  Shaft angle (Σ)
                </span>
                <div className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                  <DegMinInputCell
                    value={specs.shaftAngle ?? 90}
                    placeholderDeg={90}
                    minDeg={1}
                    maxDeg={179}
                    required
                    flush
                    excelCell={{ grid: 'bevel-mach', row: 4, col: 0 }}
                    onCommit={(deg) => {
                      if (deg !== undefined && deg >= 1 && deg <= 179) {
                        updateSpec('shaftAngle', deg);
                      }
                    }}
                  />
                </div>
                <span className="flex items-center justify-end px-1.5 h-[25px] bg-slate-50/50 dark:bg-slate-900/40 text-[10px] font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {(specs.shaftAngle ?? 90).toFixed(2)}°
                </span>
              </div>
              <div className="grid grid-cols-[1fr_126px] items-stretch">
                <span className="flex items-center px-2 h-[24px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                  상대 피치각 (δ₂)
                </span>
                <span className="flex items-center justify-end px-2 h-[24px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {formatDegMin(metrics.matePitchConeAngleDeg ?? 45)}{' '}
                  <span className="ml-1 text-[10px] text-slate-400 font-normal">
                    ({(metrics.matePitchConeAngleDeg ?? 45).toFixed(1)}°)
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-[1fr_126px] items-stretch">
                <span className="flex items-center px-2 h-[24px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                  평균 원추거리 (Rm)
                </span>
                <span className="flex items-center justify-end px-2 h-[24px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {(metrics.meanConeDistance ?? 0).toFixed(3)} mm
                </span>
              </div>
              <div className="grid grid-cols-[1fr_126px] items-stretch">
                <span className="flex items-center px-2 h-[24px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                  평균 모듈 (mm)
                </span>
                <span className="flex items-center justify-end px-2 h-[24px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {(metrics.meanModule ?? specs.module).toFixed(4)} mm
                </span>
              </div>
              <div className="grid grid-cols-[1fr_126px] items-stretch">
                <span className="flex items-center px-2 h-[24px] bg-slate-50/75 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap truncate">
                  대단 원주피치 (p)
                </span>
                <span className="flex items-center justify-end px-2 h-[24px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {metrics.circularPitch.toFixed(3)} mm
                </span>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight truncate">
          단위(in/mm) 전환 시 커터·에지 반경 자동 환산 · 백래시 Min/Max 입력
        </p>
      </div>

      {/* ==================== COL 4: 치면 정밀도 공차 (Datums) + 베벨 공정검토 ==================== */}
      <div className="flex flex-col min-w-0">
        {/* Section 4-1: 치면 정밀도 공차 (인볼루트 '두께 측정'과 동일한 밀착 시트) */}
        <div className="p-3 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
              치면 정밀도 공차
            </h3>
            <span className="text-[10.5px] font-mono text-slate-400">Both Flanks</span>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-200 dark:divide-slate-800 text-[11px]">
            {/* Datums */}
            <div className="grid grid-cols-[1fr_112px] items-stretch">
              <span
                className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap truncate"
                title="TOLERANCES ON BOTH FLANKS WITH REF TO DATUMS"
              >
                기준 데이텀
              </span>
              <input
                type="text"
                {...excelCellAttrs({ grid: 'bevel-review', row: 0, col: 0 })}
                value={bs.datumRef ?? ''}
                placeholder="A - B AND C"
                onChange={(e) => updateBevel({ datumRef: e.target.value })}
                onKeyDown={(e) => {
                  handleExcelGridKeyDown(e);
                }}
                className="w-full h-[25px] px-1.5 text-right text-[11px] font-mono bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
              />
            </div>

            {/* Max Adjacent Spacing Error */}
            <div className="grid grid-cols-[1fr_78px_34px] items-stretch">
              <span
                className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 truncate"
                title="MAX SPACING ERROR BETWEEN ADJACENT TEETH (단일 피치 오차 fpt)"
              >
                <span className="truncate">인접 피치</span>
                <span className="ml-1 text-[10px] font-mono text-slate-400 shrink-0">fpt</span>
              </span>
              <div className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                <OptionalCalcInput
                  value={bs.maxAdjacentSpacingError}
                  placeholder="0.006"
                  decimals={3}
                  allowZero
                  flush
                  excelCell={{ grid: 'bevel-review', row: 1, col: 0 }}
                  onCommit={(v) => updateBevel({ maxAdjacentSpacingError: v })}
                />
              </div>
              <span className="flex items-center justify-center h-[25px] bg-slate-50/50 dark:bg-slate-900/40 text-[10px] font-mono text-slate-400">
                mm
              </span>
            </div>

            {/* Max Operating Spacing Error */}
            <div className="grid grid-cols-[1fr_78px_34px] items-stretch">
              <span
                className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 truncate"
                title="MAX OPERATING SPACING ERROR (누적/운전 피치 오차 Fp)"
              >
                <span className="truncate">운전 피치</span>
                <span className="ml-1 text-[10px] font-mono text-slate-400 shrink-0">Fp</span>
              </span>
              <div className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                <OptionalCalcInput
                  value={bs.maxOperatingSpacingError}
                  placeholder="0.033"
                  decimals={3}
                  allowZero
                  flush
                  excelCell={{ grid: 'bevel-review', row: 2, col: 0 }}
                  onCommit={(v) => updateBevel({ maxOperatingSpacingError: v })}
                />
              </div>
              <span className="flex items-center justify-center h-[25px] bg-slate-50/50 dark:bg-slate-900/40 text-[10px] font-mono text-slate-400">
                mm
              </span>
            </div>

            {/* Tooth Flanks Form Tolerance */}
            <div className="grid grid-cols-[1fr_112px] items-stretch">
              <span
                className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap truncate"
                title="TOOTH FLANKS FORM TOLERANCE"
              >
                치면 형상 공차
              </span>
              <input
                type="text"
                {...excelCellAttrs({ grid: 'bevel-review', row: 3, col: 0 })}
                value={bs.toothFlanksFormTol ?? ''}
                placeholder="SEE TABLE"
                onChange={(e) => updateBevel({ toothFlanksFormTol: e.target.value })}
                onKeyDown={(e) => {
                  handleExcelGridKeyDown(e);
                }}
                className="w-full h-[25px] px-1.5 text-right text-[10.5px] font-mono bg-white dark:bg-slate-950 border-0 rounded-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35"
              />
            </div>

            {/* Max Profile Error Between Adjacent Points */}
            <div className="grid grid-cols-[1fr_78px_34px] items-stretch">
              <span
                className="flex items-center px-2 h-[25px] bg-slate-50/75 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 truncate"
                title="MAX PROFILE ERROR BETWEEN ADJACENT POINTS ALONG THE SAME ROW OR COLUMN"
              >
                인접 격자 프로파일
              </span>
              <div className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                <OptionalCalcInput
                  value={bs.maxProfileErrorAdjacent}
                  placeholder="0.006"
                  decimals={3}
                  allowZero
                  flush
                  excelCell={{ grid: 'bevel-review', row: 4, col: 0 }}
                  onCommit={(v) => updateBevel({ maxProfileErrorAdjacent: v })}
                />
              </div>
              <span className="flex items-center justify-center h-[25px] bg-slate-50/50 dark:bg-slate-900/40 text-[10px] font-mono text-slate-400">
                mm
              </span>
            </div>
          </div>
        </div>

        {/* Section 4-2: 베벨 공정검토 (현치두께 · 치고 시뮬레이션 — 인볼루트 공정검토와 동일 테이블) */}
        <div className="p-3 pt-2.5 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1.5">
              <div className="flex items-center gap-1 min-w-0">
                <h3 className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  공정검토 (베벨)
                </h3>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  현치두께·치고
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleProcessSim}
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
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded border transition-colors cursor-pointer ${
                    processSimActive
                      ? 'shadow-xs hover:opacity-90'
                      : 'bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                  title="검토 형상과 기존 형상을 2D/3D 베벨 기어에 동시 중첩 표시"
                >
                  <Layers className="w-3 h-3" />
                  <span>시뮬레이션</span>
                </button>
                {hasBevelReviewDiff && (
                  <button
                    type="button"
                    onClick={onResetBevelReview}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10.5px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                    title="공정검토 초기화"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full table-fixed text-[11px] border-collapse">
                <colgroup>
                  <col className="w-[26%]" />
                  <col className="w-[27%]" />
                  <col className="w-[24%]" />
                  <col className="w-[23%]" />
                </colgroup>
                <thead>
                  <tr className="agear-sheet-thead text-[10px] font-semibold">
                    <th className="py-1.5 px-1 text-center border-r border-white/15">항목</th>
                    <th className="py-1.5 px-1 text-center border-r border-white/15">검토</th>
                    <th className="py-1.5 px-1 text-center border-r border-white/15">기존</th>
                    <th className="py-1.5 px-1 text-center">차이</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      key: 'thickness' as const,
                      label: '현치두께',
                      reviewVal: activeReviewChordal,
                      baseVal: baseChordal,
                      decimals: 3,
                    },
                    {
                      key: 'depth' as const,
                      label: '치고 (h)',
                      reviewVal: activeReviewDepth,
                      baseVal: baseDepth,
                      decimals: 3,
                    },
                  ].map((row, rIdx) => {
                    const diff = row.reviewVal - row.baseVal;
                    const changed = Math.abs(diff) > 1e-5;
                    const diffStr = !changed
                      ? (0).toFixed(row.decimals)
                      : `${diff > 0 ? '+' : ''}${diff.toFixed(row.decimals)}`;
                    return (
                      <tr
                        key={row.key}
                        className="excel-nav-row border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="h-[25px] px-1.5 border-r border-slate-200 dark:border-slate-800 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap overflow-hidden">
                          <span className="truncate block">{row.label}</span>
                        </td>
                        <td className="h-[25px] p-0 border-r border-slate-200 dark:border-slate-800">
                          <CalcNumberInput
                            value={Number(row.reviewVal.toFixed(row.decimals))}
                            step={0.05}
                            min={0.1}
                            decimals={row.decimals}
                            excelCell={{ grid: 'bevel-review', row: 5 + rIdx, col: 0 }}
                            onCommit={(v) =>
                              onChangeBevelReview(
                                row.key,
                                typeof v === 'number' && Math.abs(v - row.baseVal) >= 1e-5 ? v : null
                              )
                            }
                            className={`w-full h-full min-h-[25px] text-right px-1.5 text-[11px] font-mono-num border-0 rounded-none focus:outline-none focus:bg-blue-50/50 dark:focus:bg-sky-950/35 ${
                              changed
                                ? 'bg-sky-50/80 dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 font-semibold'
                                : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                            }`}
                          />
                        </td>
                        <td className="h-[25px] px-1.5 border-r border-slate-200 dark:border-slate-800 text-right font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {row.baseVal.toFixed(row.decimals)}
                        </td>
                        <td
                          className={`h-[25px] px-1.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                            !changed
                              ? 'text-slate-400 dark:text-slate-500'
                              : diff > 0
                              ? 'text-[#1E3A5F] dark:text-sky-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {diffStr}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <p className="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500 leading-tight truncate">
            베벨기어 전용 검토 · Pin/걸치기 대신 평균치폭 현치두께로 비교
          </p>
        </div>
      </div>
    </div>
    </div>
  );
};
