import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { FormProcessKind, FormToolSpecs, GearDesignSpecs, GearType } from '../types/gear';
import { FormSimulationResult } from '../utils/formBevelSimulation';
import { Point2D } from '../utils/hobSimulation';
import { FormMachining3DViewport } from './FormMachining3DViewport';

interface FormToolSimulationProps {
  formSpecs: FormToolSpecs;
  sim: FormSimulationResult;
  gearType?: GearType;
  gearSpecs?: GearDesignSpecs;
  onChangeProcessKind?: (kind: FormProcessKind) => void;
  pairedOverlayProfile?: Point2D[];
  pairedStockPolygons?: Point2D[][];
  pairedStock?: number;
}

type FormSimView = '3d' | 'profile' | 'axial';

function toSvgPath(points: Point2D[], close = false): string {
  if (points.length === 0) return '';
  const cmds = points.map(
    (p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`
  );
  return close ? `${cmds.join(' ')} Z` : cmds.join(' ');
}

export const FormToolSimulation: React.FC<FormToolSimulationProps> = ({
  formSpecs,
  sim,
  gearType,
  gearSpecs,
  onChangeProcessKind,
  pairedOverlayProfile,
  pairedStockPolygons,
}) => {
  const has3D = Boolean(gearType && gearSpecs);
  const [view, setView] = useState<FormSimView>(has3D ? '3d' : 'profile');
  const [isExpanded3D, setIsExpanded3D] = useState<boolean>(false);
  const [showPairedOverlay, setShowPairedOverlay] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(has3D ? 0.45 : 0.85);
  const progressRef = useRef<number>(has3D ? 0.45 : 0.85);
  progressRef.current = progress;
  const hasPairedOverlay = Boolean(pairedOverlayProfile && pairedOverlayProfile.length > 1);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let current = progressRef.current >= 0.995 ? 0 : progressRef.current;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      current += dt * (view === '3d' ? 0.16 : 0.25);
      if (current >= 1) current = 0;
      progressRef.current = current;
      setProgress(current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, view]);

  useEffect(() => {
    if (!isExpanded3D) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded3D(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded3D]);

  const isRoughing = formSpecs.cutType === 'roughing';
  const m = Math.max(0.2, formSpecs.module);

  // Profile cross-section viewBox & geometry
  const innerCloseR = Math.max(1, sim.genRootRadius - m * 1.45);
  const gearFillPath = useMemo(() => {
    if (sim.generatedSectorPath.length < 2) return '';
    const first = sim.generatedSectorPath[0];
    const last = sim.generatedSectorPath[sim.generatedSectorPath.length - 1];
    const aLast = Math.atan2(last.y, last.x);
    const aFirst = Math.atan2(first.y, first.x);
    const pts: Point2D[] = [...sim.generatedSectorPath];
    for (let i = 0; i <= 10; i += 1) {
      const a = aLast + ((aFirst - aLast) * i) / 10;
      pts.push({ x: innerCloseR * Math.cos(a), y: innerCloseR * Math.sin(a) });
    }
    return toSvgPath(pts, true);
  }, [sim.generatedSectorPath, innerCloseR]);

  // Cutter radial retract offset: progress=0 -> retracted above tip by (wholeDepth + 0.65*m), progress=1 -> full depth (offset=0)
  const retractMax = sim.genWholeDepth + m * 0.65;
  const cutterShiftY = (1 - progress) * retractMax;
  const currentCutDepth = Math.max(0, sim.genWholeDepth - cutterShiftY);

  const activeCutterPts = useMemo(
    () =>
      sim.cutterOutlineAtFullDepth.map((p) => ({
        x: p.x,
        y: p.y + cutterShiftY,
      })),
    [sim.cutterOutlineAtFullDepth, cutterShiftY]
  );

  // Blank uncut outer arc (for visual contrast before cutter finishes cutting)
  const blankArcPath = useMemo(() => {
    if (sim.generatedSectorPath.length < 2) return '';
    const first = sim.generatedSectorPath[0];
    const last = sim.generatedSectorPath[sim.generatedSectorPath.length - 1];
    const aFirst = Math.atan2(first.y, first.x);
    const aLast = Math.atan2(last.y, last.x);
    const pts: Point2D[] = [];
    for (let i = 0; i <= 16; i += 1) {
      const a = aFirst + ((aLast - aFirst) * i) / 16;
      pts.push({ x: sim.tipRadius * Math.cos(a), y: sim.tipRadius * Math.sin(a) });
    }
    return toSvgPath(pts, false);
  }, [sim.generatedSectorPath, sim.tipRadius]);

  const profileViewBox = useMemo(() => {
    const halfW = Math.max(sim.transversePitch * 1.15, m * 3.4, (formSpecs.cutterWidth || m * 2.5) * 0.72);
    const topY = -(sim.tipRadius + retractMax + m * 1.35);
    const botY = -(sim.genRootRadius - m * 1.3);
    return `${(-halfW).toFixed(2)} ${topY.toFixed(2)} ${(halfW * 2).toFixed(2)} ${(botY - topY).toFixed(2)}`;
  }, [sim.transversePitch, sim.tipRadius, sim.genRootRadius, m, formSpecs.cutterWidth, retractMax]);

  const vbParts = profileViewBox.split(' ').map(Number);
  const pxUnit = (vbParts[2] || 20) / 460;

  const circleCallouts = [
    { label: 'da', r: sim.tipRadius, color: '#0284c7' },
    { label: 'PCD', r: sim.pitchRadius, color: '#059669' },
    { label: 'TIF', r: sim.genTifRadius, color: '#d97706' },
    { label: 'df', r: sim.genRootRadius, color: '#dc2626' },
  ];

  // Determine current pass index for profile view
  const activePassIdx = useMemo(() => {
    if (currentCutDepth <= 0.01) return 0;
    const idx = sim.passDepths.findIndex((d) => currentCutDepth <= d + 0.01);
    return idx === -1 ? sim.passDepths.length : idx + 1;
  }, [currentCutDepth, sim.passDepths]);

  // Active equal-area pass info for 3D view
  const pass3DInfo = useMemo(() => {
    const depths = sim.passDepths.length > 0 ? sim.passDepths : [sim.genWholeDepth];
    const total = depths.length;
    const clamped = Math.max(0, Math.min(0.9999, progress));
    const idx = Math.min(total - 1, Math.floor(clamped * total));
    const localU = clamped * total - idx;
    const depth = depths[idx] ?? sim.genWholeDepth;
    return {
      passNo: idx + 1,
      total,
      depth,
      stage: localU < 0.14 ? '진입' : localU <= 0.86 ? '이송 절삭' : '통과',
    };
  }, [sim.passDepths, sim.genWholeDepth, progress]);

  const phaseText =
    view === '3d'
      ? `P${pass3DInfo.passNo}/${pass3DInfo.total} · H=${pass3DInfo.depth.toFixed(2)} · ${pass3DInfo.stage}`
      : view === 'axial'
        ? progress < 0.14
          ? '축방향 진입'
          : progress <= 0.86
            ? '치폭 관통 절삭'
            : '완전 통과'
        : currentCutDepth <= 0.01
          ? '절입 대기'
          : progress >= 0.98
            ? '완성 치저 도달'
            : `${activePassIdx}/${sim.passDepths.length} 패스 절입`;

  // Axial side-view SVG geometry (fixed 460 x 260 coordinate frame)
  const axialGeom = useMemo(() => {
    const W = 460;
    const H = 260;
    const gearWidthPx = 190;
    const gearLeft = (W - gearWidthPx) / 2;
    const gearRight = gearLeft + gearWidthPx;
    const gearTopY = 166;
    const gearBotY = 232;
    const depthPx = Math.min(34, Math.max(14, (sim.genWholeDepth / Math.max(1, sim.faceWidth)) * gearWidthPx * 1.15));
    const rootY = gearTopY + depthPx;
    const pcdY = gearTopY + depthPx * 0.45;

    // Cutter disc radius scaled aesthetically relative to face width
    const cutterR = Math.min(72, Math.max(36, (formSpecs.cutterOuterDia / Math.max(20, sim.faceWidth * 3.2)) * 58));
    const boreR = Math.max(9, cutterR * (formSpecs.boreDia / Math.max(10, formSpecs.cutterOuterDia)));

    const startX = gearLeft - cutterR - 14;
    const endX = gearRight + cutterR + 14;
    const cutterCx = startX + (endX - startX) * progress;
    const cutterCy = rootY - cutterR;
    const rotDeg = progress * 720;

    // Cut groove progress along top of workpiece
    const cutRightX = Math.max(
      gearLeft,
      Math.min(
        gearRight,
        cutterCx + Math.sqrt(Math.max(0, cutterR * cutterR - Math.pow(cutterR - depthPx, 2))) * 0.55
      )
    );
    const fluteCount = Math.min(24, Math.max(6, Math.round(formSpecs.flutes || 12)));

    return {
      W,
      H,
      gearLeft,
      gearRight,
      gearWidthPx,
      gearTopY,
      gearBotY,
      depthPx,
      rootY,
      pcdY,
      cutterR,
      boreR,
      cutterCx,
      cutterCy,
      rotDeg,
      cutRightX,
      fluteCount,
    };
  }, [sim.genWholeDepth, sim.faceWidth, formSpecs.cutterOuterDia, formSpecs.boreDia, formSpecs.flutes, progress]);

  const processLabel =
    formSpecs.processKind === 'GRINDING'
      ? '성형 연삭 휠'
      : formSpecs.processKind === 'BROACH'
        ? '브로치 공구'
        : '성형 밀링 커터';

  const spec3DBadge = useMemo(() => {
    const zText = gearSpecs ? `z=${gearSpecs.teeth}` : '';
    const mText = `m=${formSpecs.module}`;
    if (formSpecs.processKind === 'GRINDING') {
      return `성형 연삭 휠 · Ø${formSpecs.cutterOuterDia} · ${zText} · ${mText}`;
    }
    if (formSpecs.processKind === 'BROACH') {
      return `브로치 · ${formSpecs.passes}패스 · ${zText} · ${mText}`;
    }
    return `FORM 밀링 커터 · ${formSpecs.flutes}날 · Ø${formSpecs.cutterOuterDia} · ${zText} · ${mText}`;
  }, [formSpecs.processKind, formSpecs.flutes, formSpecs.cutterOuterDia, formSpecs.passes, formSpecs.module, gearSpecs]);

  const viewTabs: Array<{ id: FormSimView; label: string }> = has3D
    ? [
        { id: '3d', label: '3D 가공' },
        { id: 'profile', label: '치홈 단면' },
        { id: 'axial', label: '축방향 이송' },
      ]
    : [
        { id: 'profile', label: '치홈 단면' },
        { id: 'axial', label: '축방향 이송' },
      ];

  const renderContent = (fullscreen: boolean) => (
    <div
      className={
        fullscreen
          ? 'flex flex-col flex-1 min-h-0 h-full space-y-2'
          : 'flex flex-col flex-1 min-h-0 space-y-1.5'
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F4F7FA] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[10.5px] font-semibold">
          {viewTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                if (item.id !== '3d' && fullscreen) {
                  setIsExpanded3D(false);
                }
              }}
              style={view === item.id ? { backgroundColor: 'var(--agear-accent)' } : undefined}
              className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                view === item.id
                  ? 'text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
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
              if (!isPlaying && progress >= 0.98) {
                setProgress(0);
              }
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
              setProgress(view === 'profile' ? 1 : view === '3d' ? 0.45 : 0.5);
            }}
            title="초기 위치로"
            className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          {view === '3d' && has3D && (
            <button
              type="button"
              onClick={() => setIsExpanded3D((prev) => !prev)}
              title={fullscreen ? '원래 크기로' : '3D 화면 크게 보기'}
              className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-md cursor-pointer"
            >
              {fullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>

      {/* Viewport / White-Background CAD SVG Canvas */}
      <div
        className={`relative flex-1 ${
          fullscreen ? 'min-h-[380px]' : view === '3d' ? 'min-h-[268px]' : 'min-h-[240px]'
        } rounded-lg border border-slate-200 dark:border-slate-700 bg-white overflow-hidden flex items-center justify-center`}
      >
        {view === '3d' && gearType && gearSpecs ? (
          <FormMachining3DViewport
            formSpecs={formSpecs}
            gearType={gearType}
            gearSpecs={gearSpecs}
            sim={sim}
            progress={progress}
            isPlaying={isPlaying}
            onChangeProcessKind={onChangeProcessKind}
          />
        ) : view === 'profile' ? (
          <svg
            viewBox={profileViewBox}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full max-h-[320px] block select-none"
            role="img"
            aria-label="FORM 성형 가공 치홈 단면 시뮬레이션"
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
                opacity={0.55}
              />
            ))}

            {/* Center Symmetry Axis */}
            <line
              x1={0}
              x2={0}
              y1={vbParts[1]}
              y2={vbParts[1] + vbParts[3]}
              stroke="#94a3b8"
              strokeOpacity={0.5}
              strokeWidth={pxUnit * 0.9}
              strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
            />

            {/* Uncut Blank Tip Arc */}
            {blankArcPath && (
              <path
                d={blankArcPath}
                fill="none"
                stroke="#cbd5e1"
                strokeWidth={pxUnit * 1.2}
                strokeDasharray={`${pxUnit * 3} ${pxUnit * 2}`}
              />
            )}

            {/* Multi-Pass Depth Guide Arcs */}
            {sim.passDepths.map((depth, idx) => {
              const rPass = sim.tipRadius - depth;
              const reached = currentCutDepth >= depth - 0.02;
              return (
                <circle
                  key={idx}
                  cx={0}
                  cy={0}
                  r={rPass}
                  fill="none"
                  stroke={reached ? '#2563eb' : '#cbd5e1'}
                  strokeWidth={pxUnit * 0.85}
                  strokeDasharray={`${pxUnit * 2.5} ${pxUnit * 2.5}`}
                  opacity={reached ? 0.5 : 0.4}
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

            {/* Target Finished Profile Overlay */}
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

            {/* Active Moving FORM Cutter Profile */}
            {activeCutterPts.length > 2 && (
              <path
                d={toSvgPath(activeCutterPts, true)}
                fill="rgba(225, 29, 72, 0.15)"
                stroke="#e11d48"
                strokeWidth={pxUnit * 1.9}
                strokeLinejoin="round"
              />
            )}

            {/* TIF & Root key markers */}
            <circle
              cx={sim.tifPointRight.x}
              cy={-sim.tifPointRight.y}
              r={pxUnit * 3.2}
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth={pxUnit * 1.1}
            />
            <circle
              cx={sim.rootBottomPoint.x}
              cy={-sim.rootBottomPoint.y}
              r={pxUnit * 3.2}
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth={pxUnit * 1.1}
            />
          </svg>
        ) : (
          <svg
            viewBox={`0 0 ${axialGeom.W} ${axialGeom.H}`}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full max-h-[320px] block select-none"
            role="img"
            aria-label="FORM 성형 공구 축방향 이송 시뮬레이션"
          >
            {/* Grid / Datum axis */}
            <line
              x1={20}
              x2={axialGeom.W - 20}
              y1={axialGeom.gearBotY}
              y2={axialGeom.gearBotY}
              stroke="#94a3b8"
              strokeWidth={1}
              strokeDasharray="6 4"
            />
            <text x={24} y={axialGeom.gearBotY - 5} fontSize={9.5} fill="#64748b" fontFamily="monospace">
              기어 중심축
            </text>

            {/* Gear Blank Side Cross-Section */}
            <rect
              x={axialGeom.gearLeft}
              y={axialGeom.gearTopY}
              width={axialGeom.gearWidthPx}
              height={axialGeom.gearBotY - axialGeom.gearTopY}
              fill="rgba(37, 99, 235, 0.10)"
              stroke="#2563eb"
              strokeWidth={1.8}
              rx={2}
            />

            {/* Cut Tooth Groove Area (already machined behind cutter) */}
            {axialGeom.cutRightX > axialGeom.gearLeft && (
              <rect
                x={axialGeom.gearLeft}
                y={axialGeom.gearTopY}
                width={axialGeom.cutRightX - axialGeom.gearLeft}
                height={axialGeom.depthPx}
                fill={isRoughing ? 'rgba(245, 158, 11, 0.22)' : 'rgba(16, 185, 129, 0.18)'}
                stroke={isRoughing ? '#d97706' : '#059669'}
                strokeWidth={1.2}
              />
            )}

            {/* Reference lines across face width */}
            <line
              x1={axialGeom.gearLeft - 14}
              x2={axialGeom.gearRight + 14}
              y1={axialGeom.pcdY}
              y2={axialGeom.pcdY}
              stroke="#059669"
              strokeWidth={1}
              strokeDasharray="5 3"
              opacity={0.75}
            />
            <line
              x1={axialGeom.gearLeft - 14}
              x2={axialGeom.gearRight + 14}
              y1={axialGeom.rootY}
              y2={axialGeom.rootY}
              stroke="#dc2626"
              strokeWidth={1}
              strokeDasharray="5 3"
              opacity={0.75}
            />
            <text x={axialGeom.gearRight + 18} y={axialGeom.gearTopY + 3} fontSize={9.5} fill="#0284c7" fontFamily="monospace">
              da {sim.genTipDia.toFixed(1)}
            </text>
            <text x={axialGeom.gearRight + 18} y={axialGeom.pcdY + 3} fontSize={9.5} fill="#059669" fontFamily="monospace">
              PCD {(sim.pitchRadius * 2).toFixed(1)}
            </text>
            <text x={axialGeom.gearRight + 18} y={axialGeom.rootY + 3} fontSize={9.5} fill="#dc2626" fontFamily="monospace">
              df {sim.genRootDia.toFixed(1)}
            </text>

            {/* Face width dimension bar */}
            <line
              x1={axialGeom.gearLeft}
              x2={axialGeom.gearRight}
              y1={axialGeom.gearBotY + 14}
              y2={axialGeom.gearBotY + 14}
              stroke="#334155"
              strokeWidth={1}
            />
            <line x1={axialGeom.gearLeft} x2={axialGeom.gearLeft} y1={axialGeom.gearBotY + 9} y2={axialGeom.gearBotY + 19} stroke="#334155" strokeWidth={1} />
            <line x1={axialGeom.gearRight} x2={axialGeom.gearRight} y1={axialGeom.gearBotY + 9} y2={axialGeom.gearBotY + 19} stroke="#334155" strokeWidth={1} />
            <text
              x={(axialGeom.gearLeft + axialGeom.gearRight) / 2}
              y={axialGeom.gearBotY + 24}
              textAnchor="middle"
              fontSize={10}
              fill="#334155"
              fontFamily="monospace"
            >
              치폭 b = {sim.faceWidth.toFixed(1)} mm · 절입 깊이 h = {sim.genWholeDepth.toFixed(3)} mm
            </text>

            {/* Rotating Form Cutter / Grinding Wheel Disc */}
            <g transform={`translate(${axialGeom.cutterCx.toFixed(2)}, ${axialGeom.cutterCy.toFixed(2)})`}>
              <g transform={`rotate(${axialGeom.rotDeg.toFixed(1)})`}>
                <circle
                  cx={0}
                  cy={0}
                  r={axialGeom.cutterR}
                  fill="rgba(225, 29, 72, 0.14)"
                  stroke="#e11d48"
                  strokeWidth={1.8}
                />
                {formSpecs.processKind !== 'GRINDING' ? (
                  Array.from({ length: axialGeom.fluteCount }).map((_, idx) => {
                    const ang = (idx / axialGeom.fluteCount) * Math.PI * 2;
                    const r1 = axialGeom.cutterR * 0.72;
                    const r2 = axialGeom.cutterR;
                    return (
                      <line
                        key={idx}
                        x1={r1 * Math.cos(ang)}
                        y1={r1 * Math.sin(ang)}
                        x2={r2 * Math.cos(ang)}
                        y2={r2 * Math.sin(ang)}
                        stroke="#e11d48"
                        strokeWidth={1.2}
                        opacity={0.7}
                      />
                    );
                  })
                ) : (
                  <circle
                    cx={0}
                    cy={0}
                    r={axialGeom.cutterR * 0.85}
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.6}
                  />
                )}
                <circle
                  cx={0}
                  cy={0}
                  r={axialGeom.boreR}
                  fill="#ffffff"
                  stroke="#475569"
                  strokeWidth={1.4}
                />
                <line x1={-axialGeom.boreR - 5} x2={axialGeom.boreR + 5} y1={0} y2={0} stroke="#64748b" strokeWidth={0.8} />
                <line x1={0} x2={0} y1={-axialGeom.boreR - 5} y2={axialGeom.boreR + 5} stroke="#64748b" strokeWidth={0.8} />
              </g>

              {/* Cutter diameter callout */}
              <text
                x={0}
                y={-axialGeom.cutterR - 6}
                textAnchor="middle"
                fontSize={10}
                fill="#be123c"
                fontFamily="monospace"
                fontWeight={600}
              >
                {processLabel} Ø{formSpecs.cutterOuterDia} (W={formSpecs.cutterWidth})
              </text>
            </g>

            {/* Feed direction arrow */}
            <g opacity={0.7}>
              <line x1={62} x2={108} y1={42} y2={42} stroke="#0f172a" strokeWidth={1.3} />
              <polygon points="108,38 116,42 108,46" fill="#0f172a" />
              <text x={62} y={36} fontSize={9.5} fill="#334155" fontFamily="sans-serif">
                축방향 이송 (Feed)
              </text>
            </g>
          </svg>
        )}

        {/* Top-Left Legend / 3D Spec Badge */}
        {view === '3d' && has3D ? (
          <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-700 shadow-2xs max-w-[66%] truncate">
            {spec3DBadge}
          </div>
        ) : (
          <div className="pointer-events-none absolute top-1.5 left-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-700 shadow-2xs">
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
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-0.5 bg-rose-600 inline-block" />
              FORM 공구
            </span>
          </div>
        )}

        {/* Top-Right Phase Label */}
        <div className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[9.5px] font-mono text-slate-600 tabular-nums shadow-2xs">
          {phaseText} · {(progress * 100).toFixed(0)}%
        </div>
      </div>

      {/* Bottom Progress Scrubber */}
      <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
        <span className="shrink-0">{view === 'profile' ? '대기' : '진입'}</span>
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
          aria-label="FORM 성형 가공 시뮬레이션 진행 위치"
        />
        <span className="shrink-0">{view === 'profile' ? '완전 절입' : '이탈'}</span>
      </div>
    </div>
  );

  return (
    <>
      {!isExpanded3D ? (
        renderContent(false)
      ) : (
        <div className="flex-1 min-h-[268px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <span>FORM 3D 가공 시뮬레이션 전체 화면 실행 중</span>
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
                  FORM 3D 가공 시뮬레이션
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {spec3DBadge}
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

