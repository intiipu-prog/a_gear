import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, Calculator } from 'lucide-react';

interface GradeRow {
  iso: number;
  isoLabel: string;
  tier: '초정밀' | '고정밀' | '표준 산업' | '일반 · 저속';
  agmaModern: string;
  agma2015: string;
  agma2000: string;
  agma2000Num: number;
  jisCurrent: string;
  jis1998: string;
  jis1976: string;
  jis1976Num: number | null;
  din3962: string;
  pitchSpeed: string;
  process: string;
  applications: string;
}

const GEAR_CLASS_ROWS: GradeRow[] = [
  {
    iso: 1,
    isoLabel: 'ISO 1',
    tier: '초정밀',
    agmaModern: 'Class 1',
    agma2015: '-',
    agma2000: 'Q15',
    agma2000Num: 15,
    jisCurrent: '1급',
    jis1998: 'N1',
    jis1976: '-',
    jis1976Num: null,
    din3962: 'DIN 1',
    pitchSpeed: '> 50 m/s',
    process: '초정밀 마스터 연삭 · 래핑',
    applications: '마스터 기어 · 측정기 교정 표준 기어',
  },
  {
    iso: 2,
    isoLabel: 'ISO 2',
    tier: '초정밀',
    agmaModern: 'Class 2',
    agma2015: 'A2',
    agma2000: 'Q14',
    agma2000Num: 14,
    jisCurrent: '2급',
    jis1998: 'N2',
    jis1976: '-',
    jis1976Num: null,
    din3962: 'DIN 2',
    pitchSpeed: '> 40 m/s',
    process: '초정밀 연삭 (온도 제어실)',
    applications: '마스터 기어 · 초고속 항공/천문 측정 구동',
  },
  {
    iso: 3,
    isoLabel: 'ISO 3',
    tier: '초정밀',
    agmaModern: 'Class 3',
    agma2015: 'A3',
    agma2000: 'Q13',
    agma2000Num: 13,
    jisCurrent: '3급',
    jis1998: 'N3',
    jis1976: '-',
    jis1976Num: null,
    din3962: 'DIN 3',
    pitchSpeed: '30 ~ 50 m/s',
    process: '고정밀 프로파일/창성 연삭',
    applications: '항공기 엔진 기어 · 고속 터빈 · 초정밀 공작기계',
  },
  {
    iso: 4,
    isoLabel: 'ISO 4',
    tier: '고정밀',
    agmaModern: 'Class 4',
    agma2015: 'A4',
    agma2000: 'Q12',
    agma2000Num: 12,
    jisCurrent: '4급',
    jis1998: 'N4',
    jis1976: '구 0급',
    jis1976Num: 0,
    din3962: 'DIN 4',
    pitchSpeed: '20 ~ 40 m/s',
    process: '창성/프로파일 연삭 + 파워 호닝',
    applications: 'EV 고속 감속기 · 고정밀 로봇/서보 · 터빈 증속기',
  },
  {
    iso: 5,
    isoLabel: 'ISO 5',
    tier: '고정밀',
    agmaModern: 'Class 5',
    agma2015: 'A5',
    agma2000: 'Q11',
    agma2000Num: 11,
    jisCurrent: '5급',
    jis1998: 'N5',
    jis1976: '구 1급',
    jis1976Num: 1,
    din3962: 'DIN 5',
    pitchSpeed: '15 ~ 30 m/s',
    process: '치면 연삭 · 파워 호닝 · 정밀 스카이빙',
    applications: 'EV/승용 변속기 · 공작기계 주축 · 고속 압축기',
  },
  {
    iso: 6,
    isoLabel: 'ISO 6',
    tier: '고정밀',
    agmaModern: 'Class 6',
    agma2015: 'A6',
    agma2000: 'Q10',
    agma2000Num: 10,
    jisCurrent: '6급',
    jis1998: 'N6',
    jis1976: '구 2급',
    jis1976Num: 2,
    din3962: 'DIN 6',
    pitchSpeed: '10 ~ 20 m/s',
    process: '연삭 · 호닝 · 셰이빙 · 정밀 호빙/스카이빙',
    applications: '자동차 변속기 · 일반 서보 감속기 · 정밀 산업기계',
  },
  {
    iso: 7,
    isoLabel: 'ISO 7',
    tier: '표준 산업',
    agmaModern: 'Class 7',
    agma2015: 'A7',
    agma2000: 'Q9',
    agma2000Num: 9,
    jisCurrent: '7급',
    jis1998: 'N7',
    jis1976: '구 3급',
    jis1976Num: 3,
    din3962: 'DIN 7',
    pitchSpeed: '5 ~ 15 m/s',
    process: '정밀 호빙 · 셰이핑 · 셰이빙 · 브로칭',
    applications: '일반 산업용 감속기 · 펌프 · 상용차 구동부',
  },
  {
    iso: 8,
    isoLabel: 'ISO 8',
    tier: '표준 산업',
    agmaModern: 'Class 8',
    agma2015: 'A8',
    agma2000: 'Q8',
    agma2000Num: 8,
    jisCurrent: '8급',
    jis1998: 'N8',
    jis1976: '구 4급',
    jis1976Num: 4,
    din3962: 'DIN 8',
    pitchSpeed: '3 ~ 10 m/s',
    process: '일반 호빙 · 셰이핑 · 냉간 전조 · 정밀 단조',
    applications: '크레인 · 건설/농기계 · 컨베이어 · 일반 동력전달',
  },
  {
    iso: 9,
    isoLabel: 'ISO 9',
    tier: '일반 · 저속',
    agmaModern: 'Class 9',
    agma2015: 'A9',
    agma2000: 'Q7',
    agma2000Num: 7,
    jisCurrent: '9급',
    jis1998: 'N9',
    jis1976: '구 5급',
    jis1976Num: 5,
    din3962: 'DIN 9',
    pitchSpeed: '1 ~ 5 m/s',
    process: '일반 절삭 · 분말야금(PM) · 수지 사출성형',
    applications: '저속 산업기계 · 가전/OA · 소형 액추에이터',
  },
  {
    iso: 10,
    isoLabel: 'ISO 10',
    tier: '일반 · 저속',
    agmaModern: 'Class 10',
    agma2015: 'A10',
    agma2000: 'Q6',
    agma2000Num: 6,
    jisCurrent: '10급',
    jis1998: 'N10',
    jis1976: '구 6급',
    jis1976Num: 6,
    din3962: 'DIN 10',
    pitchSpeed: '< 3 m/s',
    process: '황삭 절삭 · 분말야금 · 사출 · 다이캐스팅',
    applications: '저속 경부하 · 비정밀 농기계/상업용 기구',
  },
  {
    iso: 11,
    isoLabel: 'ISO 11',
    tier: '일반 · 저속',
    agmaModern: 'Class 11',
    agma2015: 'A11',
    agma2000: 'Q5',
    agma2000Num: 5,
    jisCurrent: '11급',
    jis1998: 'N11',
    jis1976: '구 7급',
    jis1976Num: 7,
    din3962: 'DIN 11',
    pitchSpeed: '< 1.5 m/s',
    process: '단조 · 주조 · 펀칭 · 일반 사출',
    applications: '수동 기구 · 저속 비임계 보조 구동',
  },
  {
    iso: 12,
    isoLabel: 'ISO 12 (95)',
    tier: '일반 · 저속',
    agmaModern: '-',
    agma2015: '-',
    agma2000: 'Q4',
    agma2000Num: 4,
    jisCurrent: '-',
    jis1998: 'N12',
    jis1976: '구 8급',
    jis1976Num: 8,
    din3962: 'DIN 12',
    pitchSpeed: '< 1 m/s',
    process: '주조 · 열간 단조 (무절삭)',
    applications: '초저속 · 비정밀 주조 기어 (ISO 1328-1:2013은 11급까지)',
  },
];

type SourceStandardKey = 'ISO' | 'AGMA2000' | 'DIN' | 'JIS_NEW' | 'JIS_1976';

/** ISO 1328-1 rounding rule: < 5 μm -> 0.1, 5..10 μm -> 0.5, > 10 μm -> 1 */
function roundIsoTolerance(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '-';
  if (val < 5) return (Math.round(val * 10) / 10).toFixed(1);
  if (val <= 10) return (Math.round(val * 2) / 2).toFixed(1);
  return String(Math.round(val));
}

/** Reference ISO 1328-1 analytical tolerances (μm) scaled by (sqrt(2))^(grade - 5) */
function computeIsoTolerances(grade: number, mn: number, d: number, b: number) {
  const safeMn = Math.max(0.2, mn);
  const safeD = Math.max(5, d);
  const safeB = Math.max(2, b);
  const scale = Math.pow(Math.SQRT2, grade - 5);

  const fp5 = 0.3 * (safeMn + 0.4 * Math.sqrt(safeD)) + 4.0;
  const Fp5 = 0.3 * safeMn + 1.25 * Math.sqrt(safeD) + 7.0;
  const Fa5 = 3.2 * Math.sqrt(safeMn) + 0.22 * Math.sqrt(safeD) + 0.7;
  const Fb5 = 0.1 * Math.sqrt(safeD) + 0.63 * Math.sqrt(safeB) + 4.2;

  return {
    fp: roundIsoTolerance(fp5 * scale),
    Fp: roundIsoTolerance(Fp5 * scale),
    Fa: roundIsoTolerance(Fa5 * scale),
    Fb: roundIsoTolerance(Fb5 * scale),
    factor: scale,
  };
}

export const RefClassTable: React.FC = () => {
  const [selectedIso, setSelectedIso] = useState<number>(5);
  const [sourceStd, setSourceStd] = useState<SourceStandardKey>('ISO');
  const [calcMn, setCalcMn] = useState<number>(2.5);
  const [calcD, setCalcD] = useState<number>(100);
  const [calcB, setCalcB] = useState<number>(30);
  const [tolFlash, setTolFlash] = useState(false);
  const mountedTolRef = useRef(false);

  useEffect(() => {
    if (!mountedTolRef.current) {
      mountedTolRef.current = true;
      return;
    }
    setTolFlash(true);
    const timer = window.setTimeout(() => setTolFlash(false), 500);
    return () => window.clearTimeout(timer);
  }, [calcMn, calcD, calcB]);

  const sourceOptions = useMemo(() => {
    switch (sourceStd) {
      case 'ISO':
        return GEAR_CLASS_ROWS.map((r) => ({ iso: r.iso, label: r.isoLabel }));
      case 'AGMA2000':
        return GEAR_CLASS_ROWS.map((r) => ({ iso: r.iso, label: `AGMA ${r.agma2000}` }));
      case 'DIN':
        return GEAR_CLASS_ROWS.map((r) => ({ iso: r.iso, label: r.din3962 }));
      case 'JIS_NEW':
        return GEAR_CLASS_ROWS.map((r) => ({
          iso: r.iso,
          label: r.jisCurrent !== '-' ? `JIS ${r.jisCurrent} (${r.jis1998})` : `JIS ${r.jis1998}`,
        }));
      case 'JIS_1976':
        return GEAR_CLASS_ROWS.filter((r) => r.jis1976Num !== null).map((r) => ({
          iso: r.iso,
          label: `구 JIS ${r.jis1976Num}급`,
        }));
    }
  }, [sourceStd]);

  const handleChangeSourceStd = (nextStd: SourceStandardKey) => {
    setSourceStd(nextStd);
    if (nextStd === 'JIS_1976' && selectedIso < 4) {
      setSelectedIso(4);
    }
  };

  const rowsWithTolerances = useMemo(
    () =>
      GEAR_CLASS_ROWS.map((row) => ({
        row,
        tol: computeIsoTolerances(row.iso, calcMn, calcD, calcB),
      })),
    [calcMn, calcD, calcB]
  );

  const tierTextClass = (tier: GradeRow['tier']) => {
    switch (tier) {
      case '초정밀':
        return 'text-indigo-700 dark:text-indigo-300';
      case '고정밀':
        return 'text-[#1E3A5F] dark:text-sky-300';
      case '표준 산업':
        return 'text-emerald-700 dark:text-emerald-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="space-y-3">
      {/* Unified 1-Row Control Bar: Grade Converter (Left) + Tolerance Inputs 모듈 / PCD / 치폭 (Right) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-3.5 py-2.5 sm:py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
          {/* Left: Grade Converter */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0">
              <ArrowRightLeft className="w-3.5 h-3.5 text-[#1E3A5F] dark:text-sky-400 shrink-0" />
              <span>등급 환산</span>
            </span>
            <div className="flex items-center gap-1.5 flex-1 sm:flex-none min-w-0">
              <select
                aria-label="기준 규격 선택"
                value={sourceStd}
                onChange={(e) => handleChangeSourceStd(e.target.value as SourceStandardKey)}
                className="flex-1 sm:flex-none sm:w-[136px] min-w-0 h-8 sm:h-7 px-2 text-xs font-medium bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-400"
              >
                <option value="ISO">ISO 1328-1 / KS</option>
                <option value="AGMA2000">AGMA 2000 (Q)</option>
                <option value="DIN">DIN 3962</option>
                <option value="JIS_NEW">JIS B 1702</option>
                <option value="JIS_1976">구 JIS (1976)</option>
              </select>
              <select
                aria-label="기준 등급 선택"
                value={selectedIso}
                onChange={(e) => setSelectedIso(Number(e.target.value))}
                className="w-[108px] sm:w-[120px] h-8 sm:h-7 px-2 text-xs font-bold bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-[#1E3A5F] dark:text-sky-300 focus:outline-none focus:border-slate-400 shrink-0"
              >
                {sourceOptions.map((opt) => (
                  <option key={opt.iso} value={opt.iso}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: ISO 1328-1 Tolerance Parameters (모듈, PCD, 치폭) */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
            <div className="flex items-center justify-between w-full sm:w-auto gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0">
                <Calculator className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>공차(μm)</span>
              </span>
              <span className="sm:hidden text-[10.5px] font-mono text-slate-400 dark:text-slate-500 whitespace-nowrap">
                단위: mm → 공차 μm
              </span>
            </div>
            <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden divide-x divide-slate-200 dark:divide-slate-700 bg-white dark:bg-slate-950">
              <label className="inline-flex items-center h-8 sm:h-7 min-w-0">
                <span className="px-1.5 sm:px-2 h-full inline-flex items-center text-[10.5px] sm:text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
                  모듈
                </span>
                <input
                  type="number"
                  step="0.25"
                  min="0.2"
                  max="50"
                  aria-label="모듈 (mn, mm)"
                  value={calcMn}
                  onChange={(e) => setCalcMn(Math.max(0.2, Number(e.target.value) || 0.2))}
                  className="w-full sm:w-[62px] min-w-0 h-full px-1.5 sm:px-2 text-right text-xs font-mono-num bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/40 dark:focus:bg-sky-950/35"
                />
              </label>
              <label className="inline-flex items-center h-8 sm:h-7 min-w-0">
                <span className="px-1.5 sm:px-2 h-full inline-flex items-center text-[10.5px] sm:text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
                  PCD
                </span>
                <input
                  type="number"
                  step="5"
                  min="5"
                  max="5000"
                  aria-label="PCD (피치원 직경, mm)"
                  value={calcD}
                  onChange={(e) => setCalcD(Math.max(5, Number(e.target.value) || 5))}
                  className="w-full sm:w-[68px] min-w-0 h-full px-1.5 sm:px-2 text-right text-xs font-mono-num bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/40 dark:focus:bg-sky-950/35"
                />
              </label>
              <label className="inline-flex items-center h-8 sm:h-7 min-w-0">
                <span className="px-1.5 sm:px-2 h-full inline-flex items-center text-[10.5px] sm:text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
                  치폭
                </span>
                <input
                  type="number"
                  step="5"
                  min="2"
                  max="1000"
                  aria-label="치폭 (b, mm)"
                  value={calcB}
                  onChange={(e) => setCalcB(Math.max(2, Number(e.target.value) || 2))}
                  className="w-full sm:w-[62px] min-w-0 h-full px-1.5 sm:px-2 text-right text-xs font-mono-num bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-blue-50/40 dark:focus:bg-sky-950/35"
                />
              </label>
            </div>
            <span className="hidden sm:inline text-[10.5px] font-mono text-slate-400 dark:text-slate-500 whitespace-nowrap">
              단위: mm → 공차 μm
            </span>
          </div>
        </div>
      </div>

      {/* Main Comparison Table with Per-Class Tolerances (f_pt ~ F_β) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[960px]">
            <thead>
              <tr className="agear-sheet-thead text-[11px] font-semibold">
                <th className="px-2.5 py-2 text-center whitespace-nowrap">구분</th>
                <th className="px-2.5 py-2 text-center whitespace-nowrap">ISO 1328-1</th>
                <th className="px-2.5 py-2 text-center whitespace-nowrap">AGMA Q (역순)</th>
                <th className="px-2.5 py-2 text-center whitespace-nowrap">JIS 현행 (N)</th>
                <th className="px-2.5 py-2 text-center whitespace-nowrap">구 JIS (76)</th>
                <th className="px-2.5 py-2 text-center whitespace-nowrap">DIN 3962</th>
                <th
                  className="px-2.5 py-2 text-center whitespace-nowrap border-l border-white/20"
                  title="단일 피치 오차 허용치 (ISO 1328-1:2013 fp / 구 fpt, μm)"
                >
                  <span className="font-serif italic text-[13px] font-bold tracking-normal">
                    f<sub className="not-italic font-sans text-[9px] font-semibold ml-[0.5px]">pt</sub>
                  </span>{' '}
                  <span className="text-[9.5px] font-normal opacity-80">(μm)</span>
                  <div className="text-[9px] font-normal opacity-75 leading-none mt-0.5">단일피치</div>
                </th>
                <th
                  className="px-2.5 py-2 text-center whitespace-nowrap"
                  title="누적 피치 오차 허용치 (ISO 1328-1 Fp, μm)"
                >
                  <span className="font-serif italic text-[13px] font-bold tracking-normal">
                    F<sub className="not-italic font-sans text-[9px] font-semibold ml-[0.5px]">p</sub>
                  </span>{' '}
                  <span className="text-[9.5px] font-normal opacity-80">(μm)</span>
                  <div className="text-[9px] font-normal opacity-75 leading-none mt-0.5">누적피치</div>
                </th>
                <th
                  className="px-2.5 py-2 text-center whitespace-nowrap"
                  title="치형 총합 오차 허용치 (ISO 1328-1 Fα, μm)"
                >
                  <span className="font-serif italic text-[13px] font-bold tracking-normal">
                    F<sub className="not-italic font-serif text-[9.5px] font-semibold ml-[0.5px]">α</sub>
                  </span>{' '}
                  <span className="text-[9.5px] font-normal opacity-80">(μm)</span>
                  <div className="text-[9px] font-normal opacity-75 leading-none mt-0.5">치형총합</div>
                </th>
                <th
                  className="px-2.5 py-2 text-center whitespace-nowrap border-r border-white/20"
                  title="치선 총합 오차 허용치 (ISO 1328-1 Fβ, μm)"
                >
                  <span className="font-serif italic text-[13px] font-bold tracking-normal">
                    F<sub className="not-italic font-serif text-[9.5px] font-semibold ml-[0.5px]">β</sub>
                  </span>{' '}
                  <span className="text-[9.5px] font-normal opacity-80">(μm)</span>
                  <div className="text-[9px] font-normal opacity-75 leading-none mt-0.5">치선총합</div>
                </th>
                <th className="px-3 py-2 text-center whitespace-nowrap">적용 분야</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rowsWithTolerances.map(({ row, tol }) => {
                const isSelected = row.iso === selectedIso;
                const tolCellTint = tolFlash
                  ? 'bg-sky-100/80 dark:bg-sky-900/45'
                  : isSelected
                  ? 'bg-sky-100/45 dark:bg-sky-900/25'
                  : 'bg-slate-50/55 dark:bg-slate-950/35';

                return (
                  <tr
                    key={row.iso}
                    onClick={() => setSelectedIso(row.iso)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-50/90 dark:bg-sky-950/35'
                        : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/35'
                    }`}
                  >
                    <td className="px-2.5 py-2 text-center whitespace-nowrap">
                      <span className={`text-[11px] font-semibold ${tierTextClass(row.tier)}`}>
                        {row.tier}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono-num font-bold text-[#1E3A5F] dark:text-sky-300 whitespace-nowrap">
                      {row.isoLabel}
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono-num font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {row.agma2000}
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono-num text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {row.jisCurrent !== '-' ? `${row.jisCurrent} (${row.jis1998})` : row.jis1998}
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono-num text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {row.jis1976}
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono-num text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {row.din3962}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap border-l border-slate-200/80 dark:border-slate-800 transition-colors duration-300 ${tolCellTint}`}
                    >
                      ±{tol.fp}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap transition-colors duration-300 ${tolCellTint}`}
                    >
                      {tol.Fp}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono-num font-semibold text-[#1E3A5F] dark:text-sky-300 whitespace-nowrap transition-colors duration-300 ${tolCellTint}`}
                    >
                      {tol.Fa}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono-num font-semibold text-[#1E3A5F] dark:text-sky-300 whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 transition-colors duration-300 ${tolCellTint}`}
                    >
                      {tol.Fb}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {row.applications}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Grade & Tolerance Cards (< md) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {rowsWithTolerances.map(({ row, tol }) => {
            const isSelected = row.iso === selectedIso;
            return (
              <div
                key={`mobile-class-${row.iso}`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedIso(row.iso)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedIso(row.iso);
                  }
                }}
                className={`p-3 space-y-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-sky-50/90 dark:bg-sky-950/35 ring-1 ring-inset ring-sky-300/80 dark:ring-sky-700/60'
                    : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-mono-num font-bold text-[#1E3A5F] dark:text-sky-300 whitespace-nowrap">
                      {row.isoLabel}
                    </span>
                    <span className={`text-[11px] font-semibold ${tierTextClass(row.tier)}`}>
                      {row.tier}
                    </span>
                  </div>
                  <span className="text-xs font-mono-num font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                    AGMA {row.agma2000}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                  <span>
                    JIS <strong className="text-slate-800 dark:text-slate-100">{row.jisCurrent !== '-' ? `${row.jisCurrent}(${row.jis1998})` : row.jis1998}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    구JIS <strong className="text-emerald-700 dark:text-emerald-400">{row.jis1976}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    DIN <strong className="text-slate-800 dark:text-slate-100">{row.din3962}</strong>
                  </span>
                </div>

                <div
                  className={`grid grid-cols-4 border border-slate-200 dark:border-slate-700 rounded-lg divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden text-center transition-colors duration-300 ${
                    tolFlash
                      ? 'bg-sky-100/70 dark:bg-sky-900/40'
                      : 'bg-slate-50/80 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="py-1.5 px-1">
                    <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-none">
                      f<sub>pt</sub> (μm)
                    </div>
                    <div className="mt-1 text-xs font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      ±{tol.fp}
                    </div>
                  </div>
                  <div className="py-1.5 px-1">
                    <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-none">
                      F<sub>p</sub> (μm)
                    </div>
                    <div className="mt-1 text-xs font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      {tol.Fp}
                    </div>
                  </div>
                  <div className="py-1.5 px-1">
                    <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-none">
                      F<sub>α</sub> (μm)
                    </div>
                    <div className="mt-1 text-xs font-mono-num font-bold text-[#1E3A5F] dark:text-sky-300">
                      {tol.Fa}
                    </div>
                  </div>
                  <div className="py-1.5 px-1">
                    <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-none">
                      F<sub>β</sub> (μm)
                    </div>
                    <div className="mt-1 text-xs font-mono-num font-bold text-[#1E3A5F] dark:text-sky-300">
                      {tol.Fb}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {row.applications}
                </p>
              </div>
            );
          })}
        </div>

        {/* Compact 1-Line Quick Reference Strip */}
        <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            <strong className="text-slate-700 dark:text-slate-200">ISO/DIN/JIS</strong> 숫자 ↓ 고정밀 (등급간 √2배)
          </span>
          <span>
            <strong className="text-amber-700 dark:text-amber-400">AGMA Q</strong> 숫자 ↑ 고정밀 (ISO + Q ≈ 16)
          </span>
          <span>
            <strong className="text-emerald-700 dark:text-emerald-400">구 JIS(1976)</strong> 구 등급 + 4 ≈ ISO
          </span>
          <span>
            <strong className="text-slate-700 dark:text-slate-200">ISO 표기</strong>{' '}
            <span className="font-serif italic text-slate-700 dark:text-slate-200">
              f<sub className="not-italic font-sans text-[9px]">pt</sub>
            </span>
            (<span className="font-serif italic">f<sub className="not-italic font-sans text-[9px]">p</sub></span>) 단일피치 ·{' '}
            <span className="font-serif italic text-slate-700 dark:text-slate-200">
              F<sub className="not-italic font-sans text-[9px]">p</sub>
            </span>{' '}
            누적피치 ·{' '}
            <span className="font-serif italic text-slate-700 dark:text-slate-200">
              F<sub className="not-italic font-serif text-[9.5px]">α</sub>
            </span>{' '}
            치형총합 ·{' '}
            <span className="font-serif italic text-slate-700 dark:text-slate-200">
              F<sub className="not-italic font-serif text-[9.5px]">β</sub>
            </span>{' '}
            치선총합
          </span>
          <span>
            <strong className="text-slate-700 dark:text-slate-200">공차 산출</strong> ISO 1328-1 연속식 (모듈{' '}
            <span className="font-serif italic">m<sub className="not-italic font-sans text-[9px]">n</sub></span>={calcMn} · PCD{' '}
            <span className="font-serif italic">d</span>={calcD} · 치폭{' '}
            <span className="font-serif italic">b</span>={calcB} mm 기준)
          </span>
        </div>
      </div>
    </div>
  );
};
