import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  EyeOff,
  GitCompareArrows,
  Layers,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GearDesignSpecs, GearPart, GearType } from '../types/gear';
import { calculateGearMetrics, generateGear2DGeometry } from '../utils/gearMath';
import { getPartGearElements } from '../utils/gearPartHelpers';

interface GearCompareModalProps {
  isOpen: boolean;
  baseGear: GearPart;
  allGears: GearPart[];
  onClose: () => void;
}

interface CompareCandidate {
  key: string;
  label: string;
  subLabel: string;
  gearType: GearType;
  specs: GearDesignSpecs;
}

type OverlayMode = 'coaxial' | 'mesh' | 'singleTooth';
type SingleToothAlignCenter = 'root' | 'tooth';

interface RootAlignedToothProfile {
  path: string;
  rootArcPath: string;
  pitchArcPath: string;
  tipArcPath: string;
  baseArcPath: string;
  rf: number;
  rp: number;
  ra: number;
  rb: number;
  toothHeight: number;      // |ra - rf|
  pitchHeight: number;      // |rp - rf|
  tipThickness: number;     // chordal thickness at tip (mm)
  rootSpanWidth: number;    // root space width (in 'root' mode) or root tooth width (in 'tooth' mode) (mm)
  halfWidthMm: number;      // horizontal half-span of rendered sector
  bottomDepthMm: number;    // depth below y=0 for body rim
  flankPoints: Array<{ x: number; h: number }>; // right-side flank sampled as (x >= 0, h = -y >= 0)
  isBevelEquivalent: boolean;
}

const DEG_RAD = Math.PI / 180;

function involuteFn(rad: number): number {
  return Math.tan(rad) - rad;
}

function buildRootAlignedToothProfile(
  gearType: GearType,
  specs: GearDesignSpecs,
  alignCenter: SingleToothAlignCenter
): RootAlignedToothProfile {
  const metrics = calculateGearMetrics(gearType, specs);
  const isBevel = gearType === '베벨기어';
  const isInternal = gearType === '스플라인(IN)';

  let z = Math.max(4, Math.min(220, Math.round(Number(specs.teeth) || 20)));
  let rp = metrics.pitchDiameter / 2;
  let ra = metrics.tipDiameter / 2;
  let rf = metrics.rootDiameter / 2;
  let rb = metrics.baseDiameter / 2;
  let sOrE = metrics.toothThickness;

  if (isBevel) {
    const delta1Deg = Math.max(4, Math.min(86, metrics.pitchConeAngleDeg || 45));
    const cosD1 = Math.max(0.08, Math.abs(Math.cos(delta1Deg * DEG_RAD)));
    const rpModel = (metrics.bevelModelPitchDia ?? metrics.pitchDiameter) / 2;
    const ha = Math.max(0.05, metrics.addendum);
    const hf = Math.max(0.05, metrics.dedendum);
    const alphaRad = (metrics.transversePressureAngle || 20) * DEG_RAD;
    rp = rpModel / cosD1;
    z = Math.max(8, Math.min(220, Math.round(z / cosD1)));
    ra = rp + ha;
    rf = Math.max(0.5, rp - hf);
    rb = rp * Math.cos(alphaRad);
    const pModel = (2 * Math.PI * rpModel) / Math.max(4, Number(specs.teeth) || 20);
    const sRatio = metrics.toothThickness / Math.max(0.1, metrics.circularPitch);
    sOrE = Math.max(0.22, Math.min(0.72, sRatio)) * pModel;
  }

  const pitchStep = (2 * Math.PI) / z;
  const alphaP = Math.acos(Math.min(0.9999, Math.max(0.05, rb / Math.max(0.1, rp))));
  const steps = 28;

  // Map polar (r, ang) with ang=0 straight UP into Root-Center & 치저경 aligned SVG (x, y)
  // so that (r = rf, ang = 0) lands identically at (0, 0) and tooth tip rises toward -Y.
  const toAligned = (r: number, ang: number): [number, number] =>
    isInternal
      ? [r * Math.sin(ang), r * Math.cos(ang) - rf]
      : [r * Math.sin(ang), rf - r * Math.cos(ang)];

  const arcAligned = (
    radius: number,
    aStart: number,
    aEnd: number,
    segs: number
  ): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let k = 0; k <= segs; k++) {
      const a = aStart + ((aEnd - aStart) * k) / segs;
      out.push(toAligned(radius, a));
    }
    return out;
  };

  const ptsToOpenPath = (pts: Array<[number, number]>): string => {
    if (pts.length === 0) return '';
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(4)} ${p[1].toFixed(4)}`)
      .join(' ');
  };

  const toothHeight = Math.abs(ra - rf);
  const pitchHeight = Math.abs(rp - rf);
  const bodyDepth = Math.max(toothHeight * 0.55, (Number(specs.module) || 2) * 1.15);

  if (isInternal) {
    // Internal spline: teeth extend from rf (root/major) inward to ra (tip/minor)
    const halfSpacePitch = sOrE / (2 * rp);
    const baseAngleSpace = halfSpacePitch + involuteFn(alphaP);
    const rStart = Math.max(ra, rb);
    const rEnd = rf;

    // For a single internal tooth centered at toothCenter, half-tooth angle at radius r:
    const halfToothAngleAtR = (r: number): number => {
      const clampedR = Math.max(rb, r);
      const phi = Math.acos(Math.min(1, rb / clampedR));
      return Math.max(0.0005, pitchStep / 2 - baseAngleSpace + involuteFn(phi));
    };

    const buildSingleInternalTooth = (toothCenter: number): Array<[number, number]> => {
      const pts: Array<[number, number]> = [];
      // Left root -> tip
      for (let k = steps; k >= 0; k--) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        pts.push(toAligned(r, toothCenter - halfToothAngleAtR(r)));
      }
      if (ra < rb) {
        const thTip = halfToothAngleAtR(ra);
        pts.push(toAligned(ra, toothCenter - thTip));
        pts.push(toAligned(ra, toothCenter));
        pts.push(toAligned(ra, toothCenter + thTip));
      } else {
        pts.push(toAligned(ra, toothCenter));
      }
      // Right tip -> root
      for (let k = 0; k <= steps; k++) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        pts.push(toAligned(r, toothCenter + halfToothAngleAtR(r)));
      }
      return pts;
    };

    const rootHalfAngleTooth = halfToothAngleAtR(rf);
    const tipHalfAngleTooth = halfToothAngleAtR(ra);
    const tipThickness = 2 * ra * Math.sin(tipHalfAngleTooth);
    const rootSpaceHalfAng = Math.max(0, pitchStep / 2 - rootHalfAngleTooth);
    const rootSpanWidth =
      alignCenter === 'root'
        ? 2 * rf * Math.sin(rootSpaceHalfAng)
        : 2 * rf * Math.sin(rootHalfAngleTooth);

    const halfSector = Math.min(
      Math.PI * 0.42,
      alignCenter === 'root' ? pitchStep * 1.05 : pitchStep * 0.72
    );
    const rRim = rf + bodyDepth;

    let polyPts: Array<[number, number]>;
    const flankPoints: Array<{ x: number; h: number }> = [];

    if (alignCenter === 'root') {
      const t1Center = -pitchStep / 2;
      const t2Center = pitchStep / 2;
      const t1 = buildSingleInternalTooth(t1Center);
      const t2 = buildSingleInternalTooth(t2Center);
      const t1Start = t1Center - rootHalfAngleTooth;
      const t1End = t1Center + rootHalfAngleTooth;
      const t2Start = t2Center - rootHalfAngleTooth;
      const t2End = t2Center + rootHalfAngleTooth;
      polyPts = [
        ...arcAligned(rf, -halfSector, Math.max(-halfSector, t1Start), 8),
        ...t1,
        ...(t2Start > t1End ? arcAligned(rf, t1End, t2Start, 18) : []),
        ...t2,
        ...arcAligned(rf, Math.min(halfSector, t2End), halfSector, 8),
        ...arcAligned(rRim, halfSector, -halfSector, 24),
      ];
      // Right flank of central root space = left flank of Tooth #2 (from root rf down to tip ra)
      for (let k = steps; k >= 0; k--) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        const p = toAligned(r, t2Center - halfToothAngleAtR(r));
        flankPoints.push({ x: p[0], h: -p[1] });
      }
      if (ra < rb) {
        const p = toAligned(ra, t2Center - halfToothAngleAtR(ra));
        flankPoints.push({ x: p[0], h: -p[1] });
      }
    } else {
      const t0 = buildSingleInternalTooth(0);
      const t0Start = -rootHalfAngleTooth;
      const t0End = rootHalfAngleTooth;
      polyPts = [
        ...arcAligned(rf, -halfSector, Math.max(-halfSector, t0Start), 12),
        ...t0,
        ...arcAligned(rf, Math.min(halfSector, t0End), halfSector, 12),
        ...arcAligned(rRim, halfSector, -halfSector, 24),
      ];
      // Right flank of centered single tooth (from root rf up to tip ra)
      for (let k = steps; k >= 0; k--) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        const p = toAligned(r, halfToothAngleAtR(r));
        flankPoints.push({ x: p[0], h: -p[1] });
      }
      if (ra < rb) {
        const p = toAligned(ra, halfToothAngleAtR(ra));
        flankPoints.push({ x: p[0], h: -p[1] });
      }
    }

    const halfWidthMm = Math.max(1.5, rf * Math.sin(halfSector) * 1.05);
    return {
      path: `${ptsToOpenPath(polyPts)} Z`,
      rootArcPath: ptsToOpenPath(arcAligned(rf, -halfSector, halfSector, 32)),
      pitchArcPath: ptsToOpenPath(arcAligned(rp, -halfSector, halfSector, 32)),
      tipArcPath: ptsToOpenPath(arcAligned(ra, -halfSector, halfSector, 32)),
      baseArcPath: ptsToOpenPath(arcAligned(rb, -halfSector, halfSector, 32)),
      rf,
      rp,
      ra,
      rb,
      toothHeight,
      pitchHeight,
      tipThickness,
      rootSpanWidth,
      halfWidthMm,
      bottomDepthMm: bodyDepth,
      flankPoints,
      isBevelEquivalent: false,
    };
  }

  // External Involute / Spline(EX) / Bevel equivalent cylindrical tooth
  const halfToothPitch = sOrE / (2 * rp);
  const baseHalfAngle = halfToothPitch + involuteFn(alphaP);
  const safeFilletR = Math.max(
    0.02,
    Math.min(
      specs.splineRootType === 'Flat Root'
        ? Math.min(metrics.filletRootRadius, 0.08 * Math.max(0.2, specs.module || 2))
        : metrics.filletRootRadius || toothHeight * 0.16,
      toothHeight * 0.45
    )
  );
  const rTifTarget = metrics.formDiameter > 0 ? metrics.formDiameter / 2 : rb;
  const minFilletDrop = Math.min(toothHeight * 0.28, Math.max(safeFilletR * 0.55, 0.03));
  const rStart = Math.min(
    ra - toothHeight * 0.12,
    Math.max(rf + (rf < ra - 0.05 ? minFilletDrop * 0.35 : 0), Math.max(rb, rTifTarget > rf ? rTifTarget : rf + minFilletDrop))
  );
  const rEnd = ra;

  const halfToothAngleAtR = (r: number): number => {
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    return Math.max(0.0002, baseHalfAngle - involuteFn(phi));
  };

  // Precompute smooth C1-tangent root Fillet R curve in polar (r, theta) around toothCenter = 0 on +theta flank
  const rightFilletPolar: Array<[number, number]> = [];
  let rootHalfAngleTooth = halfToothAngleAtR(rStart);
  if (rStart > rf + 1e-3) {
    const theta0 = halfToothAngleAtR(rStart);
    const p0x = rStart * Math.cos(theta0);
    const p0y = rStart * Math.sin(theta0);
    const rUp = Math.min(rEnd, rStart + Math.max(0.015, (rEnd - rStart) * 0.025));
    const thetaUp = halfToothAngleAtR(rUp);
    const pUpx = rUp * Math.cos(thetaUp);
    const pUpy = rUp * Math.sin(thetaUp);
    let tx = p0x - pUpx;
    let ty = p0y - pUpy;
    const tLen = Math.hypot(tx, ty);
    if (tLen > 1e-6) {
      tx /= tLen;
      ty /= tLen;
    } else {
      tx = -Math.cos(theta0);
      ty = -Math.sin(theta0);
    }

    const dr = rStart - rf;
    const radDot = -(tx * Math.cos(theta0) + ty * Math.sin(theta0));
    const sToRoot = dr / Math.max(0.28, radDot);
    const cornerAngRaw = Math.atan2(p0y + sToRoot * ty, p0x + sToRoot * tx);
    const maxSpaceAng = pitchStep / 2 - 0.0015;
    const cornerAng = Math.max(theta0, Math.min(maxSpaceAng - 0.002, cornerAngRaw));
    const tangReach = Math.min(safeFilletR * 1.05, Math.max(dr * 0.6, safeFilletR * 0.82));
    rootHalfAngleTooth = Math.min(maxSpaceAng, Math.max(cornerAng + 0.003, cornerAng + tangReach / Math.max(1, rf)));

    const p2x = rf * Math.cos(rootHalfAngleTooth);
    const p2y = rf * Math.sin(rootHalfAngleTooth);
    const denom = tx * p2x + ty * p2y;
    const numer = rf * rf - (p0x * p2x + p0y * p2y);
    let p1x = rf * Math.cos(cornerAng);
    let p1y = rf * Math.sin(cornerAng);
    if (Math.abs(denom) > 1e-6) {
      const sInt = numer / denom;
      if (sInt > 0 && sInt < dr * 2.6) {
        p1x = p0x + sInt * tx;
        p1y = p0y + sInt * ty;
      }
    }

    const fSteps = 10;
    for (let k = 1; k <= fSteps; k++) {
      const t = k / fSteps;
      const mt = 1 - t;
      const fx = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x;
      const fy = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y;
      rightFilletPolar.push([Math.hypot(fx, fy), Math.atan2(fy, fx)]);
    }
  }

  const tipHalfAngleTooth = halfToothAngleAtR(ra);
  const tipThickness = 2 * ra * Math.sin(tipHalfAngleTooth);
  const rootSpaceHalfAng = Math.max(0, pitchStep / 2 - rootHalfAngleTooth);
  const rootSpanWidth =
    alignCenter === 'root'
      ? 2 * rf * Math.sin(rootSpaceHalfAng)
      : 2 * rf * Math.sin(rootHalfAngleTooth);

  const buildSingleExternalTooth = (toothCenter: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    // Left root Fillet R (rf -> smooth tangent up to TIF/rStart)
    for (let k = rightFilletPolar.length - 1; k >= 0; k--) {
      const [fr, fa] = rightFilletPolar[k];
      pts.push(toAligned(fr, toothCenter - fa));
    }
    // Left involute flank from rStart to ra
    for (let k = 0; k <= steps; k++) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      pts.push(toAligned(r, toothCenter - halfToothAngleAtR(r)));
    }
    // Tip arc
    pts.push(toAligned(ra, toothCenter));
    pts.push(toAligned(ra, toothCenter + tipHalfAngleTooth));
    // Right involute flank from ra down to rStart
    for (let k = steps; k >= 0; k--) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      pts.push(toAligned(r, toothCenter + halfToothAngleAtR(r)));
    }
    // Right root Fillet R (TIF/rStart -> smooth tangent down to rf)
    for (let k = 0; k < rightFilletPolar.length; k++) {
      const [fr, fa] = rightFilletPolar[k];
      pts.push(toAligned(fr, toothCenter + fa));
    }
    return pts;
  };

  const halfSector = Math.min(
    Math.PI * 0.42,
    alignCenter === 'root' ? pitchStep * 1.05 : pitchStep * 0.72
  );
  const rInnerRim = Math.max(rf * 0.45, rf - bodyDepth);

  let polyPts: Array<[number, number]>;
  const flankPoints: Array<{ x: number; h: number }> = [];

  if (alignCenter === 'root') {
    const t1Center = -pitchStep / 2;
    const t2Center = pitchStep / 2;
    const t1 = buildSingleExternalTooth(t1Center);
    const t2 = buildSingleExternalTooth(t2Center);
    const t1Start = t1Center - rootHalfAngleTooth;
    const t1End = t1Center + rootHalfAngleTooth;
    const t2Start = t2Center - rootHalfAngleTooth;
    const t2End = t2Center + rootHalfAngleTooth;
    polyPts = [
      ...arcAligned(rf, -halfSector, Math.max(-halfSector, t1Start), 8),
      ...t1,
      ...(t2Start > t1End ? arcAligned(rf, t1End, t2Start, 18) : []),
      ...t2,
      ...arcAligned(rf, Math.min(halfSector, t2End), halfSector, 8),
      ...arcAligned(rInnerRim, halfSector, -halfSector, 24),
    ];
    // Right flank of central root space = left flank of Tooth #2 (from root rf up to tip ra)
    const pRoot = toAligned(rf, t2Center - rootHalfAngleTooth);
    flankPoints.push({ x: pRoot[0], h: -pRoot[1] });
    for (let k = 0; k <= steps; k++) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      const p = toAligned(r, t2Center - halfToothAngleAtR(r));
      flankPoints.push({ x: p[0], h: -p[1] });
    }
  } else {
    const t0 = buildSingleExternalTooth(0);
    const t0Start = -rootHalfAngleTooth;
    const t0End = rootHalfAngleTooth;
    polyPts = [
      ...arcAligned(rf, -halfSector, Math.max(-halfSector, t0Start), 12),
      ...t0,
      ...arcAligned(rf, Math.min(halfSector, t0End), halfSector, 12),
      ...arcAligned(rInnerRim, halfSector, -halfSector, 24),
    ];
    // Right flank of centered single tooth (from root rf up to tip ra)
    const pRoot = toAligned(rf, rootHalfAngleTooth);
    flankPoints.push({ x: pRoot[0], h: -pRoot[1] });
    for (let k = 0; k <= steps; k++) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      const p = toAligned(r, halfToothAngleAtR(r));
      flankPoints.push({ x: p[0], h: -p[1] });
    }
  }

  const halfWidthMm = Math.max(1.5, ra * Math.sin(halfSector) * 1.05);
  return {
    path: `${ptsToOpenPath(polyPts)} Z`,
    rootArcPath: ptsToOpenPath(arcAligned(rf, -halfSector, halfSector, 32)),
    pitchArcPath: ptsToOpenPath(arcAligned(rp, -halfSector, halfSector, 32)),
    tipArcPath: ptsToOpenPath(arcAligned(ra, -halfSector, halfSector, 32)),
    baseArcPath: ptsToOpenPath(arcAligned(rb, -halfSector, halfSector, 32)),
    rf,
    rp,
    ra,
    rb,
    toothHeight,
    pitchHeight,
    tipThickness,
    rootSpanWidth,
    halfWidthMm,
    bottomDepthMm: rf - rInnerRim,
    flankPoints,
    isBevelEquivalent: isBevel,
  };
}

function interpFlankXAtHeight(pts: Array<{ x: number; h: number }>, targetH: number): number | null {
  if (pts.length < 2) return null;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const minH = Math.min(p0.h, p1.h);
    const maxH = Math.max(p0.h, p1.h);
    if (targetH >= minH - 1e-6 && targetH <= maxH + 1e-6) {
      const denom = p1.h - p0.h;
      if (Math.abs(denom) < 1e-9) return (p0.x + p1.x) * 0.5;
      const t = Math.max(0, Math.min(1, (targetH - p0.h) / denom));
      return p0.x + (p1.x - p0.x) * t;
    }
  }
  return null;
}

const AUTO_MATE_KEY = '__auto_mate__';

function buildAutoMatingCounterpart(baseGear: GearPart): CompareCandidate {
  const s = baseGear.specs;
  const mateZ = Math.max(6, Math.round(Number(s.mateTeeth) || s.teeth || 20));
  let mateType: GearType = baseGear.gearType;
  if (baseGear.gearType === '스플라인(EX)') {
    mateType = '스플라인(IN)';
  } else if (baseGear.gearType === '스플라인(IN)') {
    mateType = '스플라인(EX)';
  }

  const mateSpecs: GearDesignSpecs = {
    ...s,
    teeth: mateZ,
    mateTeeth: s.teeth,
    profileShift: baseGear.gearType === '인볼루트' ? -Number(s.profileShift || 0) : 0,
    boreDiameter:
      mateType === '스플라인(IN)'
        ? Math.max(s.boreDiameter, mateZ * s.module * 1.35)
        : Math.max(6, Number((mateZ * s.module * 0.35).toFixed(1))),
    fineTune: undefined,
    fineTuneTolerances: undefined,
  };

  return {
    key: AUTO_MATE_KEY,
    label: `[자동 상대 기어] ${mateType} (z=${mateZ})`,
    subLabel: `모듈 ${s.module} · 압력각 ${s.pressureAngle}° · 자동 생성`,
    gearType: mateType,
    specs: mateSpecs,
  };
}

export const GearCompareModal: React.FC<GearCompareModalProps> = ({
  isOpen,
  baseGear,
  allGears,
  onClose,
}) => {
  const candidates = useMemo<CompareCandidate[]>(() => {
    const list: CompareCandidate[] = [buildAutoMatingCounterpart(baseGear)];
    allGears.forEach((part, partIdx) => {
      const elements = getPartGearElements(part);
      elements.forEach((el, idx) => {
        const partPrefix = part.partNumber ? `[${part.partNumber}] ` : '';
        const elSuffix = elements.length > 1 ? ` · #${idx + 1} ${el.label}` : '';
        list.push({
          key: `${part.id}::${el.id}`,
          label: `${partIdx + 1}. ${partPrefix}${part.gearName}${elSuffix}`,
          subLabel: `${el.gearType} · m=${el.specs.module} · z=${el.specs.teeth} · α=${el.specs.pressureAngle}°`,
          gearType: el.gearType,
          specs: el.specs,
        });
      });
    });
    return list;
  }, [allGears, baseGear]);

  const defaultCandidateKey = useMemo(() => {
    // Prefer another registered gear with same module (e.g. actual mating gear in workspace)
    const otherSameMod = candidates.find(
      (c) =>
        c.key !== AUTO_MATE_KEY &&
        !c.key.startsWith(`${baseGear.id}::`) &&
        Math.abs(c.specs.module - baseGear.specs.module) < 1e-4
    );
    if (otherSameMod) return otherSameMod.key;
    const anyOther = candidates.find(
      (c) => c.key !== AUTO_MATE_KEY && !c.key.startsWith(`${baseGear.id}::`)
    );
    return anyOther ? anyOther.key : AUTO_MATE_KEY;
  }, [candidates, baseGear.id, baseGear.specs.module]);

  const [selectedKey, setSelectedKey] = useState<string>(defaultCandidateKey);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('coaxial');
  const [singleToothAlign, setSingleToothAlign] = useState<SingleToothAlignCenter>('root');
  const [showA, setShowA] = useState(true);
  const [showB, setShowB] = useState(true);
  const [showRefCircles, setShowRefCircles] = useState(true);
  const [bevelUseEqTooth, setBevelUseEqTooth] = useState(false);

  // Interactive transform controls
  const [phaseDegB, setPhaseDegB] = useState<number>(0);
  const [meshDeltaA, setMeshDeltaA] = useState<number>(0);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [meshPlay, setMeshPlay] = useState<boolean>(false);
  const [meshAnimDeg, setMeshAnimDeg] = useState<number>(0);
  const [fillOpacity, setFillOpacity] = useState<number>(0.24);

  // Optional live spec overrides for Gear B (when user wants quick "what-if" comparison)
  const [customEditOpen, setCustomEditOpen] = useState<boolean>(false);
  const [customBOverride, setCustomBOverride] = useState<Partial<GearDesignSpecs> & { gearType?: GearType }>({});

  // Viewport pan & zoom
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reset when modal opens or base gear changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedKey(defaultCandidateKey);
    setCustomBOverride({});
    setPhaseDegB(0);
    setMeshDeltaA(0);
    setOffsetX(0);
    setOffsetY(0);
    setMeshPlay(false);
    setMeshAnimDeg(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [isOpen, baseGear.id, defaultCandidateKey]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeCandidate = useMemo(
    () => candidates.find((c) => c.key === selectedKey) || candidates[0],
    [candidates, selectedKey]
  );

  const gearBType: GearType = customBOverride.gearType ?? activeCandidate.gearType;
  const gearBSpecs: GearDesignSpecs = useMemo(
    () => ({
      ...activeCandidate.specs,
      ...customBOverride,
    }),
    [activeCandidate.specs, customBOverride]
  );

  const metricsA = useMemo(
    () => calculateGearMetrics(baseGear.gearType, baseGear.specs),
    [baseGear.gearType, baseGear.specs]
  );
  const metricsB = useMemo(
    () => calculateGearMetrics(gearBType, gearBSpecs),
    [gearBType, gearBSpecs]
  );

  const geomA = useMemo(
    () => generateGear2DGeometry(baseGear.gearType, baseGear.specs),
    [baseGear.gearType, baseGear.specs]
  );
  const geomB = useMemo(
    () => generateGear2DGeometry(gearBType, gearBSpecs),
    [gearBType, gearBSpecs]
  );

  const singleProfileA = useMemo(
    () =>
      overlayMode === 'singleTooth'
        ? buildRootAlignedToothProfile(baseGear.gearType, baseGear.specs, singleToothAlign)
        : null,
    [overlayMode, baseGear.gearType, baseGear.specs, singleToothAlign]
  );
  const singleProfileB = useMemo(
    () =>
      overlayMode === 'singleTooth'
        ? buildRootAlignedToothProfile(gearBType, gearBSpecs, singleToothAlign)
        : null,
    [overlayMode, gearBType, gearBSpecs, singleToothAlign]
  );

  // Quantitative flank difference along aligned single-tooth profiles
  const singleToothDiff = useMemo(() => {
    if (!singleProfileA || !singleProfileB) return null;
    const hMin = Math.max(
      0.08,
      Math.min(singleProfileA.toothHeight, singleProfileB.toothHeight) * 0.08
    );
    const hMax = Math.min(singleProfileA.toothHeight, singleProfileB.toothHeight) * 0.96;
    let maxAbsDx = 0;
    let maxSignedDx = 0;
    let maxAtH = hMin;
    let maxXA = 0;
    let maxXB = 0;
    const sampleCount = 28;
    if (hMax > hMin) {
      for (let i = 0; i <= sampleCount; i++) {
        const h = hMin + ((hMax - hMin) * i) / sampleCount;
        const xA = interpFlankXAtHeight(singleProfileA.flankPoints, h);
        const xB = interpFlankXAtHeight(singleProfileB.flankPoints, h);
        if (xA !== null && xB !== null) {
          const dx = xB - xA;
          if (Math.abs(dx) >= maxAbsDx) {
            maxAbsDx = Math.abs(dx);
            maxSignedDx = dx;
            maxAtH = h;
            maxXA = xA;
            maxXB = xB;
          }
        }
      }
    }
    const pitchH = Math.min(singleProfileA.pitchHeight, singleProfileB.pitchHeight);
    const pitchXA = interpFlankXAtHeight(singleProfileA.flankPoints, pitchH);
    const pitchXB = interpFlankXAtHeight(singleProfileB.flankPoints, pitchH);
    const pitchFlankDx = pitchXA !== null && pitchXB !== null ? pitchXB - pitchXA : 0;

    return {
      rootDiaDiff: (singleProfileB.rf - singleProfileA.rf) * 2,
      rootRadiusShift: singleProfileB.rf - singleProfileA.rf,
      heightDiff: singleProfileB.toothHeight - singleProfileA.toothHeight,
      pitchHeightDiff: singleProfileB.pitchHeight - singleProfileA.pitchHeight,
      tipThicknessDiff: singleProfileB.tipThickness - singleProfileA.tipThickness,
      rootSpanDiff: singleProfileB.rootSpanWidth - singleProfileA.rootSpanWidth,
      pitchFlankDx,
      maxAbsDx,
      maxSignedDx,
      maxAtH,
      maxXA,
      maxXB,
    };
  }, [singleProfileA, singleProfileB]);

  const isBevelPair =
    overlayMode !== 'singleTooth' &&
    (baseGear.gearType === '베벨기어' || gearBType === '베벨기어') &&
    !bevelUseEqTooth;

  const isInternalA = baseGear.gearType === '스플라인(IN)';
  const isInternalB = gearBType === '스플라인(IN)';
  const isOneInternal = isInternalA !== isInternalB;

  // Theoretical center distance for meshing mode
  const nominalCenterDist = useMemo(() => {
    const rpA = geomA.pitchRadius;
    const rpB = geomB.pitchRadius;
    if (isOneInternal) {
      return isInternalA ? Math.max(0, rpA - rpB) : -Math.max(0, rpB - rpA);
    }
    return rpA + rpB;
  }, [geomA.pitchRadius, geomB.pitchRadius, isOneInternal, isInternalA]);

  const effectiveCenterDist = nominalCenterDist + meshDeltaA;

  // Meshing animation loop
  useEffect(() => {
    if (!isOpen || !meshPlay || overlayMode !== 'mesh') return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setMeshAnimDeg((prev) => (prev + dt * 18) % 360);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, meshPlay, overlayMode]);

  // Base phase alignment angle for Gear B in meshing mode so teeth interleave cleanly
  const zA = Math.max(4, Math.round(Number(baseGear.specs.teeth) || 20));
  const zB = Math.max(4, Math.round(Number(gearBSpecs.teeth) || 20));

  const meshBaseAngleB = useMemo(() => {
    if (overlayMode !== 'mesh' || isOneInternal) return 0;
    return zB % 2 === 0 ? 180 / zB : 0;
  }, [overlayMode, isOneInternal, zB]);

  const rotA = overlayMode === 'mesh' ? meshAnimDeg : 0;
  const rotB =
    overlayMode === 'mesh'
      ? meshBaseAngleB +
        phaseDegB +
        (isOneInternal ? meshAnimDeg * (zA / zB) : -meshAnimDeg * (zA / zB))
      : phaseDegB;

  const posBX = overlayMode === 'mesh' ? effectiveCenterDist + offsetX : offsetX;
  const posBY = offsetY;

  // Compute SVG framing radius & center
  const frameBounds = useMemo(() => {
    if (overlayMode === 'singleTooth' && singleProfileA && singleProfileB) {
      const maxH = Math.max(singleProfileA.toothHeight, singleProfileB.toothHeight, 2);
      const maxBot = Math.max(singleProfileA.bottomDepthMm, singleProfileB.bottomDepthMm, 1);
      const maxHalfW = Math.max(singleProfileA.halfWidthMm, singleProfileB.halfWidthMm, maxH * 1.1);
      const cy = (-maxH + maxBot * 0.6) * 0.5;
      const spanY = (maxH + maxBot) * 0.65;
      const vr = Math.max(2.5, maxHalfW * 1.12, spanY * 1.15);
      return { cx: 0, cy, vr };
    }
    if (isBevelPair) {
      const rA = geomA.viewRadius;
      const rB = geomB.viewRadius;
      const cxA = geomA.bevelSection?.centerX ?? 0;
      const cyA = geomA.bevelSection?.centerY ?? 0;
      return { cx: cxA, cy: cyA, vr: Math.max(15, rA, rB) * 1.15 };
    }
    if (overlayMode === 'mesh') {
      const minX = Math.min(-geomA.viewRadius, posBX - geomB.viewRadius);
      const maxX = Math.max(geomA.viewRadius, posBX + geomB.viewRadius);
      const maxY = Math.max(geomA.viewRadius, geomB.viewRadius);
      const cx = (minX + maxX) * 0.5;
      const vr = Math.max(12, Math.max((maxX - minX) * 0.54, maxY * 1.12));
      return { cx, cy: 0, vr };
    }
    return { cx: 0, cy: 0, vr: Math.max(12, geomA.viewRadius, geomB.viewRadius) * 1.1 };
  }, [overlayMode, singleProfileA, singleProfileB, isBevelPair, geomA, geomB, posBX]);

  const halfW = frameBounds.vr / zoom;
  const halfH = frameBounds.vr / zoom;
  const viewBox = `${frameBounds.cx + pan.x - halfW} ${frameBounds.cy + pan.y - halfH} ${halfW * 2} ${halfH * 2}`;
  const strokeScale = frameBounds.vr / 220;

  // Smooth non-passive wheel zoom
  useEffect(() => {
    const svg = svgRef.current;
    if (!isOpen || !svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setZoom((prev) => Math.max(0.35, Math.min(35, prev * factor)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [isOpen]);

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomToTooth = () => {
    if (overlayMode === 'singleTooth') {
      // Zoom right into the Root Center (0, 0) & flank transition zone
      setZoom(2.1);
      setPan({ x: 0, y: -frameBounds.cy * 0.45 });
      return;
    }
    if (isBevelPair) {
      setZoom(2.2);
      setPan({ x: 0, y: 0 });
      return;
    }
    if (overlayMode === 'mesh') {
      // Zoom right into the mesh contact point (+rpA, 0)
      const meshX = isInternalA ? geomA.pitchRadius : geomA.pitchRadius;
      const targetHalf = Math.max(baseGear.specs.module, gearBSpecs.module) * 4.5;
      setZoom(Math.min(28, Math.max(1.5, frameBounds.vr / targetHalf)));
      setPan({ x: meshX - frameBounds.cx, y: 0 });
    } else {
      // Zoom right into tooth #0 at (+rpA, 0)
      const targetHalf = Math.max(baseGear.specs.module, gearBSpecs.module) * 4.0;
      setZoom(Math.min(28, Math.max(1.5, frameBounds.vr / targetHalf)));
      setPan({ x: (geomA.pitchRadius + geomB.pitchRadius) * 0.5 - frameBounds.cx, y: 0 });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (svg) {
      const rect = svg.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = frameBounds.cx + pan.x - halfW + nx * halfW * 2;
      const wy = -(frameBounds.cy + pan.y - halfH + ny * halfH * 2);
      setCursorMm({ x: wx, y: wy });
    }
    if (dragging && svg) {
      const rect = svg.getBoundingClientRect();
      const dx = ((e.clientX - dragStart.x) / rect.width) * (halfW * 2);
      const dy = ((e.clientY - dragStart.y) / rect.height) * (halfH * 2);
      setPan((p) => ({ x: p.x - dx, y: p.y - dy }));
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  };

  // Compatibility checks
  const sameModule = Math.abs(baseGear.specs.module - gearBSpecs.module) < 1e-4;
  const samePressure = Math.abs(baseGear.specs.pressureAngle - gearBSpecs.pressureAngle) < 1e-3;
  const sameHelix =
    baseGear.gearType !== '인볼루트' || gearBType !== '인볼루트'
      ? true
      : Math.abs((baseGear.specs.helixAngle || 0) - (gearBSpecs.helixAngle || 0)) < 1e-3;
  const isMeshCompatible = sameModule && samePressure && sameHelix;

  const specDiffRows = useMemo(
    () => [
      { label: '모듈 (m)', a: baseGear.specs.module, b: gearBSpecs.module, dec: 4 },
      { label: '잇수 (z)', a: baseGear.specs.teeth, b: gearBSpecs.teeth, dec: 0 },
      { label: '압력각 (α°)', a: baseGear.specs.pressureAngle, b: gearBSpecs.pressureAngle, dec: 2 },
      { label: '비틀림각 (β°)', a: baseGear.specs.helixAngle || 0, b: gearBSpecs.helixAngle || 0, dec: 2 },
      { label: '전위계수 (x)', a: baseGear.specs.profileShift, b: gearBSpecs.profileShift, dec: 3 },
      { label: 'P.C.D (d)', a: metricsA.pitchDiameter, b: metricsB.pitchDiameter, dec: 3 },
      { label: 'B.C.D (db)', a: metricsA.baseDiameter, b: metricsB.baseDiameter, dec: 3 },
      { label: '이끝경 (da)', a: metricsA.tipDiameter, b: metricsB.tipDiameter, dec: 3 },
      { label: '치저경 (df)', a: metricsA.rootDiameter, b: metricsB.rootDiameter, dec: 3 },
      { label: '전치높이 (h)', a: metricsA.gearDepth, b: metricsB.gearDepth, dec: 3 },
      { label: '이두께 (s/e)', a: metricsA.toothThickness, b: metricsB.toothThickness, dec: 3 },
      { label: '오버핀 (M)', a: metricsA.overPinMeasurement, b: metricsB.overPinMeasurement, dec: 3 },
      { label: '걸치기 (Wk)', a: metricsA.baseTangentLengthWk, b: metricsB.baseTangentLengthWk, dec: 3 },
      { label: '치폭 (b)', a: baseGear.specs.faceWidth, b: gearBSpecs.faceWidth, dec: 2 },
      { label: '축내경', a: baseGear.specs.boreDiameter, b: gearBSpecs.boreDiameter, dec: 2 },
    ],
    [baseGear.specs, gearBSpecs, metricsA, metricsB]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-[1440px] h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
              <GitCompareArrows className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                기어 겹침 비교 (Gear Overlay Comparison)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                현재 기어(A)와 상대 기어(B)를 동심·맞물림 또는 단일 치형(Root 센터·치저경 일치)으로 겹쳐 정밀 비교합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Overlay Mode Segmented Switch */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setOverlayMode('coaxial');
                  setMeshPlay(false);
                  setMeshAnimDeg(0);
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  overlayMode === 'coaxial'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                동심 겹치기
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverlayMode('mesh');
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  overlayMode === 'mesh'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                맞물림 겹치기
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverlayMode('singleTooth');
                  setMeshPlay(false);
                  setMeshAnimDeg(0);
                  setOffsetX(0);
                  setOffsetY(0);
                  setPhaseDegB(0);
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  overlayMode === 'singleTooth'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                단일 치형 (Root 일치)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body: Left Controls & Spec Diff + Right 2D Overlay Viewport */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Panel */}
          <div className="lg:col-span-4 xl:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 overflow-y-auto p-3.5 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
            {/* Gear A (Base) & Gear B (Counterpart) Cards */}
            <div className="space-y-2">
              {/* Gear A */}
              <div className="rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/50 dark:bg-blue-950/25 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                    <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 shrink-0">
                      기준 기어 (A)
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {baseGear.gearName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowA((v) => !v)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                      showA
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {showA ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{showA ? '표시' : '숨김'}</span>
                  </button>
                </div>
                <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  {baseGear.gearType} · m={baseGear.specs.module} · z={baseGear.specs.teeth} · α={baseGear.specs.pressureAngle}° · x={baseGear.specs.profileShift}
                </div>
              </div>

              {/* Gear B Selector */}
              <div className="rounded-xl border border-orange-200 dark:border-orange-800/80 bg-orange-50/50 dark:bg-orange-950/20 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shrink-0" />
                    <span className="text-[11px] font-bold text-orange-700 dark:text-orange-300">
                      상대 비교 기어 (B)
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCustomEditOpen((v) => !v)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                        customEditOpen
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                      }`}
                      title="비교용으로 상대 기어 제원을 임시 조정합니다 (원본 데이터는 변경되지 않음)"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>임시 수정</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowB((v) => !v)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                        showB
                          ? 'bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {showB ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{showB ? '표시' : '숨김'}</span>
                    </button>
                  </div>
                </div>

                <select
                  value={selectedKey}
                  onChange={(e) => {
                    setSelectedKey(e.target.value);
                    setCustomBOverride({});
                    setPhaseDegB(0);
                    setMeshDeltaA(0);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
                >
                  {candidates.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label} ({c.subLabel})
                    </option>
                  ))}
                </select>

                {/* Inline What-If Spec Override for Gear B */}
                {customEditOpen && (
                  <div className="pt-1.5 border-t border-orange-200/70 dark:border-orange-800/60 space-y-1.5">
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">종류</span>
                        <select
                          value={gearBType}
                          onChange={(e) =>
                            setCustomBOverride((prev) => ({
                              ...prev,
                              gearType: e.target.value as GearType,
                            }))
                          }
                          className="w-full px-1.5 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        >
                          <option value="인볼루트">인볼루트</option>
                          <option value="스플라인(EX)">스플라인(EX)</option>
                          <option value="스플라인(IN)">스플라인(IN)</option>
                          <option value="베벨기어">베벨기어</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">모듈 m</span>
                        <input
                          type="number"
                          step="0.0001"
                          min="0.2"
                          value={gearBSpecs.module}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (v > 0) setCustomBOverride((prev) => ({ ...prev, module: v }));
                          }}
                          className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">잇수 z</span>
                        <input
                          type="number"
                          step="1"
                          min="6"
                          max="180"
                          value={gearBSpecs.teeth}
                          onChange={(e) => {
                            const v = Math.round(Number(e.target.value));
                            if (v >= 6) setCustomBOverride((prev) => ({ ...prev, teeth: v }));
                          }}
                          className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">압력각 α°</span>
                        <input
                          type="number"
                          step="0.5"
                          min="12"
                          max="45"
                          value={gearBSpecs.pressureAngle}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (v >= 12) setCustomBOverride((prev) => ({ ...prev, pressureAngle: v }));
                          }}
                          className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">전위 x</span>
                        <input
                          type="number"
                          step="0.05"
                          value={gearBSpecs.profileShift}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) setCustomBOverride((prev) => ({ ...prev, profileShift: v }));
                          }}
                          className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500">백래시 jt</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={gearBSpecs.backlash}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (v >= 0) setCustomBOverride((prev) => ({ ...prev, backlash: v }));
                          }}
                          className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Alignment / Phase / Center Distance Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {overlayMode === 'singleTooth'
                    ? 'Root 센터 · 치저경 일치 설정'
                    : '겹침 위치 · 위상 미세조정'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPhaseDegB(0);
                    setMeshDeltaA(0);
                    setOffsetX(0);
                    setOffsetY(0);
                    setMeshAnimDeg(0);
                  }}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-500 hover:text-blue-600 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>정렬 초기화</span>
                </button>
              </div>

              {overlayMode === 'singleTooth' ? (
                <>
                  {/* Root Center vs Tooth Center alignment selector */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      정렬 기준 중심선 (치저경 df = Y:0 자동 일치)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSingleToothAlign('root');
                          setOffsetX(0);
                          setOffsetY(0);
                          setZoom(1);
                          setPan({ x: 0, y: 0 });
                        }}
                        className={`px-2 py-1.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                          singleToothAlign === 'root'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        Root 센터 기준 (치홈)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSingleToothAlign('tooth');
                          setOffsetX(0);
                          setOffsetY(0);
                          setZoom(1);
                          setPan({ x: 0, y: 0 });
                        }}
                        className={`px-2 py-1.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                          singleToothAlign === 'tooth'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        1치 센터 기준 (이빨)
                      </button>
                    </div>
                  </div>

                  {/* Fine X/Y nudge around locked Root datum */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        B 미세이동 X (mm)
                      </span>
                      <input
                        type="number"
                        step="0.05"
                        value={offsetX}
                        onChange={(e) => setOffsetX(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        B 미세이동 Y (mm)
                      </span>
                      <input
                        type="number"
                        step="0.05"
                        value={offsetY}
                        onChange={(e) => setOffsetY(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </label>
                  </div>

                  {/* Root-Aligned Single Tooth Quantitative Diff Card */}
                  {singleProfileA && singleProfileB && singleToothDiff && (
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/25 p-2.5 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-emerald-800 dark:text-emerald-200">
                        <span>Root·치저경 일치 차이 분석</span>
                        <span className="text-[10px] font-mono font-normal opacity-80">
                          Δ = B - A
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="px-2 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-900/50">
                          <div className="text-[9.5px] text-slate-500">치저경 자동 보정 (Δdf)</div>
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                            {singleToothDiff.rootDiaDiff >= 0 ? '+' : ''}
                            {singleToothDiff.rootDiaDiff.toFixed(3)} mm
                          </div>
                          <div className="text-[9.5px] font-mono text-slate-400">
                            df: {(singleProfileA.rf * 2).toFixed(2)} ↔ {(singleProfileB.rf * 2).toFixed(2)}
                          </div>
                        </div>
                        <div className="px-2 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-900/50">
                          <div className="text-[9.5px] text-slate-500">치면 최대 편차 (Max Δ)</div>
                          <div
                            className={`font-mono font-bold ${
                              singleToothDiff.maxAbsDx > 0.01
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {singleToothDiff.maxSignedDx >= 0 ? '+' : ''}
                            {singleToothDiff.maxSignedDx.toFixed(3)} mm
                          </div>
                          <div className="text-[9.5px] font-mono text-slate-400">
                            치저+{singleToothDiff.maxAtH.toFixed(2)} mm 위치
                          </div>
                        </div>
                        <div className="px-2 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-900/50">
                          <div className="text-[9.5px] text-slate-500">전치높이 차이 (Δh)</div>
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                            {singleToothDiff.heightDiff >= 0 ? '+' : ''}
                            {singleToothDiff.heightDiff.toFixed(3)} mm
                          </div>
                          <div className="text-[9.5px] font-mono text-slate-400">
                            h: {singleProfileA.toothHeight.toFixed(2)} ↔ {singleProfileB.toothHeight.toFixed(2)}
                          </div>
                        </div>
                        <div className="px-2 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-900/50">
                          <div className="text-[9.5px] text-slate-500">
                            {singleToothAlign === 'root' ? '치저 치홈폭 차이' : '치저 이두께 차이'}
                          </div>
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                            {singleToothDiff.rootSpanDiff >= 0 ? '+' : ''}
                            {singleToothDiff.rootSpanDiff.toFixed(3)} mm
                          </div>
                          <div className="text-[9.5px] font-mono text-slate-400">
                            이끝 Δsa: {singleToothDiff.tipThicknessDiff >= 0 ? '+' : ''}
                            {singleToothDiff.tipThicknessDiff.toFixed(3)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Phase rotation */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        상대 기어(B) 위상 회전
                      </span>
                      <div className="flex items-center gap-1 font-mono font-bold text-orange-600 dark:text-orange-400">
                        <button
                          type="button"
                          onClick={() => setPhaseDegB((v) => Number((v - 0.5).toFixed(2)))}
                          className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                        >
                          -0.5°
                        </button>
                        <span className="w-14 text-right">{phaseDegB.toFixed(2)}°</span>
                        <button
                          type="button"
                          onClick={() => setPhaseDegB((v) => Number((v + 0.5).toFixed(2)))}
                          className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                        >
                          +0.5°
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={30}
                      step={0.1}
                      value={phaseDegB}
                      onChange={(e) => setPhaseDegB(Number(e.target.value))}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                  </div>

                  {overlayMode === 'mesh' ? (
                    <>
                      {/* Center Distance Fine Adjust */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-slate-600 dark:text-slate-300 font-medium">
                            중심거리 미세조정 (Δa)
                          </span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                            a = {Math.abs(effectiveCenterDist).toFixed(3)} mm ({meshDeltaA >= 0 ? '+' : ''}
                            {meshDeltaA.toFixed(2)})
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-Math.max(2, baseGear.specs.module * 1.5)}
                          max={Math.max(2, baseGear.specs.module * 1.5)}
                          step={0.05}
                          value={meshDeltaA}
                          onChange={(e) => setMeshDeltaA(Number(e.target.value))}
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      {/* Meshing Playback */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setMeshPlay((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                            meshPlay
                              ? 'bg-amber-600 text-white hover:bg-amber-700'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {meshPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          <span>{meshPlay ? '맞물림 정지' : '맞물림 회전'}</span>
                        </button>
                        <span className="text-[11px] font-mono text-slate-500">
                          기어비 i = {(zB / zA).toFixed(3)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          X 오프셋 (mm)
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          value={offsetX}
                          onChange={(e) => setOffsetX(Number(e.target.value) || 0)}
                          className="w-full px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Y 오프셋 (mm)
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          value={offsetY}
                          onChange={(e) => setOffsetY(Number(e.target.value) || 0)}
                          className="w-full px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}

              {/* Fill opacity */}
              <div>
                <div className="flex items-center justify-between text-[11px] mb-0.5">
                  <span className="text-slate-500">치형 채우기 투명도</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {Math.round(fillOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.55}
                  step={0.05}
                  value={fillOpacity}
                  onChange={(e) => setFillOpacity(Number(e.target.value))}
                  className="w-full accent-slate-600 cursor-pointer"
                />
              </div>
            </div>

            {/* Compatibility Status */}
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
                isMeshCompatible
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {isMeshCompatible ? (
                  <>
                    <strong>맞물림 호환 일치</strong> (모듈 {baseGear.specs.module} · 압력각{' '}
                    {baseGear.specs.pressureAngle}° 일치 · 이론 중심거리{' '}
                    {Math.abs(nominalCenterDist).toFixed(3)} mm)
                  </>
                ) : (
                  <>
                    <strong>제원 차이 감지</strong> —{' '}
                    {!sameModule && `모듈 상이(${baseGear.specs.module} vs ${gearBSpecs.module}) `}
                    {!samePressure &&
                      `압력각 상이(${baseGear.specs.pressureAngle}° vs ${gearBSpecs.pressureAngle}°) `}
                    {!sameHelix &&
                      `비틀림각 상이(${baseGear.specs.helixAngle}° vs ${gearBSpecs.helixAngle}°)`}
                  </>
                )}
              </div>
            </div>

            {/* Side-by-Side Spec Diff Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  주요 제원 비교표 (A vs B)
                </span>
                <span className="text-[10px] font-mono text-slate-400">Δ = B - A</span>
              </div>
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500">
                    <th className="py-1.5 pl-3 pr-1 text-left font-semibold">항목</th>
                    <th className="py-1.5 px-1.5 text-right font-semibold text-blue-700 dark:text-blue-400">
                      기준(A)
                    </th>
                    <th className="py-1.5 px-1.5 text-right font-semibold text-orange-600 dark:text-orange-400">
                      상대(B)
                    </th>
                    <th className="py-1.5 pl-1 pr-3 text-right font-semibold">차이(Δ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {specDiffRows.map((row) => {
                    const diff = row.b - row.a;
                    const changed = Math.abs(diff) > 1e-5;
                    return (
                      <tr key={row.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-1 pl-3 pr-1 font-medium text-slate-700 dark:text-slate-300">
                          {row.label}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono-num text-slate-800 dark:text-slate-100">
                          {row.a.toFixed(row.dec)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono-num text-slate-800 dark:text-slate-100">
                          {row.b.toFixed(row.dec)}
                        </td>
                        <td
                          className={`py-1 pl-1 pr-3 text-right font-mono-num font-semibold ${
                            !changed
                              ? 'text-slate-400'
                              : diff > 0
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {!changed
                            ? '0'
                            : `${diff > 0 ? '+' : ''}${diff.toFixed(row.dec)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Panel: Interactive 2D CAD Overlay SVG */}
          <div className="lg:col-span-8 xl:col-span-8 flex flex-col min-h-[380px] bg-white dark:bg-slate-950 overflow-hidden">
            {/* Viewport Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300">
                  <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                  <span>A: {baseGear.gearName}</span>
                </span>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-orange-600 dark:text-orange-400">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-orange-500 inline-block" />
                  <span>B: {activeCandidate.label}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {overlayMode !== 'singleTooth' &&
                  (baseGear.gearType === '베벨기어' || gearBType === '베벨기어') && (
                    <button
                      type="button"
                      onClick={() => {
                        setBevelUseEqTooth((v) => !v);
                        handleResetView();
                      }}
                      className={`px-2 py-1 text-[10.5px] font-semibold rounded border cursor-pointer ${
                        bevelUseEqTooth
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {bevelUseEqTooth ? '베벨 단면 보기' : '등가 치형 겹치기'}
                    </button>
                  )}

                <button
                  type="button"
                  onClick={handleZoomToTooth}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                  title="치형 1개 또는 Root 일치부로 바로 확대"
                >
                  <Crosshair className="w-3 h-3" />
                  <span>
                    {overlayMode === 'mesh'
                      ? '맞물림부 확대'
                      : overlayMode === 'singleTooth'
                      ? 'Root 확대'
                      : '치형 확대'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowRefCircles((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded border cursor-pointer ${
                    showRefCircles
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>기준원</span>
                </button>

                <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(35, z * 1.35))}
                    className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="확대"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 text-[10.5px] font-mono text-slate-600 dark:text-slate-300">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.35, z / 1.35))}
                    className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="축소"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 cursor-pointer"
                    title="전체 맞춤"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive SVG Canvas */}
            <div className="relative flex-1 min-h-0 select-none overflow-hidden bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] dark:bg-[radial-gradient(#1e293b_0.8px,transparent_0.8px)] [background-size:20px_20px]">
              <svg
                ref={svgRef}
                viewBox={viewBox}
                className={`w-full h-full ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                onMouseDown={(e) => {
                  setDragging(true);
                  setDragStart({ x: e.clientX, y: e.clientY });
                }}
                onMouseMove={handleMouseMove}
                onMouseUp={() => setDragging(false)}
                onMouseLeave={() => {
                  setDragging(false);
                  setCursorMm(null);
                }}
              >
                {overlayMode === 'singleTooth' && singleProfileA && singleProfileB ? (
                  <>
                    {/* ==================== SINGLE-TOOTH ROOT-ALIGNED COMPARISON ==================== */}
                    {/* Datum Axis 1: 치저경 일치선 (Y = 0) */}
                    <line
                      x1={-frameBounds.vr * 4}
                      y1={0}
                      x2={frameBounds.vr * 4}
                      y2={0}
                      stroke="#10b981"
                      strokeWidth={0.95 * strokeScale}
                      strokeDasharray={`${4 * strokeScale} ${2 * strokeScale}`}
                      opacity={0.85}
                    />
                    {/* Datum Axis 2: Root Center / Tooth Center (X = 0) */}
                    <line
                      x1={0}
                      y1={-frameBounds.vr * 4}
                      x2={0}
                      y2={frameBounds.vr * 4}
                      stroke="#10b981"
                      strokeWidth={0.95 * strokeScale}
                      strokeDasharray={`${5 * strokeScale} ${2 * strokeScale} ${1.2 * strokeScale} ${2 * strokeScale}`}
                      opacity={0.85}
                    />

                    {/* Gear A (Base, Blue) locked at Root Center (0, 0) & df (Y = 0) */}
                    {showA && (
                      <g>
                        <path
                          d={singleProfileA.path}
                          fill="#2563eb"
                          fillOpacity={fillOpacity}
                          stroke="#1d4ed8"
                          strokeWidth={1.35 * strokeScale}
                          strokeLinejoin="round"
                        />
                        {showRefCircles && (
                          <>
                            <path
                              d={singleProfileA.rootArcPath}
                              fill="none"
                              stroke="#2563eb"
                              strokeWidth={0.85 * strokeScale}
                              opacity={0.75}
                            />
                            <path
                              d={singleProfileA.pitchArcPath}
                              fill="none"
                              stroke="#0284c7"
                              strokeWidth={0.95 * strokeScale}
                              strokeDasharray={`${4.5 * strokeScale} ${2 * strokeScale} ${1.2 * strokeScale} ${2 * strokeScale}`}
                            />
                            <path
                              d={singleProfileA.tipArcPath}
                              fill="none"
                              stroke="#2563eb"
                              strokeWidth={0.65 * strokeScale}
                              opacity={0.55}
                            />
                            <path
                              d={singleProfileA.baseArcPath}
                              fill="none"
                              stroke="#3b82f6"
                              strokeWidth={0.6 * strokeScale}
                              strokeDasharray={`${1.8 * strokeScale} ${1.8 * strokeScale}`}
                              opacity={0.65}
                            />
                          </>
                        )}
                      </g>
                    )}

                    {/* Gear B (Counterpart, Orange) locked at Root Center (0, 0) & df (Y = 0) + optional fine nudge */}
                    {showB && (
                      <g transform={`translate(${offsetX} ${-offsetY})`}>
                        <path
                          d={singleProfileB.path}
                          fill="#f97316"
                          fillOpacity={fillOpacity}
                          stroke="#ea580c"
                          strokeWidth={1.35 * strokeScale}
                          strokeDasharray={`${3.6 * strokeScale} ${1.6 * strokeScale}`}
                          strokeLinejoin="round"
                        />
                        {showRefCircles && (
                          <>
                            <path
                              d={singleProfileB.rootArcPath}
                              fill="none"
                              stroke="#ea580c"
                              strokeWidth={0.85 * strokeScale}
                              strokeDasharray={`${3 * strokeScale} ${1.5 * strokeScale}`}
                              opacity={0.75}
                            />
                            <path
                              d={singleProfileB.pitchArcPath}
                              fill="none"
                              stroke="#ea580c"
                              strokeWidth={0.95 * strokeScale}
                              strokeDasharray={`${4.5 * strokeScale} ${2 * strokeScale} ${1.2 * strokeScale} ${2 * strokeScale}`}
                            />
                            <path
                              d={singleProfileB.tipArcPath}
                              fill="none"
                              stroke="#f97316"
                              strokeWidth={0.65 * strokeScale}
                              strokeDasharray={`${2.5 * strokeScale} ${1.5 * strokeScale}`}
                              opacity={0.55}
                            />
                            <path
                              d={singleProfileB.baseArcPath}
                              fill="none"
                              stroke="#f97316"
                              strokeWidth={0.6 * strokeScale}
                              strokeDasharray={`${1.8 * strokeScale} ${1.8 * strokeScale}`}
                              opacity={0.65}
                            />
                          </>
                        )}
                      </g>
                    )}

                    {/* Max Flank Deviation Callout Segment (when A & B both visible and locked at 0,0) */}
                    {showA &&
                      showB &&
                      offsetX === 0 &&
                      offsetY === 0 &&
                      singleToothDiff &&
                      singleToothDiff.maxAbsDx > 0.003 && (
                        <g>
                          <line
                            x1={singleToothDiff.maxXA}
                            y1={-singleToothDiff.maxAtH}
                            x2={singleToothDiff.maxXB}
                            y2={-singleToothDiff.maxAtH}
                            stroke="#e11d48"
                            strokeWidth={1.6 * strokeScale}
                          />
                          <circle
                            cx={singleToothDiff.maxXA}
                            cy={-singleToothDiff.maxAtH}
                            r={1.6 * strokeScale}
                            fill="#1d4ed8"
                          />
                          <circle
                            cx={singleToothDiff.maxXB}
                            cy={-singleToothDiff.maxAtH}
                            r={1.6 * strokeScale}
                            fill="#ea580c"
                          />
                          <text
                            x={Math.max(singleToothDiff.maxXA, singleToothDiff.maxXB) + 3.5 * strokeScale}
                            y={-singleToothDiff.maxAtH + 1.5 * strokeScale}
                            fontSize={5.4 * strokeScale}
                            fontWeight={700}
                            fill="#e11d48"
                          >
                            Max Δ {singleToothDiff.maxSignedDx >= 0 ? '+' : ''}
                            {singleToothDiff.maxSignedDx.toFixed(3)} mm
                          </text>
                        </g>
                      )}

                    {/* Datum Crosshair Origin at Root Center & 치저경 (0, 0) */}
                    <circle
                      cx={0}
                      cy={0}
                      r={2.8 * strokeScale}
                      fill="#ffffff"
                      stroke="#059669"
                      strokeWidth={1.2 * strokeScale}
                    />
                    <circle cx={0} cy={0} r={1.1 * strokeScale} fill="#059669" />

                    {/* Datum Labels */}
                    <text
                      x={3.8 * strokeScale}
                      y={-Math.max(singleProfileA.toothHeight, singleProfileB.toothHeight) - 3.5 * strokeScale}
                      fontSize={5.4 * strokeScale}
                      fontWeight={700}
                      fill="#059669"
                    >
                      {singleToothAlign === 'root' ? 'Root 센터 (CL)' : '1치 센터 (CL)'}
                    </text>
                    <text
                      x={-frameBounds.vr * 0.92}
                      y={-2.2 * strokeScale}
                      fontSize={5.1 * strokeScale}
                      fontWeight={700}
                      fill="#059669"
                    >
                      치저경 일치선 (df_A {(singleProfileA.rf * 2).toFixed(2)} / df_B{' '}
                      {(singleProfileB.rf * 2).toFixed(2)})
                    </text>
                  </>
                ) : (
                  <>
                    {/* Origin & Centerline Axes */}
                    <line
                      x1={frameBounds.cx - frameBounds.vr * 4}
                      y1={0}
                      x2={frameBounds.cx + frameBounds.vr * 4}
                      y2={0}
                      stroke="#94a3b8"
                      strokeWidth={0.5 * strokeScale}
                      strokeDasharray={`${3 * strokeScale} ${2 * strokeScale}`}
                      opacity={0.45}
                    />
                    <line
                      x1={0}
                      y1={-frameBounds.vr * 4}
                      x2={0}
                      y2={frameBounds.vr * 4}
                      stroke="#94a3b8"
                      strokeWidth={0.5 * strokeScale}
                      strokeDasharray={`${3 * strokeScale} ${2 * strokeScale}`}
                      opacity={0.45}
                    />

                    {/* Gear B center marker in meshing mode */}
                    {overlayMode === 'mesh' && !isBevelPair && (
                      <>
                        <line
                          x1={posBX}
                          y1={posBY - frameBounds.vr * 2}
                          x2={posBX}
                          y2={posBY + frameBounds.vr * 2}
                          stroke="#f97316"
                          strokeWidth={0.5 * strokeScale}
                          strokeDasharray={`${2.5 * strokeScale} ${2 * strokeScale}`}
                          opacity={0.4}
                        />
                        <line
                          x1={0}
                          y1={0}
                          x2={posBX}
                          y2={posBY}
                          stroke="#0f172a"
                          strokeWidth={0.6 * strokeScale}
                          strokeDasharray={`${2 * strokeScale} ${1.5 * strokeScale}`}
                          opacity={0.45}
                        />
                      </>
                    )}

                    {/* ==================== GEAR A (BASE, BLUE) ==================== */}
                    {showA && (
                      <g transform={`rotate(${rotA})`}>
                        {isBevelPair && geomA.bevelSection ? (
                          <>
                            {geomA.bevelSection.pinionBodyPolygon && (
                              <path
                                d={geomA.bevelSection.pinionBodyPolygon}
                                fill="#2563eb"
                                fillOpacity={fillOpacity * 0.65}
                                stroke="#2563eb"
                                strokeWidth={0.9 * strokeScale}
                              />
                            )}
                            <path
                              d={geomA.bevelSection.pinionPolygon}
                              fill="#2563eb"
                              fillOpacity={fillOpacity}
                              stroke="#1d4ed8"
                              strokeWidth={1.15 * strokeScale}
                            />
                          </>
                        ) : (
                          <>
                            <path
                              d={geomA.gearPath}
                              fill="#2563eb"
                              fillOpacity={fillOpacity}
                              fillRule="evenodd"
                              stroke="#1d4ed8"
                              strokeWidth={1.1 * strokeScale}
                            />
                            {!isInternalA && geomA.boreRadius > 0.5 && (
                              <circle
                                cx={0}
                                cy={0}
                                r={geomA.boreRadius}
                                fill="#ffffff"
                                fillOpacity={0.7}
                                stroke="#1d4ed8"
                                strokeWidth={0.8 * strokeScale}
                              />
                            )}
                            {showRefCircles && (
                              <>
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomA.pitchRadius}
                                  fill="none"
                                  stroke="#0284c7"
                                  strokeWidth={0.85 * strokeScale}
                                  strokeDasharray={`${4 * strokeScale} ${2 * strokeScale} ${1 * strokeScale} ${2 * strokeScale}`}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomA.baseRadius}
                                  fill="none"
                                  stroke="#3b82f6"
                                  strokeWidth={0.55 * strokeScale}
                                  strokeDasharray={`${1.8 * strokeScale} ${1.8 * strokeScale}`}
                                  opacity={0.7}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomA.tipRadius}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth={0.5 * strokeScale}
                                  opacity={0.45}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomA.rootRadius}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth={0.5 * strokeScale}
                                  opacity={0.45}
                                />
                              </>
                            )}
                          </>
                        )}
                      </g>
                    )}

                    {/* ==================== GEAR B (COUNTERPART, ORANGE) ==================== */}
                    {showB && (
                      <g transform={`translate(${posBX} ${posBY}) rotate(${rotB})`}>
                        {isBevelPair && geomB.bevelSection ? (
                          <>
                            {geomB.bevelSection.pinionBodyPolygon && (
                              <path
                                d={geomB.bevelSection.pinionBodyPolygon}
                                fill="#f97316"
                                fillOpacity={fillOpacity * 0.65}
                                stroke="#ea580c"
                                strokeWidth={0.9 * strokeScale}
                                strokeDasharray={`${3 * strokeScale} ${1.5 * strokeScale}`}
                              />
                            )}
                            <path
                              d={geomB.bevelSection.pinionPolygon}
                              fill="#f97316"
                              fillOpacity={fillOpacity}
                              stroke="#ea580c"
                              strokeWidth={1.15 * strokeScale}
                            />
                          </>
                        ) : (
                          <>
                            <path
                              d={geomB.gearPath}
                              fill="#f97316"
                              fillOpacity={fillOpacity}
                              fillRule="evenodd"
                              stroke="#ea580c"
                              strokeWidth={1.1 * strokeScale}
                              strokeDasharray={`${3.2 * strokeScale} ${1.4 * strokeScale}`}
                            />
                            {!isInternalB && geomB.boreRadius > 0.5 && (
                              <circle
                                cx={0}
                                cy={0}
                                r={geomB.boreRadius}
                                fill="none"
                                stroke="#ea580c"
                                strokeWidth={0.8 * strokeScale}
                                strokeDasharray={`${2.5 * strokeScale} ${1.5 * strokeScale}`}
                              />
                            )}
                            {showRefCircles && (
                              <>
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomB.pitchRadius}
                                  fill="none"
                                  stroke="#ea580c"
                                  strokeWidth={0.85 * strokeScale}
                                  strokeDasharray={`${4 * strokeScale} ${2 * strokeScale} ${1 * strokeScale} ${2 * strokeScale}`}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomB.baseRadius}
                                  fill="none"
                                  stroke="#f97316"
                                  strokeWidth={0.55 * strokeScale}
                                  strokeDasharray={`${1.8 * strokeScale} ${1.8 * strokeScale}`}
                                  opacity={0.7}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomB.tipRadius}
                                  fill="none"
                                  stroke="#f97316"
                                  strokeWidth={0.5 * strokeScale}
                                  opacity={0.45}
                                />
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={geomB.rootRadius}
                                  fill="none"
                                  stroke="#f97316"
                                  strokeWidth={0.5 * strokeScale}
                                  opacity={0.45}
                                />
                              </>
                            )}
                          </>
                        )}
                      </g>
                    )}

                    {/* Origin dots */}
                    <circle cx={0} cy={0} r={1.8 * strokeScale} fill="#1d4ed8" />
                    {overlayMode === 'mesh' && !isBevelPair && (
                      <circle cx={posBX} cy={posBY} r={1.8 * strokeScale} fill="#ea580c" />
                    )}
                  </>
                )}
              </svg>

              {/* Bottom-left Live Coordinate HUD */}
              <div className="pointer-events-none absolute bottom-2.5 left-3 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-[10.5px] font-mono text-slate-600 dark:text-slate-300 shadow-xs">
                {cursorMm ? (
                  overlayMode === 'singleTooth' ? (
                    <>
                      {singleToothAlign === 'root' ? 'Root 중심' : '1치 중심'} X:{' '}
                      <strong>{cursorMm.x.toFixed(3)}</strong> mm &nbsp;·&nbsp; 치저경 기준 높이 H:{' '}
                      <strong>{cursorMm.y.toFixed(3)}</strong> mm
                    </>
                  ) : (
                    <>
                      X: <strong>{cursorMm.x.toFixed(2)}</strong> mm &nbsp;·&nbsp; Y:{' '}
                      <strong>{cursorMm.y.toFixed(2)}</strong> mm &nbsp;·&nbsp; R:{' '}
                      <strong>{Math.hypot(cursorMm.x, cursorMm.y).toFixed(2)}</strong> mm
                    </>
                  )
                ) : overlayMode === 'singleTooth' ? (
                  <>
                    Root 센터(X=0)와 치저경(Y=0)이 일치된 상태입니다 · 마우스 휠: 확대/축소 · 드래그: 이동
                  </>
                ) : (
                  <>마우스 휠: 확대/축소 · 드래그: 이동 · 상단 [치형 확대]로 치면 간극 정밀 확인</>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
