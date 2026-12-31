import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearDiameterLineKey,
  GearFeatureFocusKey,
  GearType,
} from '../types/gear';
import {
  GEAR_FEATURE_ITEMS,
  getSvgDashArray,
  resolveDiameterLineStyles,
} from '../utils/diameterLineStyles';
import { downloadGearDxf } from '../utils/gearDxfExport';
import { calculateGearMetrics, formatDegMin, generateGear2DGeometry, inv } from '../utils/gearMath';
import { GearViewport3D } from './GearViewport3D';

type ViewportTabKey = '2d' | 'tooth' | '3d_full' | '3d_single';

interface GearCanvas2DProps {
  gearName: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  accentColor?: string;
  diameterLineStyles?: DiameterLineStyleMap;
  focusedFeatures?: GearFeatureFocusKey[];
  onChangeFocusedFeatures?: (features: GearFeatureFocusKey[]) => void;
  comparisonSpecs?: GearDesignSpecs | null;
  onOpenLineSettings?: () => void;
}

const DIAMETER_KEYS_SET = new Set<string>([
  'pcd',
  'bcd',
  'rootDia',
  'tif',
  'sap',
  'outerDia',
  'tipDia',
  'overPin',
  'spanWk',
]);

interface FlankMod2DOverlay {
  areaPath: string;
  dashedPath: string;
  solidPath: string;
  contactDots: Array<{ cx: number; cy: number }>;
}

function build2DFlankModOverlay(
  gearType: GearType,
  specs: GearDesignSpecs,
  metrics: ReturnType<typeof calculateGearMetrics>,
  geom: ReturnType<typeof generateGear2DGeometry>,
  mode: 'full' | 'detail',
  kind: 'profileCrown' | 'leadCrown' | 'ca' | 'cb'
): FlankMod2DOverlay {
  const isBevel = gearType === '베벨기어' && !!geom.bevelSection;
  if (isBevel && mode === 'full') {
    return { areaPath: '', dashedPath: '', solidPath: '', contactDots: [] };
  }

  const isInternal = gearType === '스플라인(IN)';
  const delta1Rad = ((metrics.pitchConeAngleDeg || 20) * Math.PI) / 180;
  const zEff = isBevel
    ? Math.max(8, Math.round(metrics.equivalentTeethZv || specs.teeth))
    : Math.max(5, Math.round(specs.teeth));
  const rp = isBevel ? geom.pitchRadius / Math.max(0.2, Math.cos(delta1Rad)) : geom.pitchRadius;
  const ra = isBevel ? rp + metrics.addendum : geom.tipRadius;
  const rf = isBevel ? Math.max(0.5, rp - metrics.dedendum) : geom.rootRadius;
  const rb = isBevel
    ? rp * Math.cos(((specs.pressureAngle || 20) * Math.PI) / 180)
    : geom.baseRadius;

  const pitchStep = (2 * Math.PI) / zEff;
  const alphaP = Math.acos(Math.min(0.9999, rb / Math.max(1e-4, rp)));
  const baseHalf = metrics.toothThickness / (2 * Math.max(1e-4, rp)) + inv(alphaP);
  const rTipSafe = isInternal ? Math.max(rb, ra) : Math.max(Math.max(rb, rf) + 0.02, ra);
  const rRootSafe = isInternal ? Math.max(rTipSafe + 0.02, Math.max(rb, rf)) : Math.max(rb, rf);

  const enteredVal =
    kind === 'profileCrown'
      ? specs.fineTune?.profileCrown ?? 0
      : kind === 'leadCrown'
      ? specs.fineTune?.leadCrown ?? 0
      : kind === 'ca'
      ? specs.fineTune?.ca ?? 0
      : specs.fineTune?.cb ?? 0;

  const halfS = Math.max(specs.module * 0.35, metrics.toothThickness * 0.5);
  const maxRelief = Math.min(halfS * 0.3, Math.max(halfS * 0.2, Math.abs(enteredVal) * 10));

  const reliefAt = (rv: number): number => {
    if (kind === 'profileCrown') {
      const v = 2 * rv - 1;
      return maxRelief * v * v;
    }
    if (kind === 'ca') {
      if (rv <= 0.62) return 0;
      const u = (rv - 0.62) / 0.38;
      return maxRelief * u * u;
    }
    // leadCrown & cb in 2D axial projection: end-face relief relative to axial center plane
    return maxRelief * (kind === 'leadCrown' ? 0.92 : 0.78);
  };

  const flankPt = (
    toothAng: number,
    rv: number,
    sign: -1 | 1,
    reliefMm: number
  ): [number, number] => {
    const r = rRootSafe + (rTipSafe - rRootSafe) * rv;
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    const nominalHalfAng = isInternal
      ? Math.max(1e-4, pitchStep / 2 - baseHalf + inv(phi))
      : Math.max(1e-4, baseHalf - inv(phi));
    const safeRelief = Math.min(Math.max(0, reliefMm), nominalHalfAng * Math.max(0.5, r) * 0.44);
    const ang = toothAng + sign * (nominalHalfAng - safeRelief / Math.max(0.5, r));
    return [r * Math.cos(ang), r * Math.sin(ang)];
  };

  const toothAngles: number[] = [];
  if (mode === 'detail') {
    if (isInternal) {
      toothAngles.push(-pitchStep / 2, pitchStep / 2);
    } else {
      toothAngles.push(-Math.PI / 2 - pitchStep / 2, -Math.PI / 2 + pitchStep / 2);
    }
  } else {
    const stride = zEff <= 48 ? 1 : Math.ceil(zEff / 48);
    for (let i = 0; i < zEff; i += stride) {
      toothAngles.push(isInternal ? (i + 0.5) * pitchStep : i * pitchStep);
    }
  }

  const rvStart = kind === 'ca' ? 0.62 : 0;
  const steps = mode === 'detail' ? 14 : 6;
  const areaParts: string[] = [];
  const dashedParts: string[] = [];
  const solidParts: string[] = [];
  const contactDots: Array<{ cx: number; cy: number }> = [];

  const signs: Array<-1 | 1> = [-1, 1];
  for (const toothAng of toothAngles) {
    for (const sign of signs) {
      const nomPts: Array<[number, number]> = [];
      const modPts: Array<[number, number]> = [];
      for (let k = 0; k <= steps; k++) {
        const rv = rvStart + ((1 - rvStart) * k) / steps;
        nomPts.push(flankPt(toothAng, rv, sign, 0));
        modPts.push(flankPt(toothAng, rv, sign, reliefAt(rv)));
      }

      if (nomPts.length >= 2) {
        solidParts.push(
          `M ${nomPts[0][0].toFixed(3)} ${nomPts[0][1].toFixed(3)} ` +
            nomPts
              .slice(1)
              .map((p) => `L ${p[0].toFixed(3)} ${p[1].toFixed(3)}`)
              .join(' ')
        );
        dashedParts.push(
          `M ${modPts[0][0].toFixed(3)} ${modPts[0][1].toFixed(3)} ` +
            modPts
              .slice(1)
              .map((p) => `L ${p[0].toFixed(3)} ${p[1].toFixed(3)}`)
              .join(' ')
        );
        const revMod = [...modPts].reverse();
        areaParts.push(
          `M ${nomPts[0][0].toFixed(3)} ${nomPts[0][1].toFixed(3)} ` +
            nomPts
              .slice(1)
              .map((p) => `L ${p[0].toFixed(3)} ${p[1].toFixed(3)}`)
              .join(' ') +
            ' ' +
            revMod.map((p) => `L ${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join(' ') +
            ' Z'
        );
      }

      if (mode === 'detail' && (kind === 'profileCrown' || kind === 'leadCrown')) {
        const [cx, cy] = flankPt(toothAng, 0.5, sign, 0);
        contactDots.push({ cx, cy });
      }
    }
  }

  return {
    areaPath: areaParts.join(' '),
    dashedPath: dashedParts.join(' '),
    solidPath: solidParts.join(' '),
    contactDots,
  };
}

function getFocusedValueLabel(
  feature: GearFeatureFocusKey,
  metrics: ReturnType<typeof calculateGearMetrics>
): { label: string; value: string } {
  switch (feature) {
    case 'pcd':
      return { label: 'P.C.D (피치원 지름 d)', value: `${metrics.pitchDiameter.toFixed(3)} mm` };
    case 'bcd':
      return { label: 'B.C.D (기초원 지름 db)', value: `${metrics.baseDiameter.toFixed(3)} mm` };
    case 'rootDia':
      return { label: '치저경 (Root Dia df)', value: `${metrics.rootDiameter.toFixed(3)} mm` };
    case 'tif':
      return { label: 'TIF (유효인볼루트경)', value: `${metrics.formDiameter.toFixed(3)} mm` };
    case 'sap':
      return { label: 'SAP / Form dia (물림시작경)', value: `${metrics.sapDiameter.toFixed(3)} mm` };
    case 'outerDia':
      return { label: '수정경 (Outer / Mod Dia)', value: `${metrics.outerDiameter.toFixed(3)} mm` };
    case 'tipDia':
      return { label: 'TIP Dia (이끝경 da)', value: `${metrics.tipDiameter.toFixed(3)} mm` };
    case 'ca':
      return { label: 'Ca (치형 수정량 Cα)', value: `${metrics.ca.toFixed(3)} mm` };
    case 'cb':
      return { label: 'Cb (치선 수정량 Cβ)', value: `${metrics.cb.toFixed(3)} mm` };
    case 'profileCrown':
      return { label: '프로파일 크라운 (Cα)', value: `${metrics.profileCrown.toFixed(3)} mm` };
    case 'leadCrown':
      return { label: '리드 크라운 (Cβ)', value: `${metrics.leadCrown.toFixed(3)} mm` };
    case 'overPin':
      return {
        label: `Pin dia (dp=${metrics.measurePinDia.toFixed(3)})`,
        value: `M = ${metrics.overPinMeasurement.toFixed(4)} mm`,
      };
    case 'spanWk':
      return {
        label: `걸치기 (Span ${metrics.spanTeethK}t)`,
        value: `Wk = ${metrics.baseTangentLengthWk.toFixed(4)} mm`,
      };
  }
}

function getFeatureColor(
  feature: GearFeatureFocusKey,
  lineStyles: DiameterLineStyleMap,
  accentColor: string
): string {
  if (DIAMETER_KEYS_SET.has(feature)) {
    return lineStyles[feature as GearDiameterLineKey].color;
  }
  if (feature === 'profileCrown') return '#8b5cf6';
  if (feature === 'leadCrown') return '#ec4899';
  return accentColor;
}

export const GearCanvas2D: React.FC<GearCanvas2DProps> = ({
  gearName,
  gearType,
  specs,
  accentColor = '#2563eb',
  diameterLineStyles,
  focusedFeatures: controlledFocus,
  onChangeFocusedFeatures,
  comparisonSpecs = null,
  onOpenLineSettings,
}) => {
  const [expandedTab, setExpandedTab] = useState<ViewportTabKey | null>(null);
  const [internalFocus, setInternalFocus] = useState<GearFeatureFocusKey[]>([]);

  const focusedFeatures = controlledFocus !== undefined ? controlledFocus : internalFocus;
  const setFocusedFeatures = (next: GearFeatureFocusKey[]) => {
    if (onChangeFocusedFeatures) {
      onChangeFocusedFeatures(next);
    } else {
      setInternalFocus(next);
    }
  };
  const toggleFocusedFeature = (key: GearFeatureFocusKey) => {
    if (focusedFeatures.includes(key)) {
      setFocusedFeatures(focusedFeatures.filter((k) => k !== key));
    } else {
      setFocusedFeatures([...focusedFeatures, key]);
    }
  };

  const lineStyles = useMemo(
    () => resolveDiameterLineStyles(diameterLineStyles),
    [diameterLineStyles]
  );
  const metrics = useMemo(() => calculateGearMetrics(gearType, specs), [gearType, specs]);
  const geom = useMemo(() => generateGear2DGeometry(gearType, specs), [gearType, specs]);
  const comparisonGeom = useMemo(
    () => (comparisonSpecs ? generateGear2DGeometry(gearType, comparisonSpecs) : null),
    [gearType, comparisonSpecs]
  );
  const isBevel = gearType === '베벨기어' && !!geom.bevelSection;

  useEffect(() => {
    if (!expandedTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedTab(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedTab]);

  const tabMeta: Array<{ key: ViewportTabKey; label: string }> = [
    { key: '2d', label: '2D' },
    { key: 'tooth', label: isBevel ? '치형상세 (2D·등가)' : '치형상세 (2D)' },
    { key: '3d_full', label: '3D' },
    { key: '3d_single', label: '3D (기어 2개)' },
  ];

  const renderFeatureFilterBar = (compact = false) => (
    <div
      className={`flex items-center justify-between gap-2 sm:flex-wrap ${
        compact
          ? 'px-3 sm:px-4 py-2 bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 shrink-0'
          : 'px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap min-w-0 flex-1">
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap shrink-0">
          부문 보기:
        </span>
        <button
          type="button"
          onClick={() => setFocusedFeatures([])}
          style={focusedFeatures.length === 0 ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' } : undefined}
          className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            focusedFeatures.length === 0
              ? 'text-white shadow-xs'
              : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
          }`}
        >
          전체 보기
        </button>

        {GEAR_FEATURE_ITEMS.filter(
          (item) =>
            gearType !== '베벨기어' ||
            ['pcd', 'rootDia', 'tipDia', 'ca', 'cb', 'profileCrown', 'leadCrown'].includes(item.key)
        ).map((item) => {
          const active = focusedFeatures.includes(item.key);
          const dotColor = getFeatureColor(item.key, lineStyles, accentColor);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => toggleFocusedFeature(item.key)}
              title={`${item.label} 선택/해제 (2개 이상 동시 선택 가능)`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-400 dark:border-blue-600 ring-1 ring-blue-500/30'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {focusedFeatures.length > 0 && (
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
            {focusedFeatures.length === 1
              ? `${getFocusedValueLabel(focusedFeatures[0], metrics).label}: ${getFocusedValueLabel(focusedFeatures[0], metrics).value}`
              : `${focusedFeatures.length}개 부문 동시 표시`}
          </span>
        )}
        {comparisonSpecs && (
          <span className="inline-flex items-center gap-2 px-2 py-0.5 text-[10px] font-semibold rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700">
            <span
              className="inline-flex items-center gap-1"
              style={{ color: lineStyles.simulationBase.color }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: lineStyles.simulationBase.visible
                    ? lineStyles.simulationBase.color
                    : 'transparent',
                  border: `1px solid ${lineStyles.simulationBase.color}`,
                }}
              />
              <span>{lineStyles.simulationBase.visible ? '기존' : '기존(숨김)'}</span>
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span
              className="inline-flex items-center gap-1"
              style={{ color: lineStyles.simulation.color }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: lineStyles.simulation.visible
                    ? lineStyles.simulation.color
                    : 'transparent',
                  border: `1px solid ${lineStyles.simulation.color}`,
                }}
              />
              <span>{lineStyles.simulation.visible ? '검토' : '검토(숨김)'}</span>
            </span>
          </span>
        )}
        {onOpenLineSettings && (
          <button
            type="button"
            onClick={() => onOpenLineSettings()}
            title="각 경 기준선 및 시뮬레이션 선 색상/크기/형식 설정 팝업 열기"
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 text-blue-600" />
            <span>치수선 스타일</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.05)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.28)] overflow-hidden">
        {renderFeatureFilterBar(false)}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 items-stretch">
          {/* 1. 2D 전체 형상 */}
          <div className="min-w-0 border-b xl:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800">
            <Gear2DPanel
              gearName={gearName}
              gearType={gearType}
              specs={specs}
              accentColor={accentColor}
              metrics={metrics}
              geom={geom}
              comparisonGeom={comparisonGeom}
              lineStyles={lineStyles}
              focusedFeatures={focusedFeatures}
              variant="board"
              onExpand={() => setExpandedTab('2d')}
            />
          </div>

          {/* 2. 치형상세 (2D - 2치형 + 저경 형상 확대도) */}
          <div className="min-w-0 border-b xl:border-b-0 xl:border-r border-slate-200/80 dark:border-slate-800">
            <ToothDetailPanel
              gearType={gearType}
              specs={specs}
              accentColor={accentColor}
              metrics={metrics}
              geom={geom}
              comparisonGeom={comparisonGeom}
              lineStyles={lineStyles}
              focusedFeatures={focusedFeatures}
              variant="board"
              onExpand={() => setExpandedTab('tooth')}
            />
          </div>

          {/* 3. 3D 전체 기어 */}
          <div className="min-w-0 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800">
            <GearViewport3D
              mode="full"
              title="3D"
              gearType={gearType}
              specs={specs}
              accentColor={accentColor}
              diameterLineStyles={lineStyles}
              focusedFeatures={focusedFeatures}
              comparisonSpecs={comparisonSpecs}
              variant="board"
              onExpand={() => setExpandedTab('3d_full')}
            />
          </div>

          {/* 4. 3D (기어 2개) */}
          <div className="min-w-0">
            <GearViewport3D
              mode="singleTooth"
              title="3D (기어 2개)"
              gearType={gearType}
              specs={specs}
              accentColor={accentColor}
              diameterLineStyles={lineStyles}
              focusedFeatures={focusedFeatures}
              comparisonSpecs={comparisonSpecs}
              variant="board"
              onExpand={() => setExpandedTab('3d_single')}
            />
          </div>
        </div>
      </div>

      {/* 확대 팝업 모달 (backdrop-blur 미사용: WebGL 호환 및 성능 유지) */}
      {expandedTab && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          onClick={() => setExpandedTab(null)}
        >
          <div
            className="w-full max-w-6xl h-[88vh] max-h-[860px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Top Header + 4-View Tab Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {gearName || '기어 모델링'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {gearType} · m={specs.module} · z={specs.teeth} · α={specs.pressureAngle}° · β=
                    {specs.helixAngle}°
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/75 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {tabMeta.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setExpandedTab(tab.key)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                        expandedTab === tab.key
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedTab(null)}
                  title="닫기 (ESC)"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 부문 선택 바 (팝업 내부에서도 클릭 즉시 단독 필터링) */}
            {renderFeatureFilterBar(true)}

            {/* Modal Enlarged Viewport Content */}
            <div className="flex-1 min-h-0 flex flex-col">
              {expandedTab === '2d' && (
                <Gear2DPanel
                  gearName={gearName}
                  gearType={gearType}
                  specs={specs}
                  accentColor={accentColor}
                  metrics={metrics}
                  geom={geom}
                  comparisonGeom={comparisonGeom}
                  lineStyles={lineStyles}
                  focusedFeatures={focusedFeatures}
                  variant="modal"
                />
              )}

              {expandedTab === 'tooth' && (
                <ToothDetailPanel
                  gearType={gearType}
                  specs={specs}
                  accentColor={accentColor}
                  metrics={metrics}
                  geom={geom}
                  comparisonGeom={comparisonGeom}
                  lineStyles={lineStyles}
                  focusedFeatures={focusedFeatures}
                  variant="modal"
                />
              )}

              {expandedTab === '3d_full' && (
                <GearViewport3D
                  key="modal-3d-full"
                  mode="full"
                  title="3D 전체 기어"
                  gearType={gearType}
                  specs={specs}
                  accentColor={accentColor}
                  diameterLineStyles={lineStyles}
                  focusedFeatures={focusedFeatures}
                  comparisonSpecs={comparisonSpecs}
                  variant="modal"
                />
              )}

              {expandedTab === '3d_single' && (
                <GearViewport3D
                  key="modal-3d-single"
                  mode="singleTooth"
                  title="3D (기어 2개)"
                  gearType={gearType}
                  specs={specs}
                  accentColor={accentColor}
                  diameterLineStyles={lineStyles}
                  focusedFeatures={focusedFeatures}
                  comparisonSpecs={comparisonSpecs}
                  variant="modal"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ========================================================================== */
/* Helper: Gauge Pin & Span Caliper SVG overlay                               */
/* ========================================================================== */

function computePinOverlayData(
  gearType: GearType,
  specs: GearDesignSpecs,
  metrics: ReturnType<typeof calculateGearMetrics>,
  singleToothMode: boolean
) {
  const z = Math.max(4, Math.round(Number(specs.teeth) || 20));
  const isInternal = gearType === '스플라인(IN)';
  const dp = Math.max(0.3, metrics.measurePinDia);
  const cosOdd = z % 2 === 1 ? Math.cos(Math.PI / (2 * z)) : 1;
  const rPinCenter = isInternal
    ? (metrics.overPinMeasurement + dp) / (2 * cosOdd)
    : (metrics.overPinMeasurement - dp) / (2 * cosOdd);
  const pitchStep = (2 * Math.PI) / z;
  // In 2-tooth detail mode, the central root valley sits right at 0 (internal) or -PI/2 (external)
  const angles = singleToothMode
    ? [isInternal ? 0 : -Math.PI / 2]
    : isInternal
    ? [0, Math.floor(z / 2) * pitchStep]
    : [0.5 * pitchStep, (Math.floor(z / 2) + 0.5) * pitchStep];

  return {
    dp,
    rPinCenter,
    rOverPin: metrics.overPinMeasurement / 2,
    pins: angles.map((a) => ({
      cx: rPinCenter * Math.cos(a),
      cy: rPinCenter * Math.sin(a),
    })),
  };
}

/* ========================================================================== */
/* 1. 2D 전체 형상 패널 (카드 & 팝업 공용)                                    */
/* ========================================================================== */

interface Gear2DPanelProps {
  gearName: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  accentColor: string;
  metrics: ReturnType<typeof calculateGearMetrics>;
  geom: ReturnType<typeof generateGear2DGeometry>;
  comparisonGeom: ReturnType<typeof generateGear2DGeometry> | null;
  lineStyles: DiameterLineStyleMap;
  focusedFeatures: GearFeatureFocusKey[];
  variant: 'card' | 'board' | 'modal';
  onExpand?: () => void;
}

const Gear2DPanel: React.FC<Gear2DPanelProps> = ({
  gearName,
  gearType,
  specs,
  accentColor,
  metrics,
  geom,
  comparisonGeom,
  lineStyles,
  focusedFeatures,
  variant,
  onExpand,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const [showRefCircles, setShowRefCircles] = useState(true);
  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [downloadMenuOpen]);

  const isModal = variant === 'modal';
  const vr = Math.max(10, geom.viewRadius);
  const halfW = (vr * 1.15) / zoom;
  const halfH = (vr * 1.15) / zoom;

  const isBevel = gearType === '베벨기어' && !!geom.bevelSection;
  const baseCx = isBevel && geom.bevelSection ? geom.bevelSection.centerX : 0;
  const baseCy = isBevel && geom.bevelSection ? geom.bevelSection.centerY : 0;
  const viewBox = `${baseCx + pan.x - halfW} ${baseCy + pan.y - halfH} ${halfW * 2} ${halfH * 2}`;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (svg) {
      const rect = svg.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = baseCx + pan.x - halfW + nx * halfW * 2;
      const wy = -(baseCy + pan.y - halfH + ny * halfH * 2);
      setCursorMm({ x: wx, y: wy });
    }

    if (dragging) {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = ((e.clientX - dragStart.x) / rect.width) * (halfW * 2);
      const dy = ((e.clientY - dragStart.y) / rect.height) * (halfH * 2);
      setPan((p) => ({ x: p.x - dx, y: p.y - dy }));
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const str = serializer.serializeToString(clone);
    const blob = new Blob([str], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${gearName || 'gear'}_2D.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const strokeScale = vr / 180;
  const isIsolated = focusedFeatures.length > 0;
  const hasFocus = (k: GearFeatureFocusKey) => focusedFeatures.includes(k);
  const pinData = useMemo(
    () => computePinOverlayData(gearType, specs, metrics, false),
    [gearType, specs, metrics]
  );

  const diameterCircles: Array<{ key: Exclude<GearDiameterLineKey, 'simulation' | 'simulationBase'>; r: number }> = [
    { key: 'pcd', r: geom.pitchRadius },
    { key: 'bcd', r: geom.baseRadius },
    { key: 'rootDia', r: geom.rootRadius },
    { key: 'tif', r: geom.tifRadius },
    { key: 'sap', r: geom.sapRadius },
    { key: 'outerDia', r: metrics.outerDiameter / 2 },
    { key: 'tipDia', r: geom.tipRadius },
  ];

  const showOverPin =
    hasFocus('overPin') || (!isIsolated && showRefCircles && lineStyles.overPin.visible);
  const showSpanWk =
    hasFocus('spanWk') || (!isIsolated && showRefCircles && lineStyles.spanWk.visible);

  return (
    <div
      className={
        isModal
          ? 'flex flex-col h-full w-full bg-white dark:bg-slate-950 overflow-hidden'
          : variant === 'board'
            ? 'overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
            : 'border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
      }
    >
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        {onExpand && !isModal ? (
          <button
            type="button"
            onClick={onExpand}
            title="클릭하여 확대 팝업으로 보기"
            className="text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0 cursor-pointer"
          >
            2D
          </button>
        ) : (
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 shrink-0">
            2D 전체 프로파일
          </span>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowRefCircles((v) => !v)}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded border cursor-pointer ${
              showRefCircles
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
            title="기준원 표시"
          >
            {showRefCircles ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
            <span>기준원</span>
          </button>

          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(10, z * 1.25))}
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="확대"
            >
              <ZoomIn className="w-2.5 h-2.5" />
            </button>
            <span className="px-1 text-[10px] font-mono text-slate-600 dark:text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, z / 1.25))}
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="축소"
            >
              <ZoomOut className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 cursor-pointer"
              title="뷰 초기화"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
          </div>

          <div ref={downloadMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setDownloadMenuOpen((v) => !v)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded hover:opacity-90 cursor-pointer"
              title="SVG 또는 CAD(DXF) 파일 다운로드"
            >
              <Download className="w-2.5 h-2.5" />
              <span>다운</span>
              <ChevronDown className="w-2.5 h-2.5 opacity-80" />
            </button>
            {downloadMenuOpen && (
              <div className="absolute right-0 top-full mt-1 z-30 w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => {
                    handleDownloadSvg();
                    setDownloadMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <FileCode2 className="w-3 h-3 text-blue-600" />
                  <span>SVG (.svg)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadGearDxf(gearName, gearType, specs);
                    setDownloadMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <FileText className="w-3 h-3 text-emerald-600" />
                  <span>CAD (.dxf)</span>
                </button>
              </div>
            )}
          </div>

          {onExpand && !isModal && (
            <button
              type="button"
              onClick={onExpand}
              title="팝업으로 크게 보기"
              className="p-1 rounded border bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-blue-600 hover:border-blue-300 dark:hover:text-blue-400 cursor-pointer"
            >
              <Maximize2 className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      <div
        className={`relative cad-grid-bg select-none overflow-hidden ${
          isModal ? 'flex-1 min-h-[320px]' : 'h-[310px]'
        }`}
      >
        <svg
          id={isModal ? 'gear-cad-svg-modal' : 'gear-cad-svg'}
          ref={svgRef}
          viewBox={viewBox}
          onMouseDown={(e) => {
            if (e.button === 0) {
              setDragging(true);
              setDragStart({ x: e.clientX, y: e.clientY });
              pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
            }
          }}
          onMouseMove={handleMouseMove}
          onMouseUp={(e) => {
            setDragging(false);
            const down = pointerDownPosRef.current;
            pointerDownPosRef.current = null;
            if (!down || !onExpand || isModal || e.button !== 0) return;
            if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) {
              onExpand();
            }
          }}
          onMouseLeave={() => {
            setDragging(false);
            pointerDownPosRef.current = null;
            setCursorMm(null);
          }}
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 0.89;
            setZoom((z) => Math.min(10, Math.max(0.4, z * factor)));
          }}
          className="w-full h-full cursor-crosshair"
        >
          <line
            x1={baseCx - vr * 2}
            y1={0}
            x2={baseCx + vr * 2}
            y2={0}
            stroke="#94a3b8"
            strokeWidth={0.4 * strokeScale}
            strokeDasharray={`${3 * strokeScale} ${2 * strokeScale}`}
            opacity={0.45}
          />
          <line
            x1={0}
            y1={baseCy - vr * 2}
            x2={0}
            y2={baseCy + vr * 2}
            stroke="#94a3b8"
            strokeWidth={0.4 * strokeScale}
            strokeDasharray={`${3 * strokeScale} ${2 * strokeScale}`}
            opacity={0.45}
          />

          {isBevel && geom.bevelSection ? (
            <g opacity={isIsolated ? 0.28 : 1}>
              {geom.bevelSection.axisLines.map((ln, idx) => (
                <line
                  key={idx}
                  x1={ln.x1}
                  y1={ln.y1}
                  x2={ln.x2}
                  y2={ln.y2}
                  stroke={idx >= 2 ? lineStyles.pcd.color : '#64748b'}
                  strokeWidth={(idx >= 2 ? 0.7 * lineStyles.pcd.width : 0.5) * strokeScale}
                  strokeDasharray={`${2.5 * strokeScale} ${1.5 * strokeScale}`}
                />
              ))}
              <path
                d={geom.bevelSection.gearPolygon}
                fill="#94a3b8"
                fillOpacity={0.18}
                stroke="#64748b"
                strokeWidth={0.85 * strokeScale}
                strokeLinejoin="round"
              />
              {geom.bevelSection.pinionBodyPolygon && (
                <path
                  d={geom.bevelSection.pinionBodyPolygon}
                  fill="#64748b"
                  fillOpacity={0.16}
                  stroke="#475569"
                  strokeWidth={0.9 * strokeScale}
                  strokeLinejoin="round"
                />
              )}
              {(!comparisonGeom || lineStyles.simulationBase.visible) && (
                <path
                  d={geom.bevelSection.pinionPolygon}
                  fill={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
                  fillOpacity={0.24}
                  stroke={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
                  strokeWidth={1.1 * strokeScale}
                  strokeLinejoin="round"
                />
              )}
              {comparisonGeom?.bevelSection && lineStyles.simulation.visible && (
                <path
                  d={comparisonGeom.bevelSection.pinionPolygon}
                  fill={lineStyles.simulation.color}
                  fillOpacity={0.18}
                  stroke={lineStyles.simulation.color}
                  strokeWidth={lineStyles.simulation.width * 0.9 * strokeScale}
                  strokeDasharray={getSvgDashArray(lineStyles.simulation.pattern, strokeScale)}
                  strokeLinejoin="round"
                />
              )}
              <circle cx={0} cy={0} r={1.6 * strokeScale} fill="#ef4444" />
            </g>
          ) : (
            <g>
              {(!comparisonGeom || lineStyles.simulationBase.visible) && (
                <path
                  d={geom.gearPath}
                  fill={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
                  fillOpacity={isIsolated ? 0.04 : 0.16}
                  fillRule={gearType === '스플라인(IN)' ? 'evenodd' : 'nonzero'}
                  stroke={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
                  strokeOpacity={isIsolated ? 0.25 : 1}
                  strokeWidth={
                    (isIsolated
                      ? 0.55
                      : comparisonGeom
                      ? lineStyles.simulationBase.width * 0.85
                      : 0.95) * strokeScale
                  }
                  strokeDasharray={
                    comparisonGeom
                      ? getSvgDashArray(lineStyles.simulationBase.pattern, strokeScale)
                      : undefined
                  }
                  strokeLinejoin="round"
                />
              )}

              {gearType !== '스플라인(IN)' && geom.boreRadius > 0.5 && (!comparisonGeom || lineStyles.simulationBase.visible) && (
                <g opacity={isIsolated ? 0.25 : 1}>
                  <circle
                    cx={0}
                    cy={0}
                    r={geom.boreRadius}
                    fill="#ffffff"
                    className="dark:fill-slate-950"
                    stroke="#475569"
                    strokeWidth={0.85 * strokeScale}
                  />
                  <circle
                    cx={0}
                    cy={0}
                    r={geom.boreRadius * 0.2}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={0.4 * strokeScale}
                  />
                </g>
              )}

              {/* Process Review Comparison Overlay (검토 프로파일 — 설정 > 선 설정 시뮬레이션 스타일 적용) */}
              {comparisonGeom && !isBevel && lineStyles.simulation.visible && (
                <path
                  d={comparisonGeom.gearPath}
                  fill={lineStyles.simulation.color}
                  fillOpacity={0.14}
                  fillRule={gearType === '스플라인(IN)' ? 'evenodd' : 'nonzero'}
                  stroke={lineStyles.simulation.color}
                  strokeWidth={lineStyles.simulation.width * 0.85 * strokeScale}
                  strokeDasharray={getSvgDashArray(lineStyles.simulation.pattern, strokeScale)}
                  strokeLinejoin="round"
                />
              )}

              {/* Diameter Circles (styled via SET > 선 설정, filtered when focusedFeatures is active) */}
              <g fill="none">
                {diameterCircles.map(({ key, r }) => {
                  if (r <= 0.3) return null;
                  const st = lineStyles[key];
                  const active = hasFocus(key);
                  const shouldRender = isIsolated
                    ? active
                    : showRefCircles && st.visible;
                  if (!shouldRender) return null;

                  const widthMult = active ? st.width * 1.45 : st.width;
                  return (
                    <circle
                      key={key}
                      cx={0}
                      cy={0}
                      r={r}
                      stroke={st.color}
                      strokeWidth={widthMult * 0.85 * strokeScale}
                      strokeDasharray={getSvgDashArray(st.pattern, strokeScale)}
                      opacity={active ? 1 : 0.9}
                    />
                  );
                })}
              </g>

              {/* On-Flank Modification Overlays (Ca / Cb / 프로파일Cα / 리드Cβ — 치면 직접 표기) */}
              {(
                [
                  { key: 'ca' as const, color: accentColor },
                  { key: 'cb' as const, color: accentColor },
                  { key: 'profileCrown' as const, color: '#8b5cf6' },
                  { key: 'leadCrown' as const, color: '#ec4899' },
                ] as const
              ).map(({ key, color }) => {
                if (!hasFocus(key)) return null;
                const ov = build2DFlankModOverlay(gearType, specs, metrics, geom, 'full', key);
                if (!ov.dashedPath) return null;
                return (
                  <g key={key} fill="none">
                    <path d={ov.areaPath} fill={color} fillOpacity={0.22} stroke="none" />
                    <path
                      d={ov.solidPath}
                      stroke={color}
                      strokeWidth={0.7 * strokeScale}
                      opacity={0.75}
                    />
                    <path
                      d={ov.dashedPath}
                      stroke={color}
                      strokeWidth={1.25 * strokeScale}
                      strokeDasharray={`${2.4 * strokeScale} ${1.3 * strokeScale}`}
                    />
                  </g>
                );
              })}

              {/* Over-Pin Gauge Pins & Measurement Circle */}
              {showOverPin && pinData.rPinCenter > 0.3 && (
                <g>
                  <circle
                    cx={0}
                    cy={0}
                    r={pinData.rOverPin}
                    fill="none"
                    stroke={lineStyles.overPin.color}
                    strokeWidth={
                      (hasFocus('overPin')
                        ? lineStyles.overPin.width * 1.4
                        : lineStyles.overPin.width) *
                      0.85 *
                      strokeScale
                    }
                    strokeDasharray={getSvgDashArray(lineStyles.overPin.pattern, strokeScale)}
                  />
                  {pinData.pins.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.cx}
                      cy={p.cy}
                      r={pinData.dp / 2}
                      fill={lineStyles.overPin.color}
                      fillOpacity={0.28}
                      stroke={lineStyles.overPin.color}
                      strokeWidth={lineStyles.overPin.width * strokeScale}
                    />
                  ))}
                </g>
              )}

              {/* Span Wk Caliper Tangent Lines */}
              {showSpanWk && metrics.baseTangentLengthWk > 0.3 && (
                <g>
                  {(() => {
                    const wk = metrics.baseTangentLengthWk;
                    const halfWk = wk / 2;
                    const yTop = -geom.tipRadius * 1.12;
                    const yBot = -geom.rootRadius * 0.6;
                    const st = lineStyles.spanWk;
                    const sw =
                      (hasFocus('spanWk') ? st.width * 1.4 : st.width) *
                      0.9 *
                      strokeScale;
                    const dash = getSvgDashArray(st.pattern, strokeScale);
                    return (
                      <>
                        <line
                          x1={-halfWk}
                          y1={yBot}
                          x2={-halfWk}
                          y2={yTop}
                          stroke={st.color}
                          strokeWidth={sw}
                          strokeDasharray={dash}
                        />
                        <line
                          x1={halfWk}
                          y1={yBot}
                          x2={halfWk}
                          y2={yTop}
                          stroke={st.color}
                          strokeWidth={sw}
                          strokeDasharray={dash}
                        />
                        <line
                          x1={-halfWk}
                          y1={yTop * 0.94}
                          x2={halfWk}
                          y2={yTop * 0.94}
                          stroke={st.color}
                          strokeWidth={sw}
                        />
                      </>
                    );
                  })()}
                </g>
              )}
            </g>
          )}
        </svg>

        {/* Compact HUD */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
          {focusedFeatures.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-blue-300 dark:border-blue-700 text-slate-800 dark:text-slate-100 font-semibold max-w-full">
              {focusedFeatures.slice(0, isModal ? 6 : 2).map((fk) => {
                const info = getFocusedValueLabel(fk, metrics);
                return (
                  <span key={fk} className="inline-flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: getFeatureColor(fk, lineStyles, accentColor) }}
                    />
                    <span>
                      {focusedFeatures.length === 1 ? `${info.label}: ${info.value}` : info.value}
                    </span>
                  </span>
                );
              })}
              {focusedFeatures.length > (isModal ? 6 : 2) && (
                <span className="text-blue-600 dark:text-blue-400">
                  +{focusedFeatures.length - (isModal ? 6 : 2)}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 px-2 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
              {lineStyles.pcd.visible && (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="w-2 h-0.5 inline-block"
                    style={{ backgroundColor: lineStyles.pcd.color }}
                  />
                  d={metrics.pitchDiameter.toFixed(2)}
                </span>
              )}
              {lineStyles.bcd.visible && (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="w-2 h-0.5 inline-block"
                    style={{ backgroundColor: lineStyles.bcd.color }}
                  />
                  db={metrics.baseDiameter.toFixed(2)}
                </span>
              )}
              {!isBevel && showRefCircles && (
                <>
                  {lineStyles.tif.visible && (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-0.5 inline-block"
                        style={{ backgroundColor: lineStyles.tif.color }}
                      />
                      TIF={metrics.formDiameter.toFixed(2)}
                    </span>
                  )}
                  {lineStyles.sap.visible && (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-0.5 inline-block"
                        style={{ backgroundColor: lineStyles.sap.color }}
                      />
                      SAP(Form)={metrics.sapDiameter.toFixed(2)}
                    </span>
                  )}
                  {isModal && (
                    <>
                      <span className="text-slate-500">da={metrics.tipDiameter.toFixed(2)}</span>
                      <span className="text-slate-500">df={metrics.rootDiameter.toFixed(2)}</span>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {cursorMm && (
              <div className="px-1.5 py-0.5 rounded bg-slate-900/85 text-slate-100">
                {cursorMm.x.toFixed(2)}, {cursorMm.y.toFixed(2)} mm
              </div>
            )}
            {!isModal && (
              <div className="px-1.5 py-0.5 rounded bg-slate-900/85 text-slate-100">
                클릭 확대
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        onClick={!isModal && onExpand ? onExpand : undefined}
        className={`px-3 py-2 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2 shrink-0 ${
          !isModal && onExpand ? 'cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors' : ''
        }`}
      >
        <span className="text-slate-500 dark:text-slate-400">
          {isBevel ? '피치 원추각 δ₁' : '프로파일'}
        </span>
        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
          {isBevel
            ? `${metrics.pitchConeAngleDeg?.toFixed(2)}°`
            : `${gearType} · z=${specs.teeth}`}
        </span>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 2. 치형상세 패널 (인라인 줌/팬 + 선 스타일 + 부문 단독 보기 + 팝업 확대)  */
/* ========================================================================== */

interface ToothDetailPanelProps {
  gearType: GearType;
  specs: GearDesignSpecs;
  accentColor: string;
  metrics: ReturnType<typeof calculateGearMetrics>;
  geom: ReturnType<typeof generateGear2DGeometry>;
  comparisonGeom: ReturnType<typeof generateGear2DGeometry> | null;
  lineStyles: DiameterLineStyleMap;
  focusedFeatures: GearFeatureFocusKey[];
  variant: 'card' | 'board' | 'modal';
  onExpand?: () => void;
}

const ToothDetailPanel: React.FC<ToothDetailPanelProps> = ({
  gearType,
  specs,
  accentColor,
  metrics,
  geom,
  comparisonGeom,
  lineStyles,
  focusedFeatures,
  variant,
  onExpand,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showRefLines, setShowRefLines] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const svgBoxRef = useRef<SVGSVGElement>(null);

  const isModal = variant === 'modal';
  const isBevel = gearType === '베벨기어' && !!geom.bevelSection;
  const isInternal = gearType === '스플라인(IN)';
  const effectivePitchRadius =
    isBevel && geom.bevelSection
      ? geom.bevelSection.eqPitchRadius
      : geom.pitchRadius;

  // Wider span so 2 adjacent teeth + central root valley (저경 형상) fit cleanly in frame
  const baseSpan = Math.max(4.5, specs.module * 6.8);
  const halfSpan = (baseSpan * 0.56) / zoom;
  const vbCenterX = isInternal ? effectivePitchRadius : 0;
  const vbCenterY = isInternal ? 0 : -effectivePitchRadius;
  const viewBox = `${vbCenterX + pan.x - halfSpan} ${vbCenterY + pan.y - halfSpan} ${halfSpan * 2} ${halfSpan * 2}`;

  const handleToothMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dragging || !svgBoxRef.current) return;
    const rect = svgBoxRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragStart.x) / rect.width) * (halfSpan * 2);
    const dy = ((e.clientY - dragStart.y) / rect.height) * (halfSpan * 2);
    setPan((p) => ({ x: p.x - dx, y: p.y - dy }));
    setDragStart({ x: e.clientX, y: e.clientY });
  };

  const titleText = isBevel ? '치형상세 (2D·등가)' : '치형상세 (2D)';
  const unitScale = specs.module * 0.05;
  const isIsolated = focusedFeatures.length > 0;
  const hasFocus = (k: GearFeatureFocusKey) => focusedFeatures.includes(k);

  const pinData = useMemo(
    () => computePinOverlayData(gearType, specs, metrics, true),
    [gearType, specs, metrics]
  );

  const toothRefCircles: Array<{ key: Exclude<GearDiameterLineKey, 'simulation' | 'simulationBase'>; r: number }> = [
    { key: 'pcd', r: effectivePitchRadius },
    { key: 'bcd', r: isBevel ? effectivePitchRadius * Math.cos((specs.pressureAngle * Math.PI) / 180) : geom.baseRadius },
    { key: 'rootDia', r: isBevel ? effectivePitchRadius - metrics.dedendum : geom.rootRadius },
    { key: 'tif', r: geom.tifRadius },
    { key: 'sap', r: geom.sapRadius },
    { key: 'outerDia', r: metrics.outerDiameter / 2 },
    { key: 'tipDia', r: isBevel ? effectivePitchRadius + metrics.addendum : geom.tipRadius },
  ];

  const showOverPin =
    hasFocus('overPin') || (!isIsolated && showRefLines && lineStyles.overPin.visible);
  const showSpanWk =
    hasFocus('spanWk') || (!isIsolated && showRefLines && lineStyles.spanWk.visible);

  const renderToothSvg = () => (
    <svg
      ref={svgBoxRef}
      viewBox={viewBox}
      onMouseDown={(e) => {
        if (e.button === 0) {
          setDragging(true);
          setDragStart({ x: e.clientX, y: e.clientY });
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onMouseMove={handleToothMouseMove}
      onMouseUp={(e) => {
        setDragging(false);
        const down = pointerDownPosRef.current;
        pointerDownPosRef.current = null;
        if (!down || !onExpand || isModal || e.button !== 0) return;
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) {
          onExpand();
        }
      }}
      onMouseLeave={() => {
        setDragging(false);
        pointerDownPosRef.current = null;
      }}
      onWheel={(e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        setZoom((z) => Math.min(8, Math.max(0.5, z * factor)));
      }}
      className="w-full h-full cursor-crosshair select-none"
    >
      {(!comparisonGeom || lineStyles.simulationBase.visible) && (
        <path
          d={geom.singleToothPath}
          fill={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
          fillOpacity={isIsolated ? 0.06 : 0.22}
          stroke={comparisonGeom ? lineStyles.simulationBase.color : accentColor}
          strokeOpacity={isIsolated ? 0.28 : 1}
          strokeWidth={
            (isIsolated
              ? 0.8
              : comparisonGeom
              ? lineStyles.simulationBase.width
              : 1.35) * unitScale
          }
          strokeDasharray={
            comparisonGeom
              ? getSvgDashArray(lineStyles.simulationBase.pattern, specs.module * 0.065)
              : undefined
          }
          strokeLinejoin="round"
        />
      )}

      {comparisonGeom && lineStyles.simulation.visible && (
        <path
          d={comparisonGeom.singleToothPath}
          fill={lineStyles.simulation.color}
          fillOpacity={0.18}
          stroke={lineStyles.simulation.color}
          strokeWidth={lineStyles.simulation.width * unitScale}
          strokeDasharray={getSvgDashArray(lineStyles.simulation.pattern, specs.module * 0.065)}
          strokeLinejoin="round"
        />
      )}

      <g fill="none">
        {toothRefCircles.map(({ key, r }) => {
          if (r <= 0.2) return null;
          if (isBevel && (key === 'tif' || key === 'sap' || key === 'outerDia')) return null;
          const st = lineStyles[key];
          const active = hasFocus(key);
          const shouldRender = isIsolated
            ? active
            : showRefLines && st.visible;
          if (!shouldRender) return null;

          const widthMult = active ? st.width * 1.45 : st.width;
          return (
            <circle
              key={key}
              cx={0}
              cy={0}
              r={r}
              stroke={st.color}
              strokeWidth={widthMult * unitScale}
              strokeDasharray={getSvgDashArray(st.pattern, specs.module * 0.065)}
              opacity={active ? 1 : 0.85}
            />
          );
        })}
      </g>

      {/* On-Flank Modification Overlays (Ca / Cb / 프로파일Cα / 리드Cβ — 2개 잇수 치면 직접 표기) */}
      {(
        [
          { key: 'ca' as const, color: accentColor },
          { key: 'cb' as const, color: accentColor },
          { key: 'profileCrown' as const, color: '#8b5cf6' },
          { key: 'leadCrown' as const, color: '#ec4899' },
        ] as const
      ).map(({ key, color }) => {
        if (!hasFocus(key)) return null;
        const ov = build2DFlankModOverlay(gearType, specs, metrics, geom, 'detail', key);
        if (!ov.dashedPath) return null;
        return (
          <g key={key} fill="none">
            <path d={ov.areaPath} fill={color} fillOpacity={0.22} stroke="none" />
            <path
              d={ov.solidPath}
              stroke={color}
              strokeWidth={0.95 * unitScale}
              opacity={0.82}
            />
            <path
              d={ov.dashedPath}
              stroke={color}
              strokeWidth={1.45 * unitScale}
              strokeDasharray={getSvgDashArray('dashed', specs.module * 0.055)}
            />
            {ov.contactDots.map((dot, idx) => (
              <circle
                key={idx}
                cx={dot.cx}
                cy={dot.cy}
                r={Math.max(0.06, specs.module * 0.055)}
                fill={color}
                stroke="#ffffff"
                strokeWidth={0.45 * unitScale}
              />
            ))}
          </g>
        );
      })}

      {showOverPin && pinData.rPinCenter > 0.2 && !isBevel && (
        <g>
          <circle
            cx={0}
            cy={0}
            r={pinData.rOverPin}
            fill="none"
            stroke={lineStyles.overPin.color}
            strokeWidth={lineStyles.overPin.width * unitScale}
            strokeDasharray={getSvgDashArray(lineStyles.overPin.pattern, specs.module * 0.065)}
          />
          {pinData.pins.map((p, idx) => (
            <circle
              key={idx}
              cx={p.cx}
              cy={p.cy}
              r={pinData.dp / 2}
              fill={lineStyles.overPin.color}
              fillOpacity={0.28}
              stroke={lineStyles.overPin.color}
              strokeWidth={lineStyles.overPin.width * 1.1 * unitScale}
            />
          ))}
        </g>
      )}

      {showSpanWk && metrics.baseTangentLengthWk > 0.2 && !isBevel && (
        <g>
          {(() => {
            const st = lineStyles.spanWk;
            const halfSpanLine = Math.min(baseSpan * 0.35, metrics.toothThickness * 0.9);
            const yTop = vbCenterY - baseSpan * 0.42;
            const yBot = vbCenterY + baseSpan * 0.35;
            return (
              <>
                <line
                  x1={vbCenterX - halfSpanLine}
                  y1={yBot}
                  x2={vbCenterX - halfSpanLine}
                  y2={yTop}
                  stroke={st.color}
                  strokeWidth={st.width * 1.2 * unitScale}
                  strokeDasharray={getSvgDashArray(st.pattern, specs.module * 0.065)}
                />
                <line
                  x1={vbCenterX + halfSpanLine}
                  y1={yBot}
                  x2={vbCenterX + halfSpanLine}
                  y2={yTop}
                  stroke={st.color}
                  strokeWidth={st.width * 1.2 * unitScale}
                  strokeDasharray={getSvgDashArray(st.pattern, specs.module * 0.065)}
                />
                <line
                  x1={vbCenterX - halfSpanLine}
                  y1={yTop + baseSpan * 0.05}
                  x2={vbCenterX + halfSpanLine}
                  y2={yTop + baseSpan * 0.05}
                  stroke={st.color}
                  strokeWidth={st.width * 1.2 * unitScale}
                />
              </>
            );
          })()}
        </g>
      )}
    </svg>
  );

  const toolbarControls = (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => setShowRefLines((v) => !v)}
        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium rounded border cursor-pointer ${
          showRefLines
            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
            : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
        }`}
        title="주요 경계원 표시"
      >
        {showRefLines ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
        <span>기준선</span>
      </button>

      <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(8, z * 1.25))}
          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          title="확대"
        >
          <ZoomIn className="w-2.5 h-2.5" />
        </button>
        <span className="px-1 text-[10px] font-mono text-slate-600 dark:text-slate-300">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))}
          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          title="축소"
        >
          <ZoomOut className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 cursor-pointer"
          title="뷰 초기화"
        >
          <RotateCcw className="w-2.5 h-2.5" />
        </button>
      </div>

      {onExpand && !isModal && (
        <button
          type="button"
          onClick={onExpand}
          title="팝업으로 크게 보기"
          className="p-1 rounded border bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-blue-600 hover:border-blue-300 dark:hover:text-blue-400 cursor-pointer"
        >
          <Maximize2 className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div className="flex flex-col h-full w-full bg-white dark:bg-slate-950 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{titleText}</span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              α={specs.pressureAngle}° · m={specs.module}
            </span>
          </div>
          {toolbarControls}
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px]">
          <div className="relative cad-grid-bg overflow-hidden min-h-[300px]">
            {renderToothSvg()}
            {focusedFeatures.length > 0 ? (
              <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded bg-white/95 dark:bg-slate-900/95 border border-blue-300 dark:border-blue-700 text-[10px] font-mono font-semibold text-slate-800 dark:text-slate-100 max-w-[90%]">
                {focusedFeatures.map((fk) => {
                  const info = getFocusedValueLabel(fk, metrics);
                  return (
                    <span key={fk} className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: getFeatureColor(fk, lineStyles, accentColor) }}
                      />
                      <span>
                        {focusedFeatures.length === 1
                          ? `${info.label}: ${info.value}`
                          : `${info.label.split(' ')[0]} ${info.value}`}
                      </span>
                    </span>
                  );
                })}
              </div>
            ) : (
              showRefLines && (
                <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                  {lineStyles.pcd.visible && (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="w-2.5 h-0.5 inline-block"
                        style={{ backgroundColor: lineStyles.pcd.color }}
                      />
                      피치원 (d)
                    </span>
                  )}
                  {!isBevel && (
                    <>
                      {lineStyles.bcd.visible && (
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="w-2.5 h-0.5 inline-block"
                            style={{ backgroundColor: lineStyles.bcd.color }}
                          />
                          기초원 (db)
                        </span>
                      )}
                      {lineStyles.tif.visible && (
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="w-2.5 h-0.5 inline-block"
                            style={{ backgroundColor: lineStyles.tif.color }}
                          />
                          TIF
                        </span>
                      )}
                      {lineStyles.sap.visible && (
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="w-2.5 h-0.5 inline-block"
                            style={{ backgroundColor: lineStyles.sap.color }}
                          />
                          SAP (Form dia)
                        </span>
                      )}
                    </>
                  )}
                </div>
              )
            )}
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 overflow-y-auto space-y-2 text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-200 dark:border-slate-800">
              {isBevel ? '베벨기어 주요 제원' : '치형상세 (2D · 2치형) 제원'}
            </div>
            {isBevel ? (
              <>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Shaft Angle (Σ)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDegMin(specs.shaftAngle || 90)} ({(specs.shaftAngle || 90).toFixed(2)}°)
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">피치각 (βx)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDegMin(metrics.pitchConeAngleDeg ?? 45)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">뿌리각 / 끝각 (γx / αx)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDegMin(metrics.rootAngleDeg ?? 40)} / {formatDegMin(metrics.faceAngleDeg ?? 50)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">외부 원추거리 (Px)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {(metrics.outerConeDistance ?? 0).toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">평균치폭 현치두께</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {(metrics.normalChordalThickness ?? metrics.toothThickness).toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">전치높이 (h)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.gearDepth.toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">이끝 / 이뿌리 (ha / hf)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.addendum.toFixed(3)} / {metrics.dedendum.toFixed(3)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500 dark:text-slate-400">외경 (Nx) / 피치경 (Mx)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.tipDiameter.toFixed(3)} / {metrics.pitchDiameter.toFixed(3)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isInternal ? '피치원 이홈폭 (e)' : '기준원 이두께 (s)'}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.toothThickness.toFixed(4)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">전치높이 (h)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.gearDepth.toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">이끝높이 (ha)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.addendum.toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">이뿌리높이 (hf)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.dedendum.toFixed(3)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">TIF / SAP(Form) 직경</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.formDiameter.toFixed(2)} / {metrics.sapDiameter.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">언더컷 한계 (z_min)</span>
                  <span
                    className={`font-mono font-semibold ${
                      metrics.hasUndercutRisk
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {metrics.undercutMinTeeth.toFixed(1)} {metrics.hasUndercutRisk ? '(주의)' : '(양호)'}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">기준핀 오버핀 (M)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.overPinMeasurement.toFixed(4)} mm
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500 dark:text-slate-400">걸치기 이두께 (Wk)</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {metrics.baseTangentLengthWk.toFixed(4)} mm
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        variant === 'board'
          ? 'overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
          : 'border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
      }
    >
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        {onExpand ? (
          <button
            type="button"
            onClick={onExpand}
            title="클릭하여 확대 팝업으로 보기"
            className="text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate cursor-pointer"
          >
            {titleText}
          </button>
        ) : (
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
            {titleText}
          </span>
        )}
        {toolbarControls}
      </div>

      <div className="h-[310px] p-3 flex flex-col justify-between bg-slate-50/40 dark:bg-slate-950">
        <div className="relative h-[190px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg cad-grid-bg flex items-center justify-center overflow-hidden">
          {renderToothSvg()}
          <div className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-[9px] font-mono text-slate-100">
            클릭 확대 · 휠 줌
          </div>
        </div>

        <div className="space-y-1 text-[11px] pt-2">
          {isBevel ? (
            <>
              <div className="flex justify-between py-0.5 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Shaft Angle (Σ)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {formatDegMin(specs.shaftAngle || 90)}
                </span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">피치각 (βx) / 원추거리 (Px)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {formatDegMin(metrics.pitchConeAngleDeg ?? 45)} · {(metrics.outerConeDistance ?? 0).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500 dark:text-slate-400">평균치폭 현치두께</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {(metrics.normalChordalThickness ?? metrics.toothThickness).toFixed(3)} mm
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between py-0.5 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  {isInternal ? '피치원 이홈폭 (e)' : '기준원 이두께 (s)'}
                </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {metrics.toothThickness.toFixed(4)} mm
                </span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">언더컷 한계 (z_min)</span>
                <span
                  className={`font-mono font-semibold ${
                    metrics.hasUndercutRisk
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {metrics.undercutMinTeeth.toFixed(1)} {metrics.hasUndercutRisk ? '(주의)' : '(양호)'}
                </span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500 dark:text-slate-400">기준핀 오버핀 (M)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {metrics.overPinMeasurement.toFixed(3)} mm
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <div
        onClick={onExpand}
        className={`px-3 py-2 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2 ${
          onExpand ? 'cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors' : ''
        }`}
      >
        <span className="text-slate-500 dark:text-slate-400">전치높이 (h)</span>
        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
          {metrics.gearDepth.toFixed(3)} mm
        </span>
      </div>
    </div>
  );
};
