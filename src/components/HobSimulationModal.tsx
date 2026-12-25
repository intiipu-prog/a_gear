import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, X } from 'lucide-react';
import { GearDesignSpecs, GearType, HobToolSpecs, ToolLinkedGearSnapshot } from '../types/gear';
import { mmToIn } from '../utils/gearMath';
import { HobSimulationResult, Point2D, simulateHobGeneration } from '../utils/hobSimulation';

interface HobSimulationModalProps {
  isOpen: boolean;
  toolName: string;
  hobSpecs: HobToolSpecs;
  gearType: GearType;
  gearSpecs: GearDesignSpecs;
  linkedGear: ToolLinkedGearSnapshot;
  onClose: () => void;
}

type ZoomPreset = 'full' | 'space' | 'root';
type PlaySpeed = 0.5 | 1 | 2;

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

function formatSigned3(val: number): string {
  const clean = Math.abs(val) < 1e-6 ? 0 : val;
  return `${clean > 0 ? '+' : ''}${clean.toFixed(3)}`;
}

export const HobSimulationModal: React.FC<HobSimulationModalProps> = ({
  isOpen,
  toolName,
  hobSpecs,
  gearType,
  gearSpecs,
  linkedGear,
  onClose,
}) => {
  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('space');
  // Playback mode: auto-play from complete entry (progress=0, left outside da) to complete exit (progress=1, right outside da)
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0); // 0 .. 1
  const [playSpeed, setPlaySpeed] = useState<PlaySpeed>(1);
  const [loopPlay, setLoopPlay] = useState(true);
  const [showFullRack, setShowFullRack] = useState(false);
  const [showEnvelope, setShowEnvelope] = useState(true);
  const [showHobCutter, setShowHobCutter] = useState(true);
  const [showTargetOverlay, setShowTargetOverlay] = useState(true);
  const [showCircles, setShowCircles] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);

  const progressRef = useRef(0);
  progressRef.current = progress;

  const sim: HobSimulationResult = useMemo(
    () => simulateHobGeneration(hobSpecs, gearType, gearSpecs),
    [hobSpecs, gearType, gearSpecs]
  );

  // Entry/exit contact zone thresholds within [0 .. 1]
  const contactRatio = Math.min(
    0.94,
    sim.contactRollAngleRad / Math.max(1e-4, sim.entryExitRollAngleRad)
  );
  const entryStart = (1 - contactRatio) / 2;
  const exitEnd = (1 + contactRatio) / 2;

  // Auto-start playback from complete entry whenever modal opens
  useEffect(() => {
    if (isOpen) {
      progressRef.current = 0;
      setProgress(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }, [isOpen]);

  // Smooth unidirectional playback loop: complete entry (0) -> center root (0.5) -> complete exit (1)
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let current = progressRef.current >= 0.999 ? 0 : progressRef.current;
    let holdRemaining = 0;

    if (current !== progressRef.current) {
      progressRef.current = current;
      setProgress(current);
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (holdRemaining > 0) {
        holdRemaining -= dt;
        if (holdRemaining <= 0) {
          current = 0;
          progressRef.current = 0;
          setProgress(0);
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      // ~5.2s per full entry-to-exit pass at 1x speed
      current += dt * 0.192 * playSpeed;
      if (current >= 1) {
        current = 1;
        progressRef.current = 1;
        setProgress(1);
        if (loopPlay) {
          holdRemaining = 0.65;
          rafId = requestAnimationFrame(tick);
        } else {
          setIsPlaying(false);
        }
        return;
      }

      progressRef.current = current;
      setProgress(current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, playSpeed, loopPlay]);

  // Progressive envelope sweep outlines across the cutting contact zone [entryStart .. exitEnd]
  const envelopeSteps = useMemo(() => {
    if (!isOpen || !showEnvelope) return [];
    const outline = showFullRack ? sim.hobRackOutline : sim.singleHobToothOutline;
    const steps = 23;
    const list: Array<{ stepProgress: number; d: string }> = [];
    for (let i = 0; i < steps; i += 1) {
      const stepProgress = entryStart + ((exitEnd - entryStart) * i) / (steps - 1);
      const a = (1 - 2 * stepProgress) * sim.entryExitRollAngleRad;
      const pts = outline.map((p) => rackToGear(p, sim.pitchRadius, a));
      list.push({ stepProgress, d: toSvgPath(pts, true) });
    }
    return list;
  }, [isOpen, showEnvelope, showFullRack, sim, entryStart, exitEnd]);

  // Compute bounding extremes of single cutter tooth across full entry -> center -> exit travel
  const sweepBounds = useMemo(() => {
    let maxAbsX = 0;
    let maxY = sim.tipRadius;
    const sampleProgresses = [0, 0.25, 0.5, 0.75, 1];
    for (const p of sampleProgresses) {
      const a = (1 - 2 * p) * sim.entryExitRollAngleRad;
      for (const pt of sim.singleHobToothOutline) {
        const mapped = rackToGear(pt, sim.pitchRadius, a);
        const absX = Math.abs(mapped.x);
        if (absX > maxAbsX) maxAbsX = absX;
        if (mapped.y > maxY) maxY = mapped.y;
      }
    }
    return { maxAbsX, maxY };
  }, [sim]);

  if (!isOpen) return null;

  // Map progress [0..1] -> roll angle phi [+entryExit .. -entryExit] (left entry -> center -> right exit)
  const phi = (1 - 2 * progress) * sim.entryExitRollAngleRad;

  // Live machining phase classification
  const phaseInfo = (() => {
    if (progress < entryStart) {
      return {
        label: '진입 대기 (외경 밖)',
        dotClass: 'bg-sky-500',
        textClass: 'text-sky-600 dark:text-sky-400',
      };
    }
    if (progress < 0.42) {
      return {
        label: '공구 진입·좌측면 절삭',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    }
    if (progress <= 0.58) {
      return {
        label: '치저·이뿌리 창성',
        dotClass: 'bg-blue-600',
        textClass: 'text-blue-600 dark:text-blue-400',
      };
    }
    if (progress <= exitEnd) {
      return {
        label: '공구 이탈·우측면 절삭',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    }
    return {
      label: '완전 이탈 (외경 통과)',
      dotClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
    };
  })();

  // Build gear solid fill polygon by closing the sector path along an inner arc below root
  const innerCloseR = Math.max(1, sim.genRootRadius - hobSpecs.module * 1.6);
  const gearFillPath = (() => {
    if (sim.generatedSectorPath.length < 2) return '';
    const first = sim.generatedSectorPath[0];
    const last = sim.generatedSectorPath[sim.generatedSectorPath.length - 1];
    const aLast = Math.atan2(last.y, last.x);
    const aFirst = Math.atan2(first.y, first.x);
    const pts: Point2D[] = [...sim.generatedSectorPath];
    const arcSteps = 12;
    for (let i = 0; i <= arcSteps; i += 1) {
      const a = aLast + ((aFirst - aLast) * i) / arcSteps;
      pts.push({ x: innerCloseR * Math.cos(a), y: innerCloseR * Math.sin(a) });
    }
    return toSvgPath(pts, true);
  })();

  // Active generating cutter outline at current roll angle phi
  const cutterBaseOutline = showFullRack ? sim.hobRackOutline : sim.singleHobToothOutline;
  const activeHobPts = cutterBaseOutline.map((p) => rackToGear(p, sim.pitchRadius, phi));

  // Compute SVG viewBox so full entry-to-exit sweep stays framed without clipping
  const viewBox = (() => {
    const m = Math.max(0.2, hobSpecs.module);
    if (zoomPreset === 'full') {
      const halfW = Math.max(sim.transversePitch * 2.2, m * 6.5, sweepBounds.maxAbsX + m * 1.2);
      const topY = -Math.max(sim.tipRadius + hobSpecs.hobDedendum + m * 1.5, sweepBounds.maxY + m * 0.7);
      const botY = -(sim.genRootRadius - m * 2.1);
      return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
    }
    if (zoomPreset === 'root') {
      const halfW = Math.max(sim.transversePitch * 0.78, m * 2.2);
      const focusY = (sim.genRootRadius + sim.genTifRadius) / 2;
      const topY = -(focusY + m * 1.6);
      const botY = -(focusY - m * 1.35);
      return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
    }
    // 'space' default: center tooth space + adjacent teeth + complete entry-to-exit cutter sweep
    const halfW = Math.max(sim.transversePitch * 1.45, m * 4.2, sweepBounds.maxAbsX + m * 0.65);
    const topY = -Math.max(
      sim.tipRadius + hobSpecs.hobDedendum * 0.9 + m * 0.9,
      sweepBounds.maxY + m * 0.45
    );
    const botY = -(sim.genRootRadius - m * 1.35);
    return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
  })();

  // Scale stroke widths proportionally to viewBox width so hairlines stay crisp for any module
  const vbParts = viewBox.split(' ').map(Number);
  const vbWidth = vbParts[2] || 20;
  const pxUnit = vbWidth / 640;

  const isRoughing = hobSpecs.cutType === 'roughing';

  // Dimension callout X positions on right side of viewBox
  const calloutBaseX = vbParts[0] + vbWidth * 0.77;
  const circleCallouts = [
    { label: `da ${sim.genTipDia.toFixed(3)}`, r: sim.tipRadius, color: '#0ea5e9', dash: '4 3' },
    { label: `PCD ${(sim.pitchRadius * 2).toFixed(3)}`, r: sim.pitchRadius, color: '#10b981', dash: '6 3' },
    { label: `BCD ${(sim.baseRadius * 2).toFixed(3)}`, r: sim.baseRadius, color: '#8b5cf6', dash: '2 3' },
    { label: `TIF(창성) ${sim.genTifDia.toFixed(3)}`, r: sim.genTifRadius, color: '#f59e0b', dash: '4 2' },
    { label: `df(창성) ${sim.genRootDia.toFixed(3)}`, r: sim.genRootRadius, color: '#ef4444', dash: '5 2' },
  ];

  // Inspection table rows
  const dimensionRows = [
    {
      label: '창성 치저경 (df)',
      gen: `${sim.genRootDia.toFixed(3)} mm`,
      target: `${sim.targetRootDia.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.deltaRootDia)} mm`,
      sub: `${mmToIn(sim.genRootDia).toFixed(4)} in`,
      warn: Math.abs(sim.deltaRootDia) > 0.15,
    },
    {
      label: '창성 인볼루트 시작경 (TIF)',
      gen: `${sim.genTifDia.toFixed(3)} mm`,
      target: `${sim.targetTifDia.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.deltaTifDia)} mm`,
      sub: sim.hasUndercut ? '언더컷 주의' : '정상 창성',
      warn: sim.hasUndercut,
    },
    {
      label: '외경 / 치끝경 (da)',
      gen: `${sim.genTipDia.toFixed(3)} mm`,
      target: `${linkedGear.outerDia.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.genTipDia - linkedGear.outerDia)} mm`,
      sub: `전치높이 h=${sim.genWholeDepth.toFixed(3)}`,
      warn: false,
    },
    {
      label: '창성 법선 치두께 (sn)',
      gen: `${sim.genToothThicknessNormal.toFixed(3)} mm`,
      target: `${sim.targetToothThicknessNormal.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.genToothThicknessNormal - sim.targetToothThicknessNormal)} mm`,
      sub: `치홈폭 en=${sim.genSpaceWidthNormal.toFixed(3)}`,
      warn: isRoughing && sim.actualStockPerFlank < 0,
    },
    {
      label: '편측 정삭 여유 (STOCK)',
      gen: `${formatSigned3(sim.actualStockPerFlank)} mm`,
      target: isRoughing ? `+${hobSpecs.stockPerFlank.toFixed(3)} mm` : '0.000 mm',
      delta: `${formatSigned3(sim.actualStockPerFlank - (isRoughing ? hobSpecs.stockPerFlank : 0))} mm`,
      sub: `양측 ${(sim.actualStockPerFlank * 2).toFixed(3)} mm`,
      warn: isRoughing && sim.actualStockPerFlank < hobSpecs.stockPerFlank * 0.5,
    },
    {
      label: `창성 오버핀 (M.O.P, dp=${sim.measurePinDia.toFixed(3)})`,
      gen: `${sim.genOverPin.toFixed(3)} mm`,
      target: `${sim.targetOverPin.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.deltaOverPin)} mm`,
      sub: `${mmToIn(sim.genOverPin).toFixed(4)} in`,
      warn: false,
    },
    {
      label: `창성 걸치기 치두께 (Wk, k=${sim.spanTeethK})`,
      gen: `${sim.genSpanWk.toFixed(3)} mm`,
      target: `${sim.targetSpanWk.toFixed(3)} mm`,
      delta: `${formatSigned3(sim.deltaSpanWk)} mm`,
      sub: `${mmToIn(sim.genSpanWk).toFixed(4)} in`,
      warn: false,
    },
    {
      label: '이뿌리 최소 필렛 R / 치끝두께 sa',
      gen: `R${sim.minRootFilletRadius.toFixed(3)} / ${sim.tipToothThickness.toFixed(3)}`,
      target: `공구 R${hobSpecs.tipRadius.toFixed(3)}`,
      delta: sim.tipToothThickness < hobSpecs.module * 0.25 ? '치끝 뾰족' : '정상',
      sub: sim.protuberanceDepth > 0 ? `프로튜버런스 ${sim.protuberanceDepth.toFixed(3)}` : '표준 필렛',
      warn: sim.tipToothThickness < hobSpecs.module * 0.25,
    },
  ];

  const handleTogglePlay = () => {
    if (!isPlaying && progressRef.current >= 0.999) {
      progressRef.current = 0;
      setProgress(0);
    }
    setIsPlaying((v) => !v);
  };

  const handleRestartSweep = () => {
    progressRef.current = 0;
    setProgress(0);
    setIsPlaying(true);
  };

  const handleCenterAlign = () => {
    setIsPlaying(false);
    progressRef.current = 0.5;
    setProgress(0.5);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-1.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="GENERATING 창성 시뮬레이션"
    >
      <div className="w-full max-w-[1340px] max-h-[95vh] sm:max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/80 flex items-start sm:items-center justify-between gap-2.5 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              GENERATING 창성 치형 시뮬레이션 (Generating Profile Simulation)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {toolName}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {isRoughing
                ? `황삭 (Roughing · 편측 STOCK ${hobSpecs.stockPerFlank.toFixed(3)} mm)`
                : '완성 (Finishing)'}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {linkedGear.partNumber ? `[${linkedGear.partNumber}] ` : ''}
              {linkedGear.gearName} ({linkedGear.elementLabel}, m={hobSpecs.module.toFixed(3)}, z={linkedGear.teeth}, α={hobSpecs.pressureAngle.toFixed(2)}°)
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Body: 2-Column Precision Engineering Split */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left 7 Cols: Interactive 2D Generating Profile Canvas */}
          <div className="lg:col-span-7 flex flex-col bg-slate-50/40 dark:bg-slate-950/40">
            {/* Viewport Toolbar */}
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { key: 'full', label: '전체 치형' },
                    { key: 'space', label: '진입·창성·이탈' },
                    { key: 'root', label: '이뿌리·TIF 확대' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setZoomPreset(p.key)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      zoomPreset === p.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showHobCutter}
                    onChange={(e) => setShowHobCutter(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>창성 공구</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showFullRack}
                    onChange={(e) => setShowFullRack(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>3치 랙</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showEnvelope}
                    onChange={(e) => setShowEnvelope(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>포락선 궤적</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showTargetOverlay}
                    onChange={(e) => setShowTargetOverlay(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>완성 기준</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCircles}
                    onChange={(e) => setShowCircles(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>기준원</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showDimensions}
                    onChange={(e) => setShowDimensions(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>치수</span>
                </label>
              </div>
            </div>

            {/* SVG Stage (White Background) */}
            <div className="relative flex-1 min-h-[240px] sm:min-h-[360px] flex items-center justify-center p-2 sm:p-3 bg-white">
              <svg
                viewBox={viewBox}
                className="w-full h-full max-h-[380px] sm:max-h-[500px] select-none"
                role="img"
                aria-label="GENERATING 창성 치형 2D 시뮬레이션"
              >
                {/* Reference Circles centered at gear origin (0, 0) */}
                {showCircles &&
                  circleCallouts.map((c) => (
                    <circle
                      key={c.label}
                      cx={0}
                      cy={0}
                      r={c.r}
                      fill="none"
                      stroke={c.color}
                      strokeOpacity={0.55}
                      strokeWidth={pxUnit * 1.15}
                      strokeDasharray={`${pxUnit * 5} ${pxUnit * 3.5}`}
                    />
                  ))}

                {/* Center tooth space symmetry axis */}
                <line
                  x1={0}
                  x2={0}
                  y1={vbParts[1]}
                  y2={vbParts[1] + vbParts[3]}
                  stroke="#94a3b8"
                  strokeOpacity={0.45}
                  strokeWidth={pxUnit * 0.9}
                  strokeDasharray={`${pxUnit * 6} ${pxUnit * 4}`}
                />

                {/* Generated Gear Body Fill */}
                <path
                  d={gearFillPath}
                  fill="rgba(37, 99, 235, 0.10)"
                  stroke="#2563eb"
                  strokeWidth={pxUnit * 2.1}
                  strokeLinejoin="round"
                />

                {/* Shaded Finishing Stock Allowance (황삭 시 정삭 여유 영역) */}
                {isRoughing &&
                  showTargetOverlay &&
                  sim.stockPolygons.map((poly, idx) => (
                    <path
                      key={`stock-${idx}`}
                      d={toSvgPath(poly, true)}
                      fill="rgba(245, 158, 11, 0.32)"
                      stroke="#d97706"
                      strokeWidth={pxUnit * 1.0}
                    />
                  ))}

                {/* Finished Target Gear Overlay (dashed green reference) */}
                {showTargetOverlay && (
                  <path
                    d={toSvgPath(sim.targetSectorPath, false)}
                    fill="none"
                    stroke="#059669"
                    strokeWidth={pxUnit * 1.4}
                    strokeDasharray={`${pxUnit * 4.5} ${pxUnit * 3}`}
                  />
                )}

                {/* Progressive Envelope Sweep Positions (swept trail bright, upcoming guide faint) */}
                {envelopeSteps.map((step, idx) => {
                  const swept = step.stepProgress <= progress + 0.005;
                  return (
                    <path
                      key={`env-${idx}`}
                      d={step.d}
                      fill="none"
                      stroke="#f59e0b"
                      strokeOpacity={swept ? 0.34 : 0.08}
                      strokeWidth={pxUnit * (swept ? 0.95 : 0.7)}
                    />
                  );
                })}

                {/* Active Generating Cutter at current roll angle phi */}
                {showHobCutter && (
                  <path
                    d={toSvgPath(activeHobPts, true)}
                    fill="rgba(217, 119, 6, 0.18)"
                    stroke="#d97706"
                    strokeWidth={pxUnit * 1.9}
                    strokeLinejoin="round"
                  />
                )}

                {/* TIF Marker Point on right flank */}
                <circle
                  cx={sim.tifPointRight.x}
                  cy={-sim.tifPointRight.y}
                  r={pxUnit * 4.0}
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth={pxUnit * 1.4}
                />

                {/* Generated Root Bottom Point */}
                <circle
                  cx={sim.rootBottomPoint.x}
                  cy={-sim.rootBottomPoint.y}
                  r={pxUnit * 3.6}
                  fill="#ef4444"
                  stroke="#ffffff"
                  strokeWidth={pxUnit * 1.4}
                />

                {/* Dimension Labels Overlay */}
                {showDimensions && (
                  <g>
                    {circleCallouts.map((c, idx) => {
                      const yCoord = -c.r;
                      if (yCoord < vbParts[1] + pxUnit * 10 || yCoord > vbParts[1] + vbParts[3] - pxUnit * 8) {
                        return null;
                      }
                      const labelX = calloutBaseX;
                      const staggerY = yCoord + (idx === 3 ? -pxUnit * 4 : idx === 4 ? pxUnit * 9 : -pxUnit * 2);
                      return (
                        <g key={`lbl-${c.label}`}>
                          <line
                            x1={0}
                            x2={labelX - pxUnit * 4}
                            y1={yCoord}
                            y2={yCoord}
                            stroke={c.color}
                            strokeOpacity={0.35}
                            strokeWidth={pxUnit * 0.75}
                          />
                          <text
                            x={labelX}
                            y={staggerY}
                            fill={c.color}
                            fontSize={pxUnit * 11}
                            fontFamily="JetBrains Mono, monospace"
                            fontWeight="600"
                          >
                            {c.label}
                          </text>
                        </g>
                      );
                    })}

                    {/* STOCK callout when roughing */}
                    {isRoughing && (
                      <text
                        x={vbParts[0] + pxUnit * 14}
                        y={vbParts[1] + pxUnit * 22}
                        fill="#d97706"
                        fontSize={pxUnit * 11.5}
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                      >
                        STOCK(편측): {formatSigned3(sim.actualStockPerFlank)} mm
                      </text>
                    )}
                  </g>
                )}
              </svg>

              {/* Compact Bottom-Left Legend */}
              <div className="absolute bottom-2.5 left-3 flex flex-wrap items-center gap-3 text-[10px] font-medium bg-white/95 border border-slate-200 rounded-md px-2.5 py-1 text-slate-700 shadow-2xs">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                  <span>창성 치형</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 border-t border-dashed border-emerald-600 inline-block" />
                  <span>완성 기준</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-2 bg-amber-500/30 border border-amber-600 inline-block" />
                  <span>{isRoughing ? '공구 / 정삭여유(STOCK)' : '창성 공구'}</span>
                </span>
              </div>
            </div>

            {/* Playback Mode Controls: Complete Entry -> Root Generation -> Complete Exit */}
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              {/* Row 1: Transport Controls + Speed + Loop + Live Phase Readout */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    style={{ backgroundColor: 'var(--agear-accent)' }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? '일시정지' : '자동 재생'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRestartSweep}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                    title="공구 진입부터 완전 이탈까지 처음부터 다시 재생"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                    <span>진입→이탈 재시작</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCenterAlign}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                    title="치저 중심(φ=0°) 위치에 정지"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>중심 φ=0°</span>
                  </button>

                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg ml-1">
                    {([0.5, 1, 2] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaySpeed(spd)}
                        className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                          playSpeed === spd
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 ml-1.5 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={loopPlay}
                      onChange={(e) => setLoopPlay(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>반복</span>
                  </label>
                </div>

                {/* Live Phase Readout (unboxed, clean typographic telemetry) */}
                <div className="flex items-center gap-2 text-[11px] whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <span className={`w-2 h-2 rounded-full ${phaseInfo.dotClass}`} />
                    <span className={phaseInfo.textClass}>{phaseInfo.label}</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    φ {((phi * 180) / Math.PI) >= 0 ? '+' : ''}{((phi * 180) / Math.PI).toFixed(1)}°
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 w-9 text-right">
                    {Math.round(progress * 100)}%
                  </span>
                </div>
              </div>

              {/* Row 2: Entry -> Cutting -> Exit Progress Scrubber */}
              <div className="flex items-center gap-2.5">
                <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">
                  진입
                </span>
                <div className="relative flex-1 flex items-center">
                  {/* Subtle cutting contact zone track marker */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-amber-400/35 dark:bg-amber-500/25"
                    style={{
                      left: `${(entryStart * 100).toFixed(1)}%`,
                      width: `${((exitEnd - entryStart) * 100).toFixed(1)}%`,
                    }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.002}
                    value={progress}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setIsPlaying(false);
                      progressRef.current = val;
                      setProgress(val);
                    }}
                    aria-label="창성 공구 진입에서 완전 이탈까지 진행률"
                    className="relative z-10 w-full accent-blue-600 cursor-pointer"
                  />
                </div>
                <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">
                  완전 이탈
                </span>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Generated Dimensions (창성치수) Verification Panel */}
          <div className="lg:col-span-5 flex flex-col bg-white dark:bg-slate-900">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  창성 치수 계산 결과 (Generated Dimensions)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  기준 치두께 s₀={hobSpecs.hobToothThickness.toFixed(3)} mm · ha₀={hobSpecs.hobAddendum.toFixed(3)} mm · ρa₀={hobSpecs.tipRadius.toFixed(3)} mm
                </p>
              </div>
              <span
                className={`text-xs font-bold ${
                  sim.hasUndercut
                    ? 'text-rose-600 dark:text-rose-400'
                    : isRoughing
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {sim.hasUndercut
                  ? '▲ 언더컷 주의'
                  : isRoughing
                    ? '● 황삭 여유 확보'
                    : '● 정상 창성'}
              </span>
            </div>

            {/* Dimension Verification Table */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3 text-left font-semibold">창성 항목</th>
                      <th className="py-2 px-2 text-right font-semibold">창성치수</th>
                      <th className="py-2 px-2 text-right font-semibold">목표치</th>
                      <th className="py-2 px-3 text-right font-semibold">편차 / 비고</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dimensionRows.map((row) => (
                      <tr
                        key={row.label}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {row.label}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">{row.sub}</div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {row.gen}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {row.target}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            row.warn
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {row.delta}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Generating Cutter Geometry Summary Box */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/60 dark:bg-slate-950/60 space-y-2 text-xs">
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  창성 공구 기하 요약 (Generating Tool Geometry)
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">공구 외경 / 내경</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Ø{hobSpecs.outerDia.toFixed(1)} / Ø{hobSpecs.boreDia.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">유효 피치경 (D₀)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Ø{sim.effectiveHobPitchDia.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">줄수 / 홈수 / 방향</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {hobSpecs.starts}줄 · {hobSpecs.gashes}홈 · {hobSpecs.hand}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">이론 리드각 (γ₀)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {sim.calculatedLeadAngleDeg.toFixed(3)}°
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">전치높이 (ha₀+hf₀)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {(hobSpecs.hobAddendum + hobSpecs.hobDedendum).toFixed(3)} mm
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">절입 보정 (ΔE)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {formatSigned3(hobSpecs.radialShift)} mm
                    </span>
                  </div>
                </div>
                {sim.hasUndercut && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                    ▲ 이뿌리 언더컷이 감지되었습니다 (예상량 {sim.undercutAmount.toFixed(3)} mm). 전위계수 증가, 공구 치끝 높이(ha₀) 조정 또는 치끝 R 확대를 검토하세요.
                  </p>
                )}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
