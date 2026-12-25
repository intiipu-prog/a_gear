import {
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  HobCutType,
  HobToolSpecs,
  ToolLinkedGearSnapshot,
} from '../types/gear';
import { calcOverPinFromThickness, calculateGearMetrics, inv } from './gearMath';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface Point2D {
  x: number;
  y: number;
}

export interface HobSimulationResult {
  // Reference circles (mm)
  pitchRadius: number;
  baseRadius: number;
  tipRadius: number;
  genRootRadius: number;
  targetRootRadius: number;
  genTifRadius: number;
  targetTifRadius: number;
  // Generated inspection dimensions (mm)
  genRootDia: number;
  targetRootDia: number;
  deltaRootDia: number;
  genTipDia: number;
  genTifDia: number;
  targetTifDia: number;
  deltaTifDia: number;
  genWholeDepth: number;
  genToothThicknessNormal: number;
  targetToothThicknessNormal: number;
  genSpaceWidthNormal: number;
  actualStockPerFlank: number; // (s_gen - s_target) / 2
  genOverPin: number;
  targetOverPin: number;
  deltaOverPin: number;
  measurePinDia: number;
  genSpanWk: number;
  targetSpanWk: number;
  deltaSpanWk: number;
  spanTeethK: number;
  tipToothThickness: number;
  minRootFilletRadius: number;
  hasUndercut: boolean;
  undercutAmount: number;
  protuberanceDepth: number;
  effectiveHobPitchDia: number;
  calculatedLeadAngleDeg: number;
  // Geometry in gear coordinate frame (origin at gear center, +Y along center tooth space)
  generatedSectorPath: Point2D[];
  targetSectorPath: Point2D[];
  // Single space right-flank curves for precision callouts
  genFlankPoints: Point2D[];
  genFilletPoints: Point2D[];
  tifPointRight: Point2D;
  rootBottomPoint: Point2D;
  // Shaded stock polygons (between rough generated flanks and finished target flanks)
  stockPolygons: Point2D[][];
  // HOB basic rack cutter geometry in stationary frame at rollAngle = 0 (3 teeth wide)
  hobRackOutline: Point2D[];
  // Single central generating cutter tooth (for full entry-to-exit sweep animation)
  singleHobToothOutline: Point2D[];
  hobPitchLineY: number;
  hobRadialOffset: number;
  maxRollAngleRad: number;
  contactRollAngleRad: number;
  entryExitRollAngleRad: number;
  transversePitch: number;
  transversePressureAngleDeg: number;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/**
 * Standard DIN 3972 / JIS B 4354 recommended hob outer diameter, bore, length, and gashes by module.
 */
function recommendHobBodyByModule(m: number): {
  outerDia: number;
  boreDia: number;
  hobLength: number;
  gashes: number;
} {
  if (m <= 1.0) return { outerDia: 50, boreDia: 22, hobLength: 50, gashes: 12 };
  if (m <= 1.5) return { outerDia: 60, boreDia: 22, hobLength: 60, gashes: 12 };
  if (m <= 2.25) return { outerDia: 70, boreDia: 27, hobLength: 70, gashes: 12 };
  if (m <= 3.0) return { outerDia: 80, boreDia: 27, hobLength: 80, gashes: 12 };
  if (m <= 4.0) return { outerDia: 90, boreDia: 32, hobLength: 90, gashes: 12 };
  if (m <= 5.0) return { outerDia: 100, boreDia: 32, hobLength: 100, gashes: 10 };
  if (m <= 6.5) return { outerDia: 115, boreDia: 40, hobLength: 115, gashes: 10 };
  if (m <= 8.0) return { outerDia: 130, boreDia: 40, hobLength: 130, gashes: 10 };
  const outerDia = Math.round((m * 14 + 35) / 5) * 5;
  return {
    outerDia,
    boreDia: outerDia >= 150 ? 50 : 40,
    hobLength: Math.round((outerDia * 1.1) / 5) * 5,
    gashes: 10,
  };
}

export function computeRecommendedHobLeadAngle(
  moduleVal: number,
  starts: number,
  outerDia: number,
  hobAddendum: number
): number {
  const m = Math.max(0.1, moduleVal);
  const z0 = Math.max(1, Math.round(starts));
  const d0 = Math.max(m * z0 + 2, outerDia - 2 * hobAddendum);
  const ratio = Math.min(0.85, (m * z0) / d0);
  return round3(Math.asin(ratio) * RAD);
}

export function computeRecommendedStockByModule(moduleVal: number): number {
  if (moduleVal <= 1.25) return 0.05;
  if (moduleVal <= 2.5) return 0.08;
  if (moduleVal <= 4.5) return 0.1;
  return 0.12;
}

/**
 * 돌출 높이(h_pr) 입력 시 프로튜버런스 돌출량(pr) 추천값 산출 (mm)
 * - 연삭 여유(STOCK)가 설정된 경우 STOCK + 0.03 mm (연삭 단차 방지 여유)를 우선 기준으로 하고,
 * - STOCK이 0이면 모듈/돌출높이 비례값으로 산출한 뒤,
 * - 입력된 돌출 높이 h_pr에서 공구 압력각 α₀ 대비 과도한 경사(α_pr < 6°)가 되지 않도록 기하 한계로 보정합니다.
 */
export function computeRecommendedProtuberanceByHeight(
  protuberanceHeight: number,
  moduleVal: number,
  pressureAngleDeg = 20,
  stockPerFlank = 0
): number {
  const hPr = Math.max(0, protuberanceHeight || 0);
  if (hPr <= 0) return 0;
  const m = Math.max(0.2, moduleVal || 2);
  const alphaRad = (Math.max(10, Math.min(45, pressureAngleDeg || 20)) * Math.PI) / 180;
  const minRampAngleRad = (6 * Math.PI) / 180;
  const geomMax = Math.max(
    0.015,
    hPr * Math.max(0.1, Math.tan(alphaRad) - Math.tan(minRampAngleRad))
  );
  const stockTarget =
    stockPerFlank > 1e-4 ? stockPerFlank + 0.03 : Math.max(0.025 * m, hPr * 0.12);
  const clamped = Math.min(geomMax, Math.max(0.015, Math.min(0.35, stockTarget)));
  return Math.round(clamped * 200) / 200;
}

export function computeHobToothThicknessForCut(
  moduleVal: number,
  backlashMm: number,
  cutType: HobCutType,
  stockPerFlank: number
): number {
  const m = Math.max(0.1, moduleVal);
  const jt = Math.max(0, backlashMm || 0);
  const basePitchThickness = (Math.PI * m) / 2 + jt / 2;
  if (cutType === 'roughing') {
    const stock = Math.max(0, stockPerFlank || 0);
    return Math.round(Math.max(m * 0.25, basePitchThickness - 2 * stock) * 10000) / 10000;
  }
  return Math.round(basePitchThickness * 10000) / 10000;
}

export function createLinkedGearSnapshot(
  part: GearPart,
  element: GearElement
): ToolLinkedGearSnapshot {
  const metrics = calculateGearMetrics(element.gearType, element.specs);
  return {
    partId: part.id,
    partNumber: part.partNumber || '',
    gearName: part.gearName,
    elementId: element.id,
    elementLabel: element.label,
    gearType: element.gearType,
    module: element.specs.module,
    teeth: element.specs.teeth,
    pressureAngle: element.specs.pressureAngle,
    helixAngle: element.specs.helixAngle,
    profileShift: element.specs.profileShift,
    faceWidth: element.specs.faceWidth,
    pitchDia: round3(metrics.pitchDiameter),
    outerDia: round3(metrics.tipDiameter),
    rootDia: round3(metrics.rootDiameter),
    baseDia: round3(metrics.baseDiameter),
    tifDia: round3(metrics.formDiameter),
    toothThickness: round3(metrics.toothThickness),
    measurePinDia: round3(metrics.measurePinDia),
  };
}

export function recommendShaperCutterDefaults(
  gearType: GearType,
  specs: GearDesignSpecs,
  hobAddendum?: number
): {
  shaperCutterType: 'disc' | 'shank' | 'bell';
  shaperTeeth: number;
  shaperTopAngle: number;
  shaperSideClearance: number;
  shaperReliefStroke: number;
  outerDia: number;
  boreDia: number;
  cutterWidth: number;
} {
  const m = Math.max(0.2, Number(specs.module) || 2);
  const zGear = Math.max(10, Math.round(Number(specs.teeth) || 24));
  const betaRad = ((Number(specs.helixAngle) || 0) * Math.PI) / 180;
  const cosBeta = Math.max(0.5, Math.cos(betaRad));
  const mt = m / cosBeta;
  const isInternal = gearType === '스플라인(IN)';

  // Standard DIN 1825 / 1828 pinion shaper cutter nominal pitch diameters (~75..125mm external, smaller for internal)
  let shaperTeeth: number;
  let shaperCutterType: 'disc' | 'shank' | 'bell';

  if (isInternal) {
    // Keep z0 safely below internal gear teeth (z_w - z_0 >= 8..10) to avoid trochoidal tip interference
    const maxSafeZ = Math.max(10, zGear - Math.max(8, Math.round(zGear * 0.28)));
    shaperTeeth = Math.max(10, Math.min(maxSafeZ, Math.round(zGear * 0.56)));
    const estPitchD = shaperTeeth * mt;
    shaperCutterType = estPitchD < 48 ? 'shank' : 'disc';
  } else {
    const targetPitchD = m <= 1.25 ? 64 : m <= 2.5 ? 76 : m <= 4.0 ? 100 : 125;
    shaperTeeth = Math.max(14, Math.min(54, Math.round(targetPitchD / mt)));
    shaperCutterType = shaperTeeth * mt < 44 ? 'shank' : 'disc';
  }

  const pitchDia = shaperTeeth * mt;
  const ha0 = typeof hobAddendum === 'number' && hobAddendum > 0 ? hobAddendum : 1.25 * m;
  const outerDia = round3(pitchDia + 2 * ha0);
  const boreDia =
    shaperCutterType === 'shank'
      ? Math.max(12, Math.min(40, Math.round(pitchDia * 0.52)))
      : pitchDia < 65
        ? 22
        : pitchDia < 95
          ? 31.75
          : 44.45;
  const cutterWidth =
    shaperCutterType === 'shank'
      ? Math.max(14, Math.min(36, Math.round(m * 6.5 + 6)))
      : Math.max(18, Math.min(44, Math.round(m * 5.5 + 10)));

  return {
    shaperCutterType,
    shaperTeeth,
    shaperTopAngle: 5.0,
    shaperSideClearance: 2.0,
    shaperReliefStroke: 0.5,
    outerDia,
    boreDia,
    cutterWidth,
  };
}

export function createRecommendedHobSpecs(
  gearType: GearType,
  specs: GearDesignSpecs,
  cutType: HobCutType = 'finishing',
  customStock?: number
): HobToolSpecs {
  const m = Math.max(0.1, Number(specs.module) || 2);
  const alpha = Math.max(10, Math.min(45, Number(specs.pressureAngle) || 20));
  const body = recommendHobBodyByModule(m);
  const metrics = calculateGearMetrics(gearType, specs);

  const isInternal = gearType === '스플라인(IN)';

  // Target gear dedendum from pitch circle + shift gives exact cutter addendum ha0
  // External: df = d + 2*x*m - 2*ha0  =>  ha0 = (d - df)/2 + x*m
  // Internal: df = d + 2*x*m + 2*ha0  =>  ha0 = (df - d)/2 - x*m
  const derivedHa0 = isInternal
    ? (metrics.rootDiameter - metrics.pitchDiameter) / 2 - (specs.profileShift || 0) * m
    : (metrics.pitchDiameter - metrics.rootDiameter) / 2 + (specs.profileShift || 0) * m;
  const hobAddendum = round3(
    Number.isFinite(derivedHa0) && derivedHa0 > 0.2 * m
      ? derivedHa0
      : (specs.dedendumCoef || 1.25) * m
  );

  // Cutter dedendum hf0 provides root clearance over the gear's tip
  const gearHa = isInternal
    ? (metrics.pitchDiameter - metrics.tipDiameter) / 2 + (specs.profileShift || 0) * m
    : (metrics.tipDiameter - metrics.pitchDiameter) / 2 - (specs.profileShift || 0) * m;
  const hobDedendum = round3(Math.max(1.15 * m, gearHa + 0.2 * m));

  // Tip radius bounded safely so left & right fillets never cross at the cutter tip
  const alphaRad = alpha * DEG;
  const stockPerFlank =
    cutType === 'roughing'
      ? round3(customStock !== undefined ? Math.max(0, customStock) : computeRecommendedStockByModule(m))
      : 0;

  const hobToothThickness = computeHobToothThicknessForCut(
    m,
    specs.backlash || 0,
    cutType,
    stockPerFlank
  );

  const halfTipWidth = hobToothThickness / 2 - hobAddendum * Math.tan(alphaRad);
  const maxSafeTipR = Math.max(0.05 * m, halfTipWidth / Math.max(0.15, Math.tan((Math.PI / 2 - alphaRad) / 2)));
  const rawTipR = (gearType.includes('스플라인') ? 0.3 : 0.35) * m;
  const tipRadius = round3(Math.min(rawTipR, maxSafeTipR * 0.9));

  const starts = cutType === 'roughing' ? 2 : 1;
  const hand: 'RH' | 'LH' = 'RH';
  const leadAngle = computeRecommendedHobLeadAngle(m, starts, body.outerDia, hobAddendum);
  const shaperDef = recommendShaperCutterDefaults(gearType, specs, hobAddendum);

  return {
    generatingKind: isInternal ? 'SKYVING' : 'HOB',
    cutType,
    stockPerFlank,
    module: round4(m),
    pressureAngle: round3(alpha),
    outerDia: body.outerDia,
    boreDia: body.boreDia,
    hobLength: body.hobLength,
    starts,
    gashes: body.gashes,
    hand,
    leadAngle,
    hobAddendum,
    hobDedendum,
    tipRadius,
    hobToothThickness,
    protuberance: 0,
    protuberanceHeight: 0,
    radialShift: 0,
    autoSyncThickness: true,
    shaperCutterType: shaperDef.shaperCutterType,
    shaperTeeth: shaperDef.shaperTeeth,
    shaperTopAngle: shaperDef.shaperTopAngle,
    shaperSideClearance: shaperDef.shaperSideClearance,
    shaperReliefStroke: shaperDef.shaperReliefStroke,
  };
}

/**
 * Generates one exact right half-profile of the gear tooth space in gear frame
 * (origin at gear center, +Y along tooth-space symmetry axis) via analytical rack enveloping.
 */
function generateSingleFlankByRackEnvelope(params: {
  rp: number;
  rb: number;
  ra: number;
  alphaTRad: number;
  s0t: number; // Hob tooth thickness in transverse plane (cuts gear space)
  ha0: number; // Hob addendum (depth from pitch line toward gear center)
  rhoA0: number; // Hob tip corner radius (in transverse plane)
  radialOffset: number; // x*m + radialShift (+ pulls hob outward / shallower root)
  protuberanceT: number; // Transverse protuberance flare at hob tip
  protuberanceH: number; // Height from hob tip where protuberance ramps
}): {
  filletPoints: Point2D[];
  flankPoints: Point2D[];
  combinedRight: Point2D[];
  tifPoint: Point2D;
  genRootRadius: number;
  genTifRadius: number;
  hasUndercut: boolean;
  undercutAmount: number;
  minRootFilletRadius: number;
} {
  const {
    rp,
    rb,
    ra,
    alphaTRad,
    s0t,
    ha0,
    rhoA0,
    radialOffset,
    protuberanceT,
    protuberanceH,
  } = params;

  const tanA = Math.tan(alphaTRad);
  const sinA = Math.sin(alphaTRad);
  const cosA = Math.cos(alphaTRad);
  const cotA = 1 / Math.max(1e-6, tanA);

  const genRootRadius = Math.max(0.5, rp + radialOffset - ha0);

  // Clamp tip radius so center X_c >= 0 (never overlaps symmetry axis of hob tooth)
  const hasProto = protuberanceT > 1e-4;
  const rawHalfTipFlat = s0t / 2 - ha0 * tanA + protuberanceT;
  const maxRho =
    rawHalfTipFlat > 0
      ? Math.min(ha0 * 0.48, rawHalfTipFlat / Math.max(0.15, (1 - sinA) / cosA))
      : 0.02;
  const rho = Math.max(0.01, Math.min(rhoA0, maxRho));

  const yTip = genRootRadius;
  const yCenter = yTip + rho;

  // Protuberance ramp geometry (when protuberanceT > 0):
  // Ramp connects outer tip-arc tangent point up to main flank at vProtoStart = ha0 - effProtoH
  const effProtoH = hasProto
    ? Math.min(ha0 * 0.85, Math.max(rho * (1 - sinA) + 0.08, protuberanceH || ha0 * 0.3))
    : 0;
  const vProtoStart = hasProto ? Math.max(0, ha0 - effProtoH) : ha0 - rho * (1 - sinA);
  const vAtNominalTan = ha0 - rho * (1 - sinA);
  const dvRampRaw = Math.max(0.05, vAtNominalTan - vProtoStart);
  const tanAlphaProto = hasProto
    ? Math.max(0.05, tanA - protuberanceT / dvRampRaw)
    : tanA;
  const alphaProto = hasProto ? Math.atan(tanAlphaProto) : alphaTRad;
  const sinProto = Math.sin(alphaProto);
  const cosProto = Math.cos(alphaProto);
  const cotProto = 1 / Math.max(1e-4, tanAlphaProto);

  const vAtTangent = ha0 - rho * (1 - sinProto);
  const xTangent = Math.max(
    rho * cosProto,
    s0t / 2 + protuberanceT - vAtTangent * tanA
  );
  const xCenter = Math.max(0, xTangent - rho * cosProto);

  // Helper: map rack point (Xr, Yr) at roll angle phi to gear frame
  const rackToGear = (xr: number, yr: number, phi: number): Point2D => {
    const u = xr + rp * phi;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    return {
      x: u * c - yr * s,
      y: u * s + yr * c,
    };
  };

  // 1) Root bottom & trochoid fillet generated by tip arc (theta from 0 to pi/2 - alphaProto)
  const filletPoints: Point2D[] = [];
  const thetaMax = Math.PI / 2 - alphaProto;

  // Flat root land from X=0 to X=xCenter on Y=yTip
  if (xCenter > 1e-4) {
    const landSteps = 5;
    for (let i = 0; i <= landSteps; i += 1) {
      const xr = (xCenter * i) / landSteps;
      const phi = -xr / rp;
      filletPoints.push(rackToGear(xr, yTip, phi));
    }
  } else {
    filletPoints.push({ x: 0, y: yTip });
  }

  // Tip fillet circular arc -> exact trochoid curve on gear
  const arcSteps = 28;
  let minCurvatureR = Infinity;
  for (let i = 1; i <= arcSteps; i += 1) {
    const theta = (thetaMax * i) / arcSteps;
    const xr = xCenter + rho * Math.sin(theta);
    const yr = yCenter - rho * Math.cos(theta);
    const phi = (-xr - (yr - rp) * Math.tan(theta)) / rp;
    const pt = rackToGear(xr, yr, phi);
    filletPoints.push(pt);
  }

  // Protuberance ramp flank segment (smooth transition from tip-arc tangent up toward main flank)
  if (hasProto && vAtTangent > vProtoStart + 0.01) {
    const rampSteps = 16;
    const xProtoBase = Math.max(0.02, s0t / 2 - vProtoStart * tanA);
    const actualDv = vAtTangent - vProtoStart;
    for (let i = 1; i <= rampSteps; i += 1) {
      const t = i / rampSteps;
      const v = vAtTangent - actualDv * t;
      const xr = xTangent + (xProtoBase - xTangent) * t;
      const yr = rp + radialOffset - v;
      const phi = (-xr - (yr - rp) * cotProto) / rp;
      const pt = rackToGear(xr, yr, phi);
      const rPt = Math.hypot(pt.x, pt.y);
      if (rPt <= ra + 0.02) {
        filletPoints.push(pt);
      }
    }
  }

  // Approximate minimum trochoid fillet radius of curvature from discrete points
  for (let i = 1; i < filletPoints.length - 1; i += 1) {
    const p0 = filletPoints[i - 1];
    const p1 = filletPoints[i];
    const p2 = filletPoints[i + 1];
    const a = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const b = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const c = Math.hypot(p2.x - p0.x, p2.y - p0.y);
    const area2 = Math.abs((p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x));
    if (area2 > 1e-7) {
      const curvR = (a * b * c) / (2 * area2);
      if (curvR > 0.02 && curvR < minCurvatureR) minCurvatureR = curvR;
    }
  }
  const minRootFilletRadius =
    Number.isFinite(minCurvatureR) && minCurvatureR < 50 ? minCurvatureR : Math.max(rho, 0.15);

  // 2) Active involute flank generated by main straight rack flank
  const vBase = radialOffset + rp * sinA * sinA;
  const vMaxInvolute = Math.min(hasProto ? vProtoStart : vAtTangent, vBase - 1e-4);

  const sqrtTip = Math.sqrt(Math.max(0, ra * ra - rb * rb));
  const yAtTip = rp + sinA * (sqrtTip - rp * sinA);
  const vAtTip = rp + radialOffset - yAtTip;

  // Undercut check: occurs when tip tangent extends below base interference point
  const hasUndercut = vAtNominalTan > vBase + 0.015;
  const undercutAmount = hasUndercut
    ? Math.max(0, (vAtNominalTan - vBase) * sinA * cosA)
    : 0;

  const flankPoints: Point2D[] = [];
  const flankSteps = 32;
  const vLow = vAtTip; // corresponds to top of gear tooth (r = ra)
  // For protuberance envelope trimming, trace full main involute down toward vBase so intersection is exact
  const vFlankBottom = hasProto
    ? Math.max(vLow + 0.01, Math.min(vAtNominalTan, vBase - 1e-4))
    : Math.max(vLow + 0.01, Math.min(vMaxInvolute, vAtTip - 0.001) === vMaxInvolute ? vMaxInvolute : vBase - 0.01);

  for (let i = 0; i <= flankSteps; i += 1) {
    const v = vFlankBottom + ((vLow - vFlankBottom) * i) / flankSteps;
    const xr = s0t / 2 - v * tanA;
    const yr = rp + radialOffset - v;
    const phi = (-xr - (yr - rp) * cotA) / rp;
    const pt = rackToGear(xr, yr, phi);
    const rPt = Math.hypot(pt.x, pt.y);
    if (rPt <= ra + 0.02) {
      flankPoints.push(pt);
    }
  }

  // Exact TIF & envelope join:
  // For protuberance, the tooth space is the outer polar-angle envelope max(angFillet(r), angFlank(r)).
  let cleanFillet: Point2D[];
  let cleanFlank: Point2D[];
  let tifPoint: Point2D;

  if (hasProto && filletPoints.length >= 2 && flankPoints.length >= 2) {
    const flankRadii = flankPoints.map((p) => Math.hypot(p.x, p.y));
    const flankAngles = flankPoints.map((p) => Math.atan2(p.x, p.y));
    const rFlankMin = flankRadii[0];
    const rFlankMax = flankRadii[flankRadii.length - 1];

    const interpFlankAngle = (r: number): number | null => {
      if (r < rFlankMin || r > rFlankMax) return null;
      for (let i = 0; i < flankRadii.length - 1; i += 1) {
        const r0 = flankRadii[i];
        const r1 = flankRadii[i + 1];
        if (r >= r0 && r <= r1) {
          const t = Math.abs(r1 - r0) > 1e-9 ? (r - r0) / (r1 - r0) : 0;
          return flankAngles[i] + (flankAngles[i + 1] - flankAngles[i]) * t;
        }
      }
      return flankAngles[flankAngles.length - 1];
    };

    // Keep fillet/ramp points while r is strictly non-decreasing and angle stays outside (or below) main flank
    const trimmedFillet: Point2D[] = [];
    let crossPoint: Point2D | null = null;
    let prevDiff: number | null = null;
    let prevPt: Point2D | null = null;

    for (let i = 0; i < filletPoints.length; i += 1) {
      const pt = filletPoints[i];
      const r = Math.hypot(pt.x, pt.y);
      const ang = Math.atan2(pt.x, pt.y);
      const fAng = interpFlankAngle(r);

      if (fAng === null) {
        if (r <= rFlankMin) {
          trimmedFillet.push(pt);
          prevPt = pt;
          prevDiff = null;
        }
      } else {
        const diff = ang - fAng; // > 0 means protuberance cuts DEEPER into tooth than involute
        if (diff >= 0) {
          trimmedFillet.push(pt);
          prevPt = pt;
          prevDiff = diff;
        } else {
          // Crossed from undercut (diff >= 0) back into main flank (diff < 0)
          if (prevPt && prevDiff !== null && prevDiff > 0) {
            const t = prevDiff / Math.max(1e-9, prevDiff - diff);
            crossPoint = {
              x: prevPt.x + (pt.x - prevPt.x) * t,
              y: prevPt.y + (pt.y - prevPt.y) * t,
            };
          } else {
            crossPoint = pt;
          }
          break;
        }
      }
    }

    if (crossPoint) {
      const rCross = Math.hypot(crossPoint.x, crossPoint.y);
      tifPoint = crossPoint;
      cleanFillet = [...trimmedFillet, crossPoint];
      cleanFlank = flankPoints.filter((p) => Math.hypot(p.x, p.y) > rCross + 1e-4);
    } else {
      const lastFil = trimmedFillet[trimmedFillet.length - 1] || filletPoints[filletPoints.length - 1];
      const rLast = Math.hypot(lastFil.x, lastFil.y);
      const firstAbove = flankPoints.find((p) => Math.hypot(p.x, p.y) >= rLast) || flankPoints[0];
      tifPoint = firstAbove;
      cleanFillet = trimmedFillet;
      cleanFlank = flankPoints.filter((p) => Math.hypot(p.x, p.y) >= Math.hypot(tifPoint.x, tifPoint.y) - 1e-4);
    }
  } else {
    const lastFillet = filletPoints[filletPoints.length - 1] || { x: 0, y: genRootRadius };
    const firstFlank = flankPoints[0] || lastFillet;

    tifPoint =
      Math.hypot(firstFlank.x, firstFlank.y) >= Math.hypot(lastFillet.x, lastFillet.y)
        ? firstFlank
        : lastFillet;
    const rawTifR = Math.max(rb, Math.hypot(tifPoint.x, tifPoint.y));
    cleanFillet = filletPoints.filter((p) => Math.hypot(p.x, p.y) <= rawTifR + 0.05);
    cleanFlank = flankPoints.filter((p) => Math.hypot(p.x, p.y) >= rawTifR - 0.05);
  }

  const genTifRadius = Math.max(rb, Math.hypot(tifPoint.x, tifPoint.y));
  const combinedRight: Point2D[] = [...cleanFillet, ...cleanFlank];

  return {
    filletPoints: cleanFillet,
    flankPoints: cleanFlank,
    combinedRight,
    tifPoint,
    genRootRadius,
    genTifRadius,
    hasUndercut,
    undercutAmount,
    minRootFilletRadius,
  };
}

function rotatePoint(pt: Point2D, angleRad: number): Point2D {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: pt.x * c - pt.y * s,
    y: pt.x * s + pt.y * c,
  };
}

/**
 * Builds a continuous 3-space (2 full teeth + 2 flanking half-teeth) profile centered on the center tooth space (+Y).
 */
function buildMultiToothSector(
  rightHalfSpace: Point2D[],
  z: number,
  ra: number
): Point2D[] {
  const pitchAngle = (2 * Math.PI) / z;
  const spaceIndices = [-1, 0, 1];
  const allPts: Point2D[] = [];

  // Mirror right half to left half (reversed so traversal goes left -> bottom -> right)
  const leftHalfSpace: Point2D[] = [...rightHalfSpace]
    .reverse()
    .map((p) => ({ x: -p.x, y: p.y }));

  // One complete tooth space traversed left-to-right (increasing X / clockwise angle)
  const fullSpace: Point2D[] = [...leftHalfSpace, ...rightHalfSpace.slice(1)];

  spaceIndices.forEach((k, idx) => {
    // k = -1 is left space (positive CCW angle +pitchAngle), k = 0 center, k = +1 right (-pitchAngle)
    const rot = -k * pitchAngle;
    const rotated = fullSpace.map((p) => rotatePoint(p, rot));

    if (idx > 0 && allPts.length > 0 && rotated.length > 0) {
      // Connect previous space's right tip to current space's left tip along outer circle ra (tooth top land!)
      const prevTip = allPts[allPts.length - 1];
      const nextTip = rotated[0];
      const a1 = Math.atan2(prevTip.y, prevTip.x);
      const a2 = Math.atan2(nextTip.y, nextTip.x);
      const arcSteps = 6;
      for (let s = 1; s < arcSteps; s += 1) {
        const a = a1 + ((a2 - a1) * s) / arcSteps;
        allPts.push({ x: ra * Math.cos(a), y: ra * Math.sin(a) });
      }
    }

    allPts.push(...rotated);
  });

  return allPts;
}

/**
 * Builds the 3-tooth HOB rack cutter outline in stationary frame at rollAngle = 0
 * (center hob tooth centered on X = 0, tip pointing down to Y = rp + radialOffset - ha0).
 */
function buildHobRackOutline(params: {
  pt: number;
  s0t: number;
  ha0: number;
  hf0: number;
  rhoA0: number;
  alphaTRad: number;
  yPitchLine: number;
  protuberanceT: number;
  protuberanceH: number;
  toothOffsets?: number[];
}): Point2D[] {
  const {
    pt,
    s0t,
    ha0,
    hf0,
    rhoA0,
    alphaTRad,
    yPitchLine,
    protuberanceT,
    protuberanceH,
    toothOffsets = [-pt, 0, pt],
  } = params;
  const tanA = Math.tan(alphaTRad);
  const sinA = Math.sin(alphaTRad);
  const cosA = Math.cos(alphaTRad);

  const yTip = yPitchLine - ha0;
  const yRoot = yPitchLine + hf0;
  const yBacking = yRoot + Math.max(hf0 * 0.72, pt * 0.32);

  const halfTipFlat = s0t / 2 - ha0 * tanA + protuberanceT;
  const maxRho =
    halfTipFlat > 0
      ? Math.min(ha0 * 0.48, halfTipFlat / Math.max(0.15, (1 - sinA) / cosA))
      : 0.02;
  const rho = Math.max(0.01, Math.min(rhoA0, maxRho));

  const yArcC = yTip + rho;
  const vTan = ha0 - rho * (1 - sinA);
  const xTan = Math.max(rho * cosA, s0t / 2 + protuberanceT - vTan * tanA);
  const xArcC = Math.max(0, xTan - rho * cosA);
  const xRootHalf = Math.min(pt * 0.49, s0t / 2 + hf0 * tanA);

  const outline: Point2D[] = [];
  const leftSpan =
    toothOffsets.length === 1
      ? -(xRootHalf + pt * 0.14)
      : toothOffsets[0] - 0.5 * pt;
  const rightSpan =
    toothOffsets.length === 1
      ? xRootHalf + pt * 0.14
      : toothOffsets[toothOffsets.length - 1] + 0.5 * pt;

  // Start at top-left backing corner
  outline.push({ x: leftSpan, y: yBacking });
  outline.push({ x: leftSpan, y: yRoot });

  for (const offset of toothOffsets) {
    // Left root corner of tooth
    outline.push({ x: offset - xRootHalf, y: yRoot });

    // Optional protuberance knee on left flank
    if (protuberanceT > 1e-4) {
      const vProto = Math.max(0, ha0 - Math.max(protuberanceH, rho * 1.4));
      const xProto = s0t / 2 - vProto * tanA;
      outline.push({ x: offset - xProto, y: yPitchLine - vProto });
    }

    // Left tip corner arc (from flank tangent down to flat tip)
    const arcSteps = 7;
    const thetaMax = Math.PI / 2 - alphaTRad;
    for (let i = arcSteps; i >= 0; i -= 1) {
      const th = (thetaMax * i) / arcSteps;
      outline.push({
        x: offset - (xArcC + rho * Math.sin(th)),
        y: yArcC - rho * Math.cos(th),
      });
    }

    // Right tip corner arc (from flat tip up to flank tangent)
    for (let i = 0; i <= arcSteps; i += 1) {
      const th = (thetaMax * i) / arcSteps;
      outline.push({
        x: offset + (xArcC + rho * Math.sin(th)),
        y: yArcC - rho * Math.cos(th),
      });
    }

    // Optional protuberance knee on right flank
    if (protuberanceT > 1e-4) {
      const vProto = Math.max(0, ha0 - Math.max(protuberanceH, rho * 1.4));
      const xProto = s0t / 2 - vProto * tanA;
      outline.push({ x: offset + xProto, y: yPitchLine - vProto });
    }

    // Right root corner of tooth
    outline.push({ x: offset + xRootHalf, y: yRoot });
  }

  outline.push({ x: rightSpan, y: yRoot });
  outline.push({ x: rightSpan, y: yBacking });

  return outline;
}

export function simulateHobGeneration(
  hob: HobToolSpecs,
  gearType: GearType,
  gearSpecs: GearDesignSpecs
): HobSimulationResult {
  const m = Math.max(0.1, Number(hob.module) || Number(gearSpecs.module) || 2);
  const z = Math.max(6, Math.round(Number(gearSpecs.teeth) || 20));
  const alphaNDeg = Math.max(10, Math.min(45, Number(hob.pressureAngle) || Number(gearSpecs.pressureAngle) || 20));
  const betaDeg = Math.max(0, Math.min(45, Math.abs(Number(gearSpecs.helixAngle) || 0)));
  const xShift = Number(gearSpecs.profileShift) || 0;
  const radialShift = Number(hob.radialShift) || 0;

  const alphaNRad = alphaNDeg * DEG;
  const betaRad = betaDeg * DEG;
  const cosBeta = Math.max(0.2, Math.cos(betaRad));

  const mt = m / cosBeta;
  const alphaTRad = Math.atan(Math.tan(alphaNRad) / cosBeta);
  const alphaTDeg = alphaTRad * RAD;
  const pt = Math.PI * mt;

  const rp = (mt * z) / 2;
  const rb = rp * Math.cos(alphaTRad);

  const isInternal = gearType === '스플라인(IN)';

  // Target finished gear metrics
  const targetMetrics = calculateGearMetrics(gearType, gearSpecs);
  const ra = isInternal
    ? Math.max(rp + 0.2 * m, targetMetrics.rootDiameter / 2)
    : Math.max(rp + 0.2 * m, targetMetrics.tipDiameter / 2);
  const targetRootRadius = Math.max(0.5, targetMetrics.rootDiameter / 2);
  const targetTifRadius = Math.max(rb, targetMetrics.formDiameter / 2);

  // Cutter tooth parameters in transverse plane
  const hobPitchLineOffset = xShift * m + radialShift;
  const ha0 = Math.max(0.2 * m, Number(hob.hobAddendum) || 1.25 * m);
  const hf0 = Math.max(0.2 * m, Number(hob.hobDedendum) || 1.2 * m);
  const rhoA0 = Math.max(0.01, Number(hob.tipRadius) || 0.3 * m);

  // Cutter normal tooth thickness s0 determines the gear's normal space width e_n at the shifted pitch line
  // On pitch circle: e_n = s0 - 2*(x*m + radialShift)*tan(alphaN), so s_n = pi*m - e_n
  const s0Normal = Math.max(0.2 * m, Number(hob.hobToothThickness) || (Math.PI * m) / 2);
  const s0t = s0Normal / cosBeta;

  const protoNormal = Math.max(0, Number(hob.protuberance) || 0);
  const protoH =
    protoNormal > 0
      ? Math.max(0, Number(hob.protuberanceHeight) || 0.35 * m)
      : 0;

  const gen = generateSingleFlankByRackEnvelope({
    rp,
    rb,
    ra,
    alphaTRad,
    s0t,
    ha0,
    rhoA0: rhoA0 / cosBeta,
    radialOffset: hobPitchLineOffset,
    protuberanceT: protoNormal / cosBeta,
    protuberanceH: protoH,
  });

  // Finished target tooth envelope (for visual STOCK comparison in roughing mode)
  // Note: for 스플라인(IN), targetMetrics.toothThickness stores pitch space width e_n.
  const targetSpaceNormal = isInternal
    ? targetMetrics.toothThickness
    : Math.max(0.1, Math.PI * m - targetMetrics.toothThickness);
  const targetSNormal = isInternal
    ? Math.max(0.1, Math.PI * m - targetSpaceNormal)
    : targetMetrics.toothThickness;
  const targetS0Normal =
    targetSpaceNormal + 2 * xShift * m * Math.tan(alphaNRad);
  const targetHa0 = isInternal
    ? Math.max(0.2 * m, targetRootRadius - rp - xShift * m)
    : Math.max(0.2 * m, rp + xShift * m - targetRootRadius);
  const targetEnv = generateSingleFlankByRackEnvelope({
    rp,
    rb,
    ra,
    alphaTRad,
    s0t: Math.max(0.2 * m, targetS0Normal / cosBeta),
    ha0: targetHa0,
    rhoA0: (targetMetrics.filletRootRadius || 0.35 * m) / cosBeta,
    radialOffset: xShift * m,
    protuberanceT: 0,
    protuberanceH: 0,
  });

  // Multi-tooth sectors
  const generatedSectorPath = buildMultiToothSector(gen.combinedRight, z, ra);
  const targetSectorPath = buildMultiToothSector(targetEnv.combinedRight, z, ra);

  // Shaded stock polygons covering both flanks AND root fillet/bottom across visible tooth spaces
  const stockPolygons: Point2D[][] = [];
  const hasRootDiff = Math.abs(gen.genRootRadius - targetEnv.genRootRadius) > 1e-4;
  if (
    (hob.cutType === 'roughing' || hasRootDiff) &&
    gen.combinedRight.length >= 2 &&
    targetEnv.combinedRight.length >= 2
  ) {
    const genLeft = [...gen.combinedRight].reverse().map((p) => ({ x: -p.x, y: p.y }));
    const genFullSpace = [...genLeft, ...gen.combinedRight.slice(1)];
    const targetLeft = [...targetEnv.combinedRight].reverse().map((p) => ({ x: -p.x, y: p.y }));
    const targetFullSpace = [...targetLeft, ...targetEnv.combinedRight.slice(1)];
    const centerSpacePoly: Point2D[] = [...genFullSpace, ...[...targetFullSpace].reverse()];
    const pitchAngle = (2 * Math.PI) / z;
    for (const k of [-1, 0, 1]) {
      const rot = -k * pitchAngle;
      stockPolygons.push(rot === 0 ? centerSpacePoly : centerSpacePoly.map((p) => rotatePoint(p, rot)));
    }
  }

  // Generated inspection dimensions
  const genSpaceWidthNormal = Math.max(
    0.1,
    s0Normal - 2 * hobPitchLineOffset * Math.tan(alphaNRad)
  );
  const genToothThicknessNormal = Math.max(0.1, Math.PI * m - genSpaceWidthNormal);
  // Both external (s_gen - s_target)/2 and internal (e_target - e_gen)/2 equal +stock on each flank
  const actualStockPerFlank = isInternal
    ? (targetSpaceNormal - genSpaceWidthNormal) / 2
    : (genToothThicknessNormal - targetSNormal) / 2;

  // Generated Over-Pin (M.O.P for external / Between-Pin M_Ri for internal) & Base Tangent Length (Wk)
  const measurePinDia = targetMetrics.measurePinDia;
  const genTransverseToothThickness = genToothThicknessNormal / cosBeta;
  const genTransverseSpaceWidth = genSpaceWidthNormal / cosBeta;
  const targetTransverseSpaceWidth = targetSpaceNormal / cosBeta;
  const targetTransverseToothThickness = targetSNormal / cosBeta;

  const genOverPin = calcOverPinFromThickness(
    gearType,
    mt,
    z,
    alphaTDeg,
    isInternal ? genTransverseSpaceWidth : genTransverseToothThickness,
    measurePinDia
  );
  const targetOverPin = calcOverPinFromThickness(
    gearType,
    mt,
    z,
    alphaTDeg,
    isInternal ? targetTransverseSpaceWidth : targetTransverseToothThickness,
    measurePinDia
  );

  const spanTeethK = targetMetrics.spanTeethK;
  // Exact Wk shift from normal tooth thickness: dWk = dSn * cos(alphaN)
  const baseWkTerm =
    m * Math.cos(alphaNRad) * (Math.PI * (spanTeethK - 0.5) + z * inv(alphaTRad));
  const genSpanWk = isInternal
    ? targetMetrics.baseTangentLengthWk + (targetSpaceNormal - genSpaceWidthNormal) * Math.cos(alphaNRad)
    : baseWkTerm + (genToothThicknessNormal - (Math.PI * m) / 2) * Math.cos(alphaNRad);
  const targetSpanWk = isInternal
    ? targetMetrics.baseTangentLengthWk
    : baseWkTerm + (targetSNormal - (Math.PI * m) / 2) * Math.cos(alphaNRad);

  // Root & TIF radii: internal spline root (major dia) lies OUTSIDE pitch circle (df = d + 2*(ha0 + x*m - radialShift))
  const effectiveGenRootRadius = isInternal
    ? Math.max(rp + 0.15 * m, rp + ha0 + xShift * m - radialShift)
    : gen.genRootRadius;
  const effectiveGenTifRadius = isInternal
    ? Math.max(
        targetMetrics.tipDiameter / 2 + 0.05 * m,
        effectiveGenRootRadius - Math.max(0.22 * m, Math.min(rhoA0 * 1.15, ha0 * 0.45))
      )
    : gen.genTifRadius;
  const effectiveTipDia = targetMetrics.tipDiameter;
  const effectiveWholeDepth = isInternal
    ? Math.max(0.1, effectiveGenRootRadius - targetMetrics.tipDiameter / 2)
    : Math.max(0.1, ra - effectiveGenRootRadius);

  // Tip tooth thickness sa (transverse -> normal)
  const rMinorOrTip = isInternal ? Math.max(rb + 1e-4, targetMetrics.tipDiameter / 2) : ra;
  const alphaTipRad = Math.acos(Math.min(0.9999, rb / rMinorOrTip));
  const saTransverse = isInternal
    ? 2 * rMinorOrTip * (genTransverseToothThickness / (2 * rp) - inv(alphaTRad) + inv(alphaTipRad))
    : 2 * ra * (genTransverseToothThickness / (2 * rp) + inv(alphaTRad) - inv(alphaTipRad));
  const tipToothThickness = Math.max(0, saTransverse * cosBeta);

  const rackParams = {
    pt,
    s0t,
    ha0,
    hf0,
    rhoA0: rhoA0 / cosBeta,
    alphaTRad,
    yPitchLine: rp + hobPitchLineOffset,
    protuberanceT: protoNormal / cosBeta,
    protuberanceH: protoH,
  };
  const hobRackOutline = buildHobRackOutline({ ...rackParams, toothOffsets: [-pt, 0, pt] });
  const singleHobToothOutline = buildHobRackOutline({ ...rackParams, toothOffsets: [0] });

  const tipHalfWidth = Math.max(0.05 * m, s0t / 2 - ha0 * Math.tan(alphaTRad) + protoNormal / cosBeta);
  const clearRa = ra + Math.max(0.45 * m, 0.8);
  const contactChord = Math.sqrt(Math.max(0, ra * ra - gen.genRootRadius * gen.genRootRadius));
  const clearChord = Math.sqrt(Math.max(0, clearRa * clearRa - gen.genRootRadius * gen.genRootRadius));
  const contactRollAngleRad = Math.min(1.15, (contactChord + tipHalfWidth) / Math.max(1, rp));
  const entryExitRollAngleRad = Math.min(
    1.32,
    Math.max(contactRollAngleRad + 0.06, (clearChord + tipHalfWidth + 0.25 * m) / Math.max(1, rp))
  );

  const effectiveHobPitchDia = Math.max(1, hob.outerDia - 2 * ha0);
  const calculatedLeadAngleDeg = computeRecommendedHobLeadAngle(
    m,
    hob.starts,
    hob.outerDia,
    ha0
  );

  const genRootDia = effectiveGenRootRadius * 2;
  const targetRootDia = targetRootRadius * 2;
  const genTifDia = effectiveGenTifRadius * 2;
  const targetTifDia = targetTifRadius * 2;

  return {
    pitchRadius: rp,
    baseRadius: rb,
    tipRadius: isInternal ? targetMetrics.tipDiameter / 2 : ra,
    genRootRadius: effectiveGenRootRadius,
    targetRootRadius,
    genTifRadius: effectiveGenTifRadius,
    targetTifRadius,
    genRootDia,
    targetRootDia,
    deltaRootDia: genRootDia - targetRootDia,
    genTipDia: effectiveTipDia,
    genTifDia,
    targetTifDia,
    deltaTifDia: genTifDia - targetTifDia,
    genWholeDepth: effectiveWholeDepth,
    genToothThicknessNormal,
    targetToothThicknessNormal: targetSNormal,
    genSpaceWidthNormal,
    actualStockPerFlank,
    genOverPin,
    targetOverPin,
    deltaOverPin: genOverPin - targetOverPin,
    measurePinDia,
    genSpanWk,
    targetSpanWk,
    deltaSpanWk: genSpanWk - targetSpanWk,
    spanTeethK,
    tipToothThickness,
    minRootFilletRadius: isInternal ? rhoA0 : gen.minRootFilletRadius,
    hasUndercut: isInternal ? false : gen.hasUndercut,
    undercutAmount: isInternal ? 0 : gen.undercutAmount,
    protuberanceDepth: protoNormal,
    effectiveHobPitchDia,
    calculatedLeadAngleDeg,
    generatedSectorPath,
    targetSectorPath,
    genFlankPoints: gen.flankPoints,
    genFilletPoints: gen.filletPoints,
    tifPointRight: gen.tifPoint,
    rootBottomPoint: { x: 0, y: gen.genRootRadius },
    stockPolygons,
    hobRackOutline,
    singleHobToothOutline,
    hobPitchLineY: rp + hobPitchLineOffset,
    hobRadialOffset: hobPitchLineOffset,
    maxRollAngleRad: contactRollAngleRad,
    contactRollAngleRad,
    entryExitRollAngleRad,
    transversePitch: pt,
    transversePressureAngleDeg: alphaTDeg,
  };
}
