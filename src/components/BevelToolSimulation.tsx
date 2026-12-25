import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { BevelPinionFlankMode, BevelToolSpecs } from '../types/gear';
import { BevelSimulationResult } from '../utils/formBevelSimulation';
import { Point2D } from '../utils/hobSimulation';
import { BevelMachining3DViewport } from './BevelMachining3DViewport';

interface BevelToolSimulationProps {
  bevelSpecs: BevelToolSpecs;
  sim: BevelSimulationResult;
  onChangePinionFlankMode?: (mode: BevelPinionFlankMode) => void;
  pairedOverlayProfile?: Point2D[];
  pairedStockPolygons?: Point2D[][];
  pairedStock?: number;
}

type BevelSimView = '3d' | 'profile' | 'plane' | 'cone';

const DEG = Math.PI / 180;

function toSvgPath(points: Point2D[], close = false): string {
  if (points.length === 0) return '';
  const cmds = points.map(
    (p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`
  );
  return close ? `${cmds.join(' ')} Z` : cmds.join(' ');
}

export const BevelToolSimulation: React.FC<BevelToolSimulationProps> = ({
  bevelSpecs,
  sim,
  onChangePinionFlankMode,
  pairedOverlayProfile,
  pairedStockPolygons,
}) => {
  const [view, setView] = useState<BevelSimView>('3d');
  const [showPairedOverlay, setShowPairedOverlay] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0.52);
  const progressRef = useRef<number>(0.52);
  progressRef.current = progress;
  const hasPairedOverlay = Boolean(pairedOverlayProfile && pairedOverlayProfile.length > 1);

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let current = progressRef.current >= 0.995 ? 0 : progressRef.current;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      current += dt * 0.22;
      if (current >= 1) current = 0;
      progressRef.current = current;
      setProgress(current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const isRoughing = bevelSpecs.cutType === 'roughing';
  const isGeneratingMode =
    sim.memberType === 'PINION' && bevelSpecs.cutterMethod !== 'FORMATE';
  const mm = Math.max(0.2, sim.meanModule);

  // 1) Virtual Mean Tooth Space Cross-Section
  const retractMax = Math.max(mm * 2.2, sim.genWholeDepth * 0.85) + mm * 0.7;

  const transformProfileBlade = useMemo(() => {
    if (!isGeneratingMode) {
      const shiftY = (1 - progress) * retractMax;
      return (pts: Point2D[]) => pts.map((p) => ({ x: p.x, y: p.y + shiftY }));
    }
    // Gleason Pinion Generating Roll in Virtual Mean Plane:
    // Roll crown-rack blade around virtual pitch circle r = meanPitchRadius
    const rp = Math.max(8, sim.meanPitchRadius);
    const maxRollRad = Math.min(0.14, (mm * 1.15) / rp);
    let rollAngle = 0;
    let approachY = 0;
    if (progress < 0.14) {
      rollAngle = -maxRollRad;
      approachY = (1 - progress / 0.14) * retractMax * 0.6;
    } else if (progress <= 0.9) {
      const rollT = (progress - 0.14) / 0.76;
      rollAngle = (-1 + 2 * rollT) * maxRollRad;
      approachY = 0;
    } else {
      rollAngle = maxRollRad;
      approachY = ((progress - 0.9) / 0.1) * retractMax * 0.35;
    }
    const c = Math.cos(rollAngle);
    const s = Math.sin(rollAngle);
    return (pts: Point2D[]) =>
      pts.map((p) => {
        const xShift = p.x - rp * rollAngle;
        const yShift = p.y + approachY;
        return {
          x: xShift * c + yShift * s,
          y: -xShift * s + yShift * c,
        };
      });
  }, [isGeneratingMode, progress, retractMax, sim.meanPitchRadius, mm]);

  const gearFillPath = useMemo(() => {
    if (sim.generatedSectorPath.length < 2) return '';
    const first = sim.generatedSectorPath[0];
    const last = sim.generatedSectorPath[sim.generatedSectorPath.length - 1];
    const botY = sim.genMeanRootRadius - mm * 1.4;
    const pts: Point2D[] = [
      ...sim.generatedSectorPath,
      { x: last.x, y: botY },
      { x: first.x, y: botY },
    ];
    return toSvgPath(pts, true);
  }, [sim.generatedSectorPath, sim.genMeanRootRadius, mm]);

  const shiftedInnerBlade = useMemo(
    () => transformProfileBlade(sim.innerBladeOutline),
    [sim.innerBladeOutline, transformProfileBlade]
  );
  const shiftedOuterBlade = useMemo(
    () => transformProfileBlade(sim.outerBladeOutline),
    [sim.outerBladeOutline, transformProfileBlade]
  );

  const profileViewBox = useMemo(() => {
    const halfW = Math.max(mm * 3.6, sim.heelSlotWidth * 1.6);
    const topY = -(sim.meanTipRadius + retractMax + mm * 1.45);
    const botY = -(sim.genMeanRootRadius - mm * 1.35);
    return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
  }, [mm, sim.heelSlotWidth, sim.meanTipRadius, sim.genMeanRootRadius, retractMax]);

  const vbParts = profileViewBox.split(' ').map(Number);
  const pxUnit = (vbParts[2] || 20) / 460;

  // 2) Top-Down Cutter Head & Spiral Tooth Trace (plane view in 460 x 270 box)
  const planeGeom = useMemo(() => {
    const W = 460;
    const H = 270;
    const apexX = 48;
    const apexY = 195;

    // Scale outerConeDistance to fit cleanly
    const scale = Math.min(2.1, 210 / Math.max(15, sim.outerConeDistance));
    const rePx = sim.outerConeDistance * scale;
    const riPx = sim.innerConeDistance * scale;
    const rmPx = sim.meanConeDistance * scale;
    const rcPx = Math.max(58, Math.min(180, sim.cutterRadiusMm * scale));

    // Mean tooth slot center lies at (apexX + rmPx, apexY)
    const meanPtX = apexX + rmPx;
    const meanPtY = apexY;
    const dirSign = sim.handOfSpiral === 'LH' ? 1 : -1;
    const betaRad = sim.spiralAngleDeg * DEG;

    // Cutter head center placed so circle of radius rc passes through (meanPtX, meanPtY) with tangent slope betaRad
    const cutterCx = meanPtX - dirSign * rcPx * Math.sin(betaRad);
    const cutterCy = meanPtY - dirSign * rcPx * Math.cos(betaRad);

    // Build spiral tooth slot centerline arc from Ri to Re
    const slotMidPts: Array<{ x: number; y: number }> = [];
    const slotUpperPts: Array<{ x: number; y: number }> = [];
    const slotLowerPts: Array<{ x: number; y: number }> = [];
    const steps = 22;
    const baseAngleAtMean = Math.atan2(meanPtY - cutterCy, meanPtX - cutterCx);
    const spanAngle = (sim.faceWidth * scale) / Math.max(20, rcPx) * 0.62;

    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps; // 0 = Toe (inner), 1 = Heel (outer)
      const ang = baseAngleAtMean + dirSign * (-spanAngle + 2 * spanAngle * t);
      const halfW = ((sim.toeSlotWidth + (sim.heelSlotWidth - sim.toeSlotWidth) * t) * scale) * 0.55;
      const cx = cutterCx + rcPx * Math.cos(ang);
      const cy = cutterCy + rcPx * Math.sin(ang);
      slotMidPts.push({ x: cx, y: cy });
      slotUpperPts.push({
        x: cutterCx + (rcPx + halfW) * Math.cos(ang),
        y: cutterCy + (rcPx + halfW) * Math.sin(ang),
      });
      slotLowerPts.push({
        x: cutterCx + (rcPx - halfW) * Math.cos(ang),
        y: cutterCy + (rcPx - halfW) * Math.sin(ang),
      });
    }

    const slotPolygon = [
      ...slotUpperPts,
      ...slotLowerPts.slice().reverse(),
    ]
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ') + ' Z';

    const slotCenterPath = slotMidPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    // Sector cone arcs for Toe (Ri) and Heel (Re)
    const arcSpan = 0.34;
    const makeConeArc = (r: number) => {
      const pts: string[] = [];
      for (let i = 0; i <= 20; i += 1) {
        const a = -arcSpan + (2 * arcSpan * i) / 20;
        const px = apexX + r * Math.cos(a);
        const py = apexY + r * Math.sin(a);
        pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      return pts.join(' ');
    };

    const heelArc = makeConeArc(rePx);
    const toeArc = makeConeArc(riPx);
    const meanArc = makeConeArc(rmPx);

    // Blank sector polygon
    const blankPts: string[] = [];
    for (let i = 0; i <= 16; i += 1) {
      const a = -arcSpan + (2 * arcSpan * i) / 16;
      blankPts.push(`${i === 0 ? 'M' : 'L'} ${(apexX + rePx * Math.cos(a)).toFixed(1)} ${(apexY + rePx * Math.sin(a)).toFixed(1)}`);
    }
    for (let i = 16; i >= 0; i -= 1) {
      const a = -arcSpan + (2 * arcSpan * i) / 16;
      blankPts.push(`L ${(apexX + riPx * Math.cos(a)).toFixed(1)} ${(apexY + riPx * Math.sin(a)).toFixed(1)}`);
    }
    const blankPath = blankPts.join(' ') + ' Z';

    const bladeCount = Math.min(24, Math.max(6, Math.round(bevelSpecs.bladeGroups || 12)));
    const rotRad = progress * Math.PI * 2;

    return {
      W,
      H,
      apexX,
      apexY,
      rePx,
      riPx,
      rmPx,
      rcPx,
      meanPtX,
      meanPtY,
      cutterCx,
      cutterCy,
      slotPolygon,
      slotCenterPath,
      heelArc,
      toeArc,
      meanArc,
      blankPath,
      bladeCount,
      rotRad,
    };
  }, [
    sim.outerConeDistance,
    sim.innerConeDistance,
    sim.meanConeDistance,
    sim.cutterRadiusMm,
    sim.spiralAngleDeg,
    sim.handOfSpiral,
    sim.faceWidth,
    sim.toeSlotWidth,
    sim.heelSlotWidth,
    bevelSpecs.bladeGroups,
    progress,
  ]);

  // 3) Axial Cone Cross-Section (cone view in 460 x 270 box)
  const coneGeom = useMemo(() => {
    const W = 460;
    const H = 270;
    const apexX = 68;
    const apexY = 228;
    const scale = Math.min(2.3, 240 / Math.max(15, sim.outerConeDistance));
    const rePx = sim.outerConeDistance * scale;
    const riPx = sim.innerConeDistance * scale;
    const rmPx = sim.meanConeDistance * scale;

    const pRad = sim.pitchConeAngleDeg * DEG;
    const fRad = Math.min(86, sim.faceConeAngleDeg) * DEG;
    const rRad = Math.max(3, sim.rootConeAngleDeg) * DEG;

    const ptOnCone = (dist: number, angRad: number) => ({
      x: apexX + dist * Math.cos(angRad),
      y: apexY - dist * Math.sin(angRad),
    });

    const pIn = ptOnCone(riPx, pRad);
    const pOut = ptOnCone(rePx, pRad);
    const fIn = ptOnCone(riPx, fRad);
    const fOut = ptOnCone(rePx, fRad);
    const rIn = ptOnCone(riPx, rRad);
    const rOut = ptOnCone(rePx, rRad);
    const rMean = ptOnCone(rmPx, rRad);
    const fMean = ptOnCone(rmPx, fRad);

    // Normal vector perpendicular to root cone pointing outward (toward cutter)
    const nx = -Math.sin(rRad);
    const ny = -Math.cos(rRad);
    const tx = Math.cos(rRad);
    const ty = -Math.sin(rRad);

    const retractPx = (1 - progress) * 28;
    const bladeLen = Math.max(26, (rePx - riPx) * 0.92);
    const bladeH = 26;
    const bx = rMean.x + nx * retractPx;
    const by = rMean.y + ny * retractPx;

    const bladePts = [
      { x: bx - tx * (bladeLen * 0.48), y: by - ty * (bladeLen * 0.48) },
      { x: bx + tx * (bladeLen * 0.48), y: by + ty * (bladeLen * 0.48) },
      { x: bx + tx * (bladeLen * 0.56) + nx * bladeH, y: by + ty * (bladeLen * 0.56) + ny * bladeH },
      { x: bx - tx * (bladeLen * 0.56) + nx * bladeH, y: by - ty * (bladeLen * 0.56) + ny * bladeH },
    ];
    const bladePath =
      bladePts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';

    const toothBandPath = `M ${fIn.x.toFixed(1)} ${fIn.y.toFixed(1)} L ${fOut.x.toFixed(1)} ${fOut.y.toFixed(1)} L ${rOut.x.toFixed(1)} ${rOut.y.toFixed(1)} L ${rIn.x.toFixed(1)} ${rIn.y.toFixed(1)} Z`;
    const bodyBackX = Math.max(apexX + 32, rIn.x - 16);
    const bodyPath = `M ${rIn.x.toFixed(1)} ${rIn.y.toFixed(1)} L ${rOut.x.toFixed(1)} ${rOut.y.toFixed(1)} L ${rOut.x.toFixed(1)} ${apexY} L ${bodyBackX.toFixed(1)} ${apexY} Z`;

    return {
      W,
      H,
      apexX,
      apexY,
      pIn,
      pOut,
      fIn,
      fOut,
      rIn,
      rOut,
      rMean,
      fMean,
      toothBandPath,
      bodyPath,
      bladePath,
    };
  }, [
    sim.outerConeDistance,
    sim.innerConeDistance,
    sim.meanConeDistance,
    sim.pitchConeAngleDeg,
    sim.faceConeAngleDeg,
    sim.rootConeAngleDeg,
    progress,
  ]);

  const motionLabel = isGeneratingMode ? '제너레이팅' : '플런지';

  const phaseText =
    view === 'plane'
      ? `커터 회전 ${(progress * 360).toFixed(0)}°`
      : isGeneratingMode
      ? progress < 0.14
        ? '롤 시작 진입'
        : progress <= 0.9
        ? '제너레이팅 롤 가공'
        : '롤 완료 복귀'
      : progress < 0.2
      ? '플런지 접근 대기'
      : progress < 0.92
      ? '플런지 절입 중'
      : '최종 치저 도달';

  const methodLabel =
    bevelSpecs.cutterMethod === 'FACE_HOBBING'
      ? 'Face Hobbing'
      : bevelSpecs.cutterMethod === 'FORMATE'
      ? 'Formate'
      : 'Face Milling';

  const memberLabel = sim.memberType === 'GEAR' ? '기어' : '피니언';
  const flankBadgeLabel =
    sim.activeFlankMode === 'OB'
      ? 'OB (Convex)'
      : sim.activeFlankMode === 'IB'
      ? 'IB (Concave)'
      : '양면 (IB+OB)';
  const showInnerActive = sim.activeFlankMode === 'BOTH' || sim.activeFlankMode === 'IB';
  const showOuterActive = sim.activeFlankMode === 'BOTH' || sim.activeFlankMode === 'OB';
  const activeBladeStroke =
    sim.activeFlankMode === 'OB' ? '#7c3aed' : '#e11d48';
  const activeBladeFill =
    sim.activeFlankMode === 'OB'
      ? 'rgba(124, 58, 237, 0.16)'
      : 'rgba(225, 29, 72, 0.18)';

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-50 bg-white dark:bg-slate-950 p-3 sm:p-4 flex flex-col space-y-2'
          : 'flex flex-col flex-1 min-h-0 space-y-1.5'
      }
      role={isExpanded ? 'dialog' : undefined}
      aria-modal={isExpanded ? true : undefined}
      aria-label={isExpanded ? 'BEVEL 가공 시뮬레이션 전체 화면' : undefined}
    >
      {isExpanded && (
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              BEVEL 가공 시뮬레이션 ({memberLabel} · {motionLabel})
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
              {methodLabel} · {flankBadgeLabel} · mm={sim.meanModule.toFixed(3)} · βm={sim.spiralAngleDeg}° ({sim.handOfSpiral})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>축소 (ESC)</span>
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[10.5px] font-semibold">
            {(
              [
                { id: '3d', label: '3D 가공' },
                { id: 'profile', label: '치홈 단면' },
                { id: 'plane', label: '커터 궤적' },
                { id: 'cone', label: '원추 단면' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                style={view === item.id ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  view === item.id
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {sim.isPinionFaceMill && onChangePinionFlankMode && (
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[10px] font-bold">
              <button
                type="button"
                onClick={() => onChangePinionFlankMode('OB')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  sim.activeFlankMode === 'OB'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                OB (볼록)
              </button>
              <button
                type="button"
                onClick={() => onChangePinionFlankMode('IB')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  sim.activeFlankMode === 'IB'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                IB (오목)
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {view === 'profile' && hasPairedOverlay && (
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
              if (!isPlaying && progress >= 0.98) setProgress(0);
              setIsPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10.5px] font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? '정지' : '재생'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setProgress(view === 'plane' || isGeneratingMode ? 0.52 : 1);
            }}
            title="기준 위치로"
            className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? '전체 화면 닫기 (ESC)' : '전체 화면 확대'}
            className="p-1 text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Interactive 3D / 2D CAD Viewport */}
      <div className="relative flex-1 min-h-[260px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white overflow-hidden flex items-center justify-center">
        {view === '3d' && (
          <BevelMachining3DViewport
            bevelSpecs={bevelSpecs}
            sim={sim}
            progress={progress}
            isPlaying={isPlaying}
          />
        )}

        {view === 'profile' && (
          <svg
            viewBox={profileViewBox}
            preserveAspectRatio="xMidYMid meet"
            className={`w-full h-full block select-none ${isExpanded ? '' : 'max-h-[320px]'}`}
            role="img"
            aria-label="BEVEL 평균단면 치홈 및 블레이드 시뮬레이션"
          >
            {/* Reference Lines (Tip, Pitch, Root at Mean Cone Distance) */}
            {[
              { y: sim.meanTipRadius, color: '#0284c7', label: 'Tip' },
              { y: sim.meanPitchRadius, color: '#059669', label: 'Pitch' },
              { y: sim.genMeanRootRadius, color: '#dc2626', label: 'Root' },
            ].map((ref) => (
              <line
                key={ref.label}
                x1={vbParts[0]}
                x2={vbParts[0] + vbParts[2]}
                y1={-ref.y}
                y2={-ref.y}
                stroke={ref.color}
                strokeWidth={pxUnit * 1.0}
                strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
                opacity={0.55}
              />
            ))}

            {/* Center axis */}
            <line
              x1={0}
              x2={0}
              y1={vbParts[1]}
              y2={vbParts[1] + vbParts[3]}
              stroke="#94a3b8"
              strokeWidth={pxUnit * 0.9}
              strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
              opacity={0.55}
            />

            {/* Generated Bevel Tooth Space Fill */}
            {gearFillPath && (
              <path
                d={gearFillPath}
                fill={isRoughing ? 'rgba(245, 158, 11, 0.14)' : 'rgba(37, 99, 235, 0.12)'}
                stroke={isRoughing ? '#d97706' : '#2563eb'}
                strokeWidth={pxUnit * 2.0}
                strokeLinejoin="round"
              />
            )}

            {/* Shaded Roughing Stock */}
            {(isRoughing ? sim.stockPolygons : showPairedOverlay ? pairedStockPolygons || [] : []).map(
              (poly, idx) => (
                <path
                  key={`stk-${idx}`}
                  d={toSvgPath(poly, true)}
                  fill={isRoughing ? 'rgba(245, 158, 11, 0.30)' : 'rgba(245, 158, 11, 0.22)'}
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

            {/* Target Finished Bevel Profile */}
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

            {/* Inner Blade (IB - Left / Concave Flank) */}
            <path
              d={toSvgPath(showInnerActive ? shiftedInnerBlade : sim.innerBladeOutline, true)}
              fill={showInnerActive ? 'rgba(225, 29, 72, 0.18)' : 'rgba(148, 163, 184, 0.05)'}
              stroke={showInnerActive ? '#e11d48' : '#cbd5e1'}
              strokeWidth={showInnerActive ? pxUnit * 2.0 : pxUnit * 1.0}
              strokeDasharray={showInnerActive ? undefined : `${pxUnit * 4} ${pxUnit * 3}`}
              strokeLinejoin="round"
              opacity={showInnerActive ? 1 : 0.45}
            />

            {/* Outer Blade (OB - Right / Convex Flank) */}
            <path
              d={toSvgPath(showOuterActive ? shiftedOuterBlade : sim.outerBladeOutline, true)}
              fill={showOuterActive ? 'rgba(124, 58, 237, 0.18)' : 'rgba(148, 163, 184, 0.05)'}
              stroke={showOuterActive ? '#7c3aed' : '#cbd5e1'}
              strokeWidth={showOuterActive ? pxUnit * 2.0 : pxUnit * 1.0}
              strokeDasharray={showOuterActive ? undefined : `${pxUnit * 4} ${pxUnit * 3}`}
              strokeLinejoin="round"
              opacity={showOuterActive ? 1 : 0.45}
            />

            {/* Root center marker */}
            <circle
              cx={sim.rootBottomPoint.x}
              cy={-sim.rootBottomPoint.y}
              r={pxUnit * 3.3}
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth={pxUnit * 1.1}
            />
          </svg>
        )}

        {view === 'plane' && (
          <svg
            viewBox={`0 0 ${planeGeom.W} ${planeGeom.H}`}
            preserveAspectRatio="xMidYMid meet"
            className={`w-full h-full block select-none ${isExpanded ? '' : 'max-h-[320px]'}`}
            role="img"
            aria-label="BEVEL 커터 헤드 및 스파이럴 치선 궤적 시뮬레이션"
          >
            {/* Cone Apex & Pitch Cone Reference Ray */}
            <circle cx={planeGeom.apexX} cy={planeGeom.apexY} r={3} fill="#475569" />
            <text x={planeGeom.apexX - 8} y={planeGeom.apexY + 15} fontSize={9.5} fill="#64748b" fontFamily="monospace">
              Apex
            </text>
            <line
              x1={planeGeom.apexX}
              y1={planeGeom.apexY}
              x2={planeGeom.apexX + planeGeom.rePx + 18}
              y2={planeGeom.apexY}
              stroke="#94a3b8"
              strokeWidth={1}
              strokeDasharray="5 3"
            />

            {/* Bevel Blank Sector (Toe -> Heel) */}
            <path
              d={planeGeom.blankPath}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="#2563eb"
              strokeWidth={1.4}
            />
            <path d={planeGeom.meanArc} fill="none" stroke="#059669" strokeWidth={1} strokeDasharray="4 3" opacity={0.75} />

            {/* Machined Curved Spiral Tooth Slot */}
            <path
              d={planeGeom.slotPolygon}
              fill={isRoughing ? 'rgba(245, 158, 11, 0.24)' : 'rgba(16, 185, 129, 0.22)'}
              stroke={isRoughing ? '#d97706' : '#059669'}
              strokeWidth={1.6}
            />
            <path
              d={planeGeom.slotCenterPath}
              fill="none"
              stroke="#0f766e"
              strokeWidth={1.1}
              strokeDasharray="4 2"
            />

            {/* Rotating Circular Face-Milling Cutter Head */}
            <circle
              cx={planeGeom.cutterCx}
              cy={planeGeom.cutterCy}
              r={planeGeom.rcPx}
              fill={
                sim.activeFlankMode === 'OB'
                  ? 'rgba(124, 58, 237, 0.07)'
                  : 'rgba(225, 29, 72, 0.06)'
              }
              stroke={activeBladeStroke}
              strokeWidth={1.8}
              strokeDasharray="6 3"
            />
            <circle
              cx={planeGeom.cutterCx}
              cy={planeGeom.cutterCy}
              r={3.5}
              fill={activeBladeStroke}
            />

            {/* Radius line rc from cutter center to mean point */}
            <line
              x1={planeGeom.cutterCx}
              y1={planeGeom.cutterCy}
              x2={planeGeom.meanPtX}
              y2={planeGeom.meanPtY}
              stroke={activeBladeStroke}
              strokeWidth={1.1}
              opacity={0.75}
            />

            {/* Rotating Blade Tips around Cutter Circumference */}
            {Array.from({ length: planeGeom.bladeCount }).map((_, idx) => {
              const ang = planeGeom.rotRad + (idx / planeGeom.bladeCount) * Math.PI * 2;
              const bx = planeGeom.cutterCx + planeGeom.rcPx * Math.cos(ang);
              const by = planeGeom.cutterCy + planeGeom.rcPx * Math.sin(ang);
              const tipColor =
                sim.activeFlankMode === 'OB'
                  ? '#7c3aed'
                  : sim.activeFlankMode === 'IB'
                  ? '#e11d48'
                  : idx % 2 === 0
                  ? '#7c3aed'
                  : '#e11d48';
              return (
                <circle
                  key={idx}
                  cx={bx}
                  cy={by}
                  r={3.2}
                  fill={tipColor}
                  stroke="#ffffff"
                  strokeWidth={0.9}
                />
              );
            })}

            {/* Toe / Mean / Heel annotations */}
            <text
              x={planeGeom.apexX + planeGeom.riPx}
              y={planeGeom.apexY + 42}
              textAnchor="middle"
              fontSize={9.5}
              fill="#334155"
              fontFamily="monospace"
            >
              Toe (Ri {sim.innerConeDistance.toFixed(1)})
            </text>
            <text
              x={planeGeom.apexX + planeGeom.rePx}
              y={planeGeom.apexY + 42}
              textAnchor="middle"
              fontSize={9.5}
              fill="#334155"
              fontFamily="monospace"
            >
              Heel (Re {sim.outerConeDistance.toFixed(1)})
            </text>
            <text
              x={planeGeom.cutterCx + 6}
              y={Math.max(28, planeGeom.cutterCy - 6)}
              fontSize={10}
              fill={sim.activeFlankMode === 'OB' ? '#6d28d9' : '#be123c'}
              fontFamily="monospace"
              fontWeight={600}
            >
              {memberLabel} · {methodLabel} · {flankBadgeLabel} · rc={sim.cutterRadiusMm}
            </text>
          </svg>
        )}

        {view === 'cone' && (
          <svg
            viewBox={`0 0 ${coneGeom.W} ${coneGeom.H}`}
            preserveAspectRatio="xMidYMid meet"
            className={`w-full h-full block select-none ${isExpanded ? '' : 'max-h-[320px]'}`}
            role="img"
            aria-label="BEVEL 원추 단면 시뮬레이션"
          >
            {/* Gear Rotation Axis */}
            <line
              x1={24}
              x2={coneGeom.W - 24}
              y1={coneGeom.apexY}
              y2={coneGeom.apexY}
              stroke="#64748b"
              strokeWidth={1.1}
              strokeDasharray="6 4"
            />
            <text x={28} y={coneGeom.apexY + 14} fontSize={9.5} fill="#64748b" fontFamily="monospace">
              베벨 회전축 (Cone Apex)
            </text>

            {/* Cone Rays from Apex */}
            <line
              x1={coneGeom.apexX}
              y1={coneGeom.apexY}
              x2={coneGeom.fOut.x}
              y2={coneGeom.fOut.y}
              stroke="#0284c7"
              strokeWidth={1}
              strokeDasharray="4 3"
              opacity={0.7}
            />
            <line
              x1={coneGeom.apexX}
              y1={coneGeom.apexY}
              x2={coneGeom.pOut.x + 14}
              y2={coneGeom.pOut.y - 8}
              stroke="#059669"
              strokeWidth={1.1}
              strokeDasharray="6 3"
              opacity={0.85}
            />
            <line
              x1={coneGeom.apexX}
              y1={coneGeom.apexY}
              x2={coneGeom.rOut.x}
              y2={coneGeom.rOut.y}
              stroke="#dc2626"
              strokeWidth={1}
              strokeDasharray="4 3"
              opacity={0.75}
            />

            {/* Gear Body Cross-Section */}
            <path
              d={coneGeom.bodyPath}
              fill="rgba(148, 163, 184, 0.18)"
              stroke="#475569"
              strokeWidth={1.3}
            />

            {/* Active Tooth Zone (Face Cone to Root Cone across Face Width b) */}
            <path
              d={coneGeom.toothBandPath}
              fill={isRoughing ? 'rgba(245, 158, 11, 0.22)' : 'rgba(37, 99, 235, 0.16)'}
              stroke={isRoughing ? '#d97706' : '#2563eb'}
              strokeWidth={1.8}
            />

            {/* Pitch Line Segment through Tooth */}
            <line
              x1={coneGeom.pIn.x}
              y1={coneGeom.pIn.y}
              x2={coneGeom.pOut.x}
              y2={coneGeom.pOut.y}
              stroke="#059669"
              strokeWidth={1.4}
            />

            {/* Moving Bevel Cutter Blade */}
            <path
              d={coneGeom.bladePath}
              fill={activeBladeFill}
              stroke={activeBladeStroke}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />

            {/* Angle & Cone Distance Callouts */}
            <circle cx={coneGeom.apexX} cy={coneGeom.apexY} r={3.5} fill="#0f172a" />
            <text
              x={coneGeom.fOut.x + 8}
              y={coneGeom.fOut.y + 2}
              fontSize={9.5}
              fill="#0284c7"
              fontFamily="monospace"
            >
              δa {sim.faceConeAngleDeg.toFixed(2)}°
            </text>
            <text
              x={coneGeom.pOut.x + 12}
              y={coneGeom.pOut.y + 4}
              fontSize={9.5}
              fill="#059669"
              fontFamily="monospace"
              fontWeight={600}
            >
              δ {sim.pitchConeAngleDeg.toFixed(2)}° (Re {sim.outerConeDistance.toFixed(1)})
            </text>
            <text
              x={coneGeom.rOut.x + 8}
              y={coneGeom.rOut.y + 10}
              fontSize={9.5}
              fill="#dc2626"
              fontFamily="monospace"
            >
              δf {sim.rootConeAngleDeg.toFixed(2)}° · b={sim.faceWidth.toFixed(1)}
            </text>
          </svg>
        )}

        {/* Top-Left Legend */}
        <div className="pointer-events-none absolute top-1.5 left-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-700 shadow-2xs">
          <span className="font-sans font-bold text-slate-900">
            {memberLabel}
          </span>
          {view !== '3d' ? (
            <>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-0.5 inline-block"
                  style={{ backgroundColor: isRoughing ? '#d97706' : '#2563eb' }}
                />
                가공
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-0.5 bg-emerald-600 inline-block" />
                목표
              </span>
            </>
          ) : (
            <span className="text-sky-700 font-sans font-semibold">
              {isGeneratingMode ? '제너레이팅 3D' : '플런지 3D'}
            </span>
          )}
          {showInnerActive && (
            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
              <span className="w-2 h-0.5 bg-rose-600 inline-block" />
              IB
            </span>
          )}
          {showOuterActive && (
            <span className="inline-flex items-center gap-1 text-violet-700 font-semibold">
              <span className="w-2 h-0.5 bg-violet-600 inline-block" />
              OB
            </span>
          )}
        </div>

        {/* Top-Right Phase Badge */}
        <div className="pointer-events-none absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-600 tabular-nums shadow-2xs">
          {flankBadgeLabel} · {phaseText} · {(progress * 100).toFixed(0)}%
        </div>
      </div>

      {/* Bottom Scrubber */}
      <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
        <span className="shrink-0">
          {view === 'plane' ? '0°' : isGeneratingMode ? '롤 시작' : '대기'}
        </span>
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
          aria-label="BEVEL 공구 시뮬레이션 진행 위치"
        />
        <span className="shrink-0">
          {view === 'plane' ? '360°' : isGeneratingMode ? '롤 완료' : '완전 절입'}
        </span>
      </div>
    </div>
  );
};
