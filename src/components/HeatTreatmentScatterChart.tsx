import React, { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { GearPart, HeatTreatmentEntry } from '../types/gear';

interface HeatTreatmentScatterChartProps {
  gears: GearPart[];
}

type ChartViewMode = 'delta' | 'stage';
type DisplayUnit = 'μm' | 'mm';
type DeltaSeriesKey = 'dHT' | 'dMach' | 'dTot';

interface NormalizedHeatPoint {
  key: string;
  index: number;
  gearId: string;
  gearName: string;
  partNumber?: string;
  entry: HeatTreatmentEntry;
  beforeRaw: number | null;
  afterRaw: number | null;
  machRaw: number | null;
  dHTUm: number | null;
  dMachUm: number | null;
  dTotUm: number | null;
}

interface HoveredScatterItem {
  point: NormalizedHeatPoint;
  seriesLabel: string;
  valueUm: number;
  cx: number;
  cy: number;
  accentColor: string;
}

const DELTA_SERIES: Array<{
  key: DeltaSeriesKey;
  label: string;
  shortLabel: string;
  color: string;
  shape: 'circle' | 'diamond' | 'triangle';
  dashArray?: string;
}> = [
  {
    key: 'dHT',
    label: '열처리 변화량 (후−전)',
    shortLabel: 'ΔHT (후−전)',
    color: '#d97706',
    shape: 'circle',
  },
  {
    key: 'dMach',
    label: '가공 제거량 (가공−후)',
    shortLabel: 'Δ가공 (가공−후)',
    color: '#2563eb',
    shape: 'diamond',
    dashArray: '5 3',
  },
  {
    key: 'dTot',
    label: '총 변화량 (가공−전)',
    shortLabel: 'Δ총합 (가공−전)',
    color: '#059669',
    shape: 'triangle',
    dashArray: '2 3',
  },
];

const STAGE_PALETTE = [
  '#2563eb',
  '#d97706',
  '#059669',
  '#dc2626',
  '#0891b2',
  '#4f46e5',
  '#ca8a04',
  '#0d9488',
];

function toUm(val: number, unit: 'mm' | 'μm'): number {
  return unit === 'mm' ? val * 1000 : val;
}

function formatFromUm(valUm: number, displayUnit: DisplayUnit, signed = true): string {
  const converted = displayUnit === 'mm' ? valUm / 1000 : valUm;
  const decimals = displayUnit === 'mm' ? 3 : 1;
  const fixed = Math.abs(converted) < 1e-9 ? (0).toFixed(decimals) : converted.toFixed(decimals);
  const prefix = signed && converted > 1e-9 ? '+' : '';
  return `${prefix}${fixed} ${displayUnit}`;
}

function formatRaw(val: number | null, unit: 'mm' | 'μm'): string {
  if (val === null || !Number.isFinite(val)) return '-';
  const decimals = unit === 'mm' ? 3 : 1;
  return `${val.toFixed(decimals)} ${unit}`;
}

function computeNiceTicks(minVal: number, maxVal: number, targetCount = 5): number[] {
  const safeMin = Math.min(minVal, 0);
  const safeMax = Math.max(maxVal, 0);
  const rawSpan = safeMax - safeMin;
  if (rawSpan < 1e-6) {
    return [-10, -5, 0, 5, 10];
  }
  const paddedSpan = rawSpan * 1.18;
  const roughStep = paddedSpan / targetCount;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceStep = mag;
  if (norm <= 1.2) niceStep = 1 * mag;
  else if (norm <= 2.2) niceStep = 2 * mag;
  else if (norm <= 2.8) niceStep = 2.5 * mag;
  else if (norm <= 5.5) niceStep = 5 * mag;
  else niceStep = 10 * mag;

  const tickMin = Math.floor((safeMin - rawSpan * 0.08) / niceStep) * niceStep;
  const tickMax = Math.ceil((safeMax + rawSpan * 0.08) / niceStep) * niceStep;

  const ticks: number[] = [];
  for (let v = tickMin; v <= tickMax + niceStep * 0.25; v += niceStep) {
    const clean = Math.abs(v) < niceStep * 1e-4 ? 0 : Number(v.toFixed(6));
    ticks.push(clean);
  }
  if (!ticks.includes(0)) {
    ticks.push(0);
    ticks.sort((a, b) => a - b);
  }
  return ticks;
}

function renderScatterMarker(
  shape: 'circle' | 'diamond' | 'triangle',
  cx: number,
  cy: number,
  size: number,
  fill: string,
  isHovered: boolean
) {
  const r = isHovered ? size + 1.8 : size;
  if (shape === 'circle') {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={fill}
        stroke="#ffffff"
        strokeWidth={1.5}
        className="transition-transform duration-150"
      />
    );
  }
  if (shape === 'diamond') {
    const d = r + 1.2;
    const pts = `${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`;
    return <polygon points={pts} fill={fill} stroke="#ffffff" strokeWidth={1.5} />;
  }
  const h = r + 1.4;
  const pts = `${cx},${cy - h} ${cx + h * 0.95},${cy + h * 0.78} ${cx - h * 0.95},${cy + h * 0.78}`;
  return <polygon points={pts} fill={fill} stroke="#ffffff" strokeWidth={1.5} />;
}

export const HeatTreatmentScatterChart: React.FC<HeatTreatmentScatterChartProps> = ({ gears }) => {
  const [isHidden, setIsHidden] = useState<boolean>(false);
  const [selectedGearFilter, setSelectedGearFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<ChartViewMode>('delta');
  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>('μm');
  const [showTrendLines, setShowTrendLines] = useState<boolean>(true);
  const [visibleSeries, setVisibleSeries] = useState<Record<DeltaSeriesKey, boolean>>({
    dHT: true,
    dMach: true,
    dTot: true,
  });
  const [hovered, setHovered] = useState<HoveredScatterItem | null>(null);

  const filteredGears = useMemo(() => {
    if (selectedGearFilter === 'ALL') return gears;
    return gears.filter((g) => g.id === selectedGearFilter);
  }, [gears, selectedGearFilter]);

  // Reset filter gracefully if selected gear was deleted
  const effectiveGearFilter =
    selectedGearFilter === 'ALL' || gears.some((g) => g.id === selectedGearFilter)
      ? selectedGearFilter
      : 'ALL';

  const points = useMemo<NormalizedHeatPoint[]>(() => {
    const list: NormalizedHeatPoint[] = [];
    const sourceGears =
      effectiveGearFilter === 'ALL'
        ? gears
        : gears.filter((g) => g.id === effectiveGearFilter);

    sourceGears.forEach((g) => {
      g.heatEntries.forEach((entry) => {
        const b = entry.beforeHT === '' ? null : Number(entry.beforeHT);
        const a = entry.afterHT === '' ? null : Number(entry.afterHT);
        const m = entry.afterMachining === '' ? null : Number(entry.afterMachining);
        const validB = b !== null && Number.isFinite(b) ? b : null;
        const validA = a !== null && Number.isFinite(a) ? a : null;
        const validM = m !== null && Number.isFinite(m) ? m : null;

        const dHTUm =
          validB !== null && validA !== null ? toUm(validA - validB, entry.unit) : null;
        const dMachUm =
          validA !== null && validM !== null ? toUm(validM - validA, entry.unit) : null;
        const dTotUm =
          validB !== null && validM !== null ? toUm(validM - validB, entry.unit) : null;

        if (dHTUm !== null || dMachUm !== null || dTotUm !== null) {
          list.push({
            key: `${g.id}::${entry.id}`,
            index: list.length,
            gearId: g.id,
            gearName: g.gearName,
            partNumber: g.partNumber,
            entry,
            beforeRaw: validB,
            afterRaw: validA,
            machRaw: validM,
            dHTUm,
            dMachUm,
            dTotUm,
          });
        }
      });
    });
    return list;
  }, [gears, effectiveGearFilter]);

  const stats = useMemo(() => {
    const dHTVals = points.map((p) => p.dHTUm).filter((v): v is number => v !== null);
    const dTotVals = points.map((p) => p.dTotUm).filter((v): v is number => v !== null);
    const avgHT =
      dHTVals.length > 0 ? dHTVals.reduce((acc, v) => acc + v, 0) / dHTVals.length : null;
    const avgTot =
      dTotVals.length > 0 ? dTotVals.reduce((acc, v) => acc + v, 0) / dTotVals.length : null;

    let maxAbsHTPoint: { valueUm: number; label: string } | null = null;
    for (const p of points) {
      if (p.dHTUm === null) continue;
      if (!maxAbsHTPoint || Math.abs(p.dHTUm) > Math.abs(maxAbsHTPoint.valueUm)) {
        maxAbsHTPoint = { valueUm: p.dHTUm, label: p.entry.label };
      }
    }

    const totalPlotCount = points.reduce(
      (sum, p) =>
        sum +
        (p.dHTUm !== null ? 1 : 0) +
        (p.dMachUm !== null ? 1 : 0) +
        (p.dTotUm !== null ? 1 : 0),
      0
    );

    return { avgHT, avgTot, maxAbsHTPoint, totalPlotCount };
  }, [points]);

  // SVG Chart Geometry
  const SVG_W = 920;
  const SVG_H = 330;
  const PAD = { top: 26, right: 28, bottom: 64, left: 74 };
  const plotW = SVG_W - PAD.left - PAD.right;
  const plotH = SVG_H - PAD.top - PAD.bottom;

  const { yTicks, yMin, yMax } = useMemo(() => {
    const values: number[] = [0];
    if (viewMode === 'delta') {
      points.forEach((p) => {
        if (visibleSeries.dHT && p.dHTUm !== null) values.push(p.dHTUm);
        if (visibleSeries.dMach && p.dMachUm !== null) values.push(p.dMachUm);
        if (visibleSeries.dTot && p.dTotUm !== null) values.push(p.dTotUm);
      });
    } else {
      points.forEach((p) => {
        if (p.dHTUm !== null) values.push(p.dHTUm);
        if (p.dTotUm !== null) values.push(p.dTotUm);
      });
    }
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const ticks = computeNiceTicks(minVal, maxVal, 5);
    return {
      yTicks: ticks,
      yMin: ticks[0],
      yMax: ticks[ticks.length - 1],
    };
  }, [points, viewMode, visibleSeries]);

  const mapY = (valUm: number): number => {
    const span = yMax - yMin || 1;
    const ratio = (valUm - yMin) / span;
    return PAD.top + plotH - ratio * plotH;
  };

  const mapDeltaX = (idx: number, seriesOffsetPx = 0): number => {
    if (points.length <= 1) return PAD.left + plotW / 2 + seriesOffsetPx;
    const usableW = plotW - 60;
    const step = usableW / (points.length - 1);
    return PAD.left + 30 + idx * step + seriesOffsetPx;
  };

  const stageAnchors = useMemo(
    () => [
      { key: 'before', label: '열처리 전 (기준 0)', x: PAD.left + plotW * 0.14 },
      { key: 'after', label: '열처리 후 (후−전)', x: PAD.left + plotW * 0.5 },
      { key: 'mach', label: '가공 후 (가공−전)', x: PAD.left + plotW * 0.86 },
    ],
    [plotW]
  );

  const toggleSeries = (key: DeltaSeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.dHT && !next.dMach && !next.dTot) return prev;
      return next;
    });
  };

  const zeroY = mapY(0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Header & Controls */}
      <div
        className={`px-4 py-3 bg-slate-50/70 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-3 ${
          isHidden ? '' : 'border-b border-slate-200 dark:border-slate-800'
        }`}
      >
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            열처리 변화량 추이 산점도
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isHidden ? (
              <span>산점도가 숨겨져 있습니다 (측정 항목 {points.length}건)</span>
            ) : (
              <>
                측정 항목 {points.length}건
                <span aria-hidden="true" className="mx-1.5">·</span>
                표시 단위 {displayUnit} (mm / μm 혼합 데이터 자동 환산)
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isHidden && (
            <>
              {/* Gear Filter */}
              <select
            value={effectiveGearFilter}
            onChange={(e) => {
              setSelectedGearFilter(e.target.value);
              setHovered(null);
            }}
            aria-label="차트 대상 부품 필터"
            className="max-w-[210px] truncate px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">전체 부품 ({gears.length}개)</option>
            {gears.map((g) => (
              <option key={g.id} value={g.id}>
                {g.partNumber ? `[${g.partNumber}] ` : ''}
                {g.gearName} ({g.heatEntries.length})
              </option>
            ))}
          </select>

          {/* View Mode Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setViewMode('delta');
                setHovered(null);
              }}
              style={viewMode === 'delta' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'delta'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              변화량 산점도 (Δ)
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('stage');
                setHovered(null);
              }}
              style={viewMode === 'stage' ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'stage'
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              공정 추이 (전→후→가공)
            </button>
          </div>

          {/* Unit Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(['μm', 'mm'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setDisplayUnit(u)}
                style={displayUnit === u ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-2 py-1 text-xs font-mono-num font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  displayUnit === u
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

              {/* Trend Line Toggle */}
              <button
                type="button"
                onClick={() => setShowTrendLines((v) => !v)}
                style={showTrendLines ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' } : undefined}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showTrendLines
                    ? 'text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                추세선 {showTrendLines ? 'ON' : 'OFF'}
              </button>
            </>
          )}

          {/* Hide / Show Scatter Chart Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsHidden((v) => !v);
              setHovered(null);
            }}
            aria-expanded={!isHidden}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{isHidden ? '산점도 보기' : '숨기기'}</span>
          </button>
        </div>
      </div>

      {!isHidden && (
        <>
          {/* Quantitative Precision Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">유효 데이터 포인트</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {stats.totalPlotCount}점{' '}
            <span className="text-[11px] font-normal text-slate-400">
              ({filteredGears.length}개 부품)
            </span>
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">평균 열처리 변화량 (후−전)</div>
          <div
            className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
              stats.avgHT === null
                ? 'text-slate-400'
                : stats.avgHT > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : stats.avgHT < 0
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {stats.avgHT !== null ? formatFromUm(stats.avgHT, displayUnit) : '-'}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">최대 열처리 변형 (|ΔHT|)</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {stats.maxAbsHTPoint ? (
              <>
                <span
                  className={
                    stats.maxAbsHTPoint.valueUm >= 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-blue-600 dark:text-blue-400'
                  }
                >
                  {formatFromUm(stats.maxAbsHTPoint.valueUm, displayUnit)}
                </span>
                <span className="text-[11px] font-sans font-normal text-slate-400 ml-1.5">
                  {stats.maxAbsHTPoint.label}
                </span>
              </>
            ) : (
              <span className="text-slate-400">-</span>
            )}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">평균 총 변화량 (가공−전)</div>
          <div
            className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
              stats.avgTot === null
                ? 'text-slate-400'
                : stats.avgTot > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : stats.avgTot < 0
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {stats.avgTot !== null ? formatFromUm(stats.avgTot, displayUnit) : '-'}
          </div>
        </div>
      </div>

      {/* Main Chart Body */}
      <div className="p-4">
        {points.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              시각화할 열처리 변화량 데이터가 없습니다.
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              상단 표에서 각 부품의 열처리 전 · 열처리 후 · 가공 후 수치를 2개 이상 입력하면 변화 추이 산점도가 자동으로 그려집니다.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Interactive Legend */}
            {viewMode === 'delta' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  {DELTA_SERIES.map((s) => {
                    const active = visibleSeries[s.key];
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => toggleSeries(s.key)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'text-slate-800 dark:text-slate-200 opacity-100'
                            : 'text-slate-400 dark:text-slate-600 opacity-50 line-through'
                        }`}
                      >
                        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                          {renderScatterMarker(s.shape, 7, 7, 4.2, s.color, false)}
                        </svg>
                        <span>{s.label}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-slate-400">
                  포인트에 마우스를 올리면 상세 실측치와 변화량을 확인할 수 있습니다.
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {points.slice(0, 8).map((p, idx) => (
                    <span
                      key={p.key}
                      className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                        <circle cx="5" cy="5" r="4" fill={STAGE_PALETTE[idx % STAGE_PALETTE.length]} />
                      </svg>
                      <span className="max-w-[140px] truncate">
                        {effectiveGearFilter === 'ALL' ? `${p.gearName} · ` : ''}
                        {p.entry.label}
                      </span>
                    </span>
                  ))}
                  {points.length > 8 && (
                    <span className="text-[11px] text-slate-400">+{points.length - 8}건</span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400">
                  열처리 전(0 기준) 대비 각 공정 단계의 상대 치수 변화량
                </span>
              </div>
            )}

            {/* SVG Canvas + Floating HUD Tooltip */}
            <div
              className="relative w-full overflow-x-auto"
              onMouseLeave={() => setHovered(null)}
            >
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full min-w-[640px] h-auto select-none cursor-crosshair"
                role="img"
                aria-label="열처리 변화량 추이 산점도 차트"
              >
                {/* Horizontal Gridlines & Y-Axis Ticks */}
                {yTicks.map((tick) => {
                  const y = mapY(tick);
                  const isZero = Math.abs(tick) < 1e-6;
                  const tickDisplay =
                    displayUnit === 'mm' ? (tick / 1000).toFixed(3) : tick.toFixed(0);
                  return (
                    <g key={tick}>
                      <line
                        x1={PAD.left}
                        x2={SVG_W - PAD.right}
                        y1={y}
                        y2={y}
                        stroke={isZero ? 'currentColor' : 'currentColor'}
                        strokeOpacity={isZero ? 0.45 : 0.12}
                        strokeWidth={isZero ? 1.25 : 1}
                        strokeDasharray={isZero ? '5 3' : undefined}
                        className={
                          isZero
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-slate-400 dark:text-slate-600'
                        }
                      />
                      <text
                        x={PAD.left - 10}
                        y={y + 4}
                        textAnchor="end"
                        className={`text-[11px] font-mono fill-current ${
                          isZero
                            ? 'text-slate-700 dark:text-slate-200 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tick > 0 ? `+${tickDisplay}` : tickDisplay}
                      </text>
                    </g>
                  );
                })}

                {/* Y-Axis Title */}
                <text
                  x={16}
                  y={PAD.top + plotH / 2}
                  transform={`rotate(-90 16 ${PAD.top + plotH / 2})`}
                  textAnchor="middle"
                  className="text-[11px] font-mono font-semibold fill-current text-slate-500 dark:text-slate-400"
                >
                  변화량 ({displayUnit})
                </text>

                {/* Axes Frame */}
                <line
                  x1={PAD.left}
                  x2={PAD.left}
                  y1={PAD.top}
                  y2={PAD.top + plotH}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  className="text-slate-400 dark:text-slate-600"
                />
                <line
                  x1={PAD.left}
                  x2={SVG_W - PAD.right}
                  y1={PAD.top + plotH}
                  y2={PAD.top + plotH}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  className="text-slate-400 dark:text-slate-600"
                />

                {/* Zero label on right edge */}
                <text
                  x={SVG_W - PAD.right + 4}
                  y={zeroY + 3.5}
                  className="text-[10px] font-mono fill-current text-slate-400"
                >
                  0
                </text>

                {/* Hover Crosshair */}
                {hovered && (
                  <g pointerEvents="none">
                    <line
                      x1={hovered.cx}
                      x2={hovered.cx}
                      y1={PAD.top}
                      y2={PAD.top + plotH}
                      stroke={hovered.accentColor}
                      strokeOpacity={0.35}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <line
                      x1={PAD.left}
                      x2={SVG_W - PAD.right}
                      y1={hovered.cy}
                      y2={hovered.cy}
                      stroke={hovered.accentColor}
                      strokeOpacity={0.35}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  </g>
                )}

                {/* VIEW MODE 1: Delta Scatter Across Measurement Entries */}
                {viewMode === 'delta' && (
                  <g>
                    {/* Vertical guide ticks & X-Axis labels */}
                    {points.map((p, idx) => {
                      const cx = mapDeltaX(idx, 0);
                      const shortItem =
                        p.entry.label.length > 11
                          ? `${p.entry.label.slice(0, 10)}…`
                          : p.entry.label;
                      const shortGear =
                        p.gearName.length > 11 ? `${p.gearName.slice(0, 10)}…` : p.gearName;
                      return (
                        <g key={`x-${p.key}`}>
                          <line
                            x1={cx}
                            x2={cx}
                            y1={PAD.top}
                            y2={PAD.top + plotH}
                            stroke="currentColor"
                            strokeOpacity={0.07}
                            className="text-slate-400 dark:text-slate-600"
                          />
                          <line
                            x1={cx}
                            x2={cx}
                            y1={PAD.top + plotH}
                            y2={PAD.top + plotH + 5}
                            stroke="currentColor"
                            strokeOpacity={0.35}
                            className="text-slate-400 dark:text-slate-500"
                          />
                          <text
                            x={cx}
                            y={PAD.top + plotH + 18}
                            textAnchor="middle"
                            className="text-[10px] font-mono font-semibold fill-current text-slate-600 dark:text-slate-300"
                          >
                            #{idx + 1}
                          </text>
                          <text
                            x={cx}
                            y={PAD.top + plotH + 32}
                            textAnchor="middle"
                            className="text-[10px] fill-current text-slate-500 dark:text-slate-400"
                          >
                            {shortItem}
                          </text>
                          {effectiveGearFilter === 'ALL' && (
                            <text
                              x={cx}
                              y={PAD.top + plotH + 45}
                              textAnchor="middle"
                              className="text-[9px] fill-current text-slate-400 dark:text-slate-500"
                            >
                              {shortGear}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* Trend Lines (optional) */}
                    {showTrendLines &&
                      DELTA_SERIES.map((series, sIdx) => {
                        if (!visibleSeries[series.key]) return null;
                        const offsetPx = (sIdx - 1) * 7;
                        const coords = points
                          .map((p, idx) => {
                            const val =
                              series.key === 'dHT'
                                ? p.dHTUm
                                : series.key === 'dMach'
                                  ? p.dMachUm
                                  : p.dTotUm;
                            if (val === null) return null;
                            return `${mapDeltaX(idx, offsetPx).toFixed(1)},${mapY(val).toFixed(1)}`;
                          })
                          .filter((c): c is string => c !== null);

                        if (coords.length < 2) return null;
                        return (
                          <polyline
                            key={`line-${series.key}`}
                            fill="none"
                            stroke={series.color}
                            strokeWidth={1.75}
                            strokeOpacity={0.55}
                            strokeDasharray={series.dashArray}
                            points={coords.join(' ')}
                            pointerEvents="none"
                          />
                        );
                      })}

                    {/* Scatter Markers */}
                    {DELTA_SERIES.map((series, sIdx) => {
                      if (!visibleSeries[series.key]) return null;
                      const offsetPx = (sIdx - 1) * 7;
                      return points.map((p, idx) => {
                        const val =
                          series.key === 'dHT'
                            ? p.dHTUm
                            : series.key === 'dMach'
                              ? p.dMachUm
                              : p.dTotUm;
                        if (val === null) return null;
                        const cx = mapDeltaX(idx, offsetPx);
                        const cy = mapY(val);
                        const isHovered =
                          hovered?.point.key === p.key && hovered?.seriesLabel === series.label;
                        return (
                          <g
                            key={`pt-${series.key}-${p.key}`}
                            onMouseEnter={() =>
                              setHovered({
                                point: p,
                                seriesLabel: series.label,
                                valueUm: val,
                                cx,
                                cy,
                                accentColor: series.color,
                              })
                            }
                            className="cursor-pointer"
                          >
                            {isHovered && (
                              <circle
                                cx={cx}
                                cy={cy}
                                r={11}
                                fill={series.color}
                                fillOpacity={0.18}
                              />
                            )}
                            <circle cx={cx} cy={cy} r={12} fill="transparent" />
                            {renderScatterMarker(series.shape, cx, cy, 5.2, series.color, isHovered)}
                          </g>
                        );
                      });
                    })}
                  </g>
                )}

                {/* VIEW MODE 2: Process Stage Trajectory Scatter (열처리 전 → 후 → 가공 후) */}
                {viewMode === 'stage' && (
                  <g>
                    {stageAnchors.map((st) => (
                      <g key={st.key}>
                        <line
                          x1={st.x}
                          x2={st.x}
                          y1={PAD.top}
                          y2={PAD.top + plotH}
                          stroke="currentColor"
                          strokeOpacity={0.14}
                          strokeDasharray="3 3"
                          className="text-slate-400 dark:text-slate-600"
                        />
                        <text
                          x={st.x}
                          y={PAD.top + plotH + 22}
                          textAnchor="middle"
                          className="text-[11px] font-semibold fill-current text-slate-700 dark:text-slate-300"
                        >
                          {st.label}
                        </text>
                      </g>
                    ))}

                    {points.map((p, idx) => {
                      const color = STAGE_PALETTE[idx % STAGE_PALETTE.length];
                      const jitter =
                        points.length > 1
                          ? ((idx - (points.length - 1) / 2) / Math.max(points.length - 1, 1)) * 34
                          : 0;
                      const stageNodes: Array<{
                        stageLabel: string;
                        x: number;
                        y: number;
                        valUm: number;
                      }> = [];

                      if (p.beforeRaw !== null) {
                        stageNodes.push({
                          stageLabel: '열처리 전 (기준 0)',
                          x: stageAnchors[0].x + jitter,
                          y: mapY(0),
                          valUm: 0,
                        });
                      }
                      if (p.dHTUm !== null) {
                        stageNodes.push({
                          stageLabel: '열처리 후 변화량 (후−전)',
                          x: stageAnchors[1].x + jitter,
                          y: mapY(p.dHTUm),
                          valUm: p.dHTUm,
                        });
                      }
                      if (p.dTotUm !== null) {
                        stageNodes.push({
                          stageLabel: '가공 후 총 변화량 (가공−전)',
                          x: stageAnchors[2].x + jitter,
                          y: mapY(p.dTotUm),
                          valUm: p.dTotUm,
                        });
                      }

                      const isPointHighlighted = hovered?.point.key === p.key;

                      return (
                        <g key={`stage-${p.key}`}>
                          {showTrendLines && stageNodes.length >= 2 && (
                            <polyline
                              fill="none"
                              stroke={color}
                              strokeWidth={isPointHighlighted ? 2.4 : 1.5}
                              strokeOpacity={hovered && !isPointHighlighted ? 0.22 : 0.72}
                              points={stageNodes
                                .map((n) => `${n.x.toFixed(1)},${n.y.toFixed(1)}`)
                                .join(' ')}
                              pointerEvents="none"
                            />
                          )}
                          {stageNodes.map((n, nIdx) => {
                            const isNodeHovered =
                              isPointHighlighted && hovered?.seriesLabel === n.stageLabel;
                            return (
                              <g
                                key={`${p.key}-st-${nIdx}`}
                                onMouseEnter={() =>
                                  setHovered({
                                    point: p,
                                    seriesLabel: n.stageLabel,
                                    valueUm: n.valUm,
                                    cx: n.x,
                                    cy: n.y,
                                    accentColor: color,
                                  })
                                }
                                className="cursor-pointer"
                              >
                                {isNodeHovered && (
                                  <circle
                                    cx={n.x}
                                    cy={n.y}
                                    r={11}
                                    fill={color}
                                    fillOpacity={0.2}
                                  />
                                )}
                                <circle cx={n.x} cy={n.y} r={12} fill="transparent" />
                                <circle
                                  cx={n.x}
                                  cy={n.y}
                                  r={isNodeHovered ? 6.5 : 5}
                                  fill={color}
                                  fillOpacity={hovered && !isPointHighlighted ? 0.35 : 1}
                                  stroke="#ffffff"
                                  strokeWidth={1.5}
                                />
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}
                  </g>
                )}
              </svg>

              {/* Floating Monospace Inspection Tooltip */}
              {hovered && (
                <div
                  style={{
                    left:
                      hovered.cx > SVG_W * 0.62
                        ? `${Math.max(2, ((hovered.cx - 255) / SVG_W) * 100)}%`
                        : `${Math.min(72, ((hovered.cx + 16) / SVG_W) * 100)}%`,
                    top: `${Math.max(4, Math.min(54, ((hovered.cy - 20) / SVG_H) * 100))}%`,
                  }}
                  className="pointer-events-none absolute z-20 w-60 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg px-3 py-2.5 text-[11px] backdrop-blur-xs"
                >
                  <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {hovered.point.entry.batchNo ? `[${hovered.point.entry.batchNo}] ` : ''}
                    {hovered.point.entry.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {hovered.point.partNumber ? `[${hovered.point.partNumber}] ` : ''}
                    {hovered.point.gearName} · 원본 단위 {hovered.point.entry.unit}
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400 font-sans">
                        {hovered.seriesLabel}
                      </span>
                      <span className="font-bold" style={{ color: hovered.accentColor }}>
                        {formatFromUm(hovered.valueUm, displayUnit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-sans">열처리 전</span>
                      <span className="text-slate-700 dark:text-slate-200">
                        {formatRaw(hovered.point.beforeRaw, hovered.point.entry.unit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-sans">열처리 후</span>
                      <span className="text-slate-700 dark:text-slate-200">
                        {formatRaw(hovered.point.afterRaw, hovered.point.entry.unit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-sans">가공 후</span>
                      <span className="text-slate-700 dark:text-slate-200">
                        {formatRaw(hovered.point.machRaw, hovered.point.entry.unit)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
};
