import React, { useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Layers,
  Sparkles,
  X,
} from 'lucide-react';
import { HobToolSpecs } from '../types/gear';
import { computeRecommendedProtuberanceByHeight } from '../utils/hobSimulation';

interface ProtuberanceGuideModalProps {
  isOpen: boolean;
  hobSpecs: HobToolSpecs;
  onApplyRecommended?: (pr: number, hPr: number) => void;
  onOpenOverlay?: () => void;
  onClose: () => void;
}

export const ProtuberanceGuideModal: React.FC<ProtuberanceGuideModalProps> = ({
  isOpen,
  hobSpecs,
  onApplyRecommended,
  onOpenOverlay,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const m = Math.max(0.2, hobSpecs.module || 2);
  const stock = Math.max(0, hobSpecs.stockPerFlank || 0);
  const pr = Math.max(0, hobSpecs.protuberance || 0);
  const hPr = Math.max(0, hobSpecs.protuberanceHeight || 0);
  const tipR = Math.max(0, hobSpecs.tipRadius || 0);
  const ha0 = Math.max(0, hobSpecs.hobAddendum || 0);

  const recommendedH = Number((m * 0.35).toFixed(3));
  const recommendedPr = computeRecommendedProtuberanceByHeight(
    hPr > 0 ? hPr : recommendedH,
    m,
    hobSpecs.pressureAngle,
    stock
  );
  const notchMargin = pr - stock;

  const statusBadge =
    pr <= 1e-4 ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10.5px] font-semibold">
        미적용 (pr = 0)
      </span>
    ) : notchMargin >= 0.015 ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold">
        <CheckCircle2 className="w-3 h-3" />
        단차 방지 양호 (+{notchMargin.toFixed(3)} mm)
      </span>
    ) : notchMargin >= -0.001 ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10.5px] font-semibold">
        <AlertTriangle className="w-3 h-3" />
        여유 경계 (+{notchMargin.toFixed(3)} mm)
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold">
        <AlertTriangle className="w-3 h-3" />
        돌출량 부족 ({notchMargin.toFixed(3)} mm)
      </span>
    );

  const paramRows = [
    {
      symbol: 'pr',
      name: '프로튜버런스 돌출량',
      badge: '추가 항목',
      badgeTone: 'violet' as const,
      role: '호브 치끝이 표준 치면보다 바깥으로 돌출되는 폭 (기어 이뿌리 언더컷 깊이 결정)',
      current: `${pr.toFixed(3)} mm`,
      recommended: `STOCK + 0.02~0.04 mm (추천 ${recommendedPr.toFixed(3)})`,
    },
    {
      symbol: 'h_pr',
      name: '돌출 높이 (경사 구간)',
      badge: '추가 항목',
      badgeTone: 'violet' as const,
      role: '호브 치끝 끝단부터 프로튜버런스 경사가 시작되는 높이 (언더컷 높이·TIF 위치 결정)',
      current: `${hPr.toFixed(3)} mm`,
      recommended: `0.30~0.45 × m (추천 ${recommendedH.toFixed(3)})`,
    },
    {
      symbol: 'R (ρₐ₀)',
      name: '치끝 라운드 반경',
      badge: '연계 항목',
      badgeTone: 'blue' as const,
      role: '프로튜버런스 치끝 원호 반경 (기어 이뿌리 필렛 곡률 R_f 및 굽힘응력 집중 완화)',
      current: `R ${tipR.toFixed(3)} mm`,
      recommended: `0.25~0.38 × m (풀 라운드 권장)`,
    },
    {
      symbol: 'hₐ₀',
      name: '공구 치끝 높이',
      badge: '연계 항목',
      badgeTone: 'blue' as const,
      role: '공구 피치 기준선에서 치끝까지 높이 (가공 후 기어 치저경 d_f 결정)',
      current: `${ha0.toFixed(3)} mm`,
      recommended: `1.25~1.40 × m (연삭 시 간섭 회피)`,
    },
    {
      symbol: 'STOCK',
      name: '편측 연삭여유',
      badge: '비교 기준',
      badgeTone: 'amber' as const,
      role: '열처리 후 연삭·호닝으로 제거할 치면 여유량 (pr > STOCK 시 연삭 단차 방지)',
      current: `${stock.toFixed(3)} mm`,
      recommended: `pr − STOCK ≥ +0.02 mm 확보`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="프로튜버런스 추가 항목 및 도식 안내"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-violet-600 text-white shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  프로튜버런스 (Protuberance) 추가 항목 · 도식 안내
                </h3>
                {statusBadge}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                호브 치끝에 추가되는 형상 요소(pr, h_pr, R)와 후공정 연삭 시 치뿌리 단차(Grinding Notch) 방지 원리
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* 2-Panel Annotated Technical Schematic */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* LEFT PANEL: Hob Tooth Tip Protuberance Schematic */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/80 overflow-hidden">
              <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-violet-50/60 dark:bg-violet-950/30 flex items-center justify-between">
                <span className="text-[11.5px] font-bold text-violet-800 dark:text-violet-300">
                  1. 공구(호브) 치끝 추가 형상
                </span>
                <span className="text-[10px] font-mono text-violet-600 dark:text-violet-400">
                  pr · h_pr · R
                </span>
              </div>
              <div className="p-2 bg-white">
                <svg
                  viewBox="0 0 360 222"
                  className="w-full h-auto block select-none"
                  role="img"
                  aria-label="호브 치끝 프로튜버런스 도식"
                >
                  <defs>
                    <pattern id="pgGridL" width="16" height="16" patternUnits="userSpaceOnUse">
                      <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#e2e8f0" strokeWidth="0.6" />
                    </pattern>
                    <pattern
                      id="pgProtoHatch"
                      width="6"
                      height="6"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <rect width="6" height="6" fill="rgba(124, 58, 237, 0.18)" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(109, 40, 217, 0.55)" strokeWidth="1.2" />
                    </pattern>
                    <marker id="pgArrV" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                      <path d="M 1 1.5 L 7 4 L 1 6.5 Z" fill="#7c3aed" />
                    </marker>
                    <marker id="pgArrR" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                      <path d="M 1 1.5 L 7 4 L 1 6.5 Z" fill="#e11d48" />
                    </marker>
                    <marker id="pgArrS" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                      <path d="M 1 1.5 L 7 4 L 1 6.5 Z" fill="#475569" />
                    </marker>
                  </defs>

                  <rect x="0" y="0" width="360" height="222" fill="url(#pgGridL)" />

                  {/* Tooth Centerline */}
                  <line x1="175" y1="16" x2="175" y2="212" stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="6 3 1.5 3" />

                  {/* Pitch Reference Line */}
                  <line x1="22" y1="162" x2="338" y2="162" stroke="#10b981" strokeWidth="1.1" strokeDasharray="6 3" />
                  <text x="334" y="157" textAnchor="end" fontSize="9.5" fontWeight="700" fill="#059669" fontFamily="sans-serif">
                    피치 기준선
                  </text>

                  {/* Highlighted Added Protuberance Wings (Left & Right) */}
                  <path
                    d="M 119 102 L 106 54 A 24 24 0 0 1 129 30 L 144 30 A 22 22 0 0 0 124 46 L 119 102 Z"
                    fill="url(#pgProtoHatch)"
                  />
                  <path
                    d="M 231 102 L 244 54 A 24 24 0 0 0 221 30 L 206 30 A 22 22 0 0 1 226 46 L 231 102 Z"
                    fill="url(#pgProtoHatch)"
                  />

                  {/* Main Tooth Body Fill */}
                  <path
                    d="M 88 202 L 119 102 L 106 54 A 24 24 0 0 1 129 30 L 221 30 A 24 24 0 0 1 244 54 L 231 102 L 262 202 Z"
                    fill="rgba(124, 58, 237, 0.08)"
                    stroke="#7c3aed"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />

                  {/* Standard Hob Tooth Dashed Contour (pr = 0) */}
                  <path
                    d="M 119 102 L 136 46 A 20 20 0 0 1 155 30 L 195 30 A 20 20 0 0 1 214 46 L 231 102"
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="1.4"
                    strokeDasharray="4.5 3"
                  />

                  {/* Extended standard flank reference line to top for pr measurement */}
                  <line x1="214" y1="46" x2="219" y2="30" stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />

                  {/* Dimension: pr (Protuberance amount - right top) */}
                  <line x1="224" y1="54" x2="224" y2="16" stroke="#e11d48" strokeWidth="0.8" strokeDasharray="2 2" />
                  <line x1="244" y1="54" x2="244" y2="16" stroke="#e11d48" strokeWidth="0.8" strokeDasharray="2 2" />
                  <line x1="224" y1="20" x2="244" y2="20" stroke="#e11d48" strokeWidth="1.4" />
                  <line x1="244" y1="20" x2="262" y2="20" stroke="#e11d48" strokeWidth="1.1" />
                  <circle cx="224" cy="20" r="2" fill="#e11d48" />
                  <circle cx="244" cy="20" r="2" fill="#e11d48" />
                  <text x="266" y="23" fontSize="10.5" fontWeight="800" fill="#be123c" fontFamily="monospace">
                    pr (돌출량)
                  </text>

                  {/* Dimension: h_pr (Protuberance height - right vertical) */}
                  <line x1="225" y1="30" x2="296" y2="30" stroke="#7c3aed" strokeWidth="0.8" strokeDasharray="2.5 2" />
                  <line x1="231" y1="102" x2="296" y2="102" stroke="#7c3aed" strokeWidth="0.8" strokeDasharray="2.5 2" />
                  <line
                    x1="286"
                    y1="33"
                    x2="286"
                    y2="99"
                    stroke="#7c3aed"
                    strokeWidth="1.3"
                    markerStart="url(#pgArrV)"
                    markerEnd="url(#pgArrV)"
                  />
                  <text x="292" y="64" fontSize="10.5" fontWeight="800" fill="#6d28d9" fontFamily="monospace">
                    h_pr
                  </text>
                  <text x="292" y="76" fontSize="8.8" fontWeight="600" fill="#6d28d9" fontFamily="sans-serif">
                    (돌출높이)
                  </text>

                  {/* Dimension: Tip Radius R (left tip arc center -> arc) */}
                  <circle cx="129" cy="54" r="2.2" fill="#2563eb" />
                  <line
                    x1="129"
                    y1="54"
                    x2="112"
                    y2="37"
                    stroke="#2563eb"
                    strokeWidth="1.3"
                    markerEnd="url(#pgArrV)"
                  />
                  <line x1="112" y1="37" x2="88" y2="26" stroke="#2563eb" strokeWidth="1" />
                  <text x="84" y="29" textAnchor="end" fontSize="10" fontWeight="800" fill="#1d4ed8" fontFamily="monospace">
                    R (치끝 라운드)
                  </text>

                  {/* Dimension: ha0 (left vertical from tip to pitch line) */}
                  <line x1="48" y1="30" x2="124" y2="30" stroke="#64748b" strokeWidth="0.75" strokeDasharray="2.5 2" />
                  <line
                    x1="54"
                    y1="33"
                    x2="54"
                    y2="159"
                    stroke="#475569"
                    strokeWidth="1.2"
                    markerStart="url(#pgArrS)"
                    markerEnd="url(#pgArrS)"
                  />
                  <text x="48" y="96" textAnchor="end" fontSize="10" fontWeight="700" fill="#334155" fontFamily="monospace">
                    hₐ₀
                  </text>
                  <text x="48" y="108" textAnchor="end" fontSize="8.5" fill="#64748b" fontFamily="sans-serif">
                    치끝높이
                  </text>

                  {/* Pressure angle alpha_0 & alpha_pr callouts */}
                  <line x1="100" y1="162" x2="100" y2="126" stroke="#94a3b8" strokeWidth="0.8" strokeDasharray="2 2" />
                  <path d="M 100 134 A 28 28 0 0 1 110 136" fill="none" stroke="#475569" strokeWidth="1" />
                  <text x="88" y="138" textAnchor="end" fontSize="9.5" fontWeight="700" fill="#334155" fontFamily="monospace">
                    α₀
                  </text>

                  {/* Protuberance start node */}
                  <circle cx="231" cy="102" r="3" fill="#7c3aed" stroke="#ffffff" strokeWidth="1.2" />
                  <text x="239" y="116" fontSize="8.8" fontWeight="700" fill="#6d28d9" fontFamily="sans-serif">
                    경사 시작점 (α_pr)
                  </text>

                  {/* Bottom Mini Legend */}
                  <g transform="translate(16, 206)">
                    <line x1="0" y1="5" x2="18" y2="5" stroke="#7c3aed" strokeWidth="2.1" />
                    <text x="22" y="8" fontSize="8.8" fontWeight="700" fill="#4c1d95">프로튜버런스 공구</text>
                    <line x1="118" y1="5" x2="136" y2="5" stroke="#64748b" strokeWidth="1.5" strokeDasharray="4 2.5" />
                    <text x="140" y="8" fontSize="8.8" fontWeight="600" fill="#475569">표준 공구 (pr=0)</text>
                    <rect x="234" y="0" width="12" height="9" fill="url(#pgProtoHatch)" stroke="#7c3aed" strokeWidth="0.8" />
                    <text x="250" y="8" fontSize="8.8" fontWeight="700" fill="#6d28d9">추가 돌출부</text>
                  </g>
                </svg>
              </div>
            </div>

            {/* RIGHT PANEL: Resulting Gear Root Undercut & Post-Grinding Comparison */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/80 overflow-hidden">
              <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/30 flex items-center justify-between">
                <span className="text-[11.5px] font-bold text-blue-800 dark:text-blue-300">
                  2. 기어 가공 결과 · 연삭 단차 방지
                </span>
                <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                  STOCK vs pr
                </span>
              </div>
              <div className="p-2 bg-white">
                <svg
                  viewBox="0 0 360 222"
                  className="w-full h-auto block select-none"
                  role="img"
                  aria-label="프로튜버런스 가공 기어 치뿌리 언더컷 및 연삭 후 단차 방지 도식"
                >
                  <defs>
                    <pattern id="pgGridR" width="16" height="16" patternUnits="userSpaceOnUse">
                      <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#e2e8f0" strokeWidth="0.6" />
                    </pattern>
                    <pattern
                      id="pgStockHatch"
                      width="6"
                      height="6"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <rect width="6" height="6" fill="rgba(245, 158, 11, 0.2)" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(217, 119, 6, 0.55)" strokeWidth="1.2" />
                    </pattern>
                    <pattern
                      id="pgUndercutHatch"
                      width="6"
                      height="6"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(-45)"
                    >
                      <rect width="6" height="6" fill="rgba(124, 58, 237, 0.22)" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(109, 40, 217, 0.6)" strokeWidth="1.2" />
                    </pattern>
                  </defs>

                  <rect x="0" y="0" width="360" height="222" fill="url(#pgGridR)" />

                  {/* Reference arcs: TIF & Root df */}
                  <line x1="18" y1="114" x2="342" y2="114" stroke="#2563eb" strokeWidth="0.95" strokeDasharray="5 3" opacity="0.7" />
                  <text x="22" y="110" fontSize="9" fontWeight="700" fill="#2563eb" fontFamily="monospace">
                    TIF (유효치형 시작)
                  </text>

                  <line x1="18" y1="180" x2="342" y2="180" stroke="#ef4444" strokeWidth="0.95" strokeDasharray="5 3" opacity="0.7" />
                  <text x="22" y="176" fontSize="9" fontWeight="700" fill="#dc2626" fontFamily="monospace">
                    치저경 d_f
                  </text>

                  {/* Gear Tooth Body Base Fill (left side of right flank = metal) */}
                  <path
                    d="M 105 24 L 188 24 C 192 54, 198 84, 206 114 C 212 135, 224 156, 244 170 C 260 180, 286 180, 316 180 L 316 198 L 105 198 Z"
                    fill="rgba(37, 99, 235, 0.08)"
                  />

                  {/* Amber Flank Grinding Stock Zone (between roughing flank & finished ground flank above TIF) */}
                  <path
                    d="M 188 24 L 204 24 C 208 54, 214 84, 222 114 L 206 114 C 198 84, 192 54, 188 24 Z"
                    fill="url(#pgStockHatch)"
                    stroke="rgba(217, 119, 6, 0.45)"
                    strokeWidth="0.8"
                  />

                  {/* Violet Protuberance Undercut Relief Pocket (dug inward below TIF past finished blue flank!) */}
                  <path
                    d="M 206 114 C 212 135, 224 156, 244 170 C 254 176, 266 179, 278 180 C 254 180, 224 176, 204 162 C 191 151, 191 132, 206 114 Z"
                    fill="url(#pgUndercutHatch)"
                    stroke="rgba(109, 40, 217, 0.6)"
                    strokeWidth="0.85"
                  />

                  {/* Standard Roughing Contour (pr = 0, Dashed Slate — leaves excess material in root causing notch!) */}
                  <path
                    d="M 204 24 C 208 54, 214 84, 222 114 C 228 138, 242 162, 266 176 C 276 180, 294 180, 316 180"
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="1.45"
                    strokeDasharray="4.5 3"
                  />

                  {/* Protuberance Roughing Contour (Bold Violet — dips smoothly inward below TIF!) */}
                  <path
                    d="M 204 24 C 208 54, 214 84, 222 114 C 212 126, 192 140, 200 158 C 209 174, 236 180, 278 180 L 316 180"
                    fill="none"
                    stroke="#7c3aed"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />

                  {/* Post-Grinding Finished Involute Contour (Blue — grinds stock off down to TIF cleanly!) */}
                  <path
                    d="M 188 24 C 192 54, 198 84, 206 114"
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  {/* Blue dashed continuation showing standard fillet without undercut */}
                  <path
                    d="M 206 114 C 212 135, 224 156, 244 170 C 256 177, 268 180, 282 180"
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="1.2"
                    strokeDasharray="3 2.5"
                    opacity="0.65"
                  />

                  {/* Callout: STOCK (Grinding Allowance) */}
                  <line x1="194" y1="62" x2="210" y2="62" stroke="#d97706" strokeWidth="1.5" />
                  <circle cx="194" cy="62" r="2.2" fill="#2563eb" />
                  <circle cx="210" cy="62" r="2.2" fill="#d97706" />
                  <line x1="210" y1="62" x2="244" y2="48" stroke="#b45309" strokeWidth="1" />
                  <text x="248" y="47" fontSize="9.5" fontWeight="800" fill="#b45309" fontFamily="monospace">
                    STOCK (연삭여유)
                  </text>
                  <text x="248" y="58" fontSize="8.3" fill="#92400e" fontFamily="sans-serif">
                    연삭 공정에서 제거
                  </text>

                  {/* Callout: Undercut Relief Margin (pr - STOCK) */}
                  <circle cx="198" cy="147" r="3" fill="#7c3aed" stroke="#ffffff" strokeWidth="1.2" />
                  <line x1="198" y1="147" x2="238" y2="138" stroke="#6d28d9" strokeWidth="1.1" />
                  <text x="242" y="135" fontSize="9.5" fontWeight="800" fill="#6d28d9" fontFamily="monospace">
                    언더컷 여유 (pr−STOCK)
                  </text>
                  <text x="242" y="147" fontSize="8.3" fontWeight="600" fill="#5b21b6" fontFamily="sans-serif">
                    연삭 휠 간섭·단차(Notch) 방지
                  </text>

                  {/* Smooth blend point at TIF */}
                  <circle cx="206" cy="114" r="3.2" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />

                  {/* Tooth Inside Label */}
                  <text x="148" y="96" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1e3a8a" opacity="0.65">
                    기어 치 (Tooth)
                  </text>

                  {/* Bottom Mini Legend */}
                  <g transform="translate(14, 206)">
                    <line x1="0" y1="5" x2="16" y2="5" stroke="#7c3aed" strokeWidth="2.2" />
                    <text x="20" y="8" fontSize="8.6" fontWeight="700" fill="#4c1d95">프로튜버런스 황삭</text>
                    <line x1="108" y1="5" x2="124" y2="5" stroke="#2563eb" strokeWidth="2.2" />
                    <text x="128" y="8" fontSize="8.6" fontWeight="700" fill="#1d4ed8">연삭 완성면</text>
                    <line x1="196" y1="5" x2="212" y2="5" stroke="#64748b" strokeWidth="1.4" strokeDasharray="4 2.5" />
                    <text x="216" y="8" fontSize="8.6" fontWeight="600" fill="#475569">표준 황삭 (단차 위험)</text>
                  </g>
                </svg>
              </div>
            </div>
          </div>

          {/* Parameter Breakdown Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                프로튜버런스 관련 항목 구성 (현재 선택 공구 실시간 반영)
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                m = {m.toFixed(3)} · α = {hobSpecs.pressureAngle.toFixed(1)}°
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-1.5 px-2.5 text-left font-bold w-[170px]">항목 (기호)</th>
                    <th className="py-1.5 px-2.5 text-center font-bold w-[76px]">구분</th>
                    <th className="py-1.5 px-2.5 text-left font-bold">역할 및 가공 영향</th>
                    <th className="py-1.5 px-2.5 text-right font-bold w-[92px]">현재 값</th>
                    <th className="py-1.5 px-2.5 text-left font-bold w-[195px]">설계 권장 기준</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paramRows.map((row) => (
                    <tr
                      key={row.symbol}
                      className={
                        row.badgeTone === 'violet'
                          ? 'bg-violet-50/35 dark:bg-violet-950/15'
                          : 'bg-white dark:bg-slate-900'
                      }
                    >
                      <td className="py-2 px-2.5 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                              row.badgeTone === 'violet'
                                ? 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-300'
                                : row.badgeTone === 'amber'
                                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                  : 'bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300'
                            }`}
                          >
                            {row.symbol}
                          </span>
                          <span className="text-[11.5px]">{row.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                            row.badgeTone === 'violet'
                              ? 'bg-violet-600 text-white'
                              : row.badgeTone === 'amber'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {row.badge}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                        {row.role}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-num tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.current}
                      </td>
                      <td className="py-2 px-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                        {row.recommended}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono-num">
            현재 공구 기준 추천:{' '}
            <strong className="text-violet-700 dark:text-violet-300">
              pr = {recommendedPr.toFixed(3)} mm
            </strong>
            {' · '}
            <strong className="text-violet-700 dark:text-violet-300">
              h_pr = {recommendedH.toFixed(3)} mm
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            {onApplyRecommended && (
              <button
                type="button"
                onClick={() => onApplyRecommended(recommendedPr, recommendedH)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-violet-600 hover:bg-violet-700 text-white cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>추천값 자동 적용</span>
              </button>
            )}
            {onOpenOverlay && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOverlay();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>단면 중첩 비교</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
