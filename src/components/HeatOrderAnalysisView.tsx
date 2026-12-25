import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, Layers } from 'lucide-react';
import { GearPart, HeatTreatmentEntry } from '../types/gear';

export type HeatAnalysisMetric = 'dHT' | 'dMach' | 'dTot';

export interface HeatAnalysisOrderGroup {
  key: string;
  batchNo: string;
  changeNote: string;
  items: Array<{
    entry: HeatTreatmentEntry;
    pinCode: string;
  }>;
}

interface HeatOrderAnalysisViewProps {
  gear: GearPart;
  orderGroups: HeatAnalysisOrderGroup[];
  toleranceMm?: number;
  toleranceUm?: number;
  onJumpToOrder?: (orderKey: string) => void;
}

interface MatrixRow {
  rowKey: string;
  pinCode: string;
  label: string;
  unit: 'mm' | 'μm';
  requiredSpec: string;
  byOrder: Record<
    string,
    {
      beforeHT: number | null;
      afterHT: number | null;
      afterMachining: number | null;
      dHT: number | null;
      dMach: number | null;
      dTot: number | null;
    }
  >;
}

const METRIC_OPTIONS: Array<{ key: HeatAnalysisMetric; label: string; desc: string }> = [
  { key: 'dHT', label: 'ΔHT (열처리 변화)', desc: '열처리후 − 열처리전' },
  { key: 'dMach', label: 'Δ가공 (가공 변화)', desc: '가공후 − 열처리후' },
  { key: 'dTot', label: 'Δ총합 (최종 변화)', desc: '가공후 − 열처리전' },
];

export function resolveHeatToleranceThreshold(
  unit: 'mm' | 'μm',
  toleranceMm?: number,
  toleranceUm?: number
): number | null {
  if (unit === 'mm') {
    return typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm > 0
      ? toleranceMm
      : null;
  }
  if (typeof toleranceUm === 'number' && Number.isFinite(toleranceUm) && toleranceUm > 0) {
    return toleranceUm;
  }
  if (typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm > 0) {
    return toleranceMm * 1000;
  }
  return null;
}

export function isHeatDeltaExceeded(
  value: number | null,
  unit: 'mm' | 'μm',
  toleranceMm?: number,
  toleranceUm?: number
): boolean {
  if (value === null || !Number.isFinite(value)) return false;
  const limit = resolveHeatToleranceThreshold(unit, toleranceMm, toleranceUm);
  if (limit === null) return false;
  return Math.abs(value) >= limit - 1e-9;
}

function formatDeltaNum(value: number | null, unit: 'mm' | 'μm'): string {
  if (value === null || !Number.isFinite(value)) return '-';
  const fixed = Math.abs(value) < 1e-9 ? '0' : value.toFixed(unit === 'mm' ? 3 : 1);
  return value > 0 ? `+${fixed}` : fixed;
}

function formatPlainNum(value: number | null, unit: 'mm' | 'μm'): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return value.toFixed(unit === 'mm' ? 3 : 1);
}

export const HeatOrderAnalysisView: React.FC<HeatOrderAnalysisViewProps> = ({
  gear,
  orderGroups,
  toleranceMm,
  toleranceUm,
  onJumpToOrder,
}) => {
  const [metric, setMetric] = useState<HeatAnalysisMetric>('dHT');
  const [selectedRowKey, setSelectedRowKey] = useState<string>('');

  // Build aligned item rows across all orders (matching by label+unit, preserving first-seen order)
  const matrixRows = useMemo<MatrixRow[]>(() => {
    const map = new Map<string, MatrixRow>();
    const rowOrder: string[] = [];

    orderGroups.forEach((group) => {
      const seenInOrder = new Map<string, number>();
      group.items.forEach(({ entry, pinCode }) => {
        const cleanLabel = entry.label.trim() || `항목 ${pinCode}`;
        const baseKey = `${cleanLabel}__${entry.unit}`;
        const dupIdx = seenInOrder.get(baseKey) || 0;
        seenInOrder.set(baseKey, dupIdx + 1);
        const rowKey = dupIdx === 0 ? baseKey : `${baseKey}__${dupIdx}`;

        if (!map.has(rowKey)) {
          map.set(rowKey, {
            rowKey,
            pinCode,
            label: cleanLabel,
            unit: entry.unit,
            requiredSpec: (entry.requiredSpec || '').trim(),
            byOrder: {},
          });
          rowOrder.push(rowKey);
        }

        const row = map.get(rowKey)!;
        if (!row.requiredSpec && (entry.requiredSpec || '').trim()) {
          row.requiredSpec = (entry.requiredSpec || '').trim();
        }

        const b = entry.beforeHT === '' ? null : Number(entry.beforeHT);
        const a = entry.afterHT === '' ? null : Number(entry.afterHT);
        const m = entry.afterMachining === '' ? null : Number(entry.afterMachining);
        row.byOrder[group.key] = {
          beforeHT: b !== null && Number.isFinite(b) ? b : null,
          afterHT: a !== null && Number.isFinite(a) ? a : null,
          afterMachining: m !== null && Number.isFinite(m) ? m : null,
          dHT: b !== null && a !== null && Number.isFinite(b) && Number.isFinite(a) ? a - b : null,
          dMach:
            a !== null && m !== null && Number.isFinite(a) && Number.isFinite(m) ? m - a : null,
          dTot: b !== null && m !== null && Number.isFinite(b) && Number.isFinite(m) ? m - b : null,
        };
      });
    });

    return rowOrder.map((k) => map.get(k)!);
  }, [orderGroups]);

  useEffect(() => {
    if (matrixRows.length === 0) {
      setSelectedRowKey('');
      return;
    }
    if (!selectedRowKey || !matrixRows.some((r) => r.rowKey === selectedRowKey)) {
      setSelectedRowKey(matrixRows[0].rowKey);
    }
  }, [matrixRows, selectedRowKey]);

  const activeRow = useMemo(
    () => matrixRows.find((r) => r.rowKey === selectedRowKey) || matrixRows[0] || null,
    [matrixRows, selectedRowKey]
  );

  // Summary metrics across all orders & items for the currently selected delta metric
  const summaryStats = useMemo(() => {
    let totalCells = 0;
    let exceededCells = 0;
    let worst: {
      absVal: number;
      val: number;
      unit: 'mm' | 'μm';
      label: string;
      orderLabel: string;
    } | null = null;

    for (const row of matrixRows) {
      for (let oIdx = 0; oIdx < orderGroups.length; oIdx += 1) {
        const group = orderGroups[oIdx];
        const cell = row.byOrder[group.key];
        const val = cell ? cell[metric] : null;
        if (val === null || !Number.isFinite(val)) continue;
        totalCells += 1;
        if (isHeatDeltaExceeded(val, row.unit, toleranceMm, toleranceUm)) {
          exceededCells += 1;
        }
        const normalizedMm = row.unit === 'μm' ? Math.abs(val) / 1000 : Math.abs(val);
        if (!worst || normalizedMm > worst.absVal) {
          worst = {
            absVal: normalizedMm,
            val,
            unit: row.unit,
            label: row.label,
            orderLabel: group.batchNo || `오더 ${oIdx + 1}`,
          };
        }
      }
    }

    return { totalCells, exceededCells, worst };
  }, [matrixRows, orderGroups, metric, toleranceMm, toleranceUm]);

  // Chart data for the active measurement item across all orders
  const chartModel = useMemo(() => {
    if (!activeRow) return null;
    const points = orderGroups.map((group, idx) => {
      const cell = activeRow.byOrder[group.key];
      const value = cell ? cell[metric] : null;
      return {
        orderKey: group.key,
        orderLabel: group.batchNo || `오더 ${idx + 1}`,
        changeNote: group.changeNote,
        value,
        exceeded: isHeatDeltaExceeded(value, activeRow.unit, toleranceMm, toleranceUm),
      };
    });

    const tolLimit = resolveHeatToleranceThreshold(activeRow.unit, toleranceMm, toleranceUm);
    const numericVals = points
      .map((p) => p.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const maxAbsData = numericVals.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
    const baseScale = Math.max(
      maxAbsData * 1.25,
      tolLimit !== null ? tolLimit * 1.25 : 0,
      activeRow.unit === 'mm' ? 0.05 : 10
    );

    const avg =
      numericVals.length > 0
        ? numericVals.reduce((sum, v) => sum + v, 0) / numericVals.length
        : null;
    const min = numericVals.length > 0 ? Math.min(...numericVals) : null;
    const max = numericVals.length > 0 ? Math.max(...numericVals) : null;

    return { points, tolLimit, maxAbs: baseScale, avg, min, max };
  }, [activeRow, orderGroups, metric, toleranceMm, toleranceUm]);

  const hasToleranceConfigured =
    (typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm > 0) ||
    (typeof toleranceUm === 'number' && Number.isFinite(toleranceUm) && toleranceUm > 0);

  if (orderGroups.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-14 px-4 text-center space-y-2">
        <BarChart3 className="w-6 h-6 text-slate-300 dark:text-slate-600" />
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          분석할 오더 데이터가 없습니다.
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          입력 시트에서 오더와 측정값을 입력하면 오더별 변화량을 비교 분석할 수 있습니다.
        </p>
      </div>
    );
  }

  // SVG chart dimensions
  const svgW = Math.max(560, orderGroups.length * 108 + 110);
  const svgH = 228;
  const padL = 62;
  const padR = 24;
  const padT = 22;
  const padB = 46;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const zeroY = padT + plotH / 2;

  const mapY = (val: number, maxAbs: number) => zeroY - (val / maxAbs) * (plotH / 2);

  return (
    <div className="flex-1 p-3 sm:p-4 space-y-4 overflow-x-hidden">
      {/* Top Analysis Bar: Metric Switcher + KPI Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="분석 지표 선택"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {METRIC_OPTIONS.map((opt) => {
              const active = metric === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMetric(opt.key)}
                  style={active ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {METRIC_OPTIONS.find((m) => m.key === metric)?.desc}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 dark:text-slate-400">오더</span>
            <strong className="font-mono-num text-slate-900 dark:text-slate-100">
              {orderGroups.length}건
            </strong>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-slate-500 dark:text-slate-400">항목</span>
            <strong className="font-mono-num text-slate-900 dark:text-slate-100">
              {matrixRows.length}개
            </strong>
          </div>

          {hasToleranceConfigured ? (
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold ${
                summaryStats.exceededCells > 0
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {summaryStats.exceededCells > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                허용치 초과 <strong className="font-mono-num">{summaryStats.exceededCells}</strong>건
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400">
              <span>상단 허용치(Δ) 입력 시 초과 항목 빨간색 자동 판정</span>
            </div>
          )}

          {summaryStats.worst && (
            <div className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
              <span className="text-slate-400">최대 변화</span>
              <span className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[140px]">
                {summaryStats.worst.label}
              </span>
              <span className="font-mono-num font-bold text-rose-600 dark:text-rose-400">
                {formatDeltaNum(summaryStats.worst.val, summaryStats.worst.unit)}{' '}
                {summaryStats.worst.unit}
              </span>
              <span className="text-[10px] text-slate-400">({summaryStats.worst.orderLabel})</span>
            </div>
          )}
        </div>
      </div>

      {/* Order-by-Order Visual Bar & Trend Comparison Chart */}
      {activeRow && chartModel && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap mr-1">
                오더별 변화량 차트
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {matrixRows.map((row) => {
                  const selected = row.rowKey === activeRow.rowKey;
                  return (
                    <button
                      key={row.rowKey}
                      type="button"
                      onClick={() => setSelectedRowKey(row.rowKey)}
                      style={selected ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'text-white border-transparent'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      #{row.pinCode} {row.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              {activeRow.requiredSpec && (
                <span>
                  요구도{' '}
                  <strong className="text-slate-800 dark:text-slate-100">
                    {activeRow.requiredSpec}
                  </strong>
                </span>
              )}
              <span>
                평균{' '}
                <strong className="text-slate-800 dark:text-slate-100">
                  {formatDeltaNum(chartModel.avg, activeRow.unit)}
                </strong>
              </span>
              <span>
                범위{' '}
                <strong className="text-slate-800 dark:text-slate-100">
                  {formatDeltaNum(chartModel.min, activeRow.unit)} ~{' '}
                  {formatDeltaNum(chartModel.max, activeRow.unit)}
                </strong>{' '}
                {activeRow.unit}
              </span>
              {chartModel.tolLimit !== null && (
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  허용 ±{formatPlainNum(chartModel.tolLimit, activeRow.unit)} {activeRow.unit}
                </span>
              )}
            </div>
          </div>

          <div className="p-2 overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full min-w-[520px] h-[220px] select-none"
              role="img"
              aria-label={`${gear.gearName} ${activeRow.label} 오더별 변화량 차트`}
            >
              {/* Horizontal Grid Lines (+max, +half, 0, -half, -max) */}
              {[1, 0.5, 0, -0.5, -1].map((ratio) => {
                const y = zeroY - ratio * (plotH / 2);
                const tickVal = ratio * chartModel.maxAbs;
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke={ratio === 0 ? 'currentColor' : '#cbd5e1'}
                      strokeOpacity={ratio === 0 ? 0.35 : 0.45}
                      strokeWidth={ratio === 0 ? 1.25 : 0.8}
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      {ratio === 0
                        ? '0'
                        : `${tickVal > 0 ? '+' : ''}${tickVal.toFixed(
                            activeRow.unit === 'mm' ? 3 : 1
                          )}`}
                    </text>
                  </g>
                );
              })}

              {/* Tolerance Band & Dashed Threshold Lines */}
              {chartModel.tolLimit !== null && (
                <g>
                  <rect
                    x={padL}
                    y={mapY(chartModel.tolLimit, chartModel.maxAbs)}
                    width={plotW}
                    height={
                      mapY(-chartModel.tolLimit, chartModel.maxAbs) -
                      mapY(chartModel.tolLimit, chartModel.maxAbs)
                    }
                    fill="#10b981"
                    fillOpacity={0.06}
                  />
                  {[chartModel.tolLimit, -chartModel.tolLimit].map((lim, i) => {
                    const y = mapY(lim, chartModel.maxAbs);
                    return (
                      <g key={i}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={svgW - padR}
                          y2={y}
                          stroke="#e11d48"
                          strokeWidth={1.3}
                          strokeDasharray="5 3"
                        />
                        <text
                          x={svgW - padR - 4}
                          y={lim > 0 ? y - 4 : y + 11}
                          textAnchor="end"
                          className="fill-rose-600 dark:fill-rose-400 text-[9.5px] font-mono font-bold"
                        >
                          {lim > 0 ? '+' : ''}
                          {formatPlainNum(lim, activeRow.unit)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Connector Polyline Across Orders */}
              {(() => {
                const slotW = plotW / Math.max(1, chartModel.points.length);
                const validCoords = chartModel.points
                  .map((pt, idx) =>
                    pt.value !== null
                      ? `${(padL + slotW * (idx + 0.5)).toFixed(1)},${mapY(
                          pt.value,
                          chartModel.maxAbs
                        ).toFixed(1)}`
                      : null
                  )
                  .filter((c): c is string => c !== null);
                if (validCoords.length < 2) return null;
                return (
                  <polyline
                    fill="none"
                    stroke="#64748b"
                    strokeOpacity={0.45}
                    strokeWidth={1.5}
                    points={validCoords.join(' ')}
                  />
                );
              })()}

              {/* Per-Order Bars + Labels */}
              {chartModel.points.map((pt, idx) => {
                const slotW = plotW / Math.max(1, chartModel.points.length);
                const cx = padL + slotW * (idx + 0.5);
                const barW = Math.min(36, Math.max(16, slotW * 0.42));
                const val = pt.value;
                const yVal = val !== null ? mapY(val, chartModel.maxAbs) : zeroY;
                const barY = val !== null ? Math.min(zeroY, yVal) : zeroY;
                const barH = val !== null ? Math.max(2, Math.abs(zeroY - yVal)) : 0;

                const barColor = pt.exceeded
                  ? '#e11d48'
                  : hasToleranceConfigured
                  ? '#2563eb'
                  : val !== null && val > 0
                  ? '#f43f5e'
                  : val !== null && val < 0
                  ? '#2563eb'
                  : '#94a3b8';

                return (
                  <g
                    key={pt.orderKey || idx}
                    onClick={() => onJumpToOrder?.(pt.orderKey)}
                    className={onJumpToOrder ? 'cursor-pointer' : undefined}
                  >
                    {val !== null ? (
                      <>
                        <rect
                          x={cx - barW / 2}
                          y={barY}
                          width={barW}
                          height={barH}
                          rx={3}
                          fill={barColor}
                          fillOpacity={pt.exceeded ? 0.92 : 0.78}
                        />
                        <circle
                          cx={cx}
                          cy={yVal}
                          r={3.5}
                          fill={barColor}
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                        <text
                          x={cx}
                          y={val >= 0 ? barY - 6 : barY + barH + 12}
                          textAnchor="middle"
                          className={`text-[10px] font-mono font-bold ${
                            pt.exceeded
                              ? 'fill-rose-600 dark:fill-rose-400'
                              : 'fill-slate-700 dark:fill-slate-200'
                          }`}
                        >
                          {formatDeltaNum(val, activeRow.unit)}
                        </text>
                      </>
                    ) : (
                      <text
                        x={cx}
                        y={zeroY - 5}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px]"
                      >
                        -
                      </text>
                    )}

                    {/* X-axis Order Label */}
                    <text
                      x={cx}
                      y={svgH - 22}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-200 text-[10.5px] font-mono font-semibold"
                    >
                      {pt.orderLabel.length > 13
                        ? `${pt.orderLabel.slice(0, 12)}…`
                        : pt.orderLabel}
                    </text>
                    {pt.changeNote && (
                      <text
                        x={cx}
                        y={svgH - 8}
                        textAnchor="middle"
                        className="fill-slate-400 dark:fill-slate-500 text-[9px]"
                      >
                        {pt.changeNote.length > 14
                          ? `${pt.changeNote.slice(0, 13)}…`
                          : pt.changeNote}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Order-by-Order Comparison Matrix Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
            항목별 · 오더별 변화량 비교표 ({METRIC_OPTIONS.find((m) => m.key === metric)?.label})
          </span>
          <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
            행을 클릭하면 위 차트가 전환되고, 오더명을 클릭하면 입력 시트로 이동합니다.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-[11px]">
            <thead>
              <tr className="agear-sheet-thead text-[10.5px] font-semibold divide-x divide-white/15">
                <th className="py-2 px-2 w-12 text-center whitespace-nowrap">No.</th>
                <th className="py-2 px-2.5 min-w-[140px] text-left whitespace-nowrap">측정 항목</th>
                <th className="py-2 px-1.5 w-11 text-center whitespace-nowrap">단위</th>
                <th className="py-2 px-2 w-24 text-center whitespace-nowrap">요구도</th>
                {orderGroups.map((group, idx) => (
                  <th
                    key={group.key || idx}
                    className="py-2 px-2 min-w-[88px] text-center whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToOrder?.(group.key)}
                      title={
                        group.changeNote
                          ? `${group.batchNo || `오더 ${idx + 1}`} (${group.changeNote}) · 클릭하여 입력 시트로 이동`
                          : '클릭하여 입력 시트로 이동'
                      }
                      className="hover:underline cursor-pointer font-mono"
                    >
                      {group.batchNo || `오더 ${idx + 1}`}
                    </button>
                  </th>
                ))}
                <th className="py-2 px-2 w-[68px] text-center whitespace-nowrap">평균</th>
                <th className="py-2 px-2 w-[68px] text-center whitespace-nowrap">최소</th>
                <th className="py-2 px-2 w-[68px] text-center whitespace-nowrap">최대</th>
                <th className="py-2 px-2 w-[68px] text-center whitespace-nowrap">편차(R)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {matrixRows.map((row) => {
                const isSelected = activeRow?.rowKey === row.rowKey;
                const vals = orderGroups
                  .map((g) => row.byOrder[g.key]?.[metric] ?? null)
                  .filter((v): v is number => v !== null && Number.isFinite(v));
                const avg =
                  vals.length > 0 ? vals.reduce((acc, v) => acc + v, 0) / vals.length : null;
                const min = vals.length > 0 ? Math.min(...vals) : null;
                const max = vals.length > 0 ? Math.max(...vals) : null;
                const range = min !== null && max !== null ? max - min : null;

                return (
                  <tr
                    key={row.rowKey}
                    onClick={() => setSelectedRowKey(row.rowKey)}
                    className={`divide-x divide-slate-200 dark:divide-slate-800 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/45 dark:bg-blue-950/25'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    <td className="py-1.5 px-2 text-center font-mono-num font-bold text-slate-600 dark:text-slate-300">
                      {row.pinCode}
                    </td>
                    <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {row.label}
                    </td>
                    <td className="py-1.5 px-1.5 text-center text-slate-500 dark:text-slate-400">
                      {row.unit}
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono-num text-slate-600 dark:text-slate-300">
                      {row.requiredSpec || '-'}
                    </td>

                    {orderGroups.map((group, oIdx) => {
                      const cell = row.byOrder[group.key];
                      const val = cell ? cell[metric] : null;
                      const exceeded = isHeatDeltaExceeded(
                        val,
                        row.unit,
                        toleranceMm,
                        toleranceUm
                      );
                      const tooltipParts = cell
                        ? [
                            cell.beforeHT !== null
                              ? `열처리전: ${formatPlainNum(cell.beforeHT, row.unit)}`
                              : null,
                            cell.afterHT !== null
                              ? `열처리후: ${formatPlainNum(cell.afterHT, row.unit)}`
                              : null,
                            cell.afterMachining !== null
                              ? `가공후: ${formatPlainNum(cell.afterMachining, row.unit)}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' / ')
                        : '';

                      return (
                        <td
                          key={group.key || oIdx}
                          title={tooltipParts || undefined}
                          className={`py-1.5 px-2 text-right font-mono-num tabular-nums whitespace-nowrap ${
                            exceeded
                              ? 'bg-rose-50/90 dark:bg-rose-950/55 text-rose-600 dark:text-rose-400 font-bold'
                              : hasToleranceConfigured
                              ? 'text-slate-700 dark:text-slate-200 font-semibold'
                              : val !== null && val > 0
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : val !== null && val < 0
                              ? 'text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatDeltaNum(val, row.unit)}
                        </td>
                      );
                    })}

                    <td className="py-1.5 px-2 text-right font-mono-num tabular-nums font-semibold text-slate-800 dark:text-slate-100 bg-slate-50/60 dark:bg-slate-950/40 whitespace-nowrap">
                      {formatDeltaNum(avg, row.unit)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-950/30 whitespace-nowrap">
                      {formatDeltaNum(min, row.unit)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-950/30 whitespace-nowrap">
                      {formatDeltaNum(max, row.unit)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num tabular-nums font-semibold text-slate-700 dark:text-slate-200 bg-slate-50/75 dark:bg-slate-950/55 whitespace-nowrap">
                      {range !== null ? formatPlainNum(range, row.unit) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
