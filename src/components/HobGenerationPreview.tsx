import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { GearDesignSpecs, GearType, HobToolSpecs } from '../types/gear';
import { createDefaultGearSpecs } from '../utils/gearPartHelpers';
import { HobSimulationResult, Point2D } from '../utils/hobSimulation';
import { Generating3DMode } from '../utils/generatingMachining3D';
import { GeneratingMachining3DViewport } from './GeneratingMachining3DViewport';

interface HobGenerationPreviewProps {
  hobSpecs: HobToolSpecs;
  gearType?: GearType;
  gearSpecs?: GearDesignSpecs;
  sim: HobSimulationResult;
  onOpenFullModal: () => void;
  pairedOverlayProfile?: Point2D[];
  pairedStockPolygons?: Point2D[][];
  pairedStock?: number;
}

type PreviewView = '3d' | 'space' | 'root' | 'full';

function rackToGear(pt: Point2D, rp: number, phi: number): Point2D {
  const u = pt.x + rp * phi;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  return {
    x: u * c - pt.y * s,
    y: u * s + pt.y * c,
  };
}

function toSvgPath(points: Point2D[], close = false): string {
  if (points.length === 0) return '';
  const cmds = points.map(
    (p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`
  );
  return close ? `${cmds.join(' ')} Z` : cmds.join(' ');
}

export const HobGenerationPreview: React.FC<HobGenerationPreviewProps> = ({
  hobSpecs,
  gearType = '인볼루트',
  gearSpecs,
  sim,
  onOpenFullModal,
  pairedOverlayProfile,
  pairedStockPolygons,
}) => {
  const [view, setView] = useState<PreviewView>('3d');
  const [mode3D, setMode3D] = useState<Generating3DMode>(
    hobSpecs.generatingKind === 'SHP'
      ? 'shaper'
      : gearType === '스플라인(IN)' || hobSpecs.generatingKind === 'SKYVING'
        ? 'skiving'
        : 'hobbing'
  );
  const [showPairedOverlay, setShowPairedOverlay] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isExpanded3D, setIsExpanded3D] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0.42);
  const progressRef = useRef<number>(0.42);
  progressRef.current = progress;
  const hasPairedOverlay = Boolean(pairedOverlayProfile && pairedOverlayProfile.length > 1);

  // Fallback GearDesignSpecs derived from hobSpecs + sim when caller omits gearSpecs
  const resolvedGearSpecs = useMemo<GearDesignSpecs>(() => {
    if (gearSpecs) return gearSpecs;
    const m = Math.max(0.4, hobSpecs.module || 2.5);
    const estTeeth = Math.max(12, Math.round((sim.pitchRadius * 2) / m));
    return {
      ...createDefaultGearSpecs(gearType),
      module: m,
      teeth: estTeeth,
      pressureAngle: hobSpecs.pressureAngle || 20,
      helixAngle: 0,
      profileShift: 0,
      faceWidth: Math.max(18, m * 10),
    };
  }, [gearSpecs, gearType, hobSpecs.module, hobSpecs.pressureAngle, sim.pitchRadius]);

  // Sync 3D machining mode with selected generatingKind (HOB / SHP / SKYVING) or internal spline
  useEffect(() => {
    if (hobSpecs.generatingKind === 'SHP') {
      setMode3D('shaper');
    } else if (
      hobSpecs.generatingKind === 'SKYVING' ||
      (!hobSpecs.generatingKind && gearType === '스플라인(IN)')
    ) {
      setMode3D('skiving');
    } else if (hobSpecs.generatingKind === 'HOB') {
      setMode3D('hobbing');
    }
  }, [gearType, hobSpecs.generatingKind]);

  // Escape & scroll-lock handling for fullscreen 3D modal
  useEffect(() => {
    if (!isExpanded3D) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded3D(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded3D]);

  const contactRatio = Math.min(
    0.94,
    sim.contactRollAngleRad / Math.max(1e-4, sim.entryExitRollAngleRad)
  );
  const entryStart = (1 - contactRatio) / 2;
  const exitEnd = (1 + contactRatio) / 2;

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let current = progressRef.current >= 0.999 ? 0 : progressRef.current;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      current += dt * (view === '3d' ? 0.16 : 0.22);
      if (current >= 1) {
        current = 0;
      }
      progressRef.current = current;
      setProgress(current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, view]);

  const envelopeSteps = useMemo(() => {
    const steps = 17;
    const list: Array<{ stepProgress: number; d: string }> = [];
    for (let i = 0; i < steps; i += 1) {
      const stepProgress = entryStart + ((exitEnd - entryStart) * i) / (steps - 1);
      const a = (1 - 2 * stepProgress) * sim.entryExitRollAngleRad;
      const pts = sim.singleHobToothOutline.map((p) => rackToGear(p, sim.pitchRadius, a));
      list.push({ stepProgress, d: toSvgPath(pts, true) });
    }
    return list;
  }, [sim, entryStart, exitEnd]);

  const sweepBounds = useMemo(() => {
    let maxAbsX = 0;
    let maxY = sim.tipRadius;
    const samples = [0, 0.25, 0.5, 0.75, 1];
    for (const p of samples) {
      const a = (1 - 2 * p) * sim.entryExitRollAngleRad;
      for (const pt of sim.singleHobToothOutline) {
        const mapped = rackToGear(pt, sim.pitchRadius, a);
        if (Math.abs(mapped.x) > maxAbsX) maxAbsX = Math.abs(mapped.x);
        if (mapped.y > maxY) maxY = mapped.y;
      }
    }
    return { maxAbsX, maxY };
  }, [sim]);

  const phi = (1 - 2 * progress) * sim.entryExitRollAngleRad;

  const innerCloseR = Math.max(1, sim.genRootRadius - hobSpecs.module * 1.5);
  const gearFillPath = useMemo(() => {
    if (sim.generatedSectorPath.length < 2) return '';
    const first = sim.generatedSectorPath[0];
    const last = sim.generatedSectorPath[sim.generatedSectorPath.length - 1];
    const aLast = Math.atan2(last.y, last.x);
    const aFirst = Math.atan2(first.y, first.x);
    const pts: Point2D[] = [...sim.generatedSectorPath];
    const arcSteps = 10;
    for (let i = 0; i <= arcSteps; i += 1) {
      const a = aLast + ((aFirst - aLast) * i) / arcSteps;
      pts.push({ x: innerCloseR * Math.cos(a), y: innerCloseR * Math.sin(a) });
    }
    return toSvgPath(pts, true);
  }, [sim.generatedSectorPath, innerCloseR]);

  const activeHobPts = useMemo(
    () => sim.singleHobToothOutline.map((p) => rackToGear(p, sim.pitchRadius, phi)),
    [sim.singleHobToothOutline, sim.pitchRadius, phi]
  );

  const viewBox = useMemo(() => {
    const m = Math.max(0.2, hobSpecs.module);
    if (view === 'full') {
      const halfW = Math.max(sim.transversePitch * 2.1, m * 6.0, sweepBounds.maxAbsX + m * 1.1);
      const topY = -Math.max(sim.tipRadius + hobSpecs.hobDedendum + m * 1.3, sweepBounds.maxY + m * 0.6);
      const botY = -(sim.genRootRadius - m * 1.9);
      return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
    }
    if (view === 'root') {
      const halfW = Math.max(sim.transversePitch * 0.78, m * 2.1);
      const focusY = (sim.genRootRadius + sim.genTifRadius) / 2;
      const topY = -(focusY + m * 1.55);
      const botY = -(focusY - m * 1.3);
      return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
    }
    const halfW = Math.max(sim.transversePitch * 1.4, m * 4.0, sweepBounds.maxAbsX + m * 0.55);
    const topY = -Math.max(
      sim.tipRadius + hobSpecs.hobDedendum * 0.85 + m * 0.8,
      sweepBounds.maxY + m * 0.4
    );
    const botY = -(sim.genRootRadius - m * 1.3);
    return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
  }, [view, hobSpecs.module, hobSpecs.hobDedendum, sim, sweepBounds]);

  const vbParts = viewBox.split(' ').map(Number);
  const vbWidth = vbParts[2] || 20;
  const pxUnit = vbWidth / 440;
  const isRoughing = hobSpecs.cutType === 'roughing';

  const circleCallouts = [
    { label: `da`, r: sim.tipRadius, color: '#0284c7', dash: '4 3' },
    { label: `PCD`, r: sim.pitchRadius, color: '#059669', dash: '6 3' },
    { label: `TIF`, r: sim.genTifRadius, color: '#d97706', dash: '4 2' },
    { label: `df`, r: sim.genRootRadius, color: '#dc2626', dash: '5 2' },
  ];

  const shaperTypeLabel =
    hobSpecs.shaperCutterType === 'shank'
      ? '생크형'
      : hobSpecs.shaperCutterType === 'bell'
        ? '벨형'
        : '디스크형';
  const mode3DLabel =
    mode3D === 'hobbing'
      ? `호빙(HOB) · z0=${hobSpecs.starts} · ${hobSpecs.gashes}홈`
      : mode3D === 'worm'
        ? `웜휠 연삭 · z_w=${hobSpecs.starts}`
        : mode3D === 'shaper'
          ? `셰이퍼(SHP) · z0=${hobSpecs.shaperTeeth ?? 20} · ${shaperTypeLabel} · ${gearType === '스플라인(IN)' ? '내치' : '외치'}`
          : `스카이빙(SKYVING) · Σ=${gearType === '스플라인(IN)' ? '18° (내치)' : '20° (외치)'}`;

  const shaperStrokeCycle = (progress * 4) % 1;
  const phaseText =
    view === '3d'
      ? mode3D === 'shaper'
        ? shaperStrokeCycle < 0.56
          ? '하강 절삭 (↓)'
          : '상승 복귀·후퇴 (↑)'
        : progress < 0.18
          ? '상단 진입'
          : progress <= 0.82
            ? mode3D === 'worm'
              ? '연삭 이송'
              : mode3D === 'skiving'
                ? '스카이빙 절삭'
                : '호빙 이송'
            : '하단 통과'
      : progress < entryStart
        ? '진입 대기'
        : progress < 0.42
          ? '좌측면 창성'
          : progress <= 0.58
            ? '치저·이뿌리'
            : progress <= exitEnd
              ? '우측면 창성'
              : '완전 이탈';

  const handleExpandClick = () => {
    if (view === '3d') {
      setIsExpanded3D((prev) => !prev);
    } else {
      onOpenFullModal();
    }
  };

  const renderContent = (fullscreen: boolean) => (
    <div
      className={
        fullscreen
          ? 'flex flex-col flex-1 min-h-0 h-full space-y-2'
          : 'flex flex-col flex-1 min-h-0 space-y-1.5'
      }
    >
      {/* Compact Inline Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[10px] font-semibold">
          {(
            [
              { id: '3d', label: '3D 가공' },
              { id: 'space', label: '치홈' },
              { id: 'root', label: '이뿌리' },
              { id: 'full', label: '전체' },
            ] as const
          ).map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => {
                setView(z.id);
                if (z.id !== '3d' && fullscreen) {
                  setIsExpanded3D(false);
                }
              }}
              style={view === z.id ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                view === z.id
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {view !== '3d' && hasPairedOverlay && (
            <button
              type="button"
              onClick={() => setShowPairedOverlay((prev) => !prev)}
              title="완성 / 황삭 치형 단면 중첩 표시"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border transition-colors cursor-pointer ${
                showPairedOverlay
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>중첩</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!isPlaying && progress >= 0.98) {
                setProgress(0);
              }
              setIsPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? '정지' : '재생'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setProgress(view === '3d' ? 0.42 : 0.5);
            }}
            title="초기 위치로"
            className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleExpandClick}
            title={
              view === '3d'
                ? fullscreen
                  ? '전체 화면 닫기 (ESC)'
                  : '3D 가공 시뮬레이션 전체 화면'
                : '2D 창성 시뮬레이션 크게 보기'
            }
            className="p-1 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Area (3D WebGL or 2D SVG) */}
      <div
        className={`relative flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white overflow-hidden flex items-center justify-center ${
          fullscreen ? 'min-h-0' : view === '3d' ? 'min-h-[268px]' : 'min-h-[190px]'
        }`}
      >
        {view === '3d' ? (
          <GeneratingMachining3DViewport
            mode={mode3D}
            onChangeMode={setMode3D}
            hobSpecs={hobSpecs}
            gearType={gearType}
            gearSpecs={resolvedGearSpecs}
            sim={sim}
            progress={progress}
            isPlaying={isPlaying}
          />
        ) : (
          <svg
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full max-h-[268px] block select-none"
            role="img"
            aria-label="호브 창성 시뮬레이션 실시간 화면"
          >
            {/* Reference Circles */}
            {circleCallouts.map((c) => (
              <circle
                key={c.label}
                cx={0}
                cy={0}
                r={c.r}
                fill="none"
                stroke={c.color}
                strokeWidth={pxUnit * 1.0}
                strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
                opacity={0.6}
              />
            ))}

            {/* Center Tooth Space Symmetry Axis */}
            <line
              x1={0}
              x2={0}
              y1={vbParts[1]}
              y2={vbParts[1] + vbParts[3]}
              stroke="#94a3b8"
              strokeOpacity={0.45}
              strokeWidth={pxUnit * 0.85}
              strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
            />

            {/* Progressive Hob Envelope Sweep */}
            {envelopeSteps.map((step, i) => {
              const visible = step.stepProgress <= progress + 0.02;
              if (!visible) return null;
              return (
                <path
                  key={i}
                  d={step.d}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={pxUnit * 0.75}
                  opacity={0.32}
                />
              );
            })}

            {/* Generated Gear Solid Fill */}
            {gearFillPath && (
              <path
                d={gearFillPath}
                fill={isRoughing ? 'rgba(245, 158, 11, 0.14)' : 'rgba(37, 99, 235, 0.12)'}
                stroke={isRoughing ? '#d97706' : '#2563eb'}
                strokeWidth={pxUnit * 2.0}
                strokeLinejoin="round"
              />
            )}

            {/* Shaded Roughing Stock Allowance */}
            {(isRoughing ? sim.stockPolygons : showPairedOverlay ? pairedStockPolygons || [] : []).map(
              (poly, idx) => (
                <path
                  key={`stk-${idx}`}
                  d={toSvgPath(poly, true)}
                  fill={isRoughing ? 'rgba(245, 158, 11, 0.30)' : 'rgba(245, 158, 11, 0.22)'}
                  fillRule="evenodd"
                  stroke="none"
                />
              )
            )}

            {/* Paired Finishing / Roughing Superimposed Profile */}
            {showPairedOverlay && hasPairedOverlay && pairedOverlayProfile && (
              <path
                d={toSvgPath(pairedOverlayProfile, false)}
                fill="none"
                stroke={isRoughing ? '#2563eb' : '#d97706'}
                strokeWidth={pxUnit * 1.8}
                strokeDasharray={`${pxUnit * 5.5} ${pxUnit * 2.5}`}
                strokeLinejoin="round"
                opacity={0.95}
              />
            )}

            {/* Target Finished Gear Profile Overlay */}
            {!showPairedOverlay && sim.targetSectorPath.length > 1 && (
              <path
                d={toSvgPath(sim.targetSectorPath, false)}
                fill="none"
                stroke="#059669"
                strokeWidth={pxUnit * 1.45}
                strokeDasharray={`${pxUnit * 4} ${pxUnit * 2.5}`}
                opacity={0.9}
              />
            )}

            {/* Active Moving Hob Cutter Tooth */}
            {activeHobPts.length > 1 && (
              <path
                d={toSvgPath(activeHobPts, true)}
                fill="rgba(225, 29, 72, 0.16)"
                stroke="#e11d48"
                strokeWidth={pxUnit * 1.85}
                strokeLinejoin="round"
              />
            )}

            {/* TIF & Root key markers */}
            <circle
              cx={sim.tifPointRight.x}
              cy={-sim.tifPointRight.y}
              r={pxUnit * 3.4}
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth={pxUnit * 1.1}
            />
            <circle
              cx={sim.rootBottomPoint.x}
              cy={-sim.rootBottomPoint.y}
              r={pxUnit * 3.4}
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth={pxUnit * 1.1}
            />
          </svg>
        )}

        {/* Compact Top-Left Legend (solid bg, no backdrop-filter over WebGL) */}
        <div className="pointer-events-none absolute top-1.5 left-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-700 shadow-2xs">
          {view === '3d' ? (
            <span>
              {mode3DLabel} · z={resolvedGearSpecs.teeth} · m={resolvedGearSpecs.module}
              {resolvedGearSpecs.helixAngle ? ` · β=${resolvedGearSpecs.helixAngle}°` : ''}
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-0.5 inline-block"
                  style={{ backgroundColor: isRoughing ? '#d97706' : '#2563eb' }}
                />
                창성
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-0.5 bg-emerald-600 inline-block" />
                목표
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-0.5 bg-rose-600 inline-block" />
                공구
              </span>
            </>
          )}
        </div>

        {/* Compact Top-Right Phase Label */}
        <div className="pointer-events-none absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-600 tabular-nums shadow-2xs">
          {phaseText} · {(progress * 100).toFixed(0)}%
        </div>
      </div>

      {/* Inline Entry -> Center -> Exit Scrubber */}
      <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
        <span className="shrink-0">진입</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.005}
          value={progress}
          onChange={(e) => {
            setIsPlaying(false);
            setProgress(Number(e.target.value));
          }}
          className="flex-1 accent-blue-600 cursor-pointer"
          aria-label="창성 공구 진행 위치"
        />
        <span className="shrink-0">이탈</span>
      </div>
    </div>
  );

  return (
    <>
      {!isExpanded3D ? (
        renderContent(false)
      ) : (
        <div className="flex-1 min-h-[268px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <span>3D 가공 시뮬레이션 전체 화면 실행 중</span>
          <button
            type="button"
            onClick={() => setIsExpanded3D(false)}
            className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
          >
            원래 크기로 돌아가기
          </button>
        </div>
      )}

      {isExpanded3D && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3 sm:p-5"
          onClick={() => setIsExpanded3D(false)}
        >
          <div
            className="w-full h-full max-w-[1440px] max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-3 sm:p-4 flex flex-col min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  GENERATING 3D 가공 시뮬레이션
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {mode3DLabel} · z={resolvedGearSpecs.teeth} · m={resolvedGearSpecs.module}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsExpanded3D(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>닫기</span>
              </button>
            </div>
            {renderContent(true)}
          </div>
        </div>
      )}
    </>
  );
};
