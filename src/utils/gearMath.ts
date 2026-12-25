import { GearDesignSpecs, GearFineTuneSpecs, GearType } from '../types/gear';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
export const MM_PER_INCH = 25.4;

export function mmToIn(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inToMm(inch: number): number {
  return inch * MM_PER_INCH;
}

/**
 * Formats decimal degrees as degrees-minutes (e.g. 71.2167 -> "71°13'")
 */
export function formatDegMin(deg: number): string {
  if (!Number.isFinite(deg)) return `0°00'`;
  const sign = deg < 0 ? '-' : '';
  const totalMinutes = Math.round(Math.abs(deg) * 60);
  const d = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${sign}${d}°${String(m).padStart(2, '0')}'`;
}

/**
 * Parses degrees-minutes-seconds or decimal degrees (e.g. "71°13'", "71°13'12\"", "71 13", "71:13", "71.217")
 */
export function parseDegMinInput(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const normalized = s
    .replace(/[′’`]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/º/g, '°')
    .replace(/,/g, '');

  // Pattern: 71°13'30", 71°13', 71d13m, or Korean 71도 13분 30초
  const dmsMatch = normalized.match(
    /^([+-]?\d+(?:\.\d+)?)\s*(?:°|d|deg|도)\s*(?:(\d+(?:\.\d+)?)\s*(?:'|m|min|분)?)?(?:\s*(\d+(?:\.\d+)?)\s*(?:"|s|sec|초)?)?$/i
  );
  if (dmsMatch) {
    const d = Number(dmsMatch[1]);
    const m = dmsMatch[2] ? Number(dmsMatch[2]) : 0;
    const sec = dmsMatch[3] ? Number(dmsMatch[3]) : 0;
    if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(sec)) return null;
    const sign = d < 0 ? -1 : 1;
    return sign * (Math.abs(d) + m / 60 + sec / 3600);
  }

  // Pattern: "71 13" or "71:13" (space or colon separated degrees and minutes)
  const sepMatch = normalized.match(/^([+-]?\d+)\s*[:\s]\s*(\d+(?:\.\d+)?)$/);
  if (sepMatch) {
    const d = Number(sepMatch[1]);
    const m = Number(sepMatch[2]);
    if (!Number.isFinite(d) || !Number.isFinite(m) || m < 0 || m >= 60) return null;
    const sign = d < 0 ? -1 : 1;
    return sign * (Math.abs(d) + m / 60);
  }

  // Plain decimal degrees
  const plain = Number(normalized.replace(/(?:°|도)$/, ''));
  return Number.isFinite(plain) ? plain : null;
}

/**
 * Involute function: inv(alpha) = tan(alpha) - alpha (radians)
 */
export function inv(alphaRad: number): number {
  return Math.tan(alphaRad) - alphaRad;
}

/**
 * Inverse involute function using Newton-Raphson iteration
 */
export function invInv(target: number): number {
  if (target <= 0) return 0;
  let x = Math.pow(3 * target, 1 / 3);
  for (let i = 0; i < 30; i++) {
    const f = Math.tan(x) - x - target;
    const df = Math.tan(x) * Math.tan(x);
    if (Math.abs(df) < 1e-12) break;
    const next = x - f / df;
    if (Math.abs(next - x) < 1e-11) {
      return next;
    }
    x = next;
  }
  return x;
}

export interface GearCalculatedMetrics {
  pitchDiameter: number;       // d (P.C.D)
  tipDiameter: number;         // da (TIP Dia)
  rootDiameter: number;        // df (치저경)
  outerDiameter: number;       // 수정경 / OD
  baseDiameter: number;        // db (B.C.D)
  formDiameter: number;        // d_TIF (유효인볼루트경)
  sapDiameter: number;         // d_SAP / Form dia (물림시작경)
  addendum: number;            // ha
  dedendum: number;            // hf
  gearDepth: number;           // h = ha + hf
  ca: number;                  // 치형 수정량 Ca
  cb: number;                  // 치선 수정량 Cb
  profileCrown: number;        // 프로파일 크라운 Cα
  leadCrown: number;           // 리드 크라운 Cβ
  filletRootRadius: number;    // 이뿌리 필렛 반경 rf (mm)
  diametralPitch: number;      // DP = 25.4 / m
  circularPitch: number;       // p
  toothThickness: number;      // s (or space width e for internal - legacy compat)
  circularToothThickness: number; // Circular Tooth Thickness s (always tooth thickness)
  circularSpaceThickness: number; // Circular Space Thickness e = p - s (always space width)
  circularToothThicknessDefault: number; // Nominal initial s0
  circularSpaceThicknessDefault: number; // Nominal initial e0
  transversePressureAngle: number; // alpha_t (deg)
  transverseModule: number;    // m_t
  undercutMinTeeth: number;    // z_min
  hasUndercutRisk: boolean;
  spanTeethK: number;          // k
  baseTangentLengthWk: number; // Wk (걸치기)
  idealPinDia: number;         // d_p ideal
  measurePinDia: number;       // active 기준핀 dp
  overPinMeasurement: number;  // M (MOP or MBP)
  fineTuneDefaults: Required<GearFineTuneSpecs>;
  // Bevel specific
  pitchConeAngleDeg?: number;
  matePitchConeAngleDeg?: number;
  outerConeDistance?: number;
  meanConeDistance?: number;
  meanModule?: number;
  faceAngleDeg?: number;
  rootAngleDeg?: number;
  equivalentTeethZv?: number;
  normalChordalThickness?: number;
  handOfSpiral?: 'RH' | 'LH';
  /** Effective heel pitch diameter used for 2D/3D cone modeling when Nx/Px overrides differ from m*z */
  bevelModelPitchDia?: number;
  bevelCalcDefaults?: {
    pitchAngleDeg: number;
    rootAngleDeg: number;
    faceAngleDeg: number;
    outerConeDistance: number;
    outsideDiameter: number;
    normalChordalThickness: number;
  };
  summaryRows: Array<{ symbol: string; label: string; valueMm: string; valueIn?: string; tolerance?: string; note?: string }>;
}

/**
 * Computes tolerance midpoint (중간값) from reference nominal + min/max tolerance inputs.
 * Supports both signed deviations (e.g. -0.010 / +0.020) and absolute limits (e.g. 45.170 / 45.190).
 */
export function calcToleranceMidpoint(refVal: number, minStr?: string, maxStr?: string): number {
  const minT = minStr?.trim() || '';
  const maxT = maxStr?.trim() || '';
  const minNum = minT !== '' && Number.isFinite(Number(minT)) ? Number(minT) : null;
  const maxNum = maxT !== '' && Number.isFinite(Number(maxT)) ? Number(maxT) : null;

  if (minNum === null && maxNum === null) {
    return refVal;
  }

  const hasExplicitSign =
    minT.startsWith('+') || minT.startsWith('-') || maxT.startsWith('+') || maxT.startsWith('-');

  const isAbsolute =
    refVal > 0 &&
    !hasExplicitSign &&
    ((minNum !== null && minNum > refVal * 0.4) || (maxNum !== null && maxNum > refVal * 0.4));

  if (isAbsolute) {
    if (minNum !== null && maxNum !== null) return (minNum + maxNum) / 2;
    return minNum !== null ? minNum : (maxNum as number);
  }

  // Deviation mode relative to refVal (missing bound treated as 0 deviation)
  const dMin = minNum ?? 0;
  const dMax = maxNum ?? 0;
  return refVal + (dMin + dMax) / 2;
}

export function calculateGearMetrics(gearType: GearType, specs: GearDesignSpecs): GearCalculatedMetrics {
  const m = Math.max(0.1, Number(specs.module) || 2);
  const z = Math.max(4, Math.round(Number(specs.teeth) || 20));
  const alphaDeg = Math.min(48, Math.max(10, Number(specs.pressureAngle) || 20));
  const betaDeg = gearType === '인볼루트' || gearType === '베벨기어' ? Math.min(45, Math.max(0, Number(specs.helixAngle) || 0)) : 0;
  const x = Number(specs.profileShift) || 0;
  const haStar = Math.max(0.2, Number(specs.addendumCoef) || (gearType.includes('스플라인') ? 0.5 : 1.0));
  const hfStar = Math.max(0.3, Number(specs.dedendumCoef) || (gearType.includes('스플라인') ? 0.7 : 1.25));
  const jt = Math.max(0, Number(specs.backlash) || 0);

  const alphaRad = alphaDeg * DEG;
  const betaRad = betaDeg * DEG;

  const ft = specs.fineTune || {};
  const tol = specs.fineTuneTolerances || {};
  const validNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const cleanTol = (v: { min?: string; max?: string } | string | undefined): string | undefined => {
    if (!v) return undefined;
    if (typeof v === 'string') {
      const s = v.trim();
      return s || undefined;
    }
    const minS = v.min?.trim();
    const maxS = v.max?.trim();
    if (minS && maxS) return `${minS} ~ ${maxS}`;
    if (minS) return `min ${minS}`;
    if (maxS) return `max ${maxS}`;
    return undefined;
  };

  if (gearType === '베벨기어') {
    const bs = specs.bevelSpecs || {};
    const z2 = Math.max(4, Math.round(Number(specs.mateTeeth) || z * 2));
    const sigmaDeg = Math.min(179, Math.max(1, Number(specs.shaftAngle) || 90));
    const sigmaRad = sigmaDeg * DEG;

    const calcDelta1Rad = Math.atan2(Math.sin(sigmaRad), z2 / z + Math.cos(sigmaRad));
    const calcDelta1Deg = Math.max(0.5, Math.min(178, calcDelta1Rad * RAD));
    const delta1Deg =
      typeof bs.pitchAngleDeg === 'number' &&
      Number.isFinite(bs.pitchAngleDeg) &&
      bs.pitchAngleDeg > 0 &&
      bs.pitchAngleDeg < 180
        ? bs.pitchAngleDeg
        : calcDelta1Deg;
    const delta1Rad = delta1Deg * DEG;
    const delta2Deg = Math.max(0.5, sigmaDeg - delta1Deg);

    const d = m * z;
    const calcRe = d / (2 * Math.max(0.05, Math.sin(delta1Rad)));
    const Re = validNum(bs.outerConeDistance) ? bs.outerConeDistance : calcRe;
    const b = Math.max(1, Number(specs.faceWidth) || Math.min(Re * 0.3, m * 8));
    const Rm = Math.max(1, Re - b / 2);
    const meanModule = m * (Rm / Math.max(1, Re));

    const baseHa = m * (haStar + x);
    const baseHf = m * (hfStar - x);
    const baseDepth = baseHa + baseHf;
    const cosD1 = Math.cos(delta1Rad);

    const ha = validNum(ft.addendum) ? ft.addendum : baseHa;
    let hf = validNum(ft.dedendum) ? ft.dedendum : baseHf;
    if (validNum(ft.gearDepth) && !validNum(ft.dedendum)) {
      hf = Math.max(0.05, ft.gearDepth - ha);
    }

    const calcDa = d + 2 * ha * cosD1;
    const baseDa = d + 2 * baseHa * cosD1;
    const baseDf = d - 2 * baseHf * cosD1;
    const db = d * Math.cos(alphaRad);
    const baseTif = Math.max(db, baseDf + 0.35 * m);
    const baseSap = Math.max(baseTif, baseTif + 0.25 * m);

    const da = validNum(bs.outsideDiameter)
      ? bs.outsideDiameter
      : validNum(ft.tipDia)
      ? ft.tipDia
      : validNum(ft.outerDia)
      ? ft.outerDia
      : calcDa;
    const absCosD1 = Math.max(0.05, Math.abs(cosD1));
    // If drawing-entered Nx (outsideDiameter) is smaller than nominal m*z (e.g. normal/mean module convention),
    // derive the effective heel pitch diameter from Nx and ha so da > dModel > df always stays physically valid.
    const dModel =
      validNum(bs.outsideDiameter) && bs.outsideDiameter <= d + 1e-3
        ? Math.max(m * 2, bs.outsideDiameter - 2 * ha * absCosD1)
        : d;
    const calcDf = Math.max(1, dModel - 2 * hf * absCosD1);
    const df = validNum(ft.rootDia) ? ft.rootDia : calcDf;
    const outerDia = validNum(bs.outsideDiameter)
      ? bs.outsideDiameter
      : validNum(ft.outerDia)
      ? ft.outerDia
      : da;
    const gearDepth = validNum(ft.gearDepth) ? ft.gearDepth : Math.max(0.05, ha + hf);
    const tif = validNum(ft.tif) ? ft.tif : Math.max(db, df + 0.35 * m);
    const sap = validNum(ft.sap) ? ft.sap : Math.max(tif, tif + 0.25 * m);

    const thetaA = Math.atan(ha / Math.max(1, Re));
    const thetaF = Math.atan(hf / Math.max(1, Re));
    const calcFaceAngleDeg = (delta1Rad + thetaA) * RAD;
    const calcRootAngleDeg = (delta1Rad - thetaF) * RAD;

    const faceAngleDeg =
      typeof bs.faceAngleDeg === 'number' &&
      Number.isFinite(bs.faceAngleDeg) &&
      bs.faceAngleDeg > 0 &&
      bs.faceAngleDeg < 180
        ? bs.faceAngleDeg
        : calcFaceAngleDeg;
    const rootAngleDeg =
      typeof bs.rootAngleDeg === 'number' &&
      Number.isFinite(bs.rootAngleDeg) &&
      bs.rootAngleDeg >= -30 &&
      bs.rootAngleDeg < 180
        ? bs.rootAngleDeg
        : calcRootAngleDeg;

    const effectiveBacklash =
      typeof bs.backlashMin === 'number' && typeof bs.backlashMax === 'number'
        ? (bs.backlashMin + bs.backlashMax) / 2
        : typeof bs.backlashMin === 'number'
        ? bs.backlashMin
        : typeof bs.backlashMax === 'number'
        ? bs.backlashMax
        : jt;

    const zv = z / Math.max(0.08, Math.abs(cosD1));
    const p = Math.PI * m;
    const calcNormalChordal = Math.max(
      0.1,
      meanModule * (Math.PI / 2) * Math.cos(betaRad) - effectiveBacklash / 2
    );
    const normalChordalThickness = validNum(bs.normalChordalThickness)
      ? bs.normalChordalThickness
      : calcNormalChordal;

    const baseS = m * (Math.PI / 2 + 2 * x * Math.tan(alphaRad)) - effectiveBacklash / 2;
    const s = validNum(ft.toothThickness)
      ? ft.toothThickness
      : validNum(ft.circularSpaceThickness)
      ? Math.max(0.05, Math.min(p - 0.05, p - ft.circularSpaceThickness))
      : validNum(bs.normalChordalThickness)
      ? (bs.normalChordalThickness / Math.max(0.2, Math.cos(betaRad))) * (Re / Math.max(1, Rm))
      : baseS;
    const bevelCircularSpace = Math.max(0.001, p - s);
    const bevelBaseCircularSpace = Math.max(0.001, p - baseS);
    const zMin = 2 / (Math.sin(alphaRad) * Math.sin(alphaRad));

    const idealPin = 1.728 * m;
    const activePin = validNum(ft.measurePinDia) ? ft.measurePinDia : idealPin;
    const baseMop = calcOverPinFromThickness('인볼루트', m, zv, alphaDeg, s, activePin);
    const mop = validNum(ft.overPin) ? ft.overPin : baseMop;
    const ca = typeof ft.ca === 'number' && Number.isFinite(ft.ca) && ft.ca >= 0 ? ft.ca : 0;
    const cb = typeof ft.cb === 'number' && Number.isFinite(ft.cb) && ft.cb >= 0 ? ft.cb : 0;
    const profileCrown =
      typeof ft.profileCrown === 'number' && Number.isFinite(ft.profileCrown) && ft.profileCrown >= 0
        ? ft.profileCrown
        : 0;
    const leadCrown =
      typeof ft.leadCrown === 'number' && Number.isFinite(ft.leadCrown) && ft.leadCrown >= 0
        ? ft.leadCrown
        : 0;
    const defaultFilletRoot = 0.3 * m;
    const filletRootRadius =
      typeof specs.filletRootRadius === 'number' &&
      Number.isFinite(specs.filletRootRadius) &&
      specs.filletRootRadius >= 0
        ? specs.filletRootRadius
        : defaultFilletRoot;
    const diametralPitch = MM_PER_INCH / m;
    const k = Math.max(1, Math.round(zv / 9 + 0.5));
    const baseWk =
      m * Math.cos(alphaRad) * (Math.PI * (k - 0.5) + zv * inv(alphaRad)) +
      2 * x * m * Math.sin(alphaRad) +
      (s - baseS) * Math.cos(alphaRad);
    const wk = validNum(ft.spanWk) ? ft.spanWk : baseWk;
    const handOfSpiral: 'RH' | 'LH' = bs.handOfSpiral === 'LH' ? 'LH' : 'RH';

    const backlashLabel =
      typeof bs.backlashMin === 'number' && typeof bs.backlashMax === 'number'
        ? `${bs.backlashMin.toFixed(3)} - ${bs.backlashMax.toFixed(3)}`
        : effectiveBacklash.toFixed(3);

    const cutterUnit = bs.cutterRadiusUnit === 'mm' ? 'mm' : 'inch';
    const edgeUnit = bs.minWheelEdgeRadiusUnit === 'mm' ? 'mm' : 'inch';

    const summaryRows: GearCalculatedMetrics['summaryRows'] = [
      ...(bs.summaryNo ? [{ symbol: 'SUM', label: 'SUMMARY N', valueMm: bs.summaryNo }] : []),
      { symbol: 'z₁ / z₂', label: '잇수 / 상대잇수', valueMm: `${z} / ${z2}` },
      { symbol: 'm', label: '모듈 (Module)', valueMm: m.toFixed(3) },
      { symbol: 'α / βm', label: '압력각 / 평균 비틀림각', valueMm: `${formatDegMin(alphaDeg)} / ${formatDegMin(betaDeg)} (${handOfSpiral})` },
      { symbol: 'Σ', label: 'Shaft Angle (축교차각)', valueMm: `${formatDegMin(sigmaDeg)} (${sigmaDeg.toFixed(2)}°)` },
      { symbol: 'βx (δ)', label: '피치 원추각 (Pitch Angle)', valueMm: `${formatDegMin(delta1Deg)} (${delta1Deg.toFixed(3)}°)` },
      { symbol: 'γx (δf)', label: '이뿌리 원추각 (Root Angle)', valueMm: `${formatDegMin(rootAngleDeg)} (${rootAngleDeg.toFixed(3)}°)` },
      { symbol: 'αx (δa)', label: '블랭크 끝각 (Face Angle of Blank)', valueMm: `${formatDegMin(faceAngleDeg)} (${faceAngleDeg.toFixed(3)}°)` },
      { symbol: 'ha / hf', label: 'Addendum / Dedendum (전치높이 h)', valueMm: `${ha.toFixed(3)} / ${hf.toFixed(3)} (h=${gearDepth.toFixed(3)})` },
      { symbol: 'Mx (d)', label: '피치원 지름 (Pitch Diameter)', valueMm: d.toFixed(3), valueIn: mmToIn(d).toFixed(4) },
      { symbol: 'Nx (da)', label: '외경 (Outside Diameter Ref.)', valueMm: da.toFixed(3), valueIn: mmToIn(da).toFixed(4) },
      { symbol: 'Px (Re)', label: '외부 원추거리 (Outer Cone Distance)', valueMm: Re.toFixed(3), valueIn: mmToIn(Re).toFixed(4) },
      { symbol: 'Tx (b)', label: '치폭 (Face Width)', valueMm: b.toFixed(3), tolerance: bs.faceWidthTol || undefined },
      { symbol: 'jn', label: '법선 백래시 분담량 (Normal Backlash)', valueMm: backlashLabel },
      { symbol: 'smn', label: '평균치폭 법선 현치두께 (Ref.)', valueMm: normalChordalThickness.toFixed(3), valueIn: mmToIn(normalChordalThickness).toFixed(4) },
      ...(validNum(bs.cutterRadius)
        ? [
            {
              symbol: 'rc',
              label: '커터 / 연삭숫돌 반경 (Ref.)',
              valueMm:
                cutterUnit === 'inch'
                  ? `${inToMm(bs.cutterRadius).toFixed(3)} mm`
                  : `${bs.cutterRadius.toFixed(3)} mm`,
              valueIn:
                cutterUnit === 'inch'
                  ? `${bs.cutterRadius.toFixed(3)}"`
                  : `${mmToIn(bs.cutterRadius).toFixed(3)}"`,
            },
          ]
        : []),
      ...(validNum(bs.minWheelEdgeRadius)
        ? [
            {
              symbol: 're_min',
              label: '최소 연삭숫돌 에지 반경',
              valueMm:
                edgeUnit === 'inch'
                  ? `${inToMm(bs.minWheelEdgeRadius).toFixed(3)} mm`
                  : `${bs.minWheelEdgeRadius.toFixed(3)} mm`,
              valueIn:
                edgeUnit === 'inch'
                  ? `${bs.minWheelEdgeRadius.toFixed(3)}"`
                  : `${mmToIn(bs.minWheelEdgeRadius).toFixed(3)}"`,
            },
          ]
        : []),
      ...(validNum(bs.maxAdjacentSpacingError) || validNum(bs.maxOperatingSpacingError)
        ? [
            {
              symbol: 'fpt / Fp',
              label: `피치 오차 (${bs.datumRef ? `Datum ${bs.datumRef}` : '인접 / 운전'})`,
              valueMm: `${bs.maxAdjacentSpacingError?.toFixed(3) ?? '-'} / ${bs.maxOperatingSpacingError?.toFixed(3) ?? '-'}`,
            },
          ]
        : []),
    ];

    return {
      pitchDiameter: d,
      tipDiameter: da,
      rootDiameter: df,
      outerDiameter: outerDia,
      baseDiameter: db,
      formDiameter: tif,
      sapDiameter: sap,
      addendum: ha,
      dedendum: hf,
      gearDepth,
      ca,
      cb,
      profileCrown,
      leadCrown,
      filletRootRadius,
      diametralPitch,
      circularPitch: p,
      toothThickness: s,
      circularToothThickness: s,
      circularSpaceThickness: bevelCircularSpace,
      circularToothThicknessDefault: baseS,
      circularSpaceThicknessDefault: bevelBaseCircularSpace,
      transversePressureAngle: alphaDeg,
      transverseModule: m,
      undercutMinTeeth: zMin,
      hasUndercutRisk: zv < zMin && x < (1 - zv / zMin),
      spanTeethK: k,
      baseTangentLengthWk: wk,
      idealPinDia: idealPin,
      measurePinDia: activePin,
      overPinMeasurement: mop,
      fineTuneDefaults: {
        gearDepth: baseDepth,
        addendum: baseHa,
        dedendum: baseHf,
        outerDia: baseDa,
        rootDia: calcDf,
        tipDia: baseDa,
        tif: baseTif,
        sap: baseSap,
        ca: 0,
        cb: 0,
        profileCrown: 0,
        leadCrown: 0,
        overPin: baseMop,
        spanWk: baseWk,
        toothThickness: baseS,
        circularSpaceThickness: bevelBaseCircularSpace,
        measurePinDia: idealPin,
      },
      pitchConeAngleDeg: delta1Deg,
      matePitchConeAngleDeg: delta2Deg,
      outerConeDistance: Re,
      meanConeDistance: Rm,
      meanModule,
      faceAngleDeg,
      rootAngleDeg,
      equivalentTeethZv: zv,
      normalChordalThickness,
      handOfSpiral,
      bevelModelPitchDia: dModel,
      bevelCalcDefaults: {
        pitchAngleDeg: calcDelta1Deg,
        rootAngleDeg: calcRootAngleDeg,
        faceAngleDeg: calcFaceAngleDeg,
        outerConeDistance: calcRe,
        outsideDiameter: calcDa,
        normalChordalThickness: calcNormalChordal,
      },
      summaryRows,
    };
  }

  // Cylindrical Gears (Involute, Spline EX, Spline IN)
  const mt = m / Math.cos(betaRad);
  const alphaTRad = Math.atan(Math.tan(alphaRad) / Math.cos(betaRad));
  const alphaTDeg = alphaTRad * RAD;
  const d = mt * z;
  const db = d * Math.cos(alphaTRad);
  const p = Math.PI * mt;

  const isInternal = gearType === '스플라인(IN)';

  const baseHa = isInternal ? m * (haStar - x) : m * (haStar + x);
  const baseHf = isInternal ? m * (hfStar + x) : m * (hfStar - x);
  const baseDepth = baseHa + baseHf;
  const baseDa = isInternal ? d - 2 * baseHa : d + 2 * baseHa;
  const baseDf = isInternal ? d + 2 * baseHf : d - 2 * baseHf;
  const baseOuter = isInternal
    ? Math.max(baseDf * 1.25, Number(specs.boreDiameter) || baseDf * 1.3)
    : baseDa;
  const baseTif = isInternal ? baseDf - 0.35 * m : Math.max(db, baseDf + 0.35 * m);
  const baseSap = isInternal ? Math.max(baseDa, baseTif - 0.25 * m) : Math.max(baseTif, db + 0.45 * m);

  const ha = validNum(ft.addendum) ? ft.addendum : baseHa;
  let hf = validNum(ft.dedendum) ? ft.dedendum : baseHf;
  if (validNum(ft.gearDepth) && !validNum(ft.dedendum)) {
    hf = Math.max(0.05, ft.gearDepth - ha);
  }

  let da: number;
  let df: number;
  let outerDia: number;
  let baseS: number;
  let idealPin: number;

  if (isInternal) {
    da = validNum(ft.tipDia) ? ft.tipDia : d - 2 * ha; // Minor diameter
    df = validNum(ft.rootDia) ? ft.rootDia : d + 2 * hf; // Major diameter
    outerDia = validNum(ft.outerDia) ? ft.outerDia : baseOuter;
    baseS = m * (Math.PI / 2 - 2 * x * Math.tan(alphaRad)) + jt / 2;
    idealPin = 1.44 * m;
  } else {
    da = validNum(ft.tipDia) ? ft.tipDia : validNum(ft.outerDia) ? ft.outerDia : d + 2 * ha;
    df = validNum(ft.rootDia) ? ft.rootDia : d - 2 * hf;
    outerDia = validNum(ft.outerDia) ? ft.outerDia : da;
    baseS = m * (Math.PI / 2 + 2 * x * Math.tan(alphaRad)) - jt / 2;
    idealPin = gearType === '스플라인(EX)' ? 1.92 * m : 1.728 * m;
  }

  const s = validNum(ft.toothThickness)
    ? ft.toothThickness
    : validNum(ft.circularSpaceThickness)
    ? isInternal
      ? ft.circularSpaceThickness
      : Math.max(0.05, Math.min(p - 0.05, p - ft.circularSpaceThickness))
    : baseS;
  const circularToothThickness = isInternal ? Math.max(0.001, p - s) : s;
  const circularSpaceThickness = isInternal ? s : Math.max(0.001, p - s);
  const circularToothThicknessDefault = isInternal ? Math.max(0.001, p - baseS) : baseS;
  const circularSpaceThicknessDefault = isInternal ? baseS : Math.max(0.001, p - baseS);
  const activePin = validNum(ft.measurePinDia) ? ft.measurePinDia : idealPin;
  const ca = typeof ft.ca === 'number' && Number.isFinite(ft.ca) && ft.ca >= 0 ? ft.ca : 0;
  const cb = typeof ft.cb === 'number' && Number.isFinite(ft.cb) && ft.cb >= 0 ? ft.cb : 0;
  const profileCrown =
    typeof ft.profileCrown === 'number' && Number.isFinite(ft.profileCrown) && ft.profileCrown >= 0
      ? ft.profileCrown
      : 0;
  const leadCrown =
    typeof ft.leadCrown === 'number' && Number.isFinite(ft.leadCrown) && ft.leadCrown >= 0
      ? ft.leadCrown
      : 0;
  const defaultFilletRoot = gearType.includes('스플라인') ? 0.35 * m : 0.38 * m;
  const filletRootRadius =
    typeof specs.filletRootRadius === 'number' &&
    Number.isFinite(specs.filletRootRadius) &&
    specs.filletRootRadius >= 0
      ? specs.filletRootRadius
      : defaultFilletRoot;
  const diametralPitch = MM_PER_INCH / m;

  const gearDepth = validNum(ft.gearDepth)
    ? ft.gearDepth
    : Math.max(0.05, isInternal ? (df - da) / 2 : (da - df) / 2);
  const dForm = validNum(ft.tif)
    ? ft.tif
    : isInternal
    ? df - 0.35 * m
    : Math.max(db, df + 0.35 * m);
  const dSap = validNum(ft.sap)
    ? ft.sap
    : isInternal
    ? Math.max(da, dForm - 0.25 * m)
    : Math.max(dForm, db + 0.45 * m);

  const zMin = (2 * haStar * Math.cos(betaRad)) / (Math.sin(alphaTRad) * Math.sin(alphaTRad));
  const hasUndercutRisk = !isInternal && z < zMin && x < (1 - z / zMin) * haStar;

  // Base tangent length Wk (for external involute)
  const k = Math.max(1, Math.round((z * alphaTDeg) / 180 + 0.5));
  const baseWk =
    m *
    Math.cos(alphaRad) *
    (Math.PI * (k - 0.5) + z * inv(alphaTRad)) +
    2 * x * m * Math.sin(alphaRad) +
    (isInternal ? -(s - baseS) : s - baseS) * Math.cos(alphaRad);
  const wk = validNum(ft.spanWk) ? ft.spanWk : baseWk;

  const baseMop = calcOverPinFromThickness(gearType, mt, z, alphaTDeg, s, activePin);
  const mop = validNum(ft.overPin) ? ft.overPin : baseMop;

  const summaryRows = isInternal
    ? [
        { symbol: 'D', label: '피치원 지름 (Pitch Dia.)', valueMm: d.toFixed(3), valueIn: mmToIn(d).toFixed(4) },
        { symbol: 'D_ii', label: '내경 / 소경 (Tip / Minor)', valueMm: da.toFixed(3), valueIn: mmToIn(da).toFixed(4), tolerance: cleanTol(tol.tipDia) },
        { symbol: 'D_ei', label: '대경 (Root / Major)', valueMm: df.toFixed(3), valueIn: mmToIn(df).toFixed(4), tolerance: cleanTol(tol.rootDia) },
        { symbol: 'D_b', label: '기초원 지름 (Base Dia.)', valueMm: db.toFixed(3), valueIn: mmToIn(db).toFixed(4) },
        { symbol: 'h', label: '전치높이 (Gear Depth)', valueMm: gearDepth.toFixed(3), valueIn: mmToIn(gearDepth).toFixed(4), tolerance: cleanTol(tol.gearDepth) },
        { symbol: 'TIF / SAP', label: 'TIF / SAP (Form dia)', valueMm: `${dForm.toFixed(3)} / ${dSap.toFixed(3)}`, tolerance: cleanTol(tol.tif) || cleanTol(tol.sap) ? `${cleanTol(tol.tif) || '-'} / ${cleanTol(tol.sap) || '-'}` : undefined },
        { symbol: 's', label: '피치원 이두께 (Circular Tooth)', valueMm: circularToothThickness.toFixed(4), valueIn: mmToIn(circularToothThickness).toFixed(5), tolerance: cleanTol(tol.toothThickness) },
        { symbol: 'e', label: '피치원 이홈폭 (Circular Space)', valueMm: circularSpaceThickness.toFixed(4), valueIn: mmToIn(circularSpaceThickness).toFixed(5), tolerance: cleanTol(tol.circularSpaceThickness) },
        { symbol: 'M_Ri', label: `핀간 거리 (dp=${activePin.toFixed(2)})`, valueMm: mop.toFixed(4), valueIn: mmToIn(mop).toFixed(5), tolerance: cleanTol(tol.overPin) },
      ]
    : [
        { symbol: 'd', label: '기준원 지름 (Pitch Dia.)', valueMm: d.toFixed(3), valueIn: mmToIn(d).toFixed(4) },
        { symbol: 'd_a', label: '이끝원 / 외경 (Tip / OD)', valueMm: da.toFixed(3), valueIn: mmToIn(da).toFixed(4), tolerance: cleanTol(tol.tipDia) || cleanTol(tol.outerDia) },
        { symbol: 'd_f', label: '이뿌리원 (Root Dia.)', valueMm: df.toFixed(3), valueIn: mmToIn(df).toFixed(4), tolerance: cleanTol(tol.rootDia) },
        { symbol: 'd_b', label: '기초원 지름 (Base Dia.)', valueMm: db.toFixed(3), valueIn: mmToIn(db).toFixed(4) },
        { symbol: 'h', label: '전치높이 (Gear Depth)', valueMm: gearDepth.toFixed(3), valueIn: mmToIn(gearDepth).toFixed(4), tolerance: cleanTol(tol.gearDepth) },
        { symbol: 'TIF / SAP', label: 'TIF / SAP (Form dia)', valueMm: `${dForm.toFixed(3)} / ${dSap.toFixed(3)}`, tolerance: cleanTol(tol.tif) || cleanTol(tol.sap) ? `${cleanTol(tol.tif) || '-'} / ${cleanTol(tol.sap) || '-'}` : undefined },
        { symbol: 's', label: '기준원 이두께 (Circular Tooth)', valueMm: circularToothThickness.toFixed(4), valueIn: mmToIn(circularToothThickness).toFixed(5), tolerance: cleanTol(tol.toothThickness) },
        { symbol: 'e', label: '기준원 이홈폭 (Circular Space)', valueMm: circularSpaceThickness.toFixed(4), valueIn: mmToIn(circularSpaceThickness).toFixed(5), tolerance: cleanTol(tol.circularSpaceThickness) },
        { symbol: `W_${k}`, label: `걸치기 이두께 (Span ${k}t)`, valueMm: wk.toFixed(4), valueIn: mmToIn(wk).toFixed(5), tolerance: cleanTol(tol.spanWk) },
        { symbol: 'd_p / M', label: `기준핀(${activePin.toFixed(2)}) 오버핀`, valueMm: mop.toFixed(4), valueIn: mmToIn(mop).toFixed(5), tolerance: cleanTol(tol.overPin) },
      ];

  return {
    pitchDiameter: d,
    tipDiameter: da,
    rootDiameter: df,
    outerDiameter: outerDia,
    baseDiameter: db,
    formDiameter: dForm,
    sapDiameter: dSap,
    addendum: ha,
    dedendum: hf,
    gearDepth,
    ca,
    cb,
    profileCrown,
    leadCrown,
    filletRootRadius,
    diametralPitch,
    circularPitch: p,
    toothThickness: s,
    circularToothThickness,
    circularSpaceThickness,
    circularToothThicknessDefault,
    circularSpaceThicknessDefault,
    transversePressureAngle: alphaTDeg,
    transverseModule: mt,
    undercutMinTeeth: zMin,
    hasUndercutRisk,
    spanTeethK: k,
    baseTangentLengthWk: wk,
    idealPinDia: idealPin,
    measurePinDia: activePin,
    overPinMeasurement: mop,
    fineTuneDefaults: {
      gearDepth: baseDepth,
      addendum: baseHa,
      dedendum: baseHf,
      outerDia: baseOuter,
      rootDia: baseDf,
      tipDia: baseDa,
      tif: baseTif,
      sap: baseSap,
      ca: 0,
      cb: 0,
      profileCrown: 0,
      leadCrown: 0,
      overPin: baseMop,
      spanWk: baseWk,
      toothThickness: baseS,
      circularSpaceThickness: circularSpaceThicknessDefault,
      measurePinDia: idealPin,
    },
    summaryRows,
  };
}

/**
 * Compute Over-Pin (or Between-Pins for Internal) from Tooth Thickness (or Space Width)
 */
export function calcOverPinFromThickness(
  gearType: GearType,
  moduleVal: number,
  teeth: number,
  alphaDeg: number,
  toothThicknessOrSpaceMm: number,
  pinDiaMm: number
): number {
  const m = Math.max(0.1, moduleVal);
  const z = Math.max(4, Math.round(teeth));
  const alphaRad = Math.max(5, Math.min(48, alphaDeg)) * DEG;
  const d = m * z;
  const db = d * Math.cos(alphaRad);
  const isOdd = z % 2 === 1;
  const oddFactor = isOdd ? Math.cos((90 / z) * DEG) : 1;

  if (gearType === '스플라인(IN)') {
    // Exact internal between-pins formula (Machinery's Handbook / ISO 4156):
    // inv(phi_i) = e/d + inv(alpha) - dp/db
    const invPhiI = toothThicknessOrSpaceMm / d + inv(alphaRad) - pinDiaMm / db;
    if (invPhiI <= 0) return db - pinDiaMm;
    const phiI = invInv(invPhiI);
    return (db / Math.cos(phiI)) * oddFactor - pinDiaMm;
  }

  // External gear / spline
  const invPhiP = toothThicknessOrSpaceMm / d + inv(alphaRad) + pinDiaMm / db - Math.PI / z;
  if (invPhiP <= 0) return db + pinDiaMm;
  const phiP = invInv(invPhiP);
  return (db / Math.cos(phiP)) * oddFactor + pinDiaMm;
}

/**
 * Inverse 1: Given Pin Dia (dp) and Over-Pin Measurement (M), solve Tooth Thickness (s or e)
 */
export function calcThicknessFromPinAndMop(
  gearType: GearType,
  moduleVal: number,
  teeth: number,
  alphaDeg: number,
  pinDiaMm: number,
  mopMm: number
): number {
  const m = Math.max(0.1, moduleVal);
  const z = Math.max(4, Math.round(teeth));
  const alphaRad = Math.max(5, Math.min(48, alphaDeg)) * DEG;
  const d = m * z;
  const db = d * Math.cos(alphaRad);
  const isOdd = z % 2 === 1;
  const oddFactor = isOdd ? Math.cos((90 / z) * DEG) : 1;

  if (gearType === '스플라인(IN)') {
    const cosPhiI = Math.min(0.999999, Math.max(0.1, (db * oddFactor) / (mopMm + pinDiaMm)));
    const phiI = Math.acos(cosPhiI);
    const e = d * (inv(phiI) - inv(alphaRad) + pinDiaMm / db);
    return e;
  }

  const cosPhiP = Math.min(0.999999, Math.max(0.1, (db * oddFactor) / Math.max(0.1, mopMm - pinDiaMm)));
  const phiP = Math.acos(cosPhiP);
  const s = d * (inv(phiP) - inv(alphaRad) - pinDiaMm / db + Math.PI / z);
  return s;
}

/**
 * Inverse 2: Given Tooth Thickness (s) and Over-Pin Measurement (M), solve Pin Dia (dp) via Newton-Raphson
 */
export function calcPinFromThicknessAndMop(
  gearType: GearType,
  moduleVal: number,
  teeth: number,
  alphaDeg: number,
  toothThicknessMm: number,
  targetMopMm: number
): number {
  let dp = moduleVal * (gearType === '스플라인(IN)' ? 1.44 : 1.728);
  for (let i = 0; i < 40; i++) {
    const f = calcOverPinFromThickness(gearType, moduleVal, teeth, alphaDeg, toothThicknessMm, dp) - targetMopMm;
    const h = 1e-4;
    const df =
      (calcOverPinFromThickness(gearType, moduleVal, teeth, alphaDeg, toothThicknessMm, dp + h) -
        calcOverPinFromThickness(gearType, moduleVal, teeth, alphaDeg, toothThicknessMm, dp - h)) /
      (2 * h);
    if (Math.abs(df) < 1e-9) break;
    const next = dp - f / df;
    if (Math.abs(next - dp) < 1e-7) {
      dp = next;
      break;
    }
    dp = Math.max(0.05, next);
  }
  return dp;
}

export type LinkedPinThicknessTrigger =
  | 'measurePinDia'
  | 'overPin'
  | 'toothThickness'
  | 'circularSpaceThickness';

/**
 * Bidirectional coupled solver for Pin dia (dp) -> Initial OPD/ToothThickness/CircularSpace,
 * and subsequent OPD (M) <-> Circular Tooth Thickness (s) <-> Circular Space Thickness (e).
 *
 * Rules:
 * 1) Editing Pin dia (dp): initializes Tooth Thickness (s) & Circular Space (e) to nominal values,
 *    and recalculates initial OPD/OBD (M) from (newDp, nominal s/e).
 * 2) Editing OPD (M): keeps active dp fixed, solves Tooth Thickness (s) and Circular Space (e = p - s).
 * 3) Editing Circular Tooth Thickness (s): keeps active dp fixed, updates e = p - s and recalculates OPD (M).
 * 4) Editing Circular Space Thickness (e): keeps active dp fixed, updates s = p - e and recalculates OPD (M).
 * 5) Clearing Pin dia clears the linked group back to theoretical defaults; clearing OPD/s/e resets them
 *    to the initial values for the currently active Pin dia.
 */
export function solvePinOpdThicknessFineTune(
  gearType: GearType,
  specs: GearDesignSpecs,
  metrics: GearCalculatedMetrics,
  trigger: LinkedPinThicknessTrigger,
  nextVal: number | undefined
): GearFineTuneSpecs {
  const nextFt: GearFineTuneSpecs = { ...(specs.fineTune || {}) };
  const isValid = nextVal !== undefined && Number.isFinite(nextVal) && nextVal > 0;
  const isInternal = gearType === '스플라인(IN)';
  const isBevel = gearType === '베벨기어';
  const effType: GearType = isBevel ? '인볼루트' : gearType;
  const effMod = Math.max(0.1, metrics.transverseModule || Number(specs.module) || 2);
  const effTeeth = isBevel
    ? Math.max(4, Math.round(metrics.equivalentTeethZv || Number(specs.teeth) || 20))
    : Math.max(4, Math.round(Number(specs.teeth) || 20));
  const effAlphaT = Math.min(
    48,
    Math.max(5, metrics.transversePressureAngle || Number(specs.pressureAngle) || 20)
  );
  const p = Math.max(0.2, metrics.circularPitch);
  const clampThick = (v: number) => Math.max(0.05, Math.min(p - 0.05, v));
  const round4 = (v: number) => Math.round(v * 10000) / 10000;

  if (!isValid) {
    if (trigger === 'measurePinDia') {
      delete nextFt.measurePinDia;
    }
    delete nextFt.overPin;
    delete nextFt.toothThickness;
    delete nextFt.circularSpaceThickness;
    delete nextFt.spanWk;
    return nextFt;
  }

  // Trigger 1: Pin dia (dp) changed -> initialize OPD, Circular Tooth Thickness (s), Circular Space (e)
  if (trigger === 'measurePinDia') {
    const newDp = round4(nextVal);
    const initSOrE = metrics.fineTuneDefaults.toothThickness;
    const initMop = calcOverPinFromThickness(effType, effMod, effTeeth, effAlphaT, initSOrE, newDp);
    const initSpaceE = isInternal ? initSOrE : clampThick(p - initSOrE);
    nextFt.measurePinDia = newDp;
    nextFt.overPin = round4(initMop);
    nextFt.toothThickness = round4(initSOrE);
    nextFt.circularSpaceThickness = round4(initSpaceE);
    delete nextFt.spanWk;
    return nextFt;
  }

  const activeDp = Math.max(0.05, metrics.measurePinDia);

  // Trigger 2: OPD / OBD (M) changed -> solve Tooth Thickness (s) & Circular Space (e)
  if (trigger === 'overPin') {
    const nextMop = round4(nextVal);
    const solvedSOrE = clampThick(
      calcThicknessFromPinAndMop(effType, effMod, effTeeth, effAlphaT, activeDp, nextMop)
    );
    const nextSpaceE = isInternal ? solvedSOrE : clampThick(p - solvedSOrE);
    nextFt.overPin = nextMop;
    nextFt.toothThickness = round4(solvedSOrE);
    nextFt.circularSpaceThickness = round4(nextSpaceE);
    delete nextFt.spanWk;
    return nextFt;
  }

  // Trigger 3: Circular Tooth Thickness (s) changed -> update Circular Space (e = p - s) & OPD (M)
  if (trigger === 'toothThickness') {
    const nextToothS = clampThick(nextVal);
    const nextSpaceE = clampThick(p - nextToothS);
    const sOrE = isInternal ? nextSpaceE : nextToothS;
    const nextMop = calcOverPinFromThickness(effType, effMod, effTeeth, effAlphaT, sOrE, activeDp);
    nextFt.toothThickness = round4(sOrE);
    nextFt.circularSpaceThickness = round4(nextSpaceE);
    nextFt.overPin = round4(nextMop);
    delete nextFt.spanWk;
    return nextFt;
  }

  // Trigger 4: Circular Space Thickness (e) changed -> update Circular Tooth Thickness (s = p - e) & OPD (M)
  const nextSpaceE = clampThick(nextVal);
  const nextToothS = clampThick(p - nextSpaceE);
  const sOrE = isInternal ? nextSpaceE : nextToothS;
  const nextMop = calcOverPinFromThickness(effType, effMod, effTeeth, effAlphaT, sOrE, activeDp);
  nextFt.toothThickness = round4(sOrE);
  nextFt.circularSpaceThickness = round4(nextSpaceE);
  nextFt.overPin = round4(nextMop);
  delete nextFt.spanWk;
  return nextFt;
}

export type ProcessReviewField =
  | 'pinDia'
  | 'thickness'
  | 'spaceWidth'
  | 'spanWk'
  | 'rootDia'
  | 'gearDepth';

export interface ProcessReviewLinkedResult {
  pinDia: number;     // OPD / OBD (M)
  thickness: number;  // Circular Tooth Thickness (s)
  spaceWidth: number; // Circular Space Thickness (e = p - s)
  spanWk: number;
  rootDia: number;
  gearDepth: number;
}

/**
 * Dual-Group Independent Process Review Solver (공정검토):
 * - Group A (두께 4항목 상호 연계): OPD(M) <-> 치두께(s) <-> Circular Space(e) <-> 걸치기(Wk) (치저경/치고 미변경)
 * - Group B (깊이/저경 2항목 상호 연계): 치저경(df) <-> 치고(h) (두께 4항목 미변경)
 */
export function solveProcessReviewLinked(
  gearType: GearType,
  specs: GearDesignSpecs,
  metrics: GearCalculatedMetrics,
  editedField: ProcessReviewField,
  targetVal: number,
  currentReview?: ProcessReviewLinkedResult | null
): ProcessReviewLinkedResult {
  const basePinDia = metrics.overPinMeasurement;
  const baseToothS = metrics.circularToothThickness;
  const baseSpaceE = metrics.circularSpaceThickness;
  const baseSpanWk = metrics.baseTangentLengthWk;
  const baseRootDia = metrics.rootDiameter;
  const baseGearDepth = metrics.gearDepth;
  const p = Math.max(0.2, metrics.circularPitch);

  const preservedPinDia = currentReview ? currentReview.pinDia : basePinDia;
  const preservedThickness = currentReview ? currentReview.thickness : baseToothS;
  const preservedSpaceWidth = currentReview ? currentReview.spaceWidth : baseSpaceE;
  const preservedSpanWk = currentReview ? currentReview.spanWk : baseSpanWk;
  const preservedRootDia = currentReview ? currentReview.rootDia : baseRootDia;
  const preservedGearDepth = currentReview ? currentReview.gearDepth : baseGearDepth;

  if (!Number.isFinite(targetVal)) {
    return {
      pinDia: preservedPinDia,
      thickness: preservedThickness,
      spaceWidth: preservedSpaceWidth,
      spanWk: preservedSpanWk,
      rootDia: preservedRootDia,
      gearDepth: preservedGearDepth,
    };
  }

  const isBevel = gearType === '베벨기어';
  const isInternal = gearType === '스플라인(IN)';

  // Group B: 치저경 (df) <-> 치고 (h) 독립 연동 (이끝경 da 고정 기준)
  if (editedField === 'rootDia' || editedField === 'gearDepth') {
    const depthSign = isInternal ? 1 : -1;
    const depthFactor = isBevel
      ? 2 * Math.max(0.2, Math.cos((metrics.pitchConeAngleDeg || 26.5) * DEG))
      : 2;

    if (editedField === 'rootDia') {
      const nextRootDia = targetVal;
      const dDf = nextRootDia - baseRootDia;
      const nextGearDepth = Math.max(0.05, baseGearDepth + (depthSign * dDf) / depthFactor);
      return {
        pinDia: preservedPinDia,
        thickness: preservedThickness,
        spaceWidth: preservedSpaceWidth,
        spanWk: preservedSpanWk,
        rootDia: nextRootDia,
        gearDepth: nextGearDepth,
      };
    }

    const nextGearDepth = Math.max(0.05, targetVal);
    const dH = nextGearDepth - baseGearDepth;
    const nextRootDia = Math.max(0.2, baseRootDia + depthSign * depthFactor * dH);
    return {
      pinDia: preservedPinDia,
      thickness: preservedThickness,
      spaceWidth: preservedSpaceWidth,
      spanWk: preservedSpanWk,
      rootDia: nextRootDia,
      gearDepth: nextGearDepth,
    };
  }

  // Group A: OPD(M) <-> 치두께(s) <-> Circular Space(e) <-> 걸치기(Wk) 4항목 상호 연동 (치저경/치고 독립 유지)
  const effType: GearType = isBevel ? '인볼루트' : gearType;
  const effMod = Math.max(0.1, metrics.transverseModule || Number(specs.module) || 2);
  const effTeeth = isBevel
    ? Math.max(4, Math.round(metrics.equivalentTeethZv || Number(specs.teeth) || 20))
    : Math.max(4, Math.round(Number(specs.teeth) || 20));
  const effAlphaT = Math.min(48, Math.max(5, metrics.transversePressureAngle || Number(specs.pressureAngle) || 20));
  const alphaNRad = Math.min(48, Math.max(5, Number(specs.pressureAngle) || 20)) * DEG;
  const cosAlphaN = Math.max(0.2, Math.cos(alphaNRad));
  const dp = Math.max(0.1, metrics.measurePinDia);

  const calcMopAt = (sOrEVal: number) =>
    calcOverPinFromThickness(effType, effMod, effTeeth, effAlphaT, sOrEVal, dp);
  const calcSOrEAtMop = (mVal: number) =>
    calcThicknessFromPinAndMop(effType, effMod, effTeeth, effAlphaT, dp, mVal);

  const baseSOrE = isInternal ? baseSpaceE : baseToothS;
  const modelMopAtBase = calcMopAt(baseSOrE);
  const modelSOrEAtBaseMop = calcSOrEAtMop(basePinDia);

  if (editedField === 'thickness') {
    const nextToothS = targetVal;
    const nextSpaceE = Math.max(0.01, p - nextToothS);
    const nextSOrE = isInternal ? nextSpaceE : nextToothS;
    const dS = nextToothS - baseToothS;
    const nextPinDia = basePinDia + (calcMopAt(nextSOrE) - modelMopAtBase);
    const nextSpanWk = baseSpanWk + dS * cosAlphaN;
    return {
      pinDia: nextPinDia,
      thickness: nextToothS,
      spaceWidth: nextSpaceE,
      spanWk: nextSpanWk,
      rootDia: preservedRootDia,
      gearDepth: preservedGearDepth,
    };
  }

  if (editedField === 'spaceWidth') {
    const nextSpaceE = targetVal;
    const nextToothS = Math.max(0.01, p - nextSpaceE);
    const nextSOrE = isInternal ? nextSpaceE : nextToothS;
    const dS = nextToothS - baseToothS;
    const nextPinDia = basePinDia + (calcMopAt(nextSOrE) - modelMopAtBase);
    const nextSpanWk = baseSpanWk + dS * cosAlphaN;
    return {
      pinDia: nextPinDia,
      thickness: nextToothS,
      spaceWidth: nextSpaceE,
      spanWk: nextSpanWk,
      rootDia: preservedRootDia,
      gearDepth: preservedGearDepth,
    };
  }

  if (editedField === 'pinDia') {
    const nextPinDia = targetVal;
    const dSOrE = calcSOrEAtMop(nextPinDia) - modelSOrEAtBaseMop;
    const nextSpaceE = isInternal ? baseSpaceE + dSOrE : Math.max(0.01, p - (baseToothS + dSOrE));
    const nextToothS = isInternal ? Math.max(0.01, p - nextSpaceE) : baseToothS + dSOrE;
    const dS = nextToothS - baseToothS;
    const nextSpanWk = baseSpanWk + dS * cosAlphaN;
    return {
      pinDia: nextPinDia,
      thickness: nextToothS,
      spaceWidth: nextSpaceE,
      spanWk: nextSpanWk,
      rootDia: preservedRootDia,
      gearDepth: preservedGearDepth,
    };
  }

  // editedField === 'spanWk'
  const nextSpanWk = targetVal;
  const dWk = nextSpanWk - baseSpanWk;
  const dS = dWk / cosAlphaN;
  const nextToothS = baseToothS + dS;
  const nextSpaceE = Math.max(0.01, p - nextToothS);
  const nextSOrE = isInternal ? nextSpaceE : nextToothS;
  const nextPinDia = basePinDia + (calcMopAt(nextSOrE) - modelMopAtBase);
  return {
    pinDia: nextPinDia,
    thickness: nextToothS,
    spaceWidth: nextSpaceE,
    spanWk: nextSpanWk,
    rootDia: preservedRootDia,
    gearDepth: preservedGearDepth,
  };
}

export interface Gear2DGeometry {
  gearPath: string;
  outerRingPath?: string; // for internal spline housing
  boreRadius: number;
  pitchRadius: number;
  tipRadius: number;
  rootRadius: number;
  baseRadius: number;
  tifRadius: number;
  sapRadius: number;
  viewRadius: number;
  singleToothPath: string;
  bevelSection?: {
    pinionPolygon: string;
    pinionBodyPolygon?: string;
    gearPolygon: string;
    axisLines: Array<{ x1: number; y1: number; x2: number; y2: number; dashed?: boolean }>;
    coneDistance: number;
    delta1Deg: number;
    delta2Deg: number;
    centerX: number;
    centerY: number;
    eqPitchRadius: number;
  };
}

/**
 * Generates exact parametric involute 2D CAD SVG paths
 */
export function generateGear2DGeometry(gearType: GearType, specs: GearDesignSpecs): Gear2DGeometry {
  const metrics = calculateGearMetrics(gearType, specs);
  const z = Math.max(4, Math.min(180, Math.round(Number(specs.teeth) || 20)));
  const isInternal = gearType === '스플라인(IN)';

  const rp = metrics.pitchDiameter / 2;
  const ra = metrics.tipDiameter / 2;
  const rf = metrics.rootDiameter / 2;
  const rb = metrics.baseDiameter / 2;
  const rTif = metrics.formDiameter / 2;
  const rSap = metrics.sapDiameter / 2;
  const alphaRad = (metrics.transversePressureAngle || 20) * DEG;

  if (gearType === '베벨기어') {
    const delta1Deg = Math.max(4, Math.min(86, metrics.pitchConeAngleDeg || 45));
    const delta1 = delta1Deg * DEG;
    const sigmaDeg = Math.min(175, Math.max(delta1Deg + 5, Number(specs.shaftAngle) || 90));
    const delta2Deg = Math.max(4, sigmaDeg - delta1Deg);
    const delta2 = delta2Deg * DEG;
    const sigma = delta1 + delta2;

    const sinD1 = Math.sin(delta1);
    const cosD1 = Math.cos(delta1);
    const ha = Math.max(0.05, metrics.addendum);
    const hf = Math.max(0.05, metrics.dedendum);

    const rpModel = (metrics.bevelModelPitchDia ?? metrics.pitchDiameter) / 2;
    const ReGeom = rpModel / Math.max(0.08, sinD1);
    const Re = Math.max(10, metrics.outerConeDistance ? Math.min(ReGeom * 1.35, Math.max(ReGeom * 0.72, metrics.outerConeDistance)) : ReGeom);
    const b = Math.min(Re * 0.68, Math.max(2, Number(specs.faceWidth) || Re * 0.28));
    const Ri = Math.max(Re * 0.25, Re - b);

    const thetaA =
      metrics.faceAngleDeg !== undefined
        ? Math.max(0.004, Math.min(25 * DEG, (metrics.faceAngleDeg - delta1Deg) * DEG))
        : Math.atan(ha / Re);
    const thetaF =
      metrics.rootAngleDeg !== undefined
        ? Math.max(0.004, Math.min(25 * DEG, (delta1Deg - metrics.rootAngleDeg) * DEG))
        : Math.atan(hf / Re);

    const haToe = Math.max(ha * 0.18, ha - b * Math.tan(thetaA));
    const hfToe = Math.max(hf * 0.18, hf - b * Math.tan(thetaF));

    // In 2D SVG section: +X is main gear axis from cone apex (0,0) toward heel, -Y is radial up (+r), +Y is radial down (-r).
    const heelPitchX = Re * cosD1;
    const heelPitchR = Re * sinD1;
    const toePitchX = Ri * cosD1;
    const toePitchR = Ri * sinD1;

    // Outward normal to pitch cone in (x, r) plane: n_x = -sinD1, n_r = +cosD1
    const tipHeelX = heelPitchX - ha * sinD1;
    const tipHeelR = heelPitchR + ha * cosD1;
    const tipToeX = toePitchX - haToe * sinD1;
    const tipToeR = toePitchR + haToe * cosD1;

    const rootHeelX = heelPitchX + hf * sinD1;
    const rootHeelR = Math.max(1, heelPitchR - hf * cosD1);
    const rootToeX = toePitchX + hfToe * sinD1;
    const rootToeR = Math.max(1, toePitchR - hfToe * cosD1);

    // Blank body back face & central bore
    const backThick = Math.max(b * 0.3, (Number(specs.module) || 2) * 2.2);
    const backX = Math.max(rootHeelX, heelPitchX) + backThick;
    const rawBoreR = Math.max(0, (Number(specs.boreDiameter) || 0) / 2);
    const boreR = Math.min(rawBoreR, Math.max(0, rootToeR - Math.max(2, (Number(specs.module) || 2) * 0.8)));
    const webFrontX = rootToeX + Math.min(backThick * 0.35, b * 0.12);

    const fmt = (x: number, y: number) => `${x.toFixed(3)} ${y.toFixed(3)}`;

    // Upper & lower tooth trapezoids (main bevel gear)
    const upperTooth = `M ${fmt(tipHeelX, -tipHeelR)} L ${fmt(tipToeX, -tipToeR)} L ${fmt(rootToeX, -rootToeR)} L ${fmt(rootHeelX, -rootHeelR)} Z`;
    const lowerTooth = `M ${fmt(tipHeelX, tipHeelR)} L ${fmt(tipToeX, tipToeR)} L ${fmt(rootToeX, rootToeR)} L ${fmt(rootHeelX, rootHeelR)} Z`;
    const pinionPolygon = `${upperTooth} ${lowerTooth}`;

    // Upper & lower blank cross-section behind the root cone, leaving a clear bore opening around y=0
    const upperBody =
      boreR > 0.5
        ? `M ${fmt(rootHeelX, -rootHeelR)} L ${fmt(rootToeX, -rootToeR)} L ${fmt(webFrontX, -boreR)} L ${fmt(backX, -boreR)} L ${fmt(backX, -rootHeelR * 0.96)} Z`
        : `M ${fmt(rootHeelX, -rootHeelR)} L ${fmt(rootToeX, -rootToeR)} L ${fmt(webFrontX, 0)} L ${fmt(rootToeX, rootToeR)} L ${fmt(rootHeelX, rootHeelR)} L ${fmt(backX, rootHeelR * 0.96)} L ${fmt(backX, -rootHeelR * 0.96)} Z`;
    const lowerBody =
      boreR > 0.5
        ? `M ${fmt(rootHeelX, rootHeelR)} L ${fmt(rootToeX, rootToeR)} L ${fmt(webFrontX, boreR)} L ${fmt(backX, boreR)} L ${fmt(backX, rootHeelR * 0.96)} Z`
        : '';
    const pinionBodyPolygon = lowerBody ? `${upperBody} ${lowerBody}` : upperBody;

    // Mating bevel gear cross-section rotated around cone apex (0,0) by shaft angle Σ
    const pt = (r: number, ang: number): [number, number] => [r * Math.cos(ang), -r * Math.sin(ang)];
    const gThetaA = Math.atan(ha / Re);
    const gThetaF = Math.atan(hf / Re);

    const g1 = pt(Re, sigma - (delta2 + gThetaA));
    const g2 = pt(Ri, sigma - (delta2 + gThetaA));
    const g3 = pt(Ri, sigma - (delta2 - gThetaF));
    const g4 = pt(Re, sigma - (delta2 - gThetaF));

    const gb1 = pt(Re, sigma + (delta2 + gThetaA));
    const gb2 = pt(Ri, sigma + (delta2 + gThetaA));
    const gb3 = pt(Ri, sigma + (delta2 - gThetaF));
    const gb4 = pt(Re, sigma + (delta2 - gThetaF));

    const gearPolygon = `M ${fmt(g1[0], g1[1])} L ${fmt(g2[0], g2[1])} L ${fmt(g3[0], g3[1])} L ${fmt(g4[0], g4[1])} Z M ${fmt(gb1[0], gb1[1])} L ${fmt(gb2[0], gb2[1])} L ${fmt(gb3[0], gb3[1])} L ${fmt(gb4[0], gb4[1])} Z M ${fmt(g3[0], g3[1])} L ${fmt(gb3[0], gb3[1])} L ${fmt(gb4[0], gb4[1])} L ${fmt(g4[0], g4[1])} Z`;

    const axisEnd = Math.max(backX * 1.12, Re * 1.16);
    const gAxis = pt(Re * 1.16, sigma);
    const pPitchTop = pt(Re * 1.06, delta1);
    const pPitchBot = pt(Re * 1.06, -delta1);
    const gPitchOther = pt(Re * 1.06, sigma + delta2);

    const axisLines = [
      { x1: -Re * 0.18, y1: 0, x2: axisEnd, y2: 0, dashed: true },
      { x1: 0, y1: 0, x2: gAxis[0], y2: gAxis[1], dashed: true },
      { x1: 0, y1: 0, x2: pPitchTop[0], y2: pPitchTop[1], dashed: true },
      { x1: 0, y1: 0, x2: pPitchBot[0], y2: pPitchBot[1], dashed: true },
      { x1: 0, y1: 0, x2: gPitchOther[0], y2: gPitchOther[1], dashed: true },
    ];

    // Auto-compute framing bounds so any shaft angle (60°~170°) stays centered in SVG viewBox
    const allPts: Array<[number, number]> = [
      [0, 0],
      [tipHeelX, -tipHeelR],
      [tipHeelX, tipHeelR],
      [backX, -rootHeelR],
      [backX, rootHeelR],
      g1,
      g4,
      gb1,
      gb4,
      gAxis,
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [px, py] of allPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const centerX = (minX + maxX) * 0.5;
    const centerY = (minY + maxY) * 0.5;
    const viewRadius = Math.max(15, Math.max(maxX - minX, maxY - minY) * 0.55);

    const eqRp = rpModel / Math.max(0.08, Math.abs(cosD1));
    const eqTeeth = Math.max(8, Math.min(220, Math.round(z / Math.max(0.08, Math.abs(cosD1)))));
    const pModel = (2 * Math.PI * rpModel) / Math.max(4, z);
    const sRatio = metrics.toothThickness / Math.max(0.1, metrics.circularPitch);
    const eqToothS = Math.max(0.22, Math.min(0.72, sRatio)) * pModel;

    const eqGeom = buildCylindricalPaths(
      eqTeeth,
      eqRp,
      eqRp + ha,
      Math.max(0.5, eqRp - hf),
      eqRp * Math.cos(alphaRad),
      eqToothS,
      false
    );

    return {
      gearPath: eqGeom.fullPath,
      boreRadius: boreR,
      pitchRadius: rpModel,
      tipRadius: ra,
      rootRadius: rf,
      baseRadius: rb,
      tifRadius: rTif,
      sapRadius: rSap,
      viewRadius,
      singleToothPath: eqGeom.singleToothPath,
      bevelSection: {
        pinionPolygon,
        pinionBodyPolygon,
        gearPolygon,
        axisLines,
        coneDistance: Re,
        delta1Deg,
        delta2Deg,
        centerX,
        centerY,
        eqPitchRadius: eqRp,
      },
    };
  }

  const effectiveFilletR =
    specs.splineRootType === 'Flat Root'
      ? Math.min(metrics.filletRootRadius, 0.08 * Math.max(0.2, Number(specs.module) || 2))
      : metrics.filletRootRadius;
  const cyl = buildCylindricalPaths(
    z,
    rp,
    ra,
    rf,
    rb,
    metrics.toothThickness,
    isInternal,
    rTif,
    effectiveFilletR
  );
  const boreR = isInternal
    ? Math.max(rf * 1.08, (specs.fineTune?.outerDia || Number(specs.boreDiameter) || dfRadiusFallback(rf)) / 2)
    : Math.max(0, Math.min(rf * 0.85, (Number(specs.boreDiameter) || rp * 0.36) / 2));

  let outerRingPath: string | undefined;
  if (isInternal) {
    const rOut = boreR;
    outerRingPath = `M ${rOut.toFixed(3)} 0 A ${rOut.toFixed(3)} ${rOut.toFixed(3)} 0 1 0 ${(-rOut).toFixed(3)} 0 A ${rOut.toFixed(3)} ${rOut.toFixed(3)} 0 1 0 ${rOut.toFixed(3)} 0 Z ${cyl.fullPath}`;
  }

  return {
    gearPath: isInternal && outerRingPath ? outerRingPath : cyl.fullPath,
    outerRingPath,
    boreRadius: boreR,
    pitchRadius: rp,
    tipRadius: ra,
    rootRadius: rf,
    baseRadius: rb,
    tifRadius: rTif,
    sapRadius: rSap,
    viewRadius: isInternal ? boreR * 1.14 : ra * 1.14,
    singleToothPath: cyl.singleToothPath,
  };
}

function dfRadiusFallback(rf: number): number {
  return rf * 2 * 1.3;
}

function buildCylindricalPaths(
  z: number,
  rp: number,
  ra: number,
  rf: number,
  rb: number,
  sOrE: number,
  isInternal: boolean,
  rTif = 0,
  filletR = 0
): { fullPath: string; singleToothPath: string } {
  const pitchStep = (2 * Math.PI) / z;
  const alphaP = Math.acos(Math.min(0.9999, rb / rp));
  const steps = z > 70 ? 6 : 10;

  if (isInternal) {
    // Internal Spline: Teeth point inward from rf (Major) to ra (Minor).
    // Space centered at angle 0, tooth centered at angle pitchStep/2.
    // Half-space angular width at pitch circle:
    const halfSpacePitch = sOrE / (2 * rp);
    // Base angle of right flank of space centered at 0:
    const baseAngleSpace = halfSpacePitch + inv(alphaP);

    const rStart = Math.max(ra, rb);
    const rEnd = rf;

    const getFlankPoint = (r: number, sign: number): [number, number] => {
      const clampedR = Math.max(rb, r);
      const phi = Math.acos(Math.min(1, rb / clampedR));
      const theta = sign * (baseAngleSpace - inv(phi));
      return [r * Math.cos(theta), r * Math.sin(theta)];
    };

    const parts: string[] = [];
    for (let i = 0; i < z; i++) {
      const centerAng = i * pitchStep;
      const rot = (p: [number, number]): [number, number] => {
        const c = Math.cos(centerAng);
        const s = Math.sin(centerAng);
        return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
      };

      const pts: Array<[number, number]> = [];
      // Left tip corner (if ra < rb, radial line from ra to rb)
      if (ra < rb) {
        const phi0 = 0;
        const th0 = -(baseAngleSpace - inv(phi0));
        pts.push(rot([ra * Math.cos(th0), ra * Math.sin(th0)]));
      }
      // Left involute from rStart up to rEnd (major)
      for (let k = 0; k <= steps; k++) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        pts.push(rot(getFlankPoint(r, -1)));
      }
      // Right involute from rEnd down to rStart
      for (let k = steps; k >= 0; k--) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        pts.push(rot(getFlankPoint(r, 1)));
      }
      if (ra < rb) {
        const th0 = baseAngleSpace;
        pts.push(rot([ra * Math.cos(th0), ra * Math.sin(th0)]));
      }

      if (i === 0) {
        parts.push(`M ${pts[0][0].toFixed(3)} ${pts[0][1].toFixed(3)}`);
      } else {
        parts.push(`L ${pts[0][0].toFixed(3)} ${pts[0][1].toFixed(3)}`);
      }
      for (let pIdx = 1; pIdx < pts.length; pIdx++) {
        parts.push(`L ${pts[pIdx][0].toFixed(3)} ${pts[pIdx][1].toFixed(3)}`);
      }
    }
    parts.push('Z');

    // 2-tooth detail around angle 0: Tooth 1 at -pitchStep/2, central root valley (rf) at 0, Tooth 2 at +pitchStep/2
    const buildInternalSingleTooth = (toothCenter: number): Array<[number, number]> => {
      const rot = (p: [number, number]): [number, number] => {
        const c = Math.cos(toothCenter);
        const s = Math.sin(toothCenter);
        return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
      };
      const toothPt = (r: number, sign: number): [number, number] => {
        const clampedR = Math.max(rb, r);
        const phi = Math.acos(Math.min(1, rb / clampedR));
        const tAng = sign * (pitchStep / 2 - baseAngleSpace + inv(phi));
        return [r * Math.cos(tAng), r * Math.sin(tAng)];
      };
      const stPts: Array<[number, number]> = [];
      stPts.push(rot(toothPt(rEnd, -1)));
      for (let k = steps; k >= 0; k--) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        stPts.push(rot(toothPt(r, -1)));
      }
      if (ra < rb) {
        stPts.push(rot(toothPt(ra, -1)));
        stPts.push(rot([ra, 0]));
        stPts.push(rot(toothPt(ra, 1)));
      } else {
        stPts.push(rot([ra, 0]));
      }
      for (let k = 0; k <= steps; k++) {
        const r = rStart + ((rEnd - rStart) * k) / steps;
        stPts.push(rot(toothPt(r, 1)));
      }
      stPts.push(rot(toothPt(rEnd, 1)));
      return stPts;
    };

    const arc2D = (radius: number, aStart: number, aEnd: number, segs: number): Array<[number, number]> => {
      const out: Array<[number, number]> = [];
      for (let k = 0; k <= segs; k++) {
        const ang = aStart + ((aEnd - aStart) * k) / segs;
        out.push([radius * Math.cos(ang), radius * Math.sin(ang)]);
      }
      return out;
    };

    const t1Pts = buildInternalSingleTooth(-pitchStep / 2);
    const t2Pts = buildInternalSingleTooth(pitchStep / 2);
    const t1FirstAng = Math.atan2(t1Pts[0][1], t1Pts[0][0]);
    const t1LastAng = Math.atan2(t1Pts[t1Pts.length - 1][1], t1Pts[t1Pts.length - 1][0]);
    const t2FirstAng = Math.atan2(t2Pts[0][1], t2Pts[0][0]);
    const t2LastAng = Math.atan2(t2Pts[t2Pts.length - 1][1], t2Pts[t2Pts.length - 1][0]);

    const halfSector = Math.min(Math.PI * 0.48, Math.max(pitchStep * 1.08, Math.abs(t1FirstAng) + pitchStep * 0.14));
    const leadInEnd = Math.max(-halfSector, t1FirstAng);
    const leadOutStart = Math.min(halfSector, t2LastAng);
    const rOuterHousing = rf + Math.max((rf - ra) * 0.72, rp * pitchStep * 0.36);

    const sectorPts: Array<[number, number]> = [
      ...arc2D(rf, -halfSector, leadInEnd, 6),
      ...t1Pts,
      ...(t2FirstAng > t1LastAng ? arc2D(rf, t1LastAng, t2FirstAng, 12) : []),
      ...t2Pts,
      ...arc2D(rf, leadOutStart, halfSector, 6),
      ...arc2D(rOuterHousing, halfSector, -halfSector, 20),
    ];

    const singleParts: string[] = [
      `M ${sectorPts[0][0].toFixed(3)} ${sectorPts[0][1].toFixed(3)}`,
    ];
    for (let pIdx = 1; pIdx < sectorPts.length; pIdx++) {
      singleParts.push(`L ${sectorPts[pIdx][0].toFixed(3)} ${sectorPts[pIdx][1].toFixed(3)}`);
    }
    singleParts.push('Z');

    return { fullPath: parts.join(' '), singleToothPath: singleParts.join(' ') };
  }

  // External Involute / Spline(EX)
  const halfToothPitch = sOrE / (2 * rp);
  const baseHalfAngle = halfToothPitch + inv(alphaP);
  const toothHeight = Math.max(0.2, ra - rf);
  const safeFilletR = Math.max(0.02, Math.min(filletR > 0 ? filletR : toothHeight * 0.16, toothHeight * 0.45));
  // Start active involute at max(rb, TIF) bounded cleanly between rf and rp (with fillet room above rf)
  const minFilletDrop = Math.min(toothHeight * 0.28, Math.max(safeFilletR * 0.55, 0.03));
  const rawInvStart = Math.max(rb, rTif > rf ? rTif : rf + minFilletDrop);
  const rStart = Math.min(ra - toothHeight * 0.12, Math.max(rf + (rf < ra - 0.05 ? minFilletDrop * 0.35 : 0), rawInvStart));
  const rEnd = ra;

  const getFlankPt = (r: number, sign: number): [number, number] => {
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    const theta = sign * (baseHalfAngle - inv(phi));
    return [r * Math.cos(theta), r * Math.sin(theta)];
  };

  // Precompute smooth tangent root Fillet R curve (from pTif down to root circle rf on +theta right flank)
  const rightFilletPts: Array<[number, number]> = [];
  if (rStart > rf + 1e-3) {
    const p0 = getFlankPt(rStart, 1);
    const theta0 = Math.atan2(p0[1], p0[0]);
    const rUp = Math.min(rEnd, rStart + Math.max(0.015, (rEnd - rStart) * 0.025));
    const pUp = getFlankPt(rUp, 1);
    let tx = p0[0] - pUp[0];
    let ty = p0[1] - pUp[1];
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
    const pCornerX = p0[0] + sToRoot * tx;
    const pCornerY = p0[1] + sToRoot * ty;
    const thetaCornerRaw = Math.atan2(pCornerY, pCornerX);
    const maxSpaceAng = pitchStep / 2 - 0.0015;
    const thetaCorner = Math.max(theta0, Math.min(maxSpaceAng - 0.002, thetaCornerRaw));

    // Tangential blend arc along root circle driven by Fillet R
    const tangReach = Math.min(safeFilletR * 1.05, Math.max(dr * 0.6, safeFilletR * 0.82));
    const thetaRoot = Math.min(maxSpaceAng, Math.max(thetaCorner + 0.003, thetaCorner + tangReach / Math.max(1, rf)));
    const p2: [number, number] = [rf * Math.cos(thetaRoot), rf * Math.sin(thetaRoot)];

    // Exact intersection of flank tangent at P0 and root-circle tangent at P2 (C1 continuous at both TIF & df)
    const denom = tx * p2[0] + ty * p2[1];
    const numer = rf * rf - (p0[0] * p2[0] + p0[1] * p2[1]);
    let p1: [number, number];
    if (Math.abs(denom) > 1e-6) {
      const sInt = numer / denom;
      if (sInt > 0 && sInt < dr * 2.6) {
        p1 = [p0[0] + sInt * tx, p0[1] + sInt * ty];
      } else {
        p1 = [rf * Math.cos(thetaCorner), rf * Math.sin(thetaCorner)];
      }
    } else {
      p1 = [rf * Math.cos(thetaCorner), rf * Math.sin(thetaCorner)];
    }

    const filletSteps = z > 70 ? 5 : 8;
    for (let k = 1; k <= filletSteps; k++) {
      const t = k / filletSteps;
      const mt = 1 - t;
      rightFilletPts.push([
        mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
        mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
      ]);
    }
  }

  const leftFilletPts: Array<[number, number]> = rightFilletPts
    .slice()
    .reverse()
    .map(([x, y]) => [x, -y]);

  const buildToothPts = (centerAngle: number): Array<[number, number]> => {
    const rot = (p: [number, number]): [number, number] => {
      const c = Math.cos(centerAngle);
      const s = Math.sin(centerAngle);
      return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
    };
    const pts: Array<[number, number]> = [];

    // Left root Fillet R (root circle rf -> smooth tangent up to TIF/rStart)
    for (const fp of leftFilletPts) {
      pts.push(rot(fp));
    }
    // Left flank from rStart to ra
    for (let k = 0; k <= steps; k++) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      pts.push(rot(getFlankPt(r, -1)));
    }
    // Tip arc (3 points)
    const tipHalf = baseHalfAngle - inv(Math.acos(Math.min(1, rb / ra)));
    pts.push(rot([ra * Math.cos(0), ra * Math.sin(0)]));
    pts.push(rot([ra * Math.cos(tipHalf), ra * Math.sin(tipHalf)]));

    // Right flank from ra down to rStart
    for (let k = steps; k >= 0; k--) {
      const r = rStart + ((rEnd - rStart) * k) / steps;
      pts.push(rot(getFlankPt(r, 1)));
    }
    // Right root Fillet R (smooth tangent from TIF/rStart down to root circle rf)
    for (const fp of rightFilletPts) {
      pts.push(rot(fp));
    }
    return pts;
  };

  const parts: string[] = [];
  for (let i = 0; i < z; i++) {
    const pts = buildToothPts(i * pitchStep);
    if (i === 0) {
      parts.push(`M ${pts[0][0].toFixed(3)} ${pts[0][1].toFixed(3)}`);
    } else {
      parts.push(`L ${pts[0][0].toFixed(3)} ${pts[0][1].toFixed(3)}`);
    }
    for (let k = 1; k < pts.length; k++) {
      parts.push(`L ${pts[k][0].toFixed(3)} ${pts[k][1].toFixed(3)}`);
    }
  }
  parts.push('Z');

  // 2 adjacent teeth centered symmetrically around -90 deg (pointing straight up in SVG)
  // with continuous root circle valley (저경 형상) directly between them
  const centerAng = -Math.PI / 2;
  const t1Pts = buildToothPts(centerAng - pitchStep / 2);
  const t2Pts = buildToothPts(centerAng + pitchStep / 2);

  const angleRelToCenter = (pt: [number, number]) => {
    let diff = Math.atan2(pt[1], pt[0]) - centerAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return centerAng + diff;
  };

  const t1FirstAng = angleRelToCenter(t1Pts[0]);
  const t1LastAng = angleRelToCenter(t1Pts[t1Pts.length - 1]);
  const t2FirstAng = angleRelToCenter(t2Pts[0]);
  const t2LastAng = angleRelToCenter(t2Pts[t2Pts.length - 1]);

  const halfSector = Math.min(
    Math.PI * 0.48,
    Math.max(pitchStep * 1.08, Math.abs(t1FirstAng - centerAng) + pitchStep * 0.14)
  );
  const rInnerRim = Math.max(rf * 0.55, rf - Math.max((ra - rf) * 0.72, rp * pitchStep * 0.34));

  const arc2D = (radius: number, aStart: number, aEnd: number, segs: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let k = 0; k <= segs; k++) {
      const ang = aStart + ((aEnd - aStart) * k) / segs;
      out.push([radius * Math.cos(ang), radius * Math.sin(ang)]);
    }
    return out;
  };

  const twoToothSectorPts: Array<[number, number]> = [
    ...arc2D(rf, centerAng - halfSector, Math.max(centerAng - halfSector, t1FirstAng), 6),
    ...t1Pts,
    ...(t2FirstAng > t1LastAng ? arc2D(rf, t1LastAng, t2FirstAng, 12) : []),
    ...t2Pts,
    ...arc2D(rf, Math.min(centerAng + halfSector, t2LastAng), centerAng + halfSector, 6),
    ...arc2D(rInnerRim, centerAng + halfSector, centerAng - halfSector, 20),
  ];

  const singleParts = [
    `M ${twoToothSectorPts[0][0].toFixed(3)} ${twoToothSectorPts[0][1].toFixed(3)}`,
  ];
  for (let k = 1; k < twoToothSectorPts.length; k++) {
    singleParts.push(
      `L ${twoToothSectorPts[k][0].toFixed(3)} ${twoToothSectorPts[k][1].toFixed(3)}`
    );
  }
  singleParts.push('Z');

  return { fullPath: parts.join(' '), singleToothPath: singleParts.join(' ') };
}
