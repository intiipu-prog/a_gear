import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Check, FileSpreadsheet, Layers, X } from 'lucide-react';
import { GearType, HobToolSpecs } from '../types/gear';
import { FormEqualAreaPass } from '../utils/formBevelSimulation';
import { CalcNumberInput } from './CalcNumberInput';

const DEG = Math.PI / 180;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export interface GeneratingEqualAreaResult {
  equalAreaPasses: FormEqualAreaPass[];
  totalCutAreaMm2: number;
  tipWidthMm: number;
  genWholeDepth: number;
  genTipDia: number;
  genRootDia: number;
}

/**
 * Computes an equal-area radial infeed PASS schedule for GENERATING tools (HOB / SHP / SKYVING).
 * Integrates cutter tooth-space cross-sectional width from cutter tip (s = 0, blank surface)
 * to full generated root depth (s = genWholeDepth) and splits total removed area A into N equal passes (A/N).
 */
export function computeGeneratingEqualAreaPasses(params: {
  hobSpecs: HobToolSpecs;
  gearType: GearType;
  genWholeDepth: number;
  genTipDia: number;
  genRootDia: number;
  genSpaceWidthNormal: number;
  passes: number;
}): GeneratingEqualAreaResult {
  const {
    hobSpecs,
    gearType,
    genWholeDepth: rawWholeDepth,
    genTipDia,
    genRootDia,
    genSpaceWidthNormal,
    passes: rawPasses,
  } = params;

  const isInternal = gearType === '스플라인(IN)';
  const m = Math.max(0.1, Number(hobSpecs.module) || 2);
  const alphaDeg = clamp(Number(hobSpecs.pressureAngle) || 20, 10, 45);
  const alphaRad = alphaDeg * DEG;
  const tanAlpha = Math.tan(alphaRad);
  const sinAlpha = Math.sin(alphaRad);

  const genWholeDepth = Math.max(0.1, Number(rawWholeDepth) || 2.25 * m);
  const passes = clamp(Math.round(Number(rawPasses) || 3), 1, 12);

  const ha0 = Math.max(0.2 * m, Number(hobSpecs.hobAddendum) || 1.25 * m);
  const rhoA0 = clamp(Number(hobSpecs.tipRadius) || 0.3 * m, 0.01, ha0 * 0.65);
  const s0 = Math.max(0.2 * m, Number(hobSpecs.hobToothThickness) || (Math.PI * m) / 2);
  const proto = Math.max(0, Number(hobSpecs.protuberance) || 0);
  const protoH = proto > 0 ? Math.max(0, Number(hobSpecs.protuberanceHeight) || 0.35 * m) : 0;

  // Nominal cutter tooth width at tip (s = 0) before corner fillet rounding
  const nominalTipWidth = Math.max(
    0.12 * m,
    Math.min(genSpaceWidthNormal * 0.92, s0 - 2 * ha0 * tanAlpha + 2 * proto)
  );
  // Corner radius transition height along radial plunge from tip
  const filletH = Math.min(genWholeDepth * 0.35, rhoA0 * (1 - sinAlpha));
  // Straight tip flat width before corner fillets
  const flatTipWidth = Math.max(
    0.05 * m,
    nominalTipWidth - 2 * rhoA0 * Math.cos(alphaRad)
  );

  // Width of cutter/groove cross-section engaged at plunge depth s in [0, genWholeDepth]
  const widthAtDepth = (s: number): number => {
    const sc = clamp(s, 0, genWholeDepth);
    let w: number;
    if (filletH > 1e-5 && sc < filletH) {
      // Smooth circular tip fillet transition from flat tip to flank tangent
      const dy = Math.max(0, rhoA0 - sc);
      const dx = Math.sqrt(Math.max(0, rhoA0 * rhoA0 - dy * dy));
      w = flatTipWidth + 2 * dx;
    } else {
      const sFlank = Math.max(0, sc - filletH);
      const wAtFilletTop = flatTipWidth + 2 * rhoA0 * Math.cos(alphaRad);
      w = wAtFilletTop + 2 * sFlank * tanAlpha;
      // Optional protuberance bump near tip region
      if (proto > 0 && protoH > 1e-4 && sc < protoH) {
        const taper = 1 - sc / protoH;
        w += 2 * proto * 0.35 * taper;
      }
    }
    return Math.max(0.05 * m, w);
  };

  const INT_STEPS = 400;
  const ds = genWholeDepth / INT_STEPS;
  const cumArea: number[] = new Array(INT_STEPS + 1);
  cumArea[0] = 0;
  let prevW = widthAtDepth(0);
  for (let i = 1; i <= INT_STEPS; i += 1) {
    const curW = widthAtDepth(i * ds);
    cumArea[i] = cumArea[i - 1] + 0.5 * (prevW + curW) * ds;
    prevW = curW;
  }

  const totalCutAreaMm2 = Math.max(1e-6, cumArea[INT_STEPS]);
  const equalAreaPasses: FormEqualAreaPass[] = [];
  let prevCumH = 0;
  let prevCumArea = 0;

  for (let k = 1; k <= passes; k += 1) {
    const targetCumArea = k === passes ? totalCutAreaMm2 : (totalCutAreaMm2 * k) / passes;
    let cumH = genWholeDepth;
    if (k < passes) {
      for (let i = 1; i <= INT_STEPS; i += 1) {
        if (cumArea[i] >= targetCumArea) {
          const a0 = cumArea[i - 1];
          const a1 = cumArea[i];
          const frac = a1 > a0 ? (targetCumArea - a0) / (a1 - a0) : 0;
          cumH = (i - 1 + frac) * ds;
          break;
        }
      }
    }
    const incH = Math.max(0, cumH - prevCumH);
    const passArea = Math.max(0, targetCumArea - prevCumArea);
    const machiningDia = isInternal
      ? genTipDia + 2 * cumH
      : genTipDia - 2 * cumH;

    equalAreaPasses.push({
      pass: k,
      incrementalDepthMm: round3(incH),
      cumulativeDepthMm: round3(cumH),
      machiningDiaMm: round3(machiningDia),
      passAreaMm2: round3(passArea),
      cumulativeAreaMm2: round3(targetCumArea),
      areaPercent: Math.round((passArea / totalCutAreaMm2) * 1000) / 10,
      cutterWidthAtDepthMm: round3(widthAtDepth(cumH)),
    });
    prevCumH = cumH;
    prevCumArea = targetCumArea;
  }

  return {
    equalAreaPasses,
    totalCutAreaMm2: round3(totalCutAreaMm2),
    tipWidthMm: round3(widthAtDepth(0)),
    genWholeDepth: round3(genWholeDepth),
    genTipDia: round3(genTipDia),
    genRootDia: round3(genRootDia),
  };
}

export interface MachiningPassReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Process display label e.g. "GENERATING · SKYVING" or "FORM · 밀링 커터" */
  processLabel: string;
  partNumber?: string;
  gearName: string;
  toolName: string;
  toolCode?: string;
  gearType: GearType;
  moduleVal: number;
  teeth: number;
  pressureAngle: number;
  cutTypeLabel: string;
  passes: number;
  onChangePasses: (nextPasses: number) => void;
  genWholeDepth: number;
  totalCutAreaMm2: number;
  genTipDia: number;
  genRootDia: number;
  tipWidthMm: number;
  equalAreaPasses: FormEqualAreaPass[];
}

function sanitizeFilenameSegment(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 40);
}

export function exportEqualAreaPassesToExcel(
  props: Omit<MachiningPassReviewModalProps, 'isOpen' | 'onClose' | 'onChangePasses'>
): void {
  const {
    processLabel,
    partNumber,
    gearName,
    toolName,
    toolCode,
    gearType,
    moduleVal,
    teeth,
    pressureAngle,
    cutTypeLabel,
    passes,
    genWholeDepth,
    totalCutAreaMm2,
    genTipDia,
    genRootDia,
    equalAreaPasses,
  } = props;

  const perPassArea = totalCutAreaMm2 / Math.max(1, equalAreaPasses.length);
  const isInternal = gearType === '스플라인(IN)';

  const rows: Array<Array<string | number>> = [
    ['등면적 가공 PASS 검토 리포트'],
    [],
    ['구분', processLabel, '가공 구분', cutTypeLabel],
    ['부품번호', partNumber || '-', '부품명', gearName],
    ['공구명', toolName, '공구코드', toolCode || '-'],
    ['기어 종류', gearType, '모듈 m / 잇수 z / 압력각 α', `m=${moduleVal} / z=${teeth} / α=${pressureAngle}°`],
    [
      isInternal ? '기준 내경 ID (mm)' : '기준 외경 OD (mm)',
      Number(genTipDia.toFixed(3)),
      '목표 치저경 df (mm)',
      Number(genRootDia.toFixed(3)),
    ],
    [
      '유효 절삭깊이 H (mm)',
      Number(genWholeDepth.toFixed(3)),
      '총 절삭 단면적 A (mm²)',
      Number(totalCutAreaMm2.toFixed(3)),
    ],
    [
      '분할 PASS 수',
      passes,
      '1패스 동일 면적 A/N (mm²)',
      Number(perPassArea.toFixed(3)),
    ],
    [],
    [
      'PASS',
      '증분 ΔH (mm)',
      '누적 깊이 H (mm)',
      '가공 직경 Ø (mm)',
      '가공 폭 W (mm)',
      '절삭 면적 (mm²)',
      '누적 면적 (mm²)',
      '비율 (%)',
    ],
    ...equalAreaPasses.map((row) => [
      `P${row.pass}`,
      Number(row.incrementalDepthMm.toFixed(3)),
      Number(row.cumulativeDepthMm.toFixed(3)),
      Number(row.machiningDiaMm.toFixed(3)),
      Number(row.cutterWidthAtDepthMm.toFixed(3)),
      Number(row.passAreaMm2.toFixed(3)),
      Number(row.cumulativeAreaMm2.toFixed(3)),
      Number(row.areaPercent.toFixed(1)),
    ]),
    [
      '합계',
      Number(genWholeDepth.toFixed(3)),
      Number(genWholeDepth.toFixed(3)),
      Number(genRootDia.toFixed(3)),
      equalAreaPasses.length > 0
        ? Number(equalAreaPasses[equalAreaPasses.length - 1].cutterWidthAtDepthMm.toFixed(3))
        : 0,
      Number(totalCutAreaMm2.toFixed(3)),
      Number(totalCutAreaMm2.toFixed(3)),
      100.0,
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 24 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
  ];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '등면적가공PASS');

  const partTag = sanitizeFilenameSegment(partNumber || gearName || 'GEAR');
  const toolTag = sanitizeFilenameSegment(toolCode || toolName || 'TOOL');
  const fileName = `등면적가공PASS_${partTag}_${toolTag}_${passes}P.xlsx`;
  XLSX.writeFile(wb, fileName);
}

const BAND_FILLS = [
  'rgba(59, 130, 246, 0.24)',
  'rgba(16, 185, 129, 0.22)',
  'rgba(245, 158, 11, 0.22)',
  'rgba(139, 92, 246, 0.22)',
  'rgba(236, 72, 153, 0.20)',
  'rgba(6, 182, 212, 0.22)',
];

export const MachiningPassReviewModal: React.FC<MachiningPassReviewModalProps> = (props) => {
  const {
    isOpen,
    onClose,
    processLabel,
    partNumber,
    gearName,
    toolName,
    toolCode,
    gearType,
    moduleVal,
    teeth,
    pressureAngle,
    cutTypeLabel,
    passes,
    onChangePasses,
    genWholeDepth,
    totalCutAreaMm2,
    genTipDia,
    genRootDia,
    tipWidthMm,
    equalAreaPasses,
  } = props;

  const [justExported, setJustExported] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isInternal = gearType === '스플라인(IN)';
  const perPassArea = totalCutAreaMm2 / Math.max(1, equalAreaPasses.length);

  const handleExportExcel = () => {
    exportEqualAreaPassesToExcel({
      processLabel,
      partNumber,
      gearName,
      toolName,
      toolCode,
      gearType,
      moduleVal,
      teeth,
      pressureAngle,
      cutTypeLabel,
      passes,
      genWholeDepth,
      totalCutAreaMm2,
      genTipDia,
      genRootDia,
      tipWidthMm,
      equalAreaPasses,
    });
    setJustExported(true);
    window.setTimeout(() => setJustExported(false), 2000);
  };

  // SVG Cross-Section layout constants
  const totalH = Math.max(0.01, genWholeDepth);
  const maxW = Math.max(
    0.2,
    ...equalAreaPasses.map((p) => p.cutterWidthAtDepthMm),
    tipWidthMm || 0.4
  );
  const svgW = 540;
  const svgH = 196;
  const cx = 190;
  const topY = 24;
  const botY = 170;
  const drawH = botY - topY;
  const halfMaxDrawW = 92;
  const toY = (depthFromTip: number) => botY - (depthFromTip / totalH) * drawH;
  const toHalfX = (wMm: number) => ((wMm / 2) / (maxW / 2)) * halfMaxDrawW;
  const tipW0 = Math.min(
    equalAreaPasses[0]?.cutterWidthAtDepthMm || maxW * 0.4,
    Math.max(0.05, tipWidthMm || maxW * 0.35)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1.5px] p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="등면적 가공 PASS 검토"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                style={{ backgroundColor: 'var(--agear-accent)' }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold text-white whitespace-nowrap shrink-0"
              >
                <Layers className="w-3 h-3" />
                <span>{processLabel}</span>
              </span>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                등면적 가공 PASS 검토
              </h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {partNumber && (
                <span className="font-mono-num font-bold text-slate-700 dark:text-slate-300">
                  {partNumber}
                </span>
              )}
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {gearName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {toolName}
                {toolCode ? ` (${toolCode})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                m{moduleVal} · z{teeth} · α{pressureAngle}°
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              {justExported ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>엑셀 저장됨</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>엑셀 내보내기</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* PASS Controls + Summary Metrics */}
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/45 dark:bg-blue-950/20 p-3 sm:p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  등면적 가공 PASS
                </span>
                <div className="w-16">
                  <CalcNumberInput
                    min={1}
                    max={12}
                    step={1}
                    integer
                    value={passes}
                    onCommit={(val) =>
                      onChangePasses(
                        typeof val === 'number'
                          ? clamp(Math.round(val), 1, 12)
                          : passes
                      )
                    }
                    aria-label="가공 PASS 수"
                    className="w-full h-8 px-2 text-xs font-mono-num tabular-nums font-bold text-right bg-white dark:bg-slate-950 border border-blue-300 dark:border-blue-700 rounded-lg text-blue-700 dark:text-blue-300"
                  />
                </div>
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {[2, 3, 4, 5, 6, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => onChangePasses(n)}
                      style={
                        passes === n
                          ? { backgroundColor: 'var(--agear-accent)' }
                          : undefined
                      }
                      className={`px-2 py-1 text-[11px] font-mono font-bold rounded-md cursor-pointer transition-colors ${
                        passes === n
                          ? 'text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {n}P
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                동일 절삭 면적(A/N) 기준 유효 깊이 H 분할
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                <div className="text-[10px] text-slate-400">유효 절삭깊이 H</div>
                <div className="mt-0.5 text-sm font-mono-num tabular-nums font-extrabold text-slate-900 dark:text-slate-100">
                  {genWholeDepth.toFixed(3)} <span className="text-[11px] font-semibold text-slate-400">mm</span>
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                <div className="text-[10px] text-slate-400">총 절삭 단면적 A</div>
                <div className="mt-0.5 text-sm font-mono-num tabular-nums font-extrabold text-slate-900 dark:text-slate-100">
                  {totalCutAreaMm2.toFixed(3)} <span className="text-[11px] font-semibold text-slate-400">mm²</span>
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                <div className="text-[10px] text-slate-400">1패스 동일 면적 (A/N)</div>
                <div className="mt-0.5 text-sm font-mono-num tabular-nums font-extrabold text-blue-700 dark:text-blue-400">
                  {perPassArea.toFixed(3)} <span className="text-[11px] font-semibold text-blue-500/80">mm²</span>
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                <div className="text-[10px] text-slate-400">
                  {isInternal ? '가공 직경 (ID → df)' : '가공 직경 (OD → df)'}
                </div>
                <div className="mt-0.5 text-xs sm:text-[13px] font-mono-num tabular-nums font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  Ø{genTipDia.toFixed(2)} → Ø{genRootDia.toFixed(2)}
                </div>
              </div>
            </div>
          </div>

          {/* Spacious Equal-Area Cross-Section SVG Diagram */}
          {equalAreaPasses.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  등면적 패스 분할 단면도
                </span>
                <span className="text-[10.5px] font-mono-num text-slate-400">
                  선단폭 W₀={tipW0.toFixed(3)} mm · 최종폭 W={equalAreaPasses[equalAreaPasses.length - 1]?.cutterWidthAtDepthMm.toFixed(3)} mm
                </span>
              </div>
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-[180px] sm:h-[205px] select-none"
                role="img"
                aria-label="등면적 패스 분할 단면도"
              >
                {/* Blank OD / ID reference line */}
                <line
                  x1={56}
                  y1={topY}
                  x2={svgW - 16}
                  y2={topY}
                  stroke="#94a3b8"
                  strokeDasharray="4 3"
                  strokeWidth={1}
                />
                {/* Root bottom reference line */}
                <line
                  x1={56}
                  y1={botY}
                  x2={svgW - 16}
                  y2={botY}
                  stroke="#ef4444"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                {/* Centerline */}
                <line
                  x1={cx}
                  y1={10}
                  x2={cx}
                  y2={svgH - 8}
                  stroke="#cbd5e1"
                  strokeDasharray="3 3"
                  strokeWidth={0.9}
                />

                {/* Equal-area horizontal slices from cutter tip (Pass 1) to full depth (Pass N) */}
                {equalAreaPasses.map((p, idx) => {
                  const prevH = idx === 0 ? 0 : equalAreaPasses[idx - 1].cumulativeDepthMm;
                  const prevW =
                    idx === 0 ? tipW0 : equalAreaPasses[idx - 1].cutterWidthAtDepthMm;
                  const y0 = toY(prevH);
                  const y1 = toY(p.cumulativeDepthMm);
                  const hx0 = toHalfX(prevW);
                  const hx1 = toHalfX(p.cutterWidthAtDepthMm);
                  const poly = `${(cx - hx0).toFixed(1)},${y0.toFixed(1)} ${(cx + hx0).toFixed(1)},${y0.toFixed(1)} ${(cx + hx1).toFixed(1)},${y1.toFixed(1)} ${(cx - hx1).toFixed(1)},${y1.toFixed(1)}`;
                  const midY = (y0 + y1) / 2;
                  const bandHeight = Math.abs(y0 - y1);
                  const showRightCallout =
                    equalAreaPasses.length <= 8 ||
                    idx === 0 ||
                    idx === equalAreaPasses.length - 1 ||
                    idx % 2 === 1;

                  return (
                    <g key={p.pass}>
                      <polygon
                        points={poly}
                        fill={BAND_FILLS[idx % BAND_FILLS.length]}
                        stroke="#2563eb"
                        strokeWidth={1}
                      />
                      <line
                        x1={cx + hx1}
                        y1={y1}
                        x2={cx + halfMaxDrawW + 26}
                        y2={y1}
                        stroke="#94a3b8"
                        strokeWidth={0.75}
                        strokeDasharray="2 2"
                      />
                      {bandHeight >= 11 && (
                        <text
                          x={cx}
                          y={midY + 3.5}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#1e293b"
                        >
                          P{p.pass}
                        </text>
                      )}
                      {showRightCallout && (
                        <text
                          x={cx + halfMaxDrawW + 32}
                          y={y1 + 3.5}
                          fontSize="10.5"
                          fontFamily="monospace"
                          fill="#334155"
                        >
                          H{p.pass}={p.cumulativeDepthMm.toFixed(3)} (Δ{p.incrementalDepthMm.toFixed(3)}) · Ø{p.machiningDiaMm.toFixed(2)}
                        </text>
                      )}
                    </g>
                  );
                })}

                <text x={8} y={topY + 4} fontSize="10" fontWeight="600" fill="#64748b">
                  {isInternal ? 'ID' : 'OD'}
                </text>
                <text x={8} y={topY + 16} fontSize="9.5" fontFamily="monospace" fill="#64748b">
                  Ø{genTipDia.toFixed(2)}
                </text>
                <text x={8} y={botY + 4} fontSize="10" fontWeight="700" fill="#dc2626">
                  df
                </text>
                <text x={8} y={botY + 16} fontSize="9.5" fontFamily="monospace" fill="#dc2626">
                  Ø{genRootDia.toFixed(2)}
                </text>
              </svg>
            </div>
          )}

          {/* Equal-Area PASS Breakdown Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">
                    <th className="py-2 px-3 text-center font-bold">PASS</th>
                    <th className="py-2 px-3 text-right font-bold">증분 ΔH (mm)</th>
                    <th className="py-2 px-3 text-right font-bold text-blue-700 dark:text-blue-400">
                      누적 깊이 H (mm)
                    </th>
                    <th className="py-2 px-3 text-right font-bold">가공 직경 Ø (mm)</th>
                    <th className="py-2 px-3 text-right font-bold">가공 폭 W (mm)</th>
                    <th className="py-2 px-3 text-right font-bold">면적 (mm²)</th>
                    <th className="py-2 px-3 text-right font-bold">비율</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                  {equalAreaPasses.map((row) => (
                    <tr
                      key={row.pass}
                      className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                    >
                      <td className="py-2 px-3 text-center font-bold text-slate-800 dark:text-slate-100">
                        P{row.pass}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.incrementalDepthMm.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-blue-700 dark:text-blue-400">
                        {row.cumulativeDepthMm.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.machiningDiaMm.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                        {row.cutterWidthAtDepthMm.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.passAreaMm2.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                        {row.areaPercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-700 font-mono-num tabular-nums font-bold text-slate-900 dark:text-slate-100">
                    <td className="py-2 px-3 text-center font-sans">합계</td>
                    <td className="py-2 px-3 text-right">{genWholeDepth.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right text-blue-700 dark:text-blue-400">
                      {genWholeDepth.toFixed(3)}
                    </td>
                    <td className="py-2 px-3 text-right">{genRootDia.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right">
                      {equalAreaPasses.length > 0
                        ? equalAreaPasses[equalAreaPasses.length - 1].cutterWidthAtDepthMm.toFixed(3)
                        : '-'}
                    </td>
                    <td className="py-2 px-3 text-right">{totalCutAreaMm2.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right">100.0%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            * 각 패스별 절삭 단면적(A/N)이 동일하도록 반경 방향 절입 깊이 H를 분할 계산합니다.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>엑셀(.xlsx) 내보내기</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
