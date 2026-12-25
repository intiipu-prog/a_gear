import {
  BevelCutterMethod,
  BevelMemberType,
  BevelPinionFlankMode,
  BevelToolSpecs,
  FormProcessKind,
  FormToolSpecs,
  GearDesignSpecs,
  GearType,
  HobCutType,
} from '../types/gear';
import {
  calcOverPinFromThickness,
  calculateGearMetrics,
  inToMm,
  inv,
} from './gearMath';
import { computeRecommendedStockByModule, Point2D } from './hobSimulation';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sampleInvoluteFlank(
  rb: number,
  rp: number,
  alphaT: number,
  halfSpaceAngle: number,
  rStart: number,
  rEnd: number,
  steps: number
): Point2D[] {
  const pts: Point2D[] = [];
  const invAlphaT = inv(alphaT);
  const safeStart = Math.max(rb, rStart);
  const safeEnd = Math.max(safeStart + 1e-4, rEnd);
  for (let i = 0; i <= steps; i += 1) {
    const r = safeStart + ((safeEnd - safeStart) * i) / steps;
    const cosA = clamp(rb / r, -1, 1);
    const a = Math.acos(cosA);
    const theta = halfSpaceAngle + (inv(a) - invAlphaT);
    pts.push({
      x: r * Math.sin(theta),
      y: r * Math.cos(theta),
    });
  }
  return pts;
}

function buildToothSpaceCurve(
  rp: number,
  rb: number,
  rTip: number,
  rRoot: number,
  rTif: number,
  alphaT: number,
  halfSpaceAngle: number,
  filletRadius: number,
  toothPitchAngle: number
): {
  sectorPath: Point2D[];
  rightFlank: Point2D[];
  rightFilletUp: Point2D[];
  rootArcRightHalf: Point2D[];
  rootBottom: Point2D;
  tifPointRight: Point2D;
} {
  const invStartR = Math.max(
    rb + 1e-4,
    rTif,
    rRoot + Math.min(filletRadius * 0.55, (rTip - rRoot) * 0.22)
  );
  const safeInvStartR = Math.min(rTip - (rTip - rRoot) * 0.12, invStartR);
  const rightFlank = sampleInvoluteFlank(rb, rp, alphaT, halfSpaceAngle, safeInvStartR, rTip, 24);
  const tifPointRight = rightFlank[0] || {
    x: rRoot * Math.sin(halfSpaceAngle),
    y: rRoot * Math.cos(halfSpaceAngle),
  };

  // Compute smooth C1-tangent root Fillet R from rightFlank[0] (TIF, +x) down to root circle (+x)
  const p0 = tifPointRight;
  const pNext = rightFlank[1] || { x: p0.x * 1.02, y: p0.y + 0.05 };
  let tx = p0.x - pNext.x;
  let ty = p0.y - pNext.y;
  const tLen = Math.hypot(tx, ty);
  if (tLen > 1e-6) {
    tx /= tLen;
    ty /= tLen;
  } else {
    tx = -Math.sin(Math.atan2(p0.x, p0.y));
    ty = -Math.cos(Math.atan2(p0.x, p0.y));
  }

  const dr = Math.max(0.01, Math.hypot(p0.x, p0.y) - rRoot);
  const tifAngle = Math.atan2(p0.x, p0.y);
  const radDot = -(tx * Math.sin(tifAngle) + ty * Math.cos(tifAngle));
  const sToRoot = dr / Math.max(0.28, radDot);
  const cornerX = p0.x + sToRoot * tx;
  const cornerY = p0.y + sToRoot * ty;
  const cornerAngle = Math.max(0.0005, Math.min(tifAngle, Math.atan2(Math.max(0, cornerX), Math.max(0.1, cornerY))));

  const effFilletR = Math.max(0.02, Math.min(filletRadius, (rTip - rRoot) * 0.45));
  const blendReach = Math.min(effFilletR * 0.95, Math.max(dr * 0.55, effFilletR * 0.78));
  const rootBlendAngle = Math.max(0, cornerAngle - blendReach / Math.max(1, rRoot));

  const p2: Point2D = {
    x: rRoot * Math.sin(rootBlendAngle),
    y: rRoot * Math.cos(rootBlendAngle),
  };

  // Exact intersection of involute tangent at P0 and root circle tangent at P2
  const denom = tx * p2.x + ty * p2.y;
  const numer = rRoot * rRoot - (p0.x * p2.x + p0.y * p2.y);
  let p1: Point2D;
  if (Math.abs(denom) > 1e-6) {
    const sInt = numer / denom;
    if (sInt > 0 && sInt < dr * 2.6) {
      p1 = { x: p0.x + sInt * tx, y: p0.y + sInt * ty };
    } else {
      p1 = { x: rRoot * Math.sin(cornerAngle), y: rRoot * Math.cos(cornerAngle) };
    }
  } else {
    p1 = { x: rRoot * Math.sin(cornerAngle), y: rRoot * Math.cos(cornerAngle) };
  }

  // rightFilletDown goes from p0 (TIF, +x) down to p2 (root circle, +x)
  const rightFilletDown: Point2D[] = [];
  const fSteps = 12;
  for (let i = 1; i <= fSteps; i += 1) {
    const t = i / fSteps;
    const mt = 1 - t;
    rightFilletDown.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }

  // Root bottom arc from LEFT (-rootBlendAngle) to RIGHT (+rootBlendAngle)
  const rootArcLeftToRight: Point2D[] = [];
  if (rootBlendAngle > 1e-4) {
    const rSteps = 8;
    for (let i = 1; i < rSteps; i += 1) {
      const ang = -rootBlendAngle + ((2 * rootBlendAngle) * i) / rSteps;
      rootArcLeftToRight.push({ x: rRoot * Math.sin(ang), y: rRoot * Math.cos(ang) });
    }
  }

  // Left side (tip -> TIF -> root) and Right side (root -> TIF -> tip) in continuous left-to-right order
  const leftFlank = [...rightFlank].reverse().map((p) => ({ x: -p.x, y: p.y }));
  const leftFilletDown = rightFilletDown.map((p) => ({ x: -p.x, y: p.y }));
  const rightFilletUp = [...rightFilletDown].reverse();

  // Add adjacent half-tooth tip lands so the tooth space looks complete
  const tipHalfAngle = Math.atan2(rightFlank[rightFlank.length - 1].x, rightFlank[rightFlank.length - 1].y);
  const outerToothSpan = Math.min(toothPitchAngle * 0.85, Math.max(tipHalfAngle * 1.45, toothPitchAngle * 0.62));
  const leftTipLand: Point2D[] = [];
  const rightTipLand: Point2D[] = [];
  for (let i = 0; i <= 6; i += 1) {
    const aL = -outerToothSpan + ((outerToothSpan - tipHalfAngle) * i) / 6;
    leftTipLand.push({ x: rTip * Math.sin(aL), y: rTip * Math.cos(aL) });
    const aR = tipHalfAngle + ((outerToothSpan - tipHalfAngle) * i) / 6;
    rightTipLand.push({ x: rTip * Math.sin(aR), y: rTip * Math.cos(aR) });
  }

  const sectorPath: Point2D[] = [
    ...leftTipLand,
    ...leftFlank,
    ...leftFilletDown,
    ...rootArcLeftToRight,
    ...rightFilletUp,
    ...rightFlank,
    ...rightTipLand.slice(1),
  ];

  // Smooth right half of root circle arc from bottom center (0, rRoot) -> p2 (+rootBlendAngle)
  const rootArcRightHalf: Point2D[] = [{ x: 0, y: rRoot }];
  if (rootBlendAngle > 1e-4) {
    const rhSteps = 4;
    for (let i = 1; i <= rhSteps; i += 1) {
      const ang = (rootBlendAngle * i) / rhSteps;
      rootArcRightHalf.push({ x: rRoot * Math.sin(ang), y: rRoot * Math.cos(ang) });
    }
  }

  return {
    sectorPath,
    rightFlank,
    rightFilletUp,
    rootArcRightHalf,
    rootBottom: { x: 0, y: rRoot },
    tifPointRight,
  };
}

/* ============================================================================
   1. FORM CUTTING (Form Milling / Form Grinding / Broach)
   ============================================================================ */

export interface FormEqualAreaPass {
  pass: number;
  incrementalDepthMm: number;
  cumulativeDepthMm: number;
  machiningDiaMm: number;
  passAreaMm2: number;
  cumulativeAreaMm2: number;
  areaPercent: number;
  cutterWidthAtDepthMm: number;
}

export interface FormSimulationResult {
  pitchRadius: number;
  baseRadius: number;
  tipRadius: number;
  genRootRadius: number;
  targetRootRadius: number;
  genTifRadius: number;
  targetTifRadius: number;
  genRootDia: number;
  targetRootDia: number;
  deltaRootDia: number;
  genTipDia: number;
  genWholeDepth: number;
  targetWholeDepth: number;
  genToothThicknessNormal: number;
  targetToothThicknessNormal: number;
  genSpaceWidthNormal: number;
  actualStockPerFlank: number;
  genOverPin: number;
  targetOverPin: number;
  deltaOverPin: number;
  measurePinDia: number;
  genSpanWk: number;
  targetSpanWk: number;
  deltaSpanWk: number;
  spanTeethK: number;
  minRootFilletRadius: number;
  faceWidth: number;
  transversePitch: number;
  // Geometry (gear frame: origin at gear center, +Y through tooth space center)
  generatedSectorPath: Point2D[];
  targetSectorPath: Point2D[];
  cutterOutlineAtFullDepth: Point2D[];
  stockPolygons: Point2D[][];
  tifPointRight: Point2D;
  rootBottomPoint: Point2D;
  // Pass depths (mm from tip circle down to full root depth — equal chip area per pass)
  passDepths: number[];
  equalAreaPasses: FormEqualAreaPass[];
  totalCutAreaMm2: number;
}

export function createRecommendedFormSpecs(
  gearType: GearType,
  specs: GearDesignSpecs,
  cutType: HobCutType = 'finishing',
  customStock?: number,
  processKind: FormProcessKind = 'MILLING'
): FormToolSpecs {
  const m = Math.max(0.1, Number(specs.module) || 2);
  const alpha = clamp(Number(specs.pressureAngle) || 20, 10, 45);
  const metrics = calculateGearMetrics(gearType, specs);
  const stock =
    customStock !== undefined
      ? Math.max(0, customStock)
      : computeRecommendedStockByModule(m);

  const isInternal = gearType === '스플라인(IN)';
  const wholeDepth = Math.max(m * 1.2, Math.abs(metrics.tipDiameter - metrics.rootDiameter) / 2);
  const effStock = cutType === 'roughing' ? stock : 0;
  const targetSpaceAtPitch = isInternal
    ? Math.max(0.2, metrics.toothThickness)
    : Math.max(0.2, Math.PI * m - metrics.toothThickness);
  const baseTipWidth = Math.max(
    m * 0.22,
    targetSpaceAtPitch - 2 * (metrics.dedendum || 1.25 * m) * Math.tan(alpha * DEG) - 2 * effStock
  );

  let cutterOuterDia = 80;
  let boreDia = 27;
  let flutes = 12;
  if (processKind === 'GRINDING') {
    cutterOuterDia = m <= 2 ? 200 : m <= 4 ? 250 : 300;
    boreDia = 76.2;
    flutes = 1;
  } else if (processKind === 'BROACH') {
    cutterOuterDia = Math.round(metrics.pitchDiameter);
    boreDia = Math.max(12, Math.round(metrics.rootDiameter * 0.55));
    flutes = Math.max(6, Math.min(36, Math.round(specs.teeth)));
  } else {
    if (m <= 1.25) {
      cutterOuterDia = 55;
      boreDia = 22;
      flutes = 14;
    } else if (m <= 2.5) {
      cutterOuterDia = 70;
      boreDia = 27;
      flutes = 12;
    } else if (m <= 4.0) {
      cutterOuterDia = 90;
      boreDia = 32;
      flutes = 12;
    } else {
      cutterOuterDia = Math.round((m * 16 + 35) / 5) * 5;
      boreDia = 40;
      flutes = 10;
    }
  }

  return {
    processKind,
    cutType,
    stockPerFlank: round3(stock),
    module: round4(m),
    pressureAngle: round3(alpha),
    cutterOuterDia,
    boreDia,
    cutterWidth: round3(Math.max(m * 2.2, targetSpaceAtPitch * 1.6 + 2)),
    flutes,
    profileDepth: round3(wholeDepth + m * 0.15),
    tipWidth: round3(Math.max(0.15, baseTipWidth)),
    tipRadius: round3(clamp(specs.filletRootRadius || m * 0.3, 0.05, m * 0.55)),
    radialInfeed: 0,
    passes: processKind === 'GRINDING' ? 4 : 3,
    autoSyncProfile: true,
  };
}

export function simulateFormCutting(
  formSpecs: FormToolSpecs,
  gearType: GearType,
  gearSpecs: GearDesignSpecs
): FormSimulationResult {
  const m = Math.max(0.1, Number(formSpecs.module) || Number(gearSpecs.module) || 2);
  const z = Math.max(6, Math.round(Number(gearSpecs.teeth) || 20));
  const alphaNDeg = clamp(Number(formSpecs.pressureAngle) || Number(gearSpecs.pressureAngle) || 20, 10, 45);
  const betaDeg = clamp(Math.abs(Number(gearSpecs.helixAngle) || 0), 0, 45);
  const cosBeta = Math.max(0.25, Math.cos(betaDeg * DEG));
  const mt = m / cosBeta;
  const alphaTRad = Math.atan(Math.tan(alphaNDeg * DEG) / cosBeta);

  const isInternal = gearType === '스플라인(IN)';
  const targetMetrics = calculateGearMetrics(gearType, gearSpecs);
  const rp = targetMetrics.pitchDiameter / 2;
  const rb = targetMetrics.baseDiameter / 2;
  const rTip = targetMetrics.tipDiameter / 2;
  const targetRootRadius = targetMetrics.rootDiameter / 2;
  const targetTifRadius = isInternal
    ? Math.max(rTip + 0.05, Math.min(targetRootRadius - 0.05, targetMetrics.formDiameter / 2))
    : Math.max(targetRootRadius + 0.05, targetMetrics.formDiameter / 2);

  // Radial infeed deltaE (+ shallower cut, - deeper cut)
  const radialInfeed = Number(formSpecs.radialInfeed) || 0;
  const effStock = formSpecs.cutType === 'roughing' ? Math.max(0, Number(formSpecs.stockPerFlank) || 0) : 0;

  // Generated root radius from radialInfeed
  const genRootRadius = isInternal
    ? clamp(targetRootRadius - radialInfeed, rTip + m * 0.35, targetRootRadius + m * 4)
    : clamp(targetRootRadius + radialInfeed, rb * 0.4, rTip - m * 0.4);
  const genRootDia = genRootRadius * 2;
  const genWholeDepth = Math.max(0.2, isInternal ? genRootRadius - rTip : rTip - genRootRadius);
  const targetWholeDepth = Math.max(0.2, isInternal ? targetRootRadius - rTip : rTip - targetRootRadius);

  // Space width & tooth thickness at pitch circle (affected by stock + radialInfeed * 2 * tan(alpha))
  // Note: for 스플라인(IN), targetMetrics.toothThickness stores pitch space width e_n.
  const targetSpaceNormal = isInternal
    ? Math.max(0.1, targetMetrics.toothThickness)
    : Math.max(0.1, Math.PI * m - targetMetrics.toothThickness);
  const targetToothThicknessNormal = isInternal
    ? Math.max(0.1, Math.PI * m - targetSpaceNormal)
    : targetMetrics.toothThickness;
  const infeedThicknessDelta = 2 * radialInfeed * Math.tan(alphaNDeg * DEG);

  const genSpaceWidthNormal = isInternal
    ? clamp(targetSpaceNormal - 2 * effStock - infeedThicknessDelta, 0.1, Math.PI * m * 0.92)
    : Math.max(0.1, Math.PI * m - clamp(targetToothThicknessNormal + 2 * effStock + infeedThicknessDelta, 0.1, Math.PI * m * 0.92));
  const genToothThicknessNormal = Math.max(0.1, Math.PI * m - genSpaceWidthNormal);
  const actualStockPerFlank = isInternal
    ? (targetSpaceNormal - genSpaceWidthNormal) / 2
    : (genToothThicknessNormal - targetToothThicknessNormal) / 2;

  // Over-pin (external) / Between-pin (internal) & span Wk calculation
  const measurePinDia = targetMetrics.measurePinDia;
  const alphaTDeg = alphaTRad * RAD;
  const genOverPin = calcOverPinFromThickness(
    gearType,
    mt,
    z,
    alphaTDeg,
    (isInternal ? genSpaceWidthNormal : genToothThicknessNormal) / cosBeta,
    measurePinDia
  );
  const targetOverPin = targetMetrics.overPinMeasurement;

  // Span Wk approximation consistent with hobSimulation
  const spanTeethK = targetMetrics.spanTeethK || Math.max(1, Math.round((z * alphaNDeg) / 180 + 0.5));
  const cosAlphaN = Math.cos(alphaNDeg * DEG);
  const targetSpanWk = targetMetrics.baseTangentLengthWk;
  const genSpanWk = isInternal
    ? targetSpanWk + (targetSpaceNormal - genSpaceWidthNormal) * cosAlphaN
    : targetSpanWk + (genToothThicknessNormal - targetToothThicknessNormal) * cosAlphaN;

  const minRootFilletRadius = Math.max(0.05, Number(formSpecs.tipRadius) || m * 0.3);
  const genTifRadius = isInternal
    ? Math.max(rTip + 0.05, Math.min(genRootRadius - minRootFilletRadius * 0.55, targetTifRadius - radialInfeed * 0.85))
    : Math.max(genRootRadius + minRootFilletRadius * 0.65, targetTifRadius + radialInfeed * 0.85);

  // Build exact involute tooth space geometry for target and form-cut profiles
  // (For visual 2D cutter engagement on internal splines, project equivalent slot depth around pitch radius)
  const visTipR = isInternal ? rp + (rp - rTip) : rTip;
  const visTargetRootR = isInternal ? rp - (targetRootRadius - rp) : targetRootRadius;
  const visGenRootR = isInternal ? rp - (genRootRadius - rp) : genRootRadius;
  const visTargetTifR = isInternal ? Math.max(visTargetRootR + 0.05, rp - (targetTifRadius - rp)) : targetTifRadius;
  const visGenTifR = isInternal ? Math.max(visGenRootR + 0.05, rp - (genTifRadius - rp)) : genTifRadius;

  const toothPitchAngle = (2 * Math.PI) / z;
  const targetHalfSpaceAngle = (targetSpaceNormal / cosBeta) / (2 * rp);
  const genHalfSpaceAngle = (genSpaceWidthNormal / cosBeta) / (2 * rp);

  const targetCurve = buildToothSpaceCurve(
    rp,
    rb,
    visTipR,
    visTargetRootR,
    visTargetTifR,
    alphaTRad,
    targetHalfSpaceAngle,
    Math.max(0.05, gearSpecs.filletRootRadius || m * 0.3),
    toothPitchAngle
  );

  const genCurve = buildToothSpaceCurve(
    rp,
    rb,
    visTipR,
    visGenRootR,
    visGenTifR,
    alphaTRad,
    genHalfSpaceAngle,
    minRootFilletRadius,
    toothPitchAngle
  );

  // Build shaded stock polygon covering left flank + root bottom + right flank whenever stock or root depth differs
  const stockPolygons: Point2D[][] = [];
  const hasRootDiff = Math.abs(visGenRootR - visTargetRootR) > 0.001;
  if (effStock > 0.002 || Math.abs(actualStockPerFlank) > 0.003 || hasRootDiff) {
    const genRightFull: Point2D[] = [
      ...genCurve.rootArcRightHalf,
      ...genCurve.rightFilletUp,
      ...genCurve.rightFlank,
    ];
    const targetRightFull: Point2D[] = [
      ...targetCurve.rootArcRightHalf,
      ...targetCurve.rightFilletUp,
      ...targetCurve.rightFlank,
    ];
    const genLeftFull = [...genRightFull].reverse().map((p) => ({ x: -p.x, y: p.y }));
    const targetLeftFull = [...targetRightFull].reverse().map((p) => ({ x: -p.x, y: p.y }));
    const genSpace = [...genLeftFull, ...genRightFull.slice(1)];
    const targetSpace = [...targetLeftFull, ...targetRightFull.slice(1)];
    stockPolygons.push([...genSpace, ...targetSpace.reverse()]);
  }

  // Form cutter profile at full engagement (exact mirror of generated tooth space: smooth root arc + C1 Fillet R + involute flank + tangent lead-out to arbor body)
  const cutterTopY = visTipR + Math.max(m * 1.15, (formSpecs.profileDepth - genWholeDepth) + m * 0.8);
  const rightCutterFlank = genCurve.rightFlank;
  const outerCutterFlankTop = rightCutterFlank[rightCutterFlank.length - 1] || { x: m * 0.9, y: visTipR };
  const prevOuterFlankPt = rightCutterFlank[Math.max(0, rightCutterFlank.length - 2)] || {
    x: outerCutterFlankTop.x * 0.92,
    y: outerCutterFlankTop.y - m * 0.1,
  };
  let topDirX = outerCutterFlankTop.x - prevOuterFlankPt.x;
  let topDirY = outerCutterFlankTop.y - prevOuterFlankPt.y;
  const topDirLen = Math.hypot(topDirX, topDirY);
  if (topDirLen > 1e-6 && topDirY > 1e-4) {
    topDirX /= topDirLen;
    topDirY /= topDirLen;
  } else {
    topDirX = Math.sin(alphaTRad);
    topDirY = Math.cos(alphaTRad);
  }
  const clearanceHeight = Math.max(m * 0.24, Math.min(m * 0.42, genWholeDepth * 0.16));
  const shoulderY = outerCutterFlankTop.y + clearanceHeight;
  const shoulderX = outerCutterFlankTop.x + (topDirX / Math.max(0.25, topDirY)) * clearanceHeight;
  const cutterBodyHalfW = Math.max(shoulderX + m * 0.42, (formSpecs.cutterWidth || m * 2.5) / 2);

  // Continuous right cutting contour from bottom center (root) -> root fillet R -> involute flank up to tip circle
  const rightCuttingProfile: Point2D[] = [
    ...genCurve.rootArcRightHalf,
    ...genCurve.rightFilletUp.slice(1),
    ...rightCutterFlank.slice(1),
  ];

  // Full right side of FORM cutter: exact tooth-space profile -> smooth tangent lead-out -> shoulder -> arbor body
  const cutterRight: Point2D[] = [
    ...rightCuttingProfile,
    { x: shoulderX, y: shoulderY },
    { x: cutterBodyHalfW, y: shoulderY + m * 0.06 },
    { x: cutterBodyHalfW, y: cutterTopY },
  ];
  const cutterLeft = cutterRight
    .slice(1)
    .reverse()
    .map((p) => ({ x: -p.x, y: p.y }));
  const cutterOutlineAtFullDepth: Point2D[] = [...cutterLeft, ...cutterRight];

  // Equal-area pass schedule: divide effective cutting depth H (genWholeDepth) into N passes of identical cross-sectional area
  // Cutter plunges radially tip-first from blank OD (s = 0 at cutter tip -> s = genWholeDepth at tip circle).
  // At plunge depth H, removed cross-sectional area is A(H) = ∫_0^H 2 * x_cutter(s) ds.
  const passes = clamp(Math.round(Number(formSpecs.passes) || 3), 1, 12);
  const profileSamples: Array<{ s: number; halfW: number }> = [];
  const rootEdgeHalfW = genCurve.rootArcRightHalf[genCurve.rootArcRightHalf.length - 1]?.x ?? 0;
  profileSamples.push({ s: 0, halfW: Math.max(0.02, rootEdgeHalfW) });
  for (let i = 1; i < rightCuttingProfile.length; i += 1) {
    const pt = rightCuttingProfile[i];
    const radialS = clamp(Math.hypot(pt.x, pt.y) - visGenRootR, 0, genWholeDepth);
    if (radialS > profileSamples[profileSamples.length - 1].s + 1e-6) {
      profileSamples.push({ s: radialS, halfW: Math.max(0.02, Math.abs(pt.x)) });
    } else if (radialS <= 1e-5) {
      profileSamples[0].halfW = Math.max(profileSamples[0].halfW, Math.abs(pt.x));
    }
  }
  const lastSample = profileSamples[profileSamples.length - 1];
  if (!lastSample || lastSample.s < genWholeDepth - 1e-4) {
    profileSamples.push({
      s: genWholeDepth,
      halfW: Math.max(0.02, Math.abs(outerCutterFlankTop.x)),
    });
  }

  const sampleHalfWidthAtS = (s: number): number => {
    const clampedS = clamp(s, 0, genWholeDepth);
    for (let i = 1; i < profileSamples.length; i += 1) {
      if (clampedS <= profileSamples[i].s) {
        const a = profileSamples[i - 1];
        const b = profileSamples[i];
        const span = Math.max(1e-9, b.s - a.s);
        const t = (clampedS - a.s) / span;
        return a.halfW + (b.halfW - a.halfW) * t;
      }
    }
    return profileSamples[profileSamples.length - 1]?.halfW ?? m * 0.4;
  };

  const INT_STEPS = 400;
  const ds = genWholeDepth / INT_STEPS;
  const cumArea: number[] = new Array(INT_STEPS + 1);
  cumArea[0] = 0;
  let prevW = 2 * sampleHalfWidthAtS(0);
  for (let i = 1; i <= INT_STEPS; i += 1) {
    const curW = 2 * sampleHalfWidthAtS(i * ds);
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
          cumH = ((i - 1) + frac) * ds;
          break;
        }
      }
    }
    const incH = Math.max(0, cumH - prevCumH);
    const passArea = Math.max(0, targetCumArea - prevCumArea);
    const machiningDia = isInternal
      ? targetMetrics.tipDiameter + 2 * cumH
      : targetMetrics.tipDiameter - 2 * cumH;

    equalAreaPasses.push({
      pass: k,
      incrementalDepthMm: round3(incH),
      cumulativeDepthMm: round3(cumH),
      machiningDiaMm: round3(machiningDia),
      passAreaMm2: round3(passArea),
      cumulativeAreaMm2: round3(targetCumArea),
      areaPercent: Math.round((passArea / totalCutAreaMm2) * 1000) / 10,
      cutterWidthAtDepthMm: round3(2 * sampleHalfWidthAtS(cumH)),
    });
    prevCumH = cumH;
    prevCumArea = targetCumArea;
  }

  const passDepths = equalAreaPasses.map((p) => p.cumulativeDepthMm);

  return {
    pitchRadius: rp,
    baseRadius: rb,
    tipRadius: rTip,
    genRootRadius,
    targetRootRadius,
    genTifRadius,
    targetTifRadius,
    genRootDia: round3(genRootDia),
    targetRootDia: round3(targetMetrics.rootDiameter),
    deltaRootDia: round3(genRootDia - targetMetrics.rootDiameter),
    genTipDia: round3(targetMetrics.tipDiameter),
    genWholeDepth: round3(genWholeDepth),
    targetWholeDepth: round3(targetWholeDepth),
    genToothThicknessNormal: round3(genToothThicknessNormal),
    targetToothThicknessNormal: round3(targetToothThicknessNormal),
    genSpaceWidthNormal: round3(genSpaceWidthNormal),
    actualStockPerFlank: round3(actualStockPerFlank),
    genOverPin: round3(genOverPin),
    targetOverPin: round3(targetOverPin),
    deltaOverPin: round3(genOverPin - targetOverPin),
    measurePinDia: round3(measurePinDia),
    genSpanWk: round3(genSpanWk),
    targetSpanWk: round3(targetSpanWk),
    deltaSpanWk: round3(genSpanWk - targetSpanWk),
    spanTeethK,
    minRootFilletRadius: round3(minRootFilletRadius),
    faceWidth: Math.max(4, Number(gearSpecs.faceWidth) || 20),
    transversePitch: Math.PI * mt,
    generatedSectorPath: genCurve.sectorPath,
    targetSectorPath: targetCurve.sectorPath,
    cutterOutlineAtFullDepth,
    stockPolygons,
    tifPointRight: genCurve.tifPointRight,
    rootBottomPoint: genCurve.rootBottom,
    passDepths,
    equalAreaPasses,
    totalCutAreaMm2: round3(totalCutAreaMm2),
  };
}

/* ============================================================================
   2. BEVEL CUTTING (Face Milling / Face Hobbing / Formate)
   ============================================================================ */

export interface BevelSimulationResult {
  // Member & Pinion Face-Mill OB/IB single-side cutting metadata
  memberType: BevelMemberType;
  isPinionFaceMill: boolean;
  activeFlankMode: 'BOTH' | 'OB' | 'IB';
  activeBladeAngleDeg: number;
  activeRadialOffsetMm: number;
  // Cone & macro bevel parameters
  pitchConeAngleDeg: number;
  faceConeAngleDeg: number;
  rootConeAngleDeg: number;
  outerConeDistance: number;
  meanConeDistance: number;
  innerConeDistance: number;
  faceWidth: number;
  outerModule: number;
  meanModule: number;
  virtualTeethMean: number;
  // Mean transverse virtual radii (for cross-section tooth space)
  meanPitchRadius: number;
  meanBaseRadius: number;
  meanTipRadius: number;
  genMeanRootRadius: number;
  targetMeanRootRadius: number;
  // Inspection & expected results
  targetWholeDepth: number;
  genWholeDepth: number;
  deltaWholeDepth: number;
  targetMeanChordalThickness: number;
  genMeanChordalThickness: number;
  deltaChordalThickness: number;
  toeSlotWidth: number;
  meanSlotWidth: number;
  heelSlotWidth: number;
  actualStockPerFlank: number;
  cutterRadiusMm: number;
  spiralAngleDeg: number;
  handOfSpiral: 'RH' | 'LH';
  bladeEdgeRadius: number;
  outerPitchDia: number;
  outerTipDia: number;
  // Geometry in virtual mean transverse frame (origin at virtual center, +Y through tooth space)
  generatedSectorPath: Point2D[];
  targetSectorPath: Point2D[];
  innerBladeOutline: Point2D[];
  outerBladeOutline: Point2D[];
  combinedBladeOutline: Point2D[];
  stockPolygons: Point2D[][];
  rootBottomPoint: Point2D;
}

export function createRecommendedBevelSpecs(
  gearType: GearType,
  specs: GearDesignSpecs,
  cutType: HobCutType = 'finishing',
  customStock?: number,
  memberType?: BevelMemberType,
  cutterMethod?: BevelCutterMethod,
  pinionFlankMode: BevelPinionFlankMode = 'OB'
): BevelToolSpecs {
  const m = Math.max(0.2, Number(specs.module) || 2.5);
  const z1 = Math.max(6, Math.round(Number(specs.teeth) || 20));
  const z2 = Math.max(6, Math.round(Number(specs.mateTeeth) || Math.max(z1, 30)));
  const sigmaDeg = clamp(Number(specs.shaftAngle) || 90, 20, 160);
  const sigmaRad = sigmaDeg * DEG;

  const autoPitchDeg =
    Math.atan(Math.sin(sigmaRad) / Math.max(0.05, z2 / z1 + Math.cos(sigmaRad))) * RAD;
  const pitchConeAngle = Number(specs.bevelSpecs?.pitchAngleDeg) || autoPitchDeg;
  const d1 = m * z1;
  const autoRe = d1 / Math.max(0.12, 2 * Math.sin(pitchConeAngle * DEG));
  const outerConeDistance = Number(specs.bevelSpecs?.outerConeDistance) || autoRe;
  const faceWidth = clamp(
    Number(specs.faceWidth) || outerConeDistance * 0.28,
    m * 2,
    outerConeDistance * 0.42
  );

  const metrics = calculateGearMetrics(gearType, specs);
  const wholeDepth = Math.max(m * 1.6, (metrics.addendum || m) + (metrics.dedendum || 1.25 * m));
  const dedAngleDeg = Math.atan((metrics.dedendum || 1.25 * m) / Math.max(5, outerConeDistance)) * RAD;
  const rootConeAngle =
    Number(specs.bevelSpecs?.rootAngleDeg) || Math.max(5, pitchConeAngle - dedAngleDeg);

  // Cutter radius from gear bevelSpecs if present, otherwise standard Gleason inch/mm sizing (~0.95–1.25 * Rm)
  let cutterRadius = outerConeDistance * 0.9;
  if (specs.bevelSpecs?.cutterRadius && specs.bevelSpecs.cutterRadius > 0) {
    cutterRadius =
      specs.bevelSpecs.cutterRadiusUnit === 'inch'
        ? inToMm(specs.bevelSpecs.cutterRadius)
        : specs.bevelSpecs.cutterRadius;
  } else {
    // Snap to common Gleason cutter radii (mm): 38.1 (1.5"), 50.8 (2"), 63.5 (2.5"), 76.2 (3"), 95.25 (3.75"), 114.3 (4.5"), 152.4 (6")
    const standardRadii = [38.1, 50.8, 63.5, 76.2, 95.25, 114.3, 152.4, 203.2];
    cutterRadius = standardRadii.reduce((best, cand) =>
      Math.abs(cand - outerConeDistance * 0.95) < Math.abs(best - outerConeDistance * 0.95)
        ? cand
        : best
    );
  }

  const alpha = clamp(Number(specs.pressureAngle) || 20, 12, 35);
  const spiralAngle = clamp(Math.abs(Number(specs.helixAngle) || 35), 0, 50);
  const stock =
    customStock !== undefined
      ? Math.max(0, customStock)
      : computeRecommendedStockByModule(m);
  const effStock = cutType === 'roughing' ? stock : 0;

  const meanRatio = Math.max(0.55, 1 - faceWidth / (2 * Math.max(5, outerConeDistance)));
  const meanModule = m * meanRatio;
  const meanSpace = (Math.PI * meanModule) / 2;
  const pointWidth = Math.max(
    0.25,
    meanSpace - 2 * (wholeDepth * 0.55) * Math.tan(alpha * DEG) - 2 * effStock
  );

  let edgeRadius = m * 0.25;
  if (specs.bevelSpecs?.minWheelEdgeRadius && specs.bevelSpecs.minWheelEdgeRadius > 0) {
    edgeRadius =
      specs.bevelSpecs.minWheelEdgeRadiusUnit === 'inch'
        ? inToMm(specs.bevelSpecs.minWheelEdgeRadius)
        : specs.bevelSpecs.minWheelEdgeRadius;
  }

  const resolvedMemberType: BevelMemberType =
    memberType ?? (z1 <= z2 ? 'PINION' : 'GEAR');
  const resolvedCutterMethod: BevelCutterMethod =
    cutterMethod ?? (spiralAngle >= 5 ? 'FACE_MILLING' : 'FORMATE');
  const roundedRc = round3(cutterRadius);

  return {
    memberType: resolvedMemberType,
    pinionFlankMode,
    cutterMethod: resolvedCutterMethod,
    cutType,
    stockPerFlank: round3(stock),
    cutterRadius: roundedRc,
    obCutterRadius: roundedRc,
    ibCutterRadius: roundedRc,
    bladeGroups: cutterRadius <= 55 ? 8 : cutterRadius <= 85 ? 12 : 16,
    innerBladeAngle: round3(alpha),
    outerBladeAngle: round3(alpha),
    pointWidth: round3(pointWidth),
    edgeRadius: round3(clamp(edgeRadius, 0.08, m * 0.5)),
    cuttingDepth: round3(wholeDepth),
    spiralAngle: round3(spiralAngle),
    handOfSpiral: specs.bevelSpecs?.handOfSpiral === 'LH' ? 'LH' : 'RH',
    pitchConeAngle: round3(pitchConeAngle),
    rootConeAngle: round3(rootConeAngle),
    outerConeDistance: round3(outerConeDistance),
    faceWidth: round3(faceWidth),
    radialOffset: 0,
    obRadialOffset: 0,
    ibRadialOffset: 0,
    autoSyncBlade: true,
  };
}

export function simulateBevelCutting(
  bevelSpecs: BevelToolSpecs,
  gearType: GearType,
  gearSpecs: GearDesignSpecs
): BevelSimulationResult {
  const outerModule = Math.max(0.2, Number(gearSpecs.module) || 2.5);
  const z = Math.max(6, Math.round(Number(gearSpecs.teeth) || 20));
  const pitchConeAngleDeg = clamp(Number(bevelSpecs.pitchConeAngle) || 35, 8, 82);
  const pitchConeRad = pitchConeAngleDeg * DEG;

  const outerPitchDia = outerModule * z;
  const outerConeDistance = Math.max(
    outerPitchDia * 0.55,
    Number(bevelSpecs.outerConeDistance) || outerPitchDia / Math.max(0.12, 2 * Math.sin(pitchConeRad))
  );
  const faceWidth = clamp(
    Number(bevelSpecs.faceWidth) || outerConeDistance * 0.28,
    outerModule * 1.5,
    outerConeDistance * 0.55
  );
  const meanConeDistance = Math.max(outerConeDistance * 0.5, outerConeDistance - faceWidth / 2);
  const innerConeDistance = Math.max(outerConeDistance * 0.3, outerConeDistance - faceWidth);

  const meanRatio = meanConeDistance / outerConeDistance;
  const innerRatio = innerConeDistance / outerConeDistance;
  const meanModule = outerModule * meanRatio;

  const targetMetrics = calculateGearMetrics(gearType, gearSpecs);
  const addendumOuter = Math.max(0.3 * outerModule, targetMetrics.addendum || outerModule);
  const dedendumOuter = Math.max(0.4 * outerModule, targetMetrics.dedendum || 1.25 * outerModule);
  const targetWholeDepth = addendumOuter + dedendumOuter;

  const faceAngleAuto =
    pitchConeAngleDeg + Math.atan(addendumOuter / Math.max(5, outerConeDistance)) * RAD;
  const faceConeAngleDeg = Number(gearSpecs.bevelSpecs?.faceAngleDeg) || faceAngleAuto;
  const rootConeAngleDeg = clamp(
    Number(bevelSpecs.rootConeAngle) ||
      pitchConeAngleDeg - Math.atan(dedendumOuter / Math.max(5, outerConeDistance)) * RAD,
    2,
    pitchConeAngleDeg - 0.5
  );

  const memberType: BevelMemberType = bevelSpecs.memberType === 'GEAR' ? 'GEAR' : 'PINION';
  const isPinionFaceMill =
    memberType === 'PINION' && bevelSpecs.cutterMethod === 'FACE_MILLING';
  const activeFlankMode: 'BOTH' | 'OB' | 'IB' = isPinionFaceMill
    ? bevelSpecs.pinionFlankMode === 'IB'
      ? 'IB'
      : 'OB'
    : 'BOTH';

  const baseRadialOffset = Number(bevelSpecs.radialOffset) || 0;
  const activeRadialOffsetMm =
    activeFlankMode === 'OB'
      ? Number.isFinite(Number(bevelSpecs.obRadialOffset))
        ? Number(bevelSpecs.obRadialOffset)
        : baseRadialOffset
      : activeFlankMode === 'IB'
      ? Number.isFinite(Number(bevelSpecs.ibRadialOffset))
        ? Number(bevelSpecs.ibRadialOffset)
        : baseRadialOffset
      : baseRadialOffset;

  const baseCutterRadius = Math.max(10, Number(bevelSpecs.cutterRadius) || 76.2);
  const activeCutterRadiusMm =
    activeFlankMode === 'OB'
      ? Math.max(10, Number(bevelSpecs.obCutterRadius) || baseCutterRadius)
      : activeFlankMode === 'IB'
      ? Math.max(10, Number(bevelSpecs.ibCutterRadius) || baseCutterRadius)
      : baseCutterRadius;

  const effStock =
    bevelSpecs.cutType === 'roughing' ? Math.max(0, Number(bevelSpecs.stockPerFlank) || 0) : 0;

  const genWholeDepth = Math.max(
    outerModule * 0.8,
    (Number(bevelSpecs.cuttingDepth) || targetWholeDepth) - activeRadialOffsetMm
  );

  // Mean section virtual spur gear (Tredgold approximation)
  const spiralAngleDeg = clamp(Math.abs(Number(bevelSpecs.spiralAngle) || 0), 0, 50);
  const cosBetaM = Math.max(0.35, Math.cos(spiralAngleDeg * DEG));
  const cosDelta = Math.max(0.18, Math.cos(pitchConeRad));
  const virtualTeethMean = Math.max(8, z / (cosDelta * cosBetaM * cosBetaM * cosBetaM));
  const meanPitchRadius = (meanModule * virtualTeethMean) / 2;

  const alphaInDeg = clamp(Number(bevelSpecs.innerBladeAngle) || 20, 10, 40);
  const alphaOutDeg = clamp(Number(bevelSpecs.outerBladeAngle) || 20, 10, 40);
  const avgAlphaRad = ((alphaInDeg + alphaOutDeg) / 2) * DEG;
  const activeBladeAngleDeg =
    activeFlankMode === 'OB'
      ? alphaOutDeg
      : activeFlankMode === 'IB'
      ? alphaInDeg
      : (alphaInDeg + alphaOutDeg) / 2;

  const meanBaseRadius = meanPitchRadius * Math.cos(avgAlphaRad);
  const meanAddendum = addendumOuter * meanRatio;
  const meanDedendumTarget = dedendumOuter * meanRatio;
  const meanDedendumGen = Math.max(meanModule * 0.5, genWholeDepth * meanRatio - meanAddendum);

  const meanTipRadius = meanPitchRadius + meanAddendum;
  const targetMeanRootRadius = Math.max(meanPitchRadius * 0.45, meanPitchRadius - meanDedendumTarget);
  const genMeanRootRadius = Math.max(meanPitchRadius * 0.45, meanPitchRadius - meanDedendumGen);

  // Mean normal chordal thickness (target vs generated)
  const targetMeanChordalThickness =
    Number(gearSpecs.bevelSpecs?.normalChordalThickness) ||
    Math.max(0.2, (targetMetrics.toothThickness || (Math.PI * outerModule) / 2) * meanRatio * cosBetaM);
  const infeedThickDelta =
    activeFlankMode === 'BOTH'
      ? 2 * activeRadialOffsetMm * Math.tan(avgAlphaRad)
      : activeRadialOffsetMm * Math.tan(activeBladeAngleDeg * DEG);
  const stockContribution = activeFlankMode === 'BOTH' ? 2 * effStock : effStock;
  const genMeanChordalThickness = clamp(
    targetMeanChordalThickness + stockContribution + infeedThickDelta,
    0.15,
    Math.PI * meanModule * 0.88
  );
  const actualStockPerFlank =
    activeFlankMode === 'BOTH'
      ? (genMeanChordalThickness - targetMeanChordalThickness) / 2
      : genMeanChordalThickness - targetMeanChordalThickness;

  const meanPitchNormal = Math.PI * meanModule * cosBetaM;
  const targetMeanSpace = Math.max(0.2, meanPitchNormal - targetMeanChordalThickness);
  const genMeanSpace = Math.max(0.2, meanPitchNormal - genMeanChordalThickness);

  // Slot width across Toe / Mean / Heel (tapered for Face Milling, parallel for Face Hobbing)
  const isParallelDepth = bevelSpecs.cutterMethod === 'FACE_HOBBING';
  const toeSlotWidth = isParallelDepth ? genMeanSpace * 0.94 : genMeanSpace * (innerRatio / meanRatio);
  const heelSlotWidth = isParallelDepth ? genMeanSpace * 1.04 : genMeanSpace * (1 / meanRatio);

  // Build tooth space cross-section at Mean Cone Distance (straight-flank / slight octoid curvature)
  const buildBevelSpaceCurve = (
    rRoot: number,
    halfSpaceAtPitch: number,
    aLeftRad: number,
    aRightRad: number,
    cornerR: number
  ): {
    sectorPath: Point2D[];
    leftFlank: Point2D[];
    rightFlank: Point2D[];
  } => {
    const hAdd = meanTipRadius - meanPitchRadius;
    const hDed = meanPitchRadius - rRoot;
    const steps = 16;

    const rightFlank: Point2D[] = [];
    const leftFlank: Point2D[] = [];
    const filletH = Math.min(cornerR * 0.7, hDed * 0.25);

    for (let i = 0; i <= steps; i += 1) {
      const yRel = -hDed + filletH + ((hAdd + hDed - filletH) * i) / steps;
      const y = meanPitchRadius + yRel;
      // Subtle octoid curve modulation
      const octoid = 0.012 * meanModule * Math.pow(yRel / Math.max(0.5, hAdd + hDed), 2);
      const xR = Math.max(0.05, halfSpaceAtPitch + yRel * Math.tan(aRightRad) + octoid);
      const xL = Math.max(0.05, halfSpaceAtPitch + yRel * Math.tan(aLeftRad) + octoid);
      rightFlank.push({ x: xR, y });
      leftFlank.push({ x: -xL, y });
    }

    const rRootRightX = Math.max(0.03, rightFlank[0].x - filletH * 0.55);
    const rRootLeftX = Math.max(0.03, -leftFlank[0].x - filletH * 0.55);

    const rightFillet: Point2D[] = [
      { x: rRootRightX, y: rRoot },
      { x: (rRootRightX + rightFlank[0].x) * 0.55, y: rRoot + filletH * 0.25 },
      rightFlank[0],
    ];
    const leftFillet: Point2D[] = [
      leftFlank[0],
      { x: -(rRootLeftX + -leftFlank[0].x) * 0.55, y: rRoot + filletH * 0.25 },
      { x: -rRootLeftX, y: rRoot },
    ];

    const tipSpan = Math.max(meanPitchNormal * 0.85, rightFlank[rightFlank.length - 1].x * 1.9);
    const leftTip: Point2D[] = [
      { x: -tipSpan, y: meanTipRadius },
      leftFlank[leftFlank.length - 1],
    ];
    const rightTip: Point2D[] = [
      rightFlank[rightFlank.length - 1],
      { x: tipSpan, y: meanTipRadius },
    ];

    const sectorPath: Point2D[] = [
      ...leftTip,
      ...leftFlank.slice().reverse(),
      ...leftFillet.slice(1),
      { x: 0, y: rRoot },
      ...rightFillet,
      ...rightFlank.slice(1),
      ...rightTip.slice(1),
    ];

    return { sectorPath, leftFlank, rightFlank };
  };

  const bladeEdgeRadius = Math.max(0.05, Number(bevelSpecs.edgeRadius) || outerModule * 0.25);
  const targetSpace = buildBevelSpaceCurve(
    targetMeanRootRadius,
    targetMeanSpace / 2,
    avgAlphaRad,
    avgAlphaRad,
    bladeEdgeRadius
  );
  const genSpace = buildBevelSpaceCurve(
    genMeanRootRadius,
    genMeanSpace / 2,
    alphaInDeg * DEG,
    alphaOutDeg * DEG,
    bladeEdgeRadius
  );

  // Stock allowance polygons (for single-side OB/IB Pinion Face Mill, shade only the active cutting flank)
  const stockPolygons: Point2D[][] = [];
  if (effStock > 0.002 || Math.abs(actualStockPerFlank) > 0.003) {
    if (activeFlankMode === 'BOTH' || activeFlankMode === 'OB') {
      stockPolygons.push([...genSpace.rightFlank, ...targetSpace.rightFlank.slice().reverse()]);
    }
    if (activeFlankMode === 'BOTH' || activeFlankMode === 'IB') {
      stockPolygons.push([...genSpace.leftFlank, ...targetSpace.leftFlank.slice().reverse()]);
    }
  }

  // Build Inner Blade (left flank cutting) and Outer Blade (right flank cutting) + combined form blade outline
  const bladeTopY = meanTipRadius + Math.max(meanModule * 1.25, 2.2);
  const halfPw = Math.max(0.08, (Number(bevelSpecs.pointWidth) || genMeanSpace * 0.45) / 2);
  const rTopFlank = genSpace.rightFlank[genSpace.rightFlank.length - 1];
  const lTopFlank = genSpace.leftFlank[genSpace.leftFlank.length - 1];

  const innerBladeOutline: Point2D[] = [
    { x: -halfPw * 0.15, y: bladeTopY },
    { x: lTopFlank.x - meanModule * 0.32, y: bladeTopY },
    { x: lTopFlank.x - meanModule * 0.12, y: meanTipRadius + meanModule * 0.2 },
    ...genSpace.leftFlank.slice().reverse(),
    { x: -Math.min(halfPw, -genSpace.leftFlank[0].x), y: genMeanRootRadius },
    { x: -halfPw * 0.15, y: genMeanRootRadius },
  ];

  const outerBladeOutline: Point2D[] = [
    { x: halfPw * 0.15, y: genMeanRootRadius },
    { x: Math.min(halfPw, genSpace.rightFlank[0].x), y: genMeanRootRadius },
    ...genSpace.rightFlank,
    { x: rTopFlank.x + meanModule * 0.12, y: meanTipRadius + meanModule * 0.2 },
    { x: rTopFlank.x + meanModule * 0.32, y: bladeTopY },
    { x: halfPw * 0.15, y: bladeTopY },
  ];

  const combinedBladeOutline: Point2D[] = [
    { x: lTopFlank.x - meanModule * 0.35, y: bladeTopY },
    { x: lTopFlank.x - meanModule * 0.12, y: meanTipRadius + meanModule * 0.2 },
    ...genSpace.leftFlank.slice().reverse(),
    { x: -Math.min(halfPw, -genSpace.leftFlank[0].x), y: genMeanRootRadius },
    { x: Math.min(halfPw, genSpace.rightFlank[0].x), y: genMeanRootRadius },
    ...genSpace.rightFlank,
    { x: rTopFlank.x + meanModule * 0.12, y: meanTipRadius + meanModule * 0.2 },
    { x: rTopFlank.x + meanModule * 0.35, y: bladeTopY },
  ];

  const outerTipDia = outerPitchDia + 2 * addendumOuter * Math.cos(pitchConeRad);

  return {
    memberType,
    isPinionFaceMill,
    activeFlankMode,
    activeBladeAngleDeg: round3(activeBladeAngleDeg),
    activeRadialOffsetMm: round3(activeRadialOffsetMm),
    pitchConeAngleDeg: round3(pitchConeAngleDeg),
    faceConeAngleDeg: round3(faceConeAngleDeg),
    rootConeAngleDeg: round3(rootConeAngleDeg),
    outerConeDistance: round3(outerConeDistance),
    meanConeDistance: round3(meanConeDistance),
    innerConeDistance: round3(innerConeDistance),
    faceWidth: round3(faceWidth),
    outerModule: round3(outerModule),
    meanModule: round3(meanModule),
    virtualTeethMean: round3(virtualTeethMean),
    meanPitchRadius,
    meanBaseRadius,
    meanTipRadius,
    genMeanRootRadius,
    targetMeanRootRadius,
    targetWholeDepth: round3(targetWholeDepth),
    genWholeDepth: round3(genWholeDepth),
    deltaWholeDepth: round3(genWholeDepth - targetWholeDepth),
    targetMeanChordalThickness: round3(targetMeanChordalThickness),
    genMeanChordalThickness: round3(genMeanChordalThickness),
    deltaChordalThickness: round3(genMeanChordalThickness - targetMeanChordalThickness),
    toeSlotWidth: round3(toeSlotWidth),
    meanSlotWidth: round3(genMeanSpace),
    heelSlotWidth: round3(heelSlotWidth),
    actualStockPerFlank: round3(actualStockPerFlank),
    cutterRadiusMm: round3(activeCutterRadiusMm),
    spiralAngleDeg: round3(spiralAngleDeg),
    handOfSpiral: bevelSpecs.handOfSpiral === 'LH' ? 'LH' : 'RH',
    bladeEdgeRadius: round3(bladeEdgeRadius),
    outerPitchDia: round3(outerPitchDia),
    outerTipDia: round3(outerTipDia),
    generatedSectorPath: genSpace.sectorPath,
    targetSectorPath: targetSpace.sectorPath,
    innerBladeOutline,
    outerBladeOutline,
    combinedBladeOutline,
    stockPolygons,
    rootBottomPoint: { x: 0, y: genMeanRootRadius },
  };
}
