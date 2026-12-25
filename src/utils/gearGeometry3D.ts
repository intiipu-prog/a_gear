import * as THREE from 'three';
import {
  DiameterLinePattern,
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearFeatureFocusKey,
  GearType,
} from '../types/gear';
import { resolveDiameterLineStyles } from './diameterLineStyles';
import { buildBevelGear3DGroup } from './bevelGeometry3D';
import { calculateGearMetrics, inv } from './gearMath';

const DEG = Math.PI / 180;

export interface Gear3DBuildResult {
  group: THREE.Group;
  radius: number;
  pitchRadius: number;
  faceWidth: number;
  dispose: () => void;
}

interface DeformOptions {
  faceWidth: number;
  helixAngleDeg: number;
  pitchRadius: number;
  isBevel: boolean;
  outerConeDistance: number;
  pitchConeAngleDeg: number;
}

function applyHelicalAndBevelDeform(geom: THREE.BufferGeometry, opts: DeformOptions) {
  const {
    faceWidth,
    helixAngleDeg,
    pitchRadius,
    isBevel,
    outerConeDistance,
    pitchConeAngleDeg,
  } = opts;

  geom.translate(0, 0, -faceWidth / 2);

  const betaRad = helixAngleDeg * DEG;
  const tanBeta = Math.tan(betaRad);
  const cosDelta = isBevel ? Math.max(0.25, Math.cos(pitchConeAngleDeg * DEG)) : 1;
  const safeRe = Math.max(faceWidth * 1.35, outerConeDistance);
  const pos = geom.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const t = faceWidth > 1e-6 ? (z + faceWidth / 2) / faceWidth : 0.5;
    const twist = pitchRadius > 1e-6 ? (z * tanBeta) / pitchRadius : 0;
    const scale = isBevel ? Math.max(0.28, 1 - t * (faceWidth / safeRe)) : 1;

    const c = Math.cos(twist);
    const s = Math.sin(twist);

    const nx = (x * c - y * s) * scale;
    const ny = (x * s + y * c) * scale;
    const nz = isBevel ? z * cosDelta : z;

    pos.setXYZ(i, nx, ny, nz);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
}

function buildExternalToothPts(
  centerAngle: number,
  rp: number,
  ra: number,
  rf: number,
  rb: number,
  sTooth: number,
  flankSteps: number
): Array<[number, number]> {
  const alphaP = Math.acos(Math.min(0.9999, rb / Math.max(1e-4, rp)));
  const halfToothPitch = sTooth / (2 * Math.max(1e-4, rp));
  const baseHalfAngle = halfToothPitch + inv(alphaP);
  const rStart = Math.max(rb, rf);
  const rEnd = Math.max(rStart + 0.01, ra);

  const rot = (p: [number, number]): [number, number] => {
    const c = Math.cos(centerAngle);
    const s = Math.sin(centerAngle);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  };

  const getFlankPt = (r: number, sign: number): [number, number] => {
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    const theta = sign * (baseHalfAngle - inv(phi));
    return [r * Math.cos(theta), r * Math.sin(theta)];
  };

  const pts: Array<[number, number]> = [];
  const rootAngle = baseHalfAngle + (rf < rb ? 0.018 : 0);

  pts.push(rot([rf * Math.cos(-rootAngle), rf * Math.sin(-rootAngle)]));
  if (rf < rb) {
    pts.push(rot([rb * Math.cos(-baseHalfAngle), rb * Math.sin(-baseHalfAngle)]));
  }

  for (let k = 0; k <= flankSteps; k++) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    pts.push(rot(getFlankPt(r, -1)));
  }

  const tipHalf = baseHalfAngle - inv(Math.acos(Math.min(1, rb / rEnd)));
  pts.push(rot([rEnd * Math.cos(0), rEnd * Math.sin(0)]));
  pts.push(rot([rEnd * Math.cos(tipHalf), rEnd * Math.sin(tipHalf)]));

  for (let k = flankSteps; k >= 0; k--) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    pts.push(rot(getFlankPt(r, 1)));
  }

  if (rf < rb) {
    pts.push(rot([rb * Math.cos(baseHalfAngle), rb * Math.sin(baseHalfAngle)]));
  }
  pts.push(rot([rf * Math.cos(rootAngle), rf * Math.sin(rootAngle)]));

  return pts;
}

function buildInternalToothPtsCCW(
  centerAngle: number,
  pitchStep: number,
  rp: number,
  ra: number,
  rf: number,
  rb: number,
  eSpace: number,
  flankSteps: number
): Array<[number, number]> {
  const alphaP = Math.acos(Math.min(0.9999, rb / Math.max(1e-4, rp)));
  const halfSpacePitch = eSpace / (2 * Math.max(1e-4, rp));
  const baseAngleSpace = halfSpacePitch + inv(alphaP);
  const rStart = Math.max(ra, rb);
  const rEnd = Math.max(rStart + 0.01, rf);

  const rot = (p: [number, number]): [number, number] => {
    const c = Math.cos(centerAngle);
    const s = Math.sin(centerAngle);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  };

  // Single internal tooth centered at 0 rad (inward from rEnd=rf to rStart/ra)
  const toothPt = (r: number, sign: number): [number, number] => {
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    const tAng = sign * (pitchStep / 2 - baseAngleSpace + inv(phi));
    return [r * Math.cos(tAng), r * Math.sin(tAng)];
  };

  const pts: Array<[number, number]> = [];
  pts.push(rot(toothPt(rEnd, -1)));
  for (let k = flankSteps; k >= 0; k--) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    pts.push(rot(toothPt(r, -1)));
  }
  if (ra < rb) {
    pts.push(rot(toothPt(ra, -1)));
    pts.push(rot([ra, 0]));
    pts.push(rot(toothPt(ra, 1)));
  } else {
    pts.push(rot([ra, 0]));
  }
  for (let k = 0; k <= flankSteps; k++) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    pts.push(rot(toothPt(r, 1)));
  }
  pts.push(rot(toothPt(rEnd, 1)));
  return pts;
}

function buildArcPoints(
  radius: number,
  startAngle: number,
  endAngle: number,
  segments: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const ang = startAngle + ((endAngle - startAngle) * i) / segments;
    pts.push([radius * Math.cos(ang), radius * Math.sin(ang)]);
  }
  return pts;
}

function pointsToShape(pts: Array<[number, number]>): THREE.Shape {
  const shape = new THREE.Shape();
  if (pts.length === 0) return shape;
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return shape;
}

function pointsToHolePath(pts: Array<[number, number]>): THREE.Path {
  const path = new THREE.Path();
  if (pts.length === 0) return path;
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    path.lineTo(pts[i][0], pts[i][1]);
  }
  path.closePath();
  return path;
}

function buildPitchGuideLoop(
  pitchRadius: number,
  zOffset: number,
  twistAngle: number,
  scale: number,
  colorHex: number,
  startAng = 0,
  endAng = Math.PI * 2,
  segments = 96
): THREE.Line {
  const pts: THREE.Vector3[] = [];
  const r = pitchRadius * scale;
  for (let i = 0; i <= segments; i++) {
    const ang = startAng + ((endAng - startAng) * i) / segments + twistAngle;
    pts.push(new THREE.Vector3(r * Math.cos(ang), r * Math.sin(ang), zOffset));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
  });
  return new THREE.Line(geom, mat);
}

function buildPatterned3DRing(
  radius: number,
  z: number,
  twistOffset: number,
  scaleFactor: number,
  colorHex: number,
  widthScale: number,
  pattern: DiameterLinePattern,
  startAng = 0,
  endAng = Math.PI * 2,
  segments = 96
): THREE.Object3D {
  const safeR = Math.max(0.2, radius * scaleFactor);
  if (pattern === 'solid') {
    const arcSpan = Math.abs(endAng - startAng);
    const tubeR = Math.max(0.06, Math.min(0.65, widthScale * Math.max(0.09, safeR * 0.008)));
    if (arcSpan >= Math.PI * 1.99) {
      const geom = new THREE.TorusGeometry(safeR, tubeR, 8, segments);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.z = z;
      return mesh;
    }
  }

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = startAng + ((endAng - startAng) * i) / segments + twistOffset;
    pts.push(new THREE.Vector3(safeR * Math.cos(a), safeR * Math.sin(a), z));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  if (pattern === 'solid') {
    const mat = new THREE.LineBasicMaterial({ color: colorHex });
    return new THREE.Line(geom, mat);
  }
  const dashSize = pattern === 'dotted' ? Math.max(0.2, safeR * 0.03) : Math.max(0.5, safeR * 0.08);
  const gapSize = pattern === 'dotted' ? dashSize * 1.3 : dashSize * 0.55;
  const mat = new THREE.LineDashedMaterial({
    color: colorHex,
    dashSize,
    gapSize,
  });
  const line = new THREE.Line(geom, mat);
  line.computeLineDistances();
  return line;
}

/**
 * Builds a composite multi-part 3D gear model (body + edge overlay + hub/bore sleeve + pitch guides).
 */
export function buildGear3DGroup(
  gearType: GearType,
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
  if (gearType === '베벨기어') {
    return buildBevelGear3DGroup(specs, accentColor, mode, options);
  }

  const metrics = calculateGearMetrics(gearType, specs);
  const z = Math.max(4, Math.min(140, Math.round(Number(specs.teeth) || 20)));
  const m = Math.max(0.1, Number(specs.module) || 2);
  const isInternal = gearType === '스플라인(IN)';
  const isBevel = false;
  const helixDeg =
    gearType === '인볼루트'
      ? Math.min(45, Math.max(0, Number(specs.helixAngle) || 0))
      : 0;

  const rp = metrics.pitchDiameter / 2;
  const ra = metrics.tipDiameter / 2;
  const rf = metrics.rootDiameter / 2;
  const rb = metrics.baseDiameter / 2;
  const rawFaceWidth = Math.max(2, Number(specs.faceWidth) || m * 10);
  const Re = metrics.outerConeDistance || rp * 2.2;
  const faceWidth = isBevel ? Math.min(Re * 0.45, rawFaceWidth) : rawFaceWidth;
  const delta1Deg = metrics.pitchConeAngleDeg || 26.5;

  const boreR = isInternal
    ? Math.max(rf * 1.12, (specs.fineTune?.outerDia || Number(specs.boreDiameter) || rf * 2.4) / 2)
    : Math.max(0, Math.min(rf * 0.82, (Number(specs.boreDiameter) || rp * 0.36) / 2));

  const flankSteps = mode === 'singleTooth' ? 10 : z > 70 ? 3 : z > 40 ? 4 : 6;
  const zSteps = Math.abs(helixDeg) > 0.2 || isBevel ? (mode === 'singleTooth' ? 16 : 12) : 1;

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
    metalness: hasComparison ? 0.58 : 0.86,
    roughness: mode === 'singleTooth' ? 0.24 : 0.28,
    envMapIntensity: 1.2,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.22 : hasComparison ? Math.min(0.68, 0.5 * baseWidthBoost) : 1,
    depthWrite: !isIsolated && !hasComparison,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.54,
    envMapIntensity: 0.9,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.16 : hasComparison ? 0.45 : 1,
    depthWrite: !isIsolated && !hasComparison,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: accent.clone().lerp(new THREE.Color(0x64748b), 0.35),
    metalness: 0.6,
    roughness: 0.36,
    envMapIntensity: 1.0,
    transparent: isIsolated || hasComparison,
    opacity: isIsolated ? 0.18 : hasComparison ? 0.45 : 1,
    depthWrite: !isIsolated && !hasComparison,
  });
  const baseEdgeDashScale = Math.max(0.25, m * 0.45);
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
            ? 0.36
            : 0.26,
        });
  disposables.push(steelMat, hubMat, collarMat, edgeMat);

  const deformOpts: DeformOptions = {
    faceWidth,
    helixAngleDeg: helixDeg,
    pitchRadius: rp,
    isBevel,
    outerConeDistance: Re,
    pitchConeAngleDeg: delta1Deg,
  };

  const pitchStep = (2 * Math.PI) / z;
  const showEdges = options?.showEdges ?? true;
  const showPitchGuide = options?.showPitchGuide ?? true;
  const pcdHex = new THREE.Color(lineStyles.pcd.color).getHex();

  if (mode === 'full') {
    let shape: THREE.Shape;

    if (isInternal) {
      // Outer housing ring CCW
      shape = new THREE.Shape();
      shape.absarc(0, 0, boreR, 0, Math.PI * 2, false);

      // Inner spline teeth hole (build CCW then reverse for CW hole winding)
      const holeCCW: Array<[number, number]> = [];
      for (let i = 0; i < z; i++) {
        const centerAng = i * pitchStep;
        const tPts = buildInternalToothPtsCCW(
          centerAng,
          pitchStep,
          rp,
          ra,
          rf,
          rb,
          metrics.toothThickness,
          flankSteps
        );
        for (const p of tPts) holeCCW.push(p);
      }
      shape.holes.push(pointsToHolePath([...holeCCW].reverse()));
    } else {
      const outerPts: Array<[number, number]> = [];
      for (let i = 0; i < z; i++) {
        const tPts = buildExternalToothPts(
          i * pitchStep,
          rp,
          ra,
          rf,
          rb,
          metrics.toothThickness,
          flankSteps
        );
        for (const p of tPts) outerPts.push(p);
      }
      shape = pointsToShape(outerPts);
      if (boreR > 0.4) {
        const hole = new THREE.Path();
        hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    const gearGeom = new THREE.ExtrudeGeometry(shape, {
      depth: faceWidth,
      steps: zSteps,
      bevelEnabled: false,
      curveSegments: 24,
    });
    applyHelicalAndBevelDeform(gearGeom, deformOpts);
    disposables.push(gearGeom);

    if (showBaseMesh) {
      const gearMesh = new THREE.Mesh(gearGeom, steelMat);
      gearMesh.castShadow = true;
      gearMesh.receiveShadow = true;
      group.add(gearMesh);

      if (showEdges) {
        const edgesGeom = new THREE.EdgesGeometry(gearGeom, isBevel ? 20 : 28);
        disposables.push(edgesGeom);
        const edges = new THREE.LineSegments(edgesGeom, edgeMat);
        if (hasComparison && simBaseStyle.pattern !== 'solid') {
          edges.computeLineDistances();
        }
        group.add(edges);
      }

      // Secondary Hub / Bore Bushing / Outer Housing Flange (composite multi-part detail)
      const effectiveDepthInner = isBevel ? faceWidth * Math.cos(delta1Deg * DEG) : faceWidth;
      if (isInternal) {
        const rimRingGeom = new THREE.TorusGeometry(boreR * 0.99, Math.max(0.25, m * 0.14), 10, 72);
        disposables.push(rimRingGeom);
        const frontRim = new THREE.Mesh(rimRingGeom, collarMat);
        frontRim.position.z = effectiveDepthInner / 2;
        const backRim = new THREE.Mesh(rimRingGeom, collarMat);
        backRim.position.z = -effectiveDepthInner / 2;
        group.add(frontRim, backRim);
      } else if (boreR > 0.5) {
        // Stepped inner bore sleeve + front/back anodized retaining collars
        const sleeveOuter = Math.min(rf * 0.9, boreR + Math.max(m * 0.8, (rf - boreR) * 0.34));
        const sleeveShape = new THREE.Shape();
        sleeveShape.absarc(0, 0, sleeveOuter, 0, Math.PI * 2, false);
        const boreHole = new THREE.Path();
        boreHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
        sleeveShape.holes.push(boreHole);

        const hubDepth = effectiveDepthInner * 1.12;
        const sleeveGeom = new THREE.ExtrudeGeometry(sleeveShape, {
          depth: hubDepth,
          steps: 1,
          bevelEnabled: true,
          bevelThickness: Math.min(0.4, m * 0.18),
          bevelSize: Math.min(0.35, m * 0.15),
          bevelSegments: 2,
          curveSegments: 36,
        });
        sleeveGeom.translate(0, 0, -hubDepth / 2);
        disposables.push(sleeveGeom);

        const sleeveMesh = new THREE.Mesh(sleeveGeom, hubMat);
        sleeveMesh.castShadow = true;
        sleeveMesh.receiveShadow = true;
        group.add(sleeveMesh);

        const collarRingGeom = new THREE.TorusGeometry(
          (sleeveOuter + boreR) * 0.5,
          Math.max(0.2, Math.min(0.45, (sleeveOuter - boreR) * 0.18)),
          10,
          48
        );
        disposables.push(collarRingGeom);
        const collarFront = new THREE.Mesh(collarRingGeom, collarMat);
        collarFront.position.z = hubDepth / 2;
        group.add(collarFront);
      }
    }
    const effectiveDepth = isBevel ? faceWidth * Math.cos(delta1Deg * DEG) : faceWidth;

    if (showPitchGuide && !isIsolated && lineStyles.pcd.visible) {
      const halfZ = effectiveDepth / 2 + 0.05;
      const twistHalf = (faceWidth / 2) * Math.tan(helixDeg * DEG) / Math.max(1, rp);
      const toeScale = isBevel ? Math.max(0.28, 1 - faceWidth / Math.max(faceWidth * 1.35, Re)) : 1;
      const frontPitch = buildPitchGuideLoop(rp, halfZ, twistHalf, toeScale, pcdHex);
      const backPitch = buildPitchGuideLoop(rp, -halfZ, -twistHalf, 1, pcdHex);
      disposables.push(frontPitch.geometry, frontPitch.material as THREE.Material);
      disposables.push(backPitch.geometry, backPitch.material as THREE.Material);
      group.add(frontPitch, backPitch);
    }
  } else {
    // mode === 'singleTooth': 2 adjacent precision teeth + continuous root valley (저경 형상) + curved rim sector centered at +Y (PI/2)
    const centerAng = Math.PI / 2;
    const tooth1Ang = centerAng - pitchStep / 2;
    const tooth2Ang = centerAng + pitchStep / 2;
    const halfSector = Math.min(Math.PI * 0.48, Math.max(pitchStep * 1.16, 0.34));
    let sectorShape: THREE.Shape;

    const angleNearCenter = (pt: [number, number]) => {
      let diff = Math.atan2(pt[1], pt[0]) - centerAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return centerAng + diff;
    };

    if (isInternal) {
      const rOuterRim = Math.min(boreR, rf + Math.max(m * 1.5, (rf - ra) * 0.9));
      const t1Pts = buildInternalToothPtsCCW(
        tooth1Ang,
        pitchStep,
        rp,
        ra,
        rf,
        rb,
        metrics.toothThickness,
        flankSteps
      );
      const t2Pts = buildInternalToothPtsCCW(
        tooth2Ang,
        pitchStep,
        rp,
        ra,
        rf,
        rb,
        metrics.toothThickness,
        flankSteps
      );
      const t1First = angleNearCenter(t1Pts[0]);
      const t1Last = angleNearCenter(t1Pts[t1Pts.length - 1]);
      const t2First = angleNearCenter(t2Pts[0]);
      const t2Last = angleNearCenter(t2Pts[t2Pts.length - 1]);

      const rightArc = buildArcPoints(rf, centerAng - halfSector, Math.max(centerAng - halfSector, t1First), 6);
      const middleRootArc =
        t2First > t1Last ? buildArcPoints(rf, t1Last, t2First, 10) : [];
      const leftArc = buildArcPoints(rf, Math.min(centerAng + halfSector, t2Last), centerAng + halfSector, 6);
      const outerArcBack = buildArcPoints(
        rOuterRim,
        centerAng + halfSector,
        centerAng - halfSector,
        20
      );
      const allPts = [...rightArc, ...t1Pts, ...middleRootArc, ...t2Pts, ...leftArc, ...outerArcBack];
      sectorShape = pointsToShape(allPts);
    } else {
      const rInnerRim = Math.max(
        boreR > 0.5 ? boreR : rf * 0.45,
        rf - Math.max(m * 1.5, (ra - rf) * 0.85)
      );
      const t1Pts = buildExternalToothPts(
        tooth1Ang,
        rp,
        ra,
        rf,
        rb,
        metrics.toothThickness,
        flankSteps
      );
      const t2Pts = buildExternalToothPts(
        tooth2Ang,
        rp,
        ra,
        rf,
        rb,
        metrics.toothThickness,
        flankSteps
      );
      const t1First = angleNearCenter(t1Pts[0]);
      const t1Last = angleNearCenter(t1Pts[t1Pts.length - 1]);
      const t2First = angleNearCenter(t2Pts[0]);
      const t2Last = angleNearCenter(t2Pts[t2Pts.length - 1]);

      const rightRootArc = buildArcPoints(rf, centerAng - halfSector, Math.max(centerAng - halfSector, t1First), 6);
      const middleRootArc =
        t2First > t1Last ? buildArcPoints(rf, t1Last, t2First, 10) : [];
      const leftRootArc = buildArcPoints(rf, Math.min(centerAng + halfSector, t2Last), centerAng + halfSector, 6);
      const innerArcBack = buildArcPoints(
        rInnerRim,
        centerAng + halfSector,
        centerAng - halfSector,
        20
      );
      const allPts = [...rightRootArc, ...t1Pts, ...middleRootArc, ...t2Pts, ...leftRootArc, ...innerArcBack];
      sectorShape = pointsToShape(allPts);
    }

    const toothGeom = new THREE.ExtrudeGeometry(sectorShape, {
      depth: faceWidth,
      steps: zSteps,
      bevelEnabled: false,
      curveSegments: 24,
    });
    applyHelicalAndBevelDeform(toothGeom, deformOpts);
    disposables.push(toothGeom);

    if (showBaseMesh) {
      const toothMesh = new THREE.Mesh(toothGeom, steelMat);
      toothMesh.castShadow = true;
      toothMesh.receiveShadow = true;
      group.add(toothMesh);

      if (showEdges) {
        const edgesGeom = new THREE.EdgesGeometry(toothGeom, 16);
        disposables.push(edgesGeom);
        const edges = new THREE.LineSegments(edgesGeom, edgeMat);
        if (hasComparison && simBaseStyle.pattern !== 'solid') {
          edges.computeLineDistances();
        }
        group.add(edges);
      }
    }

    // Accent pitch-line trace along both teeth (shows helix angle β / pitch circle rp clearly!)
    if (showPitchGuide && !isIsolated && lineStyles.pcd.visible) {
      const effectiveDepth = isBevel ? faceWidth * Math.cos(delta1Deg * DEG) : faceWidth;
      const halfZ = effectiveDepth / 2 + 0.04;
      const twistHalf = (faceWidth / 2) * Math.tan(helixDeg * DEG) / Math.max(1, rp);
      const toeScale = isBevel ? Math.max(0.28, 1 - faceWidth / Math.max(faceWidth * 1.35, Re)) : 1;

      const frontPitchArc = buildPitchGuideLoop(
        rp,
        halfZ,
        twistHalf,
        toeScale,
        pcdHex,
        centerAng - halfSector * 0.92,
        centerAng + halfSector * 0.92,
        36
      );
      const backPitchArc = buildPitchGuideLoop(
        rp,
        -halfZ,
        -twistHalf,
        1,
        pcdHex,
        centerAng - halfSector * 0.92,
        centerAng + halfSector * 0.92,
        36
      );
      disposables.push(frontPitchArc.geometry, frontPitchArc.material as THREE.Material);
      disposables.push(backPitchArc.geometry, backPitchArc.material as THREE.Material);
      group.add(frontPitchArc, backPitchArc);

      // Axial pitch trace lines across face width on both tooth centerlines
      const traceSteps = 20;
      const safeRe = Math.max(faceWidth * 1.35, Re);
      const traceMat = new THREE.LineBasicMaterial({ color: accent.getHex() });
      disposables.push(traceMat);
      [tooth1Ang, tooth2Ang].forEach((baseAng) => {
        const tracePts: THREE.Vector3[] = [];
        for (let i = 0; i <= traceSteps; i++) {
          const t = i / traceSteps;
          const zPos = -faceWidth / 2 + faceWidth * t;
          const twist = (zPos * Math.tan(helixDeg * DEG)) / Math.max(1, rp);
          const sc = isBevel ? Math.max(0.28, 1 - t * (faceWidth / safeRe)) : 1;
          const nz = isBevel ? zPos * Math.cos(delta1Deg * DEG) : zPos;
          const rTrace = rp * sc + 0.06;
          const ang = baseAng + twist;
          tracePts.push(new THREE.Vector3(rTrace * Math.cos(ang), rTrace * Math.sin(ang), nz));
        }
        const traceGeom = new THREE.BufferGeometry().setFromPoints(tracePts);
        disposables.push(traceGeom);
        group.add(new THREE.Line(traceGeom, traceMat));
      });
    }
  }

  // Process Review Simulation Overlay (검토 기어 3D 오버레이 — 설정 > 선 설정의 시뮬레이션 스타일 반영)
  if (options?.comparisonSpecs && lineStyles.simulation.visible) {
    const simStyle = lineStyles.simulation;
    const compMetrics = calculateGearMetrics(gearType, options.comparisonSpecs);
    const compRa = compMetrics.tipDiameter / 2;
    const compRf = compMetrics.rootDiameter / 2;
    const compThickness = compMetrics.toothThickness;

    let compShape: THREE.Shape;
    if (mode === 'full') {
      if (isInternal) {
        compShape = new THREE.Shape();
        compShape.absarc(0, 0, boreR, 0, Math.PI * 2, false);
        const holeCCW: Array<[number, number]> = [];
        for (let i = 0; i < z; i++) {
          const tPts = buildInternalToothPtsCCW(
            i * pitchStep,
            pitchStep,
            rp,
            compRa,
            compRf,
            rb,
            compThickness,
            flankSteps
          );
          for (const p of tPts) holeCCW.push(p);
        }
        compShape.holes.push(pointsToHolePath([...holeCCW].reverse()));
      } else {
        const outerPts: Array<[number, number]> = [];
        for (let i = 0; i < z; i++) {
          const tPts = buildExternalToothPts(
            i * pitchStep,
            rp,
            compRa,
            compRf,
            rb,
            compThickness,
            flankSteps
          );
          for (const p of tPts) outerPts.push(p);
        }
        compShape = pointsToShape(outerPts);
        if (boreR > 0.4) {
          const hole = new THREE.Path();
          hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
          compShape.holes.push(hole);
        }
      }
    } else {
      const centerAng = Math.PI / 2;
      const tooth1Ang = centerAng - pitchStep / 2;
      const tooth2Ang = centerAng + pitchStep / 2;
      const halfSector = Math.min(Math.PI * 0.48, Math.max(pitchStep * 1.16, 0.34));
      const angleNearCenter = (pt: [number, number]) => {
        let diff = Math.atan2(pt[1], pt[0]) - centerAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return centerAng + diff;
      };

      if (isInternal) {
        const rOuterRim = Math.min(boreR, Math.max(rf, compRf) + Math.max(m * 1.5, (rf - ra) * 0.9));
        const t1Pts = buildInternalToothPtsCCW(tooth1Ang, pitchStep, rp, compRa, compRf, rb, compThickness, flankSteps);
        const t2Pts = buildInternalToothPtsCCW(tooth2Ang, pitchStep, rp, compRa, compRf, rb, compThickness, flankSteps);
        const t1First = angleNearCenter(t1Pts[0]);
        const t1Last = angleNearCenter(t1Pts[t1Pts.length - 1]);
        const t2First = angleNearCenter(t2Pts[0]);
        const t2Last = angleNearCenter(t2Pts[t2Pts.length - 1]);
        const rightArc = buildArcPoints(compRf, centerAng - halfSector, Math.max(centerAng - halfSector, t1First), 6);
        const middleRootArc = t2First > t1Last ? buildArcPoints(compRf, t1Last, t2First, 10) : [];
        const leftArc = buildArcPoints(compRf, Math.min(centerAng + halfSector, t2Last), centerAng + halfSector, 6);
        const outerArcBack = buildArcPoints(rOuterRim, centerAng + halfSector, centerAng - halfSector, 20);
        compShape = pointsToShape([...rightArc, ...t1Pts, ...middleRootArc, ...t2Pts, ...leftArc, ...outerArcBack]);
      } else {
        const rInnerRim = Math.max(
          boreR > 0.5 ? boreR : Math.min(rf, compRf) * 0.45,
          Math.min(rf, compRf) - Math.max(m * 1.5, (ra - rf) * 0.85)
        );
        const t1Pts = buildExternalToothPts(tooth1Ang, rp, compRa, compRf, rb, compThickness, flankSteps);
        const t2Pts = buildExternalToothPts(tooth2Ang, rp, compRa, compRf, rb, compThickness, flankSteps);
        const t1First = angleNearCenter(t1Pts[0]);
        const t1Last = angleNearCenter(t1Pts[t1Pts.length - 1]);
        const t2First = angleNearCenter(t2Pts[0]);
        const t2Last = angleNearCenter(t2Pts[t2Pts.length - 1]);
        const rightRootArc = buildArcPoints(compRf, centerAng - halfSector, Math.max(centerAng - halfSector, t1First), 6);
        const middleRootArc = t2First > t1Last ? buildArcPoints(compRf, t1Last, t2First, 10) : [];
        const leftRootArc = buildArcPoints(compRf, Math.min(centerAng + halfSector, t2Last), centerAng + halfSector, 6);
        const innerArcBack = buildArcPoints(rInnerRim, centerAng + halfSector, centerAng - halfSector, 20);
        compShape = pointsToShape([...rightRootArc, ...t1Pts, ...middleRootArc, ...t2Pts, ...leftRootArc, ...innerArcBack]);
      }
    }

    const compGeom = new THREE.ExtrudeGeometry(compShape, {
      depth: faceWidth,
      steps: zSteps,
      bevelEnabled: false,
      curveSegments: 24,
    });
    applyHelicalAndBevelDeform(compGeom, deformOpts);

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
    const compEdgesGeom = new THREE.EdgesGeometry(compGeom, mode === 'singleTooth' ? 14 : 24);
    const edgeDashScale = Math.max(0.25, m * 0.45);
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

  // Focused Feature Highlight in 3D (supports 1 or multiple simultaneous selected features!)
  if (focusedFeatures.length > 0) {
    const effectiveDepth = isBevel ? faceWidth * Math.cos(delta1Deg * DEG) : faceWidth;
    const halfZ = effectiveDepth / 2 + 0.08;
    const twistHalf = (faceWidth / 2) * Math.tan(helixDeg * DEG) / Math.max(1, rp);
    const toeScale = isBevel ? Math.max(0.28, 1 - faceWidth / Math.max(faceWidth * 1.35, Re)) : 1;
    const singleHalfSector = Math.min(Math.PI * 0.48, Math.max(pitchStep * 1.16, 0.34));
    const startA = mode === 'singleTooth' ? Math.PI / 2 - singleHalfSector : 0;
    const endA = mode === 'singleTooth' ? Math.PI / 2 + singleHalfSector : Math.PI * 2;
    const segs = mode === 'singleTooth' ? 40 : 96;

    const addDiaFocusRings = (radius: number, styleKey: keyof DiameterLineStyleMap) => {
      if (radius <= 0.2) return;
      const st = lineStyles[styleKey];
      const hex = new THREE.Color(st.color).getHex();
      const frontObj = buildPatterned3DRing(
        radius,
        halfZ,
        twistHalf,
        toeScale,
        hex,
        st.width * 1.25,
        st.pattern,
        startA,
        endA,
        segs
      );
      const backObj = buildPatterned3DRing(
        radius,
        -halfZ,
        -twistHalf,
        1,
        hex,
        st.width * 1.25,
        st.pattern,
        startA,
        endA,
        segs
      );
      [frontObj, backObj].forEach((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          disposables.push(obj.geometry, obj.material as THREE.Material);
        }
        group.add(obj);
      });
    };

    const alphaPFlank = Math.acos(Math.min(0.9999, rb / Math.max(1e-4, rp)));
    const halfPitchWidthAng = metrics.toothThickness / (2 * Math.max(1e-4, rp));
    const baseHalfFlankAng = halfPitchWidthAng + inv(alphaPFlank);
    const rRootFlank = isInternal ? Math.max(rb, rf) : Math.max(rb, rf);
    const rTipFlank = isInternal ? Math.max(rb, ra) : Math.max(rRootFlank + 0.02, ra);
    const rRootSafe = isInternal ? Math.max(rTipFlank + 0.02, rRootFlank) : rRootFlank;
    const safeReFlank = Math.max(faceWidth * 1.35, Re);
    const cosDeltaFlank = isBevel ? Math.max(0.25, Math.cos(delta1Deg * DEG)) : 1;
    const tanBetaFlank = Math.tan(helixDeg * DEG);

    const evalFlankPt = (
      toothAng: number,
      rv: number,
      t: number,
      sign: -1 | 1,
      inwardReliefMm: number
    ): THREE.Vector3 => {
      const r = rRootSafe + (rTipFlank - rRootSafe) * rv;
      const clampedR = Math.max(rb, r);
      const phi = Math.acos(Math.min(1, rb / clampedR));
      const nominalHalfAng = isInternal
        ? Math.max(1e-4, pitchStep / 2 - baseHalfFlankAng + inv(phi))
        : Math.max(1e-4, baseHalfFlankAng - inv(phi));
      const maxSafeHalfArc = nominalHalfAng * Math.max(0.5, r);
      const safeRelief = Math.min(Math.max(0, inwardReliefMm), maxSafeHalfArc * 0.44);
      const localAng = sign * (nominalHalfAng - safeRelief / Math.max(0.5, r));

      const zPos = -faceWidth / 2 + faceWidth * t;
      const twist = rp > 1e-6 ? (zPos * tanBetaFlank) / rp : 0;
      const sc = isBevel ? Math.max(0.28, 1 - t * (faceWidth / safeReFlank)) : 1;
      const nz = isBevel ? zPos * cosDeltaFlank : zPos;
      const ang = toothAng + localAng + twist;
      return new THREE.Vector3(r * sc * Math.cos(ang), r * sc * Math.sin(ang), nz);
    };

    const addOnFlankModification = (
      kind: 'leadCrown' | 'profileCrown' | 'ca' | 'cb',
      colorHex: number,
      enteredVal: number
    ) => {
      const targetTeeth: number[] = [];
      if (mode === 'singleTooth') {
        targetTeeth.push(Math.PI / 2 - pitchStep / 2, Math.PI / 2 + pitchStep / 2);
      } else {
        const stride = z <= 36 ? 1 : Math.ceil(z / 36);
        for (let i = 0; i < z; i += stride) {
          targetTeeth.push(i * pitchStep);
        }
      }

      const halfS = Math.max(m * 0.35, metrics.toothThickness * 0.5);
      const maxRelief = Math.min(halfS * 0.3, Math.max(halfS * 0.2, Math.abs(enteredVal) * 10));

      const reliefAt = (rv: number, t: number): number => {
        if (kind === 'leadCrown') {
          const u = 2 * t - 1;
          return maxRelief * u * u;
        }
        if (kind === 'profileCrown') {
          const v = 2 * rv - 1;
          return maxRelief * v * v;
        }
        if (kind === 'ca') {
          if (rv <= 0.62) return 0;
          const u = (rv - 0.62) / 0.38;
          return maxRelief * u * u;
        }
        // cb (end relief near axial ends)
        const distFromEnd = Math.min(t, 1 - t);
        if (distFromEnd >= 0.26) return 0;
        const u = (0.26 - distFromEnd) / 0.26;
        return maxRelief * u * u;
      };

      const uSteps = mode === 'singleTooth' ? 16 : 8;
      const vSteps = mode === 'singleTooth' ? 10 : 5;

      const patchPositions: number[] = [];
      const patchIndices: number[] = [];
      const dashedPositions: number[] = [];
      const solidPositions: number[] = [];
      const nominalPositions: number[] = [];

      const pushSegChain = (dest: number[], pts: THREE.Vector3[]) => {
        for (let i = 0; i < pts.length - 1; i++) {
          dest.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        }
      };

      const appendPatch = (
        toothAng: number,
        sign: -1 | 1,
        rvMin: number,
        rvMax: number,
        tMin: number,
        tMax: number,
        nu: number,
        nv: number
      ) => {
        const baseVertex = patchPositions.length / 3;
        const cols = nu + 1;
        for (let iv = 0; iv <= nv; iv++) {
          const rv = rvMin + ((rvMax - rvMin) * iv) / nv;
          for (let iu = 0; iu <= nu; iu++) {
            const t = tMin + ((tMax - tMin) * iu) / nu;
            const p = evalFlankPt(toothAng, rv, t, sign, reliefAt(rv, t));
            patchPositions.push(p.x, p.y, p.z);
          }
        }
        for (let iv = 0; iv < nv; iv++) {
          for (let iu = 0; iu < nu; iu++) {
            const a = baseVertex + iv * cols + iu;
            const b = a + 1;
            const c = a + cols;
            const d = c + 1;
            patchIndices.push(a, b, d, a, d, c);
          }
        }
      };

      const sampleAxialCurve = (
        toothAng: number,
        sign: -1 | 1,
        rv: number,
        tMin: number,
        tMax: number,
        steps: number,
        useRelief: boolean
      ) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = tMin + ((tMax - tMin) * i) / steps;
          pts.push(evalFlankPt(toothAng, rv, t, sign, useRelief ? reliefAt(rv, t) : 0));
        }
        return pts;
      };

      const sampleProfileCurve = (
        toothAng: number,
        sign: -1 | 1,
        t: number,
        rvMin: number,
        rvMax: number,
        steps: number,
        useRelief: boolean
      ) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= steps; i++) {
          const rv = rvMin + ((rvMax - rvMin) * i) / steps;
          pts.push(evalFlankPt(toothAng, rv, t, sign, useRelief ? reliefAt(rv, t) : 0));
        }
        return pts;
      };

      const signs: Array<-1 | 1> = [-1, 1];
      for (const toothAng of targetTeeth) {
        for (const sign of signs) {
          // Nominal tooth flank boundary outline (solid reference frame on actual tooth flank)
          pushSegChain(nominalPositions, sampleAxialCurve(toothAng, sign, 1, 0, 1, uSteps, false));
          pushSegChain(nominalPositions, sampleAxialCurve(toothAng, sign, 0, 0, 1, uSteps, false));
          pushSegChain(nominalPositions, sampleProfileCurve(toothAng, sign, 0, 0, 1, vSteps, false));
          pushSegChain(nominalPositions, sampleProfileCurve(toothAng, sign, 1, 0, 1, vSteps, false));

          if (kind === 'leadCrown') {
            appendPatch(toothAng, sign, 0, 1, 0, 1, uSteps, vSteps);
            // Dashed crowned lead curves along tip, mid-flank, and root + both relieved end-face profiles
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 1, 0, 1, uSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 0.5, 0, 1, uSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 0, 0, 1, uSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 1, 0, 1, vSteps, true));
            // Solid center contact line (z = 0, edge-contact-free contact zone)
            pushSegChain(solidPositions, sampleProfileCurve(toothAng, sign, 0.5, 0, 1, vSteps, true));
          } else if (kind === 'profileCrown') {
            appendPatch(toothAng, sign, 0, 1, 0, 1, uSteps, vSteps);
            // Dashed barrel-crowned involute profiles on front, mid, and back + relieved tip/root lines
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0.5, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 1, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 1, 0, 1, uSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 0, 0, 1, uSteps, true));
            // Solid mid-profile contact line across full face width
            pushSegChain(solidPositions, sampleAxialCurve(toothAng, sign, 0.5, 0, 1, uSteps, true));
          } else if (kind === 'ca') {
            const vCaSteps = Math.max(4, Math.round(vSteps * 0.6));
            appendPatch(toothAng, sign, 0.62, 1, 0, 1, uSteps, vCaSteps);
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0, 0.62, 1, vCaSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0.5, 0.62, 1, vCaSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 1, 0.62, 1, vCaSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 1, 0, 1, uSteps, true));
            pushSegChain(solidPositions, sampleAxialCurve(toothAng, sign, 0.62, 0, 1, uSteps, false));
          } else {
            // cb: end relief at both axial ends
            const uCbSteps = Math.max(4, Math.round(uSteps * 0.4));
            appendPatch(toothAng, sign, 0, 1, 0, 0.26, uCbSteps, vSteps);
            appendPatch(toothAng, sign, 0, 1, 0.74, 1, uCbSteps, vSteps);
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 0, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleProfileCurve(toothAng, sign, 1, 0, 1, vSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 1, 0, 0.26, uCbSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 0, 0, 0.26, uCbSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 1, 0.74, 1, uCbSteps, true));
            pushSegChain(dashedPositions, sampleAxialCurve(toothAng, sign, 0, 0.74, 1, uCbSteps, true));
            pushSegChain(solidPositions, sampleProfileCurve(toothAng, sign, 0.26, 0, 1, vSteps, false));
            pushSegChain(solidPositions, sampleProfileCurve(toothAng, sign, 0.74, 0, 1, vSteps, false));
          }
        }
      }

      if (patchPositions.length > 0) {
        const patchGeom = new THREE.BufferGeometry();
        patchGeom.setAttribute('position', new THREE.Float32BufferAttribute(patchPositions, 3));
        patchGeom.setIndex(patchIndices);
        patchGeom.computeVertexNormals();
        const patchMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.35,
          metalness: 0.15,
          transparent: true,
          opacity: mode === 'singleTooth' ? 0.3 : 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        disposables.push(patchGeom, patchMat);
        group.add(new THREE.Mesh(patchGeom, patchMat));
      }

      if (nominalPositions.length > 0) {
        const nomGeom = new THREE.BufferGeometry();
        nomGeom.setAttribute('position', new THREE.Float32BufferAttribute(nominalPositions, 3));
        const nomMat = new THREE.LineBasicMaterial({
          color: 0x334155,
          transparent: true,
          opacity: mode === 'singleTooth' ? 0.65 : 0.4,
        });
        disposables.push(nomGeom, nomMat);
        group.add(new THREE.LineSegments(nomGeom, nomMat));
      }

      if (dashedPositions.length > 0) {
        const dashScale = Math.max(0.18, Math.min(faceWidth * 0.06, m * 0.38));
        const dashGeom = new THREE.BufferGeometry();
        dashGeom.setAttribute('position', new THREE.Float32BufferAttribute(dashedPositions, 3));
        const dashMat = new THREE.LineDashedMaterial({
          color: colorHex,
          dashSize: dashScale * 1.4,
          gapSize: dashScale * 0.85,
          transparent: true,
          opacity: 0.98,
        });
        disposables.push(dashGeom, dashMat);
        const dashSegs = new THREE.LineSegments(dashGeom, dashMat);
        dashSegs.computeLineDistances();
        group.add(dashSegs);
      }

      if (solidPositions.length > 0) {
        const solidGeom = new THREE.BufferGeometry();
        solidGeom.setAttribute('position', new THREE.Float32BufferAttribute(solidPositions, 3));
        const solidMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.95,
        });
        disposables.push(solidGeom, solidMat);
        group.add(new THREE.LineSegments(solidGeom, solidMat));
      }
    };

    for (const focusedFeature of focusedFeatures) {
      if (focusedFeature === 'pcd') addDiaFocusRings(rp, 'pcd');
      else if (focusedFeature === 'bcd') addDiaFocusRings(rb, 'bcd');
      else if (focusedFeature === 'rootDia') addDiaFocusRings(rf, 'rootDia');
      else if (focusedFeature === 'tif') addDiaFocusRings(metrics.formDiameter / 2, 'tif');
      else if (focusedFeature === 'sap') addDiaFocusRings(metrics.sapDiameter / 2, 'sap');
      else if (focusedFeature === 'outerDia') addDiaFocusRings(metrics.outerDiameter / 2, 'outerDia');
      else if (focusedFeature === 'tipDia') addDiaFocusRings(ra, 'tipDia');
      else if (focusedFeature === 'overPin') {
        const st = lineStyles.overPin;
        const pinHex = new THREE.Color(st.color).getHex();
        addDiaFocusRings(metrics.overPinMeasurement / 2, 'overPin');

        const dp = Math.max(0.4, metrics.measurePinDia);
        const cosOdd = z % 2 === 1 ? Math.cos(Math.PI / (2 * z)) : 1;
        const rPinCenter = isInternal
          ? (metrics.overPinMeasurement + dp) / (2 * cosOdd)
          : (metrics.overPinMeasurement - dp) / (2 * cosOdd);
        if (rPinCenter > 0.2) {
          const pinLen = effectiveDepth * 1.18;
          const pinGeom = new THREE.CylinderGeometry(dp / 2, dp / 2, pinLen, 24);
          pinGeom.rotateX(Math.PI / 2);
          const pinMat = new THREE.MeshStandardMaterial({
            color: pinHex,
            metalness: 0.45,
            roughness: 0.28,
          });
          disposables.push(pinGeom, pinMat);
          // In full 3D mode, both external and internal teeth are centered at i * pitchStep,
          // so tooth spaces sit at (i + 0.5) * pitchStep.
          const spaceAngles =
            mode === 'singleTooth'
              ? [Math.PI / 2]
              : [0.5 * pitchStep, (Math.floor(z / 2) + 0.5) * pitchStep];

          spaceAngles.forEach((ang) => {
            const pinMesh = new THREE.Mesh(pinGeom, pinMat);
            pinMesh.position.set(rPinCenter * Math.cos(ang), rPinCenter * Math.sin(ang), 0);
            group.add(pinMesh);
          });
        }
      } else if (focusedFeature === 'spanWk') {
        const st = lineStyles.spanWk;
        const hex = new THREE.Color(st.color).getHex();
        const wk = metrics.baseTangentLengthWk;
        const lineMat = new THREE.LineBasicMaterial({ color: hex });
        const jawLen = Math.max(ra * 0.85, m * 4);
        const yBase = mode === 'singleTooth' ? rp : 0;
        const ptsA = [
          new THREE.Vector3(-wk / 2, yBase - jawLen * 0.35, halfZ),
          new THREE.Vector3(-wk / 2, yBase + jawLen * 0.55, halfZ),
        ];
        const ptsB = [
          new THREE.Vector3(wk / 2, yBase - jawLen * 0.35, halfZ),
          new THREE.Vector3(wk / 2, yBase + jawLen * 0.55, halfZ),
        ];
        const ptsSpan = [
          new THREE.Vector3(-wk / 2, yBase + jawLen * 0.42, halfZ),
          new THREE.Vector3(wk / 2, yBase + jawLen * 0.42, halfZ),
        ];
        [ptsA, ptsB, ptsSpan].forEach((pts) => {
          const g = new THREE.BufferGeometry().setFromPoints(pts);
          disposables.push(g);
          group.add(new THREE.Line(g, lineMat));
        });
        disposables.push(lineMat);
      } else if (focusedFeature === 'ca') {
        addOnFlankModification('ca', accent.getHex(), specs.fineTune?.ca ?? 0);
      } else if (focusedFeature === 'profileCrown') {
        addOnFlankModification('profileCrown', 0x8b5cf6, specs.fineTune?.profileCrown ?? 0);
      } else if (focusedFeature === 'cb') {
        addOnFlankModification('cb', accent.getHex(), specs.fineTune?.cb ?? 0);
      } else if (focusedFeature === 'leadCrown') {
        addOnFlankModification('leadCrown', 0xec4899, specs.fineTune?.leadCrown ?? 0);
      }
    }
  }

  // Center the group cleanly at (0, 0, 0) around its bounding box so OrbitControls pivots right on target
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
    pitchRadius: rp,
    faceWidth,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
