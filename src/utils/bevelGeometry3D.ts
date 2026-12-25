import * as THREE from 'three';
import {
  DiameterLinePattern,
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearFeatureFocusKey,
} from '../types/gear';
import { resolveDiameterLineStyles } from './diameterLineStyles';
import { calculateGearMetrics, GearCalculatedMetrics, inToMm, inv } from './gearMath';
import type { Gear3DBuildResult } from './gearGeometry3D';

const DEG = Math.PI / 180;

interface BevelConeParams {
  z: number;
  m: number;
  deltaDeg: number;
  delta: number;
  sinD: number;
  cosD: number;
  Re: number;
  faceWidth: number;
  rpHeel: number;
  raHeel: number;
  rfHeel: number;
  haHeel: number;
  hfHeel: number;
  thetaA: number;
  thetaF: number;
  alphaRad: number;
  betaRad: number;
  handSign: number;
  cutterRadiusMm: number;
  sHeel: number;
  boreR: number;
}

function resolveBevelConeParams(
  specs: GearDesignSpecs,
  metrics: GearCalculatedMetrics
): BevelConeParams {
  const bs = specs.bevelSpecs || {};
  const z = Math.max(4, Math.min(140, Math.round(Number(specs.teeth) || 20)));
  const m = Math.max(0.1, Number(specs.module) || 2);
  const deltaDeg = Math.max(4, Math.min(86, metrics.pitchConeAngleDeg || 45));
  const delta = deltaDeg * DEG;
  const sinD = Math.sin(delta);
  const cosD = Math.cos(delta);

  const haHeel = Math.max(0.08, metrics.addendum);
  const hfHeel = Math.max(0.08, metrics.dedendum);

  const rpHeel = Math.max(
    m * 1.4,
    (metrics.bevelModelPitchDia ?? metrics.pitchDiameter) / 2
  );
  const raHeel = Math.max(rpHeel + haHeel * cosD * 0.5, metrics.tipDiameter / 2);
  const rfHeel = Math.max(0.8, rpHeel - hfHeel * cosD);

  const ReGeom = rpHeel / Math.max(0.1, sinD);
  const Re = Math.max(m * 4, ReGeom);

  const rawFaceWidth = Math.max(2, Number(specs.faceWidth) || Math.min(Re * 0.3, m * 8));
  const faceWidth = Math.min(Re * 0.72, rawFaceWidth);

  const thetaA =
    metrics.faceAngleDeg !== undefined
      ? Math.max(0.003, Math.min(26 * DEG, (metrics.faceAngleDeg - deltaDeg) * DEG))
      : Math.atan(haHeel / Re);
  const thetaF =
    metrics.rootAngleDeg !== undefined
      ? Math.max(0.003, Math.min(26 * DEG, (deltaDeg - metrics.rootAngleDeg) * DEG))
      : Math.atan(hfHeel / Re);

  const alphaRad = Math.min(45, Math.max(10, Number(specs.pressureAngle) || 20)) * DEG;
  const betaDeg = Math.min(50, Math.max(0, Math.abs(Number(specs.helixAngle) || 0)));
  const betaRad = betaDeg * DEG;
  const handSign = bs.handOfSpiral === 'LH' ? -1 : 1;

  const Rm = Math.max(1, Re - faceWidth * 0.5);
  const cutterRadiusMm =
    typeof bs.cutterRadius === 'number' && Number.isFinite(bs.cutterRadius) && bs.cutterRadius > 0
      ? bs.cutterRadiusUnit === 'mm'
        ? bs.cutterRadius
        : inToMm(bs.cutterRadius)
      : Rm * 1.15;

  // Keep circumferential tooth/space proportion physically valid even when Nx overrides m*z
  const pHeel = (2 * Math.PI * rpHeel) / z;
  const sRatio = metrics.toothThickness / Math.max(0.1, metrics.circularPitch);
  const sHeel = Math.max(0.22, Math.min(0.72, sRatio)) * pHeel;

  const rawBoreR = Math.max(0, (Number(specs.boreDiameter) || 0) / 2);
  const hfToe = Math.max(hfHeel * 0.18, hfHeel - faceWidth * Math.tan(thetaF));
  const rpToe = (Re - faceWidth) * sinD;
  const rRootToe = Math.max(1, rpToe - hfToe * cosD);
  const boreR = Math.min(rawBoreR, Math.max(0, rRootToe - Math.max(1.2, m * 0.55)));

  return {
    z,
    m,
    deltaDeg,
    delta,
    sinD,
    cosD,
    Re,
    faceWidth,
    rpHeel,
    raHeel,
    rfHeel,
    haHeel,
    hfHeel,
    thetaA,
    thetaF,
    alphaRad,
    betaRad,
    handSign,
    cutterRadiusMm,
    sHeel,
    boreR,
  };
}

/**
 * Evaluates cone position, local addendum/dedendum, and spiral phase shift at station u in [0, 1]
 * (u = 0 at outer Heel, u = 1 at inner Toe).
 */
function evalBevelStation(p: BevelConeParams, u: number) {
  const R = p.Re - u * p.faceWidth;
  const k = Math.max(0.15, R / p.Re);
  const rp = R * p.sinD;
  const zp = u * p.faceWidth * p.cosD;
  const ha = Math.max(p.haHeel * 0.18, p.haHeel - u * p.faceWidth * Math.tan(p.thetaA));
  const hf = Math.max(p.hfHeel * 0.18, p.hfHeel - u * p.faceWidth * Math.tan(p.thetaF));

  let spiralPhi = 0;
  if (p.betaRad > 1e-4) {
    const tanB = Math.tan(p.betaRad);
    const logTerm = (tanB / Math.max(0.18, p.sinD)) * Math.log(p.Re / Math.max(1, R));
    // Subtle Gleason circular-arc cutter curvature term anchored at u = 0
    const arcFactor = 0.22 * (tanB / Math.max(0.18, p.sinD)) * Math.min(1.2, p.faceWidth / Math.max(10, p.cutterRadiusMm));
    const arcTerm = arcFactor * ((u - 0.5) * (u - 0.5) - 0.25);
    spiralPhi = p.handSign * (logTerm + arcTerm);
  }

  return { R, k, rp, zp, ha, hf, spiralPhi };
}

/**
 * Evaluates a single 3D point on the back-cone tooth profile at station u,
 * height offset h in [-hf, +ha] perpendicular to pitch cone, and angular position phi.
 */
function evalConePoint(
  p: BevelConeParams,
  rp: number,
  zp: number,
  h: number,
  phi: number
): [number, number, number] {
  const r = Math.max(0.2, rp + h * p.cosD);
  const z = zp + h * p.sinD;
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

/**
 * Computes angular half-thickness (radians around gear Z-axis) of a bevel tooth at height h on back cone.
 */
function evalToothHalfAngle(
  p: BevelConeParams,
  rp: number,
  k: number,
  h: number,
  hf: number,
  pitchStep: number
): number {
  const sHalf = p.sHeel * 0.5 * k;
  // Tredgold equivalent virtual spur gear on back cone
  const rvP = rp / Math.max(0.12, p.cosD);
  const rvB = rvP * Math.cos(p.alphaRad);
  const rvH = rvP + h;
  const rActual = Math.max(0.4, rp + h * p.cosD);

  let halfArc: number;
  if (rvH >= rvB) {
    const phiV = Math.acos(Math.min(1, rvB / Math.max(1e-4, rvH)));
    halfArc = rvH * (sHalf / Math.max(1e-4, rvP) + inv(p.alphaRad) - inv(phiV));
  } else {
    // Smooth parabolic root fillet transition below base circle down into root valley
    const baseHalfArc = rvB * (sHalf / Math.max(1e-4, rvP) + inv(p.alphaRad));
    const filletT = Math.min(1, Math.max(0, (rvB - rvH) / Math.max(0.05, rvB - (rvP - hf))));
    halfArc = baseHalfArc * (1 + 0.16 * filletT * filletT);
  }

  const maxHalfAng = pitchStep * 0.455;
  const minHalfAng = pitchStep * 0.04;
  return Math.max(minHalfAng, Math.min(maxHalfAng, halfArc / rActual));
}

interface ToothProfileSample {
  dPhi: number;
  h: number;
}

/**
 * Builds the ordered CCW profile samples for ONE bevel tooth at station u,
 * starting at left root valley midpoint (-pitchStep/2) up left flank, across tip, down right flank,
 * ending just before right root valley midpoint.
 */
function buildSingleBevelToothSamples(
  p: BevelConeParams,
  rp: number,
  k: number,
  ha: number,
  hf: number,
  pitchStep: number,
  flankSteps: number
): ToothProfileSample[] {
  const samples: ToothProfileSample[] = [];
  const halfPitch = pitchStep * 0.5;
  const hFilletTop = -hf * 0.62;
  const rootHalf = Math.min(
    halfPitch * 0.9,
    evalToothHalfAngle(p, rp, k, -hf, hf, pitchStep) * 1.12
  );
  const filletMidHalf = Math.min(
    halfPitch * 0.88,
    evalToothHalfAngle(p, rp, k, -hf * 0.82, hf, pitchStep) * 1.04
  );

  // Left root valley midpoint -> left root fillet
  samples.push({ dPhi: -halfPitch, h: -hf });
  samples.push({ dPhi: -rootHalf, h: -hf });
  samples.push({ dPhi: -filletMidHalf, h: -hf * 0.82 });

  // Left flank (from fillet top up to tip)
  for (let s = 0; s <= flankSteps; s++) {
    const t = s / flankSteps;
    const h = hFilletTop + (ha - hFilletTop) * t;
    const halfAng = evalToothHalfAngle(p, rp, k, h, hf, pitchStep);
    samples.push({ dPhi: -halfAng, h });
  }

  // Tip center
  samples.push({ dPhi: 0, h: ha });

  // Right flank (from tip down to fillet top)
  for (let s = flankSteps; s >= 0; s--) {
    const t = s / flankSteps;
    const h = hFilletTop + (ha - hFilletTop) * t;
    const halfAng = evalToothHalfAngle(p, rp, k, h, hf, pitchStep);
    samples.push({ dPhi: halfAng, h });
  }

  // Right root fillet
  samples.push({ dPhi: filletMidHalf, h: -hf * 0.82 });
  samples.push({ dPhi: rootHalf, h: -hf });

  return samples;
}

/**
 * Builds the full 360-degree watertight lofted bevel teeth ring (with creased heel/toe end-caps).
 */
function buildFullBevelTeethGeometry(
  p: BevelConeParams,
  flankSteps: number,
  uSteps: number
): THREE.BufferGeometry {
  const pitchStep = (2 * Math.PI) / p.z;
  const positions: number[] = [];
  const indices: number[] = [];

  const stations: Array<{
    pts: Array<[number, number, number]>;
    stationMeta: ReturnType<typeof evalBevelStation>;
    toothSamples: ToothProfileSample[];
  }> = [];

  for (let iu = 0; iu <= uSteps; iu++) {
    const u = iu / uSteps;
    const st = evalBevelStation(p, u);
    const toothSamples = buildSingleBevelToothSamples(
      p,
      st.rp,
      st.k,
      st.ha,
      st.hf,
      pitchStep,
      flankSteps
    );

    const ringPts: Array<[number, number, number]> = [];
    for (let ti = 0; ti < p.z; ti++) {
      const basePhi = ti * pitchStep + st.spiralPhi;
      for (const sm of toothSamples) {
        ringPts.push(evalConePoint(p, st.rp, st.zp, sm.h, basePhi + sm.dPhi));
      }
    }
    stations.push({ pts: ringPts, stationMeta: st, toothSamples });
  }

  const ringLen = stations[0].pts.length;
  const ptsPerTooth = stations[0].toothSamples.length;

  // Emit lofted outer tooth surface vertices
  for (let iu = 0; iu <= uSteps; iu++) {
    for (const pt of stations[iu].pts) {
      positions.push(pt[0], pt[1], pt[2]);
    }
  }

  // Connect consecutive stations with outward-facing triangles
  for (let iu = 0; iu < uSteps; iu++) {
    const row0 = iu * ringLen;
    const row1 = (iu + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jNext = (j + 1) % ringLen;
      const v00 = row0 + j;
      const v01 = row0 + jNext;
      const v10 = row1 + j;
      const v11 = row1 + jNext;
      indices.push(v00, v01, v11, v00, v11, v10);
    }
  }

  // Separate non-shared Heel (u=0) and Toe (u=1) end-cap triangles for razor-sharp CAD edge creases
  const appendToothEndCaps = (stationIdx: number, flipWinding: boolean) => {
    const st = stations[stationIdx].stationMeta;
    const ringPts = stations[stationIdx].pts;

    for (let ti = 0; ti < p.z; ti++) {
      const centerPhi = ti * pitchStep + st.spiralPhi;
      const anchor = evalConePoint(p, st.rp, st.zp, -st.hf, centerPhi);
      const anchorIdx = positions.length / 3;
      positions.push(anchor[0], anchor[1], anchor[2]);

      const toothStart = ti * ptsPerTooth;
      // Contour vertices from left root fillet (index 1) through tip to right root fillet (ptsPerTooth - 1)
      const capStartIdx = positions.length / 3;
      const capCount = ptsPerTooth - 1;
      for (let k = 1; k < ptsPerTooth; k++) {
        const pt = ringPts[toothStart + k];
        positions.push(pt[0], pt[1], pt[2]);
      }

      for (let k = 0; k < capCount - 1; k++) {
        const a = capStartIdx + k;
        const b = capStartIdx + k + 1;
        if (flipWinding) {
          indices.push(anchorIdx, b, a);
        } else {
          indices.push(anchorIdx, a, b);
        }
      }
    }
  };

  // Heel (u=0) faces -T (flipWinding = true), Toe (u=1) faces +T (flipWinding = false)
  appendToothEndCaps(0, true);
  appendToothEndCaps(uSteps, false);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds the solid machined conical bevel blank / back body with central bore using LatheGeometry.
 */
function buildBevelBlankGeometries(p: BevelConeParams): {
  bodyGeom: THREE.BufferGeometry;
  hubCollarGeom: THREE.BufferGeometry | null;
} {
  const stHeel = evalBevelStation(p, 0);
  const stToe = evalBevelStation(p, 1);

  // Root cone endpoints recessed by 0.03mm along -N so teeth valleys sit flush with zero Z-fighting
  const eps = 0.03;
  const rRootHeel = Math.max(0.8, stHeel.rp - (stHeel.hf + eps) * p.cosD);
  const zRootHeel = stHeel.zp - (stHeel.hf + eps) * p.sinD;

  const rRootToe = Math.max(0.8, stToe.rp - (stToe.hf + eps) * p.cosD);
  const zRootToe = stToe.zp - (stToe.hf + eps) * p.sinD;

  // Back mounting face thickness behind the heel root
  const backThick = Math.max(p.m * 2.4, p.faceWidth * 0.32);
  const zBack = zRootHeel - backThick;

  // Outer conical rim edge at heel (clean chamfered outer rim matching reference CAD model)
  const rimChamfer = Math.min(p.m * 0.45, backThick * 0.25);
  const rHeelRim = Math.max(rRootHeel, stHeel.rp - stHeel.hf * 0.35 * p.cosD);
  const zHeelRim = zRootHeel - rimChamfer;
  const rBackOuter = Math.max(p.boreR + p.m * 1.2, rRootHeel * 0.94);

  // Front recessed inner web inside the toe teeth (matches the stepped front face in reference CAD)
  const webRecess = Math.min(backThick * 0.35, Math.max(p.m * 0.45, stToe.hf * 0.4 * p.sinD));
  const zWebFront = Math.max(zBack + backThick * 0.35, zRootToe - webRecess);
  const rWebOuter = Math.max(p.boreR + 0.4, rRootToe - Math.min(p.m * 0.35, (rRootToe - p.boreR) * 0.14));
  const boreChamfer = Math.min(p.m * 0.28, (rWebOuter - p.boreR) * 0.25, (zWebFront - zBack) * 0.2);

  const profile: THREE.Vector2[] = [];
  if (p.boreR > 0.4) {
    profile.push(new THREE.Vector2(p.boreR, zBack));
    profile.push(new THREE.Vector2(rBackOuter, zBack));
    profile.push(new THREE.Vector2(rHeelRim, zHeelRim));
    profile.push(new THREE.Vector2(rRootHeel, zRootHeel));
    profile.push(new THREE.Vector2(rRootToe, zRootToe));
    profile.push(new THREE.Vector2(rWebOuter, zWebFront));
    if (boreChamfer > 0.05) {
      profile.push(new THREE.Vector2(p.boreR + boreChamfer, zWebFront));
      profile.push(new THREE.Vector2(p.boreR, zWebFront - boreChamfer));
    } else {
      profile.push(new THREE.Vector2(p.boreR, zWebFront));
    }
    profile.push(new THREE.Vector2(p.boreR, zBack));
  } else {
    profile.push(new THREE.Vector2(0, zBack));
    profile.push(new THREE.Vector2(rBackOuter, zBack));
    profile.push(new THREE.Vector2(rHeelRim, zHeelRim));
    profile.push(new THREE.Vector2(rRootHeel, zRootHeel));
    profile.push(new THREE.Vector2(rRootToe, zRootToe));
    profile.push(new THREE.Vector2(rWebOuter, zWebFront));
    profile.push(new THREE.Vector2(0, zWebFront));
  }

  const radialSegs = Math.max(64, Math.min(128, p.z * 2));
  const bodyGeom = new THREE.LatheGeometry(profile, radialSegs);
  // Rotate LatheGeometry Y-axis -> +Z gear axis
  bodyGeom.rotateX(Math.PI / 2);
  bodyGeom.computeVertexNormals();
  bodyGeom.computeBoundingBox();
  bodyGeom.computeBoundingSphere();

  // Secondary rear mounting boss / machined hub shoulder on the back face (-Z side)
  let hubCollarGeom: THREE.BufferGeometry | null = null;
  if (p.boreR > 0.4 && rBackOuter > p.boreR + p.m * 1.4) {
    const bossOuter = Math.min(rBackOuter * 0.72, p.boreR + Math.max(p.m * 1.6, (rBackOuter - p.boreR) * 0.42));
    const bossLen = Math.max(p.m * 1.5, backThick * 0.55);
    const zBossEnd = zBack - bossLen;
    const c = Math.min(p.m * 0.25, bossLen * 0.2);
    const bossPts = [
      new THREE.Vector2(p.boreR, zBossEnd),
      new THREE.Vector2(bossOuter - c, zBossEnd),
      new THREE.Vector2(bossOuter, zBossEnd + c),
      new THREE.Vector2(bossOuter, zBack + 0.05),
      new THREE.Vector2(p.boreR, zBack + 0.05),
      new THREE.Vector2(p.boreR, zBossEnd),
    ];
    hubCollarGeom = new THREE.LatheGeometry(bossPts, 64);
    hubCollarGeom.rotateX(Math.PI / 2);
    hubCollarGeom.computeVertexNormals();
  }

  return { bodyGeom, hubCollarGeom };
}

/**
 * Builds a closed solid 2-tooth spiral bevel sector (2 adjacent teeth + root valley + conical rim backing)
 * centered at +Y (PI/2) for the "3D (기어 2개)" detailed inspection panel.
 */
function buildSingleToothBevelSectorGeometry(
  p: BevelConeParams,
  flankSteps: number,
  uSteps: number
): THREE.BufferGeometry {
  const pitchStep = (2 * Math.PI) / p.z;
  const centerAng = Math.PI / 2;
  const tooth1Rel = -pitchStep * 0.5;
  const tooth2Rel = pitchStep * 0.5;
  const halfSector = Math.min(Math.PI * 0.45, Math.max(pitchStep * 1.15, 0.28));

  const positions: number[] = [];
  const indices: number[] = [];
  const rimSegs = 12;

  const loops: Array<{
    pts: Array<[number, number, number]>;
    topCount: number;
  }> = [];

  for (let iu = 0; iu <= uSteps; iu++) {
    const u = iu / uSteps;
    const st = evalBevelStation(p, u);
    const rimDepth = Math.max(p.m * 1.35 * st.k, (st.ha + st.hf) * 0.65);

    const tSamples = buildSingleBevelToothSamples(
      p,
      st.rp,
      st.k,
      st.ha,
      st.hf,
      pitchStep,
      flankSteps
    );

    const topPts: Array<[number, number, number]> = [];
    // Left border root edge
    topPts.push(evalConePoint(p, st.rp, st.zp, -st.hf, centerAng - halfSector + st.spiralPhi));

    // Tooth 1
    for (const sm of tSamples) {
      topPts.push(evalConePoint(p, st.rp, st.zp, sm.h, centerAng + tooth1Rel + sm.dPhi + st.spiralPhi));
    }
    // Tooth 2
    for (const sm of tSamples) {
      topPts.push(evalConePoint(p, st.rp, st.zp, sm.h, centerAng + tooth2Rel + sm.dPhi + st.spiralPhi));
    }
    // Right border root edge
    topPts.push(evalConePoint(p, st.rp, st.zp, -st.hf, centerAng + halfSector + st.spiralPhi));

    // Bottom conical rim contour returning CW from +halfSector back to -halfSector
    const botPts: Array<[number, number, number]> = [];
    for (let s = 0; s <= rimSegs; s++) {
      const f = s / rimSegs;
      const phi = centerAng + halfSector - 2 * halfSector * f + st.spiralPhi;
      botPts.push(evalConePoint(p, st.rp, st.zp, -st.hf - rimDepth, phi));
    }

    loops.push({
      pts: [...topPts, ...botPts],
      topCount: topPts.length,
    });
  }

  const loopLen = loops[0].pts.length;

  for (let iu = 0; iu <= uSteps; iu++) {
    for (const pt of loops[iu].pts) {
      positions.push(pt[0], pt[1], pt[2]);
    }
  }

  for (let iu = 0; iu < uSteps; iu++) {
    const row0 = iu * loopLen;
    const row1 = (iu + 1) * loopLen;
    for (let j = 0; j < loopLen; j++) {
      const jNext = (j + 1) % loopLen;
      const v00 = row0 + j;
      const v01 = row0 + jNext;
      const v10 = row1 + j;
      const v11 = row1 + jNext;
      indices.push(v00, v01, v11, v00, v11, v10);
    }
  }

  // Cap heel (u=0) and toe (u=1) faces using clean strip triangulation between top and bottom contours
  const appendSectorCap = (stationIdx: number, flipWinding: boolean) => {
    const loop = loops[stationIdx];
    const topCount = loop.topCount;
    const botCount = loop.pts.length - topCount;

    const topStart = positions.length / 3;
    for (let i = 0; i < topCount; i++) {
      const pt = loop.pts[i];
      positions.push(pt[0], pt[1], pt[2]);
    }
    const botStart = positions.length / 3;
    // Reverse bottom rim order so bot[0] aligns with top[0] (-halfSector) and bot[botCount-1] aligns with top[topCount-1] (+halfSector)
    for (let i = 0; i < botCount; i++) {
      const pt = loop.pts[topCount + (botCount - 1 - i)];
      positions.push(pt[0], pt[1], pt[2]);
    }

    // Two-pointer monotonic strip triangulation between top polyline and bottom rim polyline
    let ti = 0;
    let bi = 0;
    while (ti < topCount - 1 || bi < botCount - 1) {
      const tFrac = topCount > 1 ? ti / (topCount - 1) : 1;
      const bFrac = botCount > 1 ? bi / (botCount - 1) : 1;
      const curTop = topStart + ti;
      const curBot = botStart + bi;

      if (ti < topCount - 1 && (bi >= botCount - 1 || tFrac <= bFrac)) {
        const nextTop = topStart + ti + 1;
        if (flipWinding) {
          indices.push(curBot, nextTop, curTop);
        } else {
          indices.push(curBot, curTop, nextTop);
        }
        ti++;
      } else {
        const nextBot = botStart + bi + 1;
        if (flipWinding) {
          indices.push(curTop, curBot, nextBot);
        } else {
          indices.push(curTop, nextBot, curBot);
        }
        bi++;
      }
    }
  };

  appendSectorCap(0, true);
  appendSectorCap(uSteps, false);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function buildBevelConeRing(
  radius: number,
  z: number,
  colorHex: number,
  widthScale: number,
  pattern: DiameterLinePattern,
  startAng = 0,
  endAng = Math.PI * 2,
  segments = 96
): THREE.Object3D {
  const safeR = Math.max(0.2, radius);
  if (pattern === 'solid' && Math.abs(endAng - startAng) >= Math.PI * 1.99) {
    const tubeR = Math.max(0.08, Math.min(0.65, widthScale * Math.max(0.1, safeR * 0.007)));
    const geom = new THREE.TorusGeometry(safeR, tubeR, 8, segments);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.z = z;
    return mesh;
  }

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = startAng + ((endAng - startAng) * i) / segments;
    pts.push(new THREE.Vector3(safeR * Math.cos(a), safeR * Math.sin(a), z));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  if (pattern === 'solid') {
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
  }
  const dashSize = pattern === 'dotted' ? Math.max(0.2, safeR * 0.03) : Math.max(0.5, safeR * 0.08);
  const gapSize = pattern === 'dotted' ? dashSize * 1.3 : dashSize * 0.55;
  const mat = new THREE.LineDashedMaterial({ color: colorHex, dashSize, gapSize });
  const line = new THREE.Line(geom, mat);
  line.computeLineDistances();
  return line;
}

/**
 * True parametric 3D spiral & straight bevel gear builder.
 * Models conical pitch/face/root surfaces (βx, αx, γx), spiral sweep (βm, RH/LH),
 * outer/inner cone distances (Px, Tx), outer diameter (Nx), and machined blank body + bore.
 */
export function buildBevelGear3DGroup(
  specs: GearDesignSpecs,
  accentColor: string,
  mode: 'full' | 'singleTooth',
  options?: {
    showEdges?: boolean;
    showPitchGuide?: boolean;
    diameterLineStyles?: DiameterLineStyleMap;
    focusedFeatures?: GearFeatureFocusKey[];
    comparisonSpecs?: GearDesignSpecs | null;
  }
): Gear3DBuildResult {
  const metrics = calculateGearMetrics('베벨기어', specs);
  const p = resolveBevelConeParams(specs, metrics);

  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const lineStyles = resolveDiameterLineStyles(options?.diameterLineStyles);
  const focusedFeatures = options?.focusedFeatures ?? [];
  const isIsolated = focusedFeatures.length > 0;
  const hasComparison = Boolean(options?.comparisonSpecs);
  const simBaseStyle = lineStyles.simulationBase;
  const showBaseMesh = !hasComparison || simBaseStyle.visible;

  const accent = new THREE.Color(accentColor || '#2563eb');
  const simBaseColor = new THREE.Color(simBaseStyle.color);
  const baseSteelColor = new THREE.Color(mode === 'singleTooth' ? 0xdbe4ee : 0xcad5e2);
  const baseWidthBoost = Math.max(0.75, Math.min(1.3, simBaseStyle.width / 1.2));

  const steelMat = new THREE.MeshStandardMaterial({
    color: hasComparison ? baseSteelColor.clone().lerp(simBaseColor, 0.34) : baseSteelColor,
    metalness: hasComparison ? 0.58 : 0.85,
    roughness: mode === 'singleTooth' ? 0.24 : 0.28,
    envMapIntensity: 1.2,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.22 : hasComparison ? Math.min(0.68, 0.5 * baseWidthBoost) : 1,
    depthWrite: !isIsolated && !hasComparison,
  });

  const blankMat = new THREE.MeshStandardMaterial({
    color: hasComparison ? baseSteelColor.clone().lerp(simBaseColor, 0.24) : 0xb8c6d6,
    metalness: hasComparison ? 0.52 : 0.78,
    roughness: 0.38,
    envMapIntensity: 1.05,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.18 : hasComparison ? 0.48 : 1,
    depthWrite: !isIsolated && !hasComparison,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.7,
    roughness: 0.56,
    envMapIntensity: 0.9,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.16 : hasComparison ? 0.42 : 1,
    depthWrite: !isIsolated && !hasComparison,
  });

  const baseEdgeDashScale = Math.max(0.25, p.m * 0.45);
  const edgeMat: THREE.Material =
    hasComparison && simBaseStyle.pattern !== 'solid'
      ? new THREE.LineDashedMaterial({
          color: simBaseColor.clone().multiplyScalar(0.9),
          transparent: true,
          opacity: isIsolated ? 0.16 : Math.min(0.95, 0.78 * baseWidthBoost),
          dashSize:
            simBaseStyle.pattern === 'dotted'
              ? 0.45 * baseEdgeDashScale
              : simBaseStyle.pattern === 'dashdot'
              ? 1.65 * baseEdgeDashScale
              : 1.25 * baseEdgeDashScale,
          gapSize:
            simBaseStyle.pattern === 'dotted'
              ? 0.65 * baseEdgeDashScale
              : 0.7 * baseEdgeDashScale,
        })
      : new THREE.LineBasicMaterial({
          color: hasComparison ? simBaseColor.clone().multiplyScalar(0.9) : 0x1e293b,
          transparent: true,
          opacity: isIsolated
            ? 0.12
            : hasComparison
            ? Math.min(0.95, 0.78 * baseWidthBoost)
            : mode === 'singleTooth'
            ? 0.38
            : 0.3,
        });

  disposables.push(steelMat, blankMat, hubMat, edgeMat);

  const flankSteps = mode === 'singleTooth' ? 7 : p.z > 65 ? 3 : p.z > 40 ? 4 : 5;
  const uSteps = mode === 'singleTooth' ? 18 : p.betaRad > 1e-4 ? 14 : 6;
  const showEdges = options?.showEdges ?? true;
  const showPitchGuide = options?.showPitchGuide ?? true;
  const pcdHex = new THREE.Color(lineStyles.pcd.color).getHex();

  if (mode === 'full') {
    const teethGeom = buildFullBevelTeethGeometry(p, flankSteps, uSteps);
    disposables.push(teethGeom);

    const { bodyGeom, hubCollarGeom } = buildBevelBlankGeometries(p);
    disposables.push(bodyGeom);
    if (hubCollarGeom) disposables.push(hubCollarGeom);

    if (showBaseMesh) {
      const teethMesh = new THREE.Mesh(teethGeom, steelMat);
      teethMesh.castShadow = true;
      teethMesh.receiveShadow = true;
      group.add(teethMesh);

      const bodyMesh = new THREE.Mesh(bodyGeom, blankMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      group.add(bodyMesh);

      if (hubCollarGeom) {
        const hubMesh = new THREE.Mesh(hubCollarGeom, hubMat);
        hubMesh.castShadow = true;
        hubMesh.receiveShadow = true;
        group.add(hubMesh);
      }

      if (showEdges) {
        const teethEdgesGeom = new THREE.EdgesGeometry(teethGeom, 22);
        const bodyEdgesGeom = new THREE.EdgesGeometry(bodyGeom, 28);
        disposables.push(teethEdgesGeom, bodyEdgesGeom);
        const tEdges = new THREE.LineSegments(teethEdgesGeom, edgeMat);
        const bEdges = new THREE.LineSegments(bodyEdgesGeom, edgeMat);
        if (hasComparison && simBaseStyle.pattern !== 'solid') {
          tEdges.computeLineDistances();
          bEdges.computeLineDistances();
        }
        group.add(tEdges, bEdges);
      }
    }

    if (showPitchGuide && !isIsolated && lineStyles.pcd.visible) {
      const stHeel = evalBevelStation(p, 0);
      const stToe = evalBevelStation(p, 1);
      const heelPitch = buildBevelConeRing(stHeel.rp, stHeel.zp + 0.08, pcdHex, 1, 'dashed');
      const toePitch = buildBevelConeRing(stToe.rp, stToe.zp + 0.08, pcdHex, 1, 'dashed');
      [heelPitch, toePitch].forEach((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          disposables.push(obj.geometry, obj.material as THREE.Material);
        }
        group.add(obj);
      });
    }
  } else {
    const sectorGeom = buildSingleToothBevelSectorGeometry(p, flankSteps, uSteps);
    disposables.push(sectorGeom);

    if (showBaseMesh) {
      const sectorMesh = new THREE.Mesh(sectorGeom, steelMat);
      sectorMesh.castShadow = true;
      sectorMesh.receiveShadow = true;
      group.add(sectorMesh);

      if (showEdges) {
        const edgesGeom = new THREE.EdgesGeometry(sectorGeom, 18);
        disposables.push(edgesGeom);
        const edges = new THREE.LineSegments(edgesGeom, edgeMat);
        if (hasComparison && simBaseStyle.pattern !== 'solid') {
          edges.computeLineDistances();
        }
        group.add(edges);
      }
    }

    // Spiral pitch-line trace along both bevel teeth
    if (showPitchGuide && !isIsolated && lineStyles.pcd.visible) {
      const pitchStep = (2 * Math.PI) / p.z;
      const centerAng = Math.PI / 2;
      const traceMat = new THREE.LineBasicMaterial({ color: accent.getHex() });
      disposables.push(traceMat);

      [-pitchStep * 0.5, pitchStep * 0.5].forEach((rel) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i++) {
          const st = evalBevelStation(p, i / 20);
          const pt = evalConePoint(p, st.rp, st.zp, 0.08, centerAng + rel + st.spiralPhi);
          pts.push(new THREE.Vector3(pt[0], pt[1], pt[2]));
        }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        disposables.push(g);
        group.add(new THREE.Line(g, traceMat));
      });
    }
  }

  // Process Review Simulation Overlay (현치두께 · 치고 검토 오버레이)
  if (options?.comparisonSpecs && lineStyles.simulation.visible) {
    const simStyle = lineStyles.simulation;
    const compMetrics = calculateGearMetrics('베벨기어', options.comparisonSpecs);
    const compParams = resolveBevelConeParams(options.comparisonSpecs, compMetrics);

    const compGeom =
      mode === 'full'
        ? buildFullBevelTeethGeometry(compParams, flankSteps, uSteps)
        : buildSingleToothBevelSectorGeometry(compParams, flankSteps, uSteps);

    const simColor = new THREE.Color(simStyle.color);
    const simEmissive = simColor.clone().multiplyScalar(0.68);
    const simEdgeColor = simColor.clone().multiplyScalar(0.88);
    const widthBoost = Math.max(0.75, Math.min(1.3, simStyle.width / 1.4));

    const compMat = new THREE.MeshStandardMaterial({
      color: simColor,
      emissive: simEmissive,
      emissiveIntensity: 0.16,
      metalness: 0.35,
      roughness: 0.35,
      transparent: true,
      opacity: isIsolated ? 0.24 : Math.min(0.65, 0.44 * widthBoost),
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const compEdgesGeom = new THREE.EdgesGeometry(compGeom, mode === 'singleTooth' ? 16 : 22);
    const edgeDashScale = Math.max(0.25, p.m * 0.45);
    const compEdgeMat: THREE.Material =
      simStyle.pattern === 'solid'
        ? new THREE.LineBasicMaterial({
            color: simEdgeColor,
            transparent: true,
            opacity: isIsolated ? 0.35 : 0.94,
          })
        : new THREE.LineDashedMaterial({
            color: simEdgeColor,
            transparent: true,
            opacity: isIsolated ? 0.35 : 0.94,
            dashSize:
              simStyle.pattern === 'dotted'
                ? 0.45 * edgeDashScale
                : simStyle.pattern === 'dashdot'
                ? 1.65 * edgeDashScale
                : 1.25 * edgeDashScale,
            gapSize:
              simStyle.pattern === 'dotted'
                ? 0.65 * edgeDashScale
                : 0.7 * edgeDashScale,
          });

    disposables.push(compGeom, compMat, compEdgesGeom, compEdgeMat);
    const compMesh = new THREE.Mesh(compGeom, compMat);
    const compEdges = new THREE.LineSegments(compEdgesGeom, compEdgeMat);
    if (simStyle.pattern !== 'solid') {
      compEdges.computeLineDistances();
    }
    group.add(compMesh, compEdges);
  }

  // Focused feature diameter highlight rings positioned on the true conical heel & toe
  if (focusedFeatures.length > 0) {
    const stHeel = evalBevelStation(p, 0);
    const stToe = evalBevelStation(p, 1);
    const pitchStep = (2 * Math.PI) / p.z;
    const singleHalf = Math.min(Math.PI * 0.45, Math.max(pitchStep * 1.15, 0.28));
    const startA = mode === 'singleTooth' ? Math.PI / 2 - singleHalf : 0;
    const endA = mode === 'singleTooth' ? Math.PI / 2 + singleHalf : Math.PI * 2;
    const segs = mode === 'singleTooth' ? 36 : 96;

    const addConeFocusRings = (
      hHeel: number,
      hToe: number,
      styleKey: keyof DiameterLineStyleMap
    ) => {
      const st = lineStyles[styleKey];
      const hex = new THREE.Color(st.color).getHex();
      const rH = Math.max(0.4, stHeel.rp + hHeel * p.cosD);
      const zH = stHeel.zp + hHeel * p.sinD;
      const rT = Math.max(0.4, stToe.rp + hToe * p.cosD);
      const zT = stToe.zp + hToe * p.sinD;

      const heelRing = buildBevelConeRing(
        rH,
        zH,
        hex,
        st.width * 1.25,
        st.pattern,
        startA,
        endA,
        segs
      );
      const toeRing = buildBevelConeRing(
        rT,
        zT,
        hex,
        st.width * 1.25,
        st.pattern,
        startA + stToe.spiralPhi,
        endA + stToe.spiralPhi,
        segs
      );
      [heelRing, toeRing].forEach((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          disposables.push(obj.geometry, obj.material as THREE.Material);
        }
        group.add(obj);
      });
    };

    for (const feat of focusedFeatures) {
      if (feat === 'pcd') addConeFocusRings(0, 0, 'pcd');
      else if (feat === 'tipDia') addConeFocusRings(stHeel.ha, stToe.ha, 'tipDia');
      else if (feat === 'rootDia') addConeFocusRings(-stHeel.hf, -stToe.hf, 'rootDia');
    }
  }

  // Center cleanly at origin so OrbitControls pivots right on the bevel gear centroid
  const box = new THREE.Box3().setFromObject(group);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const pivotGroup = new THREE.Group();
  group.position.sub(center);
  pivotGroup.add(group);

  const boundRadius = Math.max(2, size.length() * 0.5);

  return {
    group: pivotGroup,
    radius: boundRadius,
    pitchRadius: p.rpHeel,
    faceWidth: p.faceWidth,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
