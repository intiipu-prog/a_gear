import * as THREE from 'three';
import { GearDesignSpecs, GearType, HobToolSpecs } from '../types/gear';
import { calculateGearMetrics, inv } from './gearMath';
import { HobSimulationResult } from './hobSimulation';

export type Generating3DMode = 'hobbing' | 'worm' | 'shaper' | 'skiving';

export interface GeneratingMachining3DBuild {
  root: THREE.Group;
  mode: Generating3DMode;
  gearSpinGroup: THREE.Group;
  toolFeedGroup: THREE.Group;
  toolSpinGroup: THREE.Group;
  contactMarker: THREE.Mesh;
  /** Scene units: gear face width along Y */
  faceWidthScene: number;
  /** Scene units: gear pitch radius */
  pitchRadiusScene: number;
  /** Scene units: radial center distance from gear axis to tool axis */
  centerDistScene: number;
  /** Exact gear-to-tool rotation ratio (z_tool / z_gear) */
  gearToToolRatio: number;
  /** Sign for synchronized gear rotation relative to tool spin */
  syncSign: number;
  /** Helical differential twist per unit axial feed (rad / scene-unit) */
  helicalFeedCoeff: number;
  /** Tangential shift travel along tool axis (for worm grinding / hob shift) */
  shiftTravelScene: number;
  /** Radial back-off relief travel during Gear Shaper upward return stroke */
  shaperReliefScene: number;
  /** Suggested camera framing radius */
  boundingRadius: number;
  /** True when rendering an internal spline/gear workpiece (used in shaper & skiving) */
  isInternalWorkpiece: boolean;
  /** Summary specs for subtle readout */
  summary: {
    toolLabel: string;
    swivelDeg: number;
    toolTeethOrStarts: number;
    gearTeeth: number;
    helixDeg: number;
  };
  /** Adjusts tool-only opacity live (0.15 .. 1.0) without rebuilding geometry */
  setToolOpacity: (opacity: number) => void;
  dispose: () => void;
}

const DEG = Math.PI / 180;

function createBrushedSteelTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c8d1dc';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const wave = Math.sin(y * 0.45) * 6 + Math.sin(y * 1.9) * 4;
      const noise = ((y * 73) % 19) - 9;
      const v = Math.max(155, Math.min(232, Math.round(198 + wave + noise * 0.7)));
      ctx.fillStyle = `rgb(${v - 4}, ${v}, ${v + 6})`;
      ctx.fillRect(0, y, w, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createVitrifiedWormTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6da6e2';
    ctx.fillRect(0, 0, size, size);

    // Deterministic seeded grit & vitrified ceramic pore speckles
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    // Subtle circumferential dressing bands
    for (let y = 0; y < size; y += 2) {
      const band = Math.round(Math.sin(y * 0.35) * 7);
      ctx.fillStyle = `rgba(${110 + band}, ${166 + band}, ${228 + band}, 0.28)`;
      ctx.fillRect(0, y, size, 2);
    }

    // Fine white/dark abrasive alumina grains
    for (let i = 0; i < 4200; i += 1) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const r = rand();
      if (r < 0.45) {
        ctx.fillStyle = 'rgba(235, 246, 255, 0.55)';
      } else if (r < 0.8) {
        ctx.fillStyle = 'rgba(58, 108, 174, 0.45)';
      } else {
        ctx.fillStyle = 'rgba(34, 72, 128, 0.4)';
      }
      ctx.fillRect(x, y, 2, 1 + (i % 2));
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function buildExternalInvoluteTooth2D(
  centerAngle: number,
  rp: number,
  ra: number,
  rf: number,
  rb: number,
  sTooth: number,
  flankSteps: number
): Array<[number, number]> {
  const safeRp = Math.max(1e-4, rp);
  const alphaP = Math.acos(Math.min(0.9999, rb / safeRp));
  const halfToothPitch = sTooth / (2 * safeRp);
  const baseHalfAngle = halfToothPitch + inv(alphaP);
  const rStart = Math.max(rb, rf);
  const rEnd = Math.max(rStart + 0.01, ra);

  const cosA = Math.cos(centerAngle);
  const sinA = Math.sin(centerAngle);
  const rot = (x: number, y: number): [number, number] => [
    x * cosA - y * sinA,
    x * sinA + y * cosA,
  ];

  const getFlankPt = (r: number, sign: number): [number, number] => {
    const clampedR = Math.max(rb, r);
    const phi = Math.acos(Math.min(1, rb / clampedR));
    const theta = sign * (baseHalfAngle - inv(phi));
    return [r * Math.cos(theta), r * Math.sin(theta)];
  };

  const pts: Array<[number, number]> = [];
  const rootAngle = baseHalfAngle + (rf < rb ? 0.018 : 0);

  pts.push(rot(rf * Math.cos(-rootAngle), rf * Math.sin(-rootAngle)));
  if (rf < rb) {
    pts.push(rot(rb * Math.cos(-baseHalfAngle), rb * Math.sin(-baseHalfAngle)));
  }

  for (let k = 0; k <= flankSteps; k += 1) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    const p = getFlankPt(r, -1);
    pts.push(rot(p[0], p[1]));
  }

  const tipHalf = Math.max(0.002, baseHalfAngle - inv(Math.acos(Math.min(1, rb / rEnd))));
  pts.push(rot(rEnd, 0));
  pts.push(rot(rEnd * Math.cos(tipHalf), rEnd * Math.sin(tipHalf)));

  for (let k = flankSteps; k >= 0; k -= 1) {
    const r = rStart + ((rEnd - rStart) * k) / flankSteps;
    const p = getFlankPt(r, 1);
    pts.push(rot(p[0], p[1]));
  }

  if (rf < rb) {
    pts.push(rot(rb * Math.cos(baseHalfAngle), rb * Math.sin(baseHalfAngle)));
  }
  pts.push(rot(rf * Math.cos(rootAngle), rf * Math.sin(rootAngle)));

  return pts;
}

/**
 * Builds a vertical-axis (Y-up) external spur or helical gear ExtrudeGeometry.
 */
function createVerticalExternalGearGeometry(params: {
  z: number;
  rp: number;
  ra: number;
  rf: number;
  rb: number;
  sTooth: number;
  faceWidth: number;
  helixDeg: number;
  boreR: number;
  taperTopScale?: number;
  taperBottomScale?: number;
}): THREE.BufferGeometry {
  const {
    z,
    rp,
    ra,
    rf,
    rb,
    sTooth,
    faceWidth,
    helixDeg,
    boreR,
    taperTopScale = 1,
    taperBottomScale = 1,
  } = params;
  const clampedZ = Math.max(8, Math.min(96, Math.round(z)));
  const flankSteps = clampedZ > 48 ? 3 : 4;
  const shape = new THREE.Shape();

  let started = false;
  for (let i = 0; i < clampedZ; i += 1) {
    const ang = (i * 2 * Math.PI) / clampedZ;
    const pts = buildExternalInvoluteTooth2D(ang, rp, ra, rf, rb, sTooth, flankSteps);
    for (let j = 0; j < pts.length; j += 1) {
      const [x, y] = pts[j];
      if (!started) {
        shape.moveTo(x, y);
        started = true;
      } else {
        shape.lineTo(x, y);
      }
    }
  }
  shape.closePath();

  if (boreR > 0.25 && boreR < rf * 0.88) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const extrudeSteps = Math.abs(helixDeg) > 0.5 || taperTopScale !== taperBottomScale ? 12 : 2;
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: faceWidth,
    steps: extrudeSteps,
    bevelEnabled: true,
    bevelThickness: Math.min(faceWidth * 0.04, (ra - rf) * 0.08),
    bevelSize: Math.min(faceWidth * 0.03, (ra - rf) * 0.05),
    bevelSegments: 2,
    curveSegments: 8,
  });

  // Center along Z first, apply helical twist & optional conical taper, then rotate to Y-up
  geom.translate(0, 0, -faceWidth / 2);
  const pos = geom.attributes.position;
  const tanBeta = Math.tan(helixDeg * DEG);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const zCoord = pos.getZ(i);

    const t = faceWidth > 1e-5 ? (zCoord + faceWidth / 2) / faceWidth : 0.5;
    const twist = rp > 1e-5 ? (zCoord * tanBeta) / rp : 0;
    const scale = THREE.MathUtils.lerp(taperBottomScale, taperTopScale, THREE.MathUtils.clamp(t, 0, 1));
    const c = Math.cos(twist);
    const s = Math.sin(twist);

    const rx = (x * c - y * s) * scale;
    const ry = (x * s + y * c) * scale;
    // Map local (rx, ry, zCoord) -> Y-up world (rx, zCoord, -ry)
    pos.setXYZ(i, rx, zCoord, -ry);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds a vertical-axis (Y-up) internal ring spline/gear ExtrudeGeometry.
 */
function createVerticalInternalGearGeometry(params: {
  z: number;
  rp: number;
  ra: number;
  rf: number;
  rb: number;
  eSpace: number;
  outerRimR: number;
  faceWidth: number;
  helixDeg: number;
}): THREE.BufferGeometry {
  const { z, rp, ra, rf, rb, eSpace, outerRimR, faceWidth, helixDeg } = params;
  const clampedZ = Math.max(12, Math.min(96, Math.round(z)));
  const pitchStep = (2 * Math.PI) / clampedZ;
  const flankSteps = clampedZ > 48 ? 3 : 4;

  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRimR, 0, Math.PI * 2, false);

  const safeRp = Math.max(1e-4, rp);
  const alphaP = Math.acos(Math.min(0.9999, rb / safeRp));
  const halfSpacePitch = eSpace / (2 * safeRp);
  const baseAngleSpace = halfSpacePitch + inv(alphaP);
  const rInner = Math.max(rb, ra);
  const rOuter = Math.max(rInner + 0.05, rf);

  const hole = new THREE.Path();
  let firstHolePt = true;

  for (let i = 0; i < clampedZ; i += 1) {
    const centerA = i * pitchStep;
    const cosA = Math.cos(centerA);
    const sinA = Math.sin(centerA);
    const rot = (x: number, y: number): [number, number] => [
      x * cosA - y * sinA,
      x * sinA + y * cosA,
    ];

    const toothPt = (r: number, sign: number): [number, number] => {
      const clampedR = Math.max(rb, r);
      const phi = Math.acos(Math.min(1, rb / clampedR));
      const tAng = sign * (pitchStep / 2 - baseAngleSpace + inv(phi));
      return [r * Math.cos(tAng), r * Math.sin(tAng)];
    };

    const pts: Array<[number, number]> = [];
    for (let k = 0; k <= flankSteps; k += 1) {
      const r = rOuter - ((rOuter - rInner) * k) / flankSteps;
      const p = toothPt(r, -1);
      pts.push(rot(p[0], p[1]));
    }
    pts.push(rot(rInner, 0));
    for (let k = flankSteps; k >= 0; k -= 1) {
      const r = rOuter - ((rOuter - rInner) * k) / flankSteps;
      const p = toothPt(r, 1);
      pts.push(rot(p[0], p[1]));
    }

    for (let j = 0; j < pts.length; j += 1) {
      const [px, py] = pts[j];
      if (firstHolePt) {
        hole.moveTo(px, py);
        firstHolePt = false;
      } else {
        hole.lineTo(px, py);
      }
    }
  }
  hole.closePath();
  shape.holes.push(hole);

  const extrudeSteps = Math.abs(helixDeg) > 0.5 ? 10 : 2;
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: faceWidth,
    steps: extrudeSteps,
    bevelEnabled: true,
    bevelThickness: Math.min(faceWidth * 0.04, (rOuter - rInner) * 0.08),
    bevelSize: Math.min(faceWidth * 0.03, (rOuter - rInner) * 0.05),
    bevelSegments: 2,
    curveSegments: 24,
  });

  geom.translate(0, 0, -faceWidth / 2);
  const pos = geom.attributes.position;
  const tanBeta = Math.tan(helixDeg * DEG);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const zCoord = pos.getZ(i);
    const twist = rp > 1e-5 ? (zCoord * tanBeta) / rp : 0;
    const c = Math.cos(twist);
    const s = Math.sin(twist);
    const rx = x * c - y * s;
    const ry = x * s + y * c;
    pos.setXYZ(i, rx, zCoord, -ry);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds a single precision trapezoidal hob cutting tooth (relieved along circumference)
 * for high-performance InstancedMesh assembly.
 */
function createHobToothGeometry(params: {
  radialHeight: number;
  tipWidth: number;
  baseWidth: number;
  tangentialThickness: number;
}): THREE.BufferGeometry {
  const { radialHeight, tipWidth, baseWidth, tangentialThickness } = params;
  const hb = baseWidth * 0.5;
  const ht = tipWidth * 0.5;
  const shape = new THREE.Shape();
  // Local 2D: X = axial (along hob axis), Y = radial (outward from hob root)
  shape.moveTo(-hb, 0);
  shape.lineTo(-ht, radialHeight);
  shape.lineTo(ht, radialHeight);
  shape.lineTo(hb, 0);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: tangentialThickness,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: Math.min(tangentialThickness * 0.08, tipWidth * 0.1),
    bevelSize: Math.min(tipWidth * 0.07, radialHeight * 0.04),
    bevelSegments: 1,
  });

  // Center extrusion around Z = 0, add slight radial relief drop toward trailing edge (-Z)
  geom.translate(0, 0, -tangentialThickness * 0.5);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const reliefFactor = z < 0 ? 1 - 0.12 * (-z / Math.max(0.01, tangentialThickness * 0.5)) : 1;
    pos.setXYZ(i, x, y * reliefFactor, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds a true continuous 3D helical trapezoidal worm grinding wheel surface (axis along local Z).
 */
function createContinuousWormThreadGeometry(params: {
  rootR: number;
  outerR: number;
  pitchAxial: number;
  starts: number;
  handSign: number;
  wheelWidth: number;
  pressureAngleDeg: number;
  tipWidthRatio?: number;
}): THREE.BufferGeometry {
  const {
    rootR,
    outerR,
    pitchAxial,
    starts,
    handSign,
    wheelWidth,
    pressureAngleDeg,
    tipWidthRatio = 0.24,
  } = params;

  const h = Math.max(0.2, outerR - rootR);
  const tanAlpha = Math.tan(Math.max(12, Math.min(35, pressureAngleDeg)) * DEG);
  const tipW = Math.max(pitchAxial * 0.14, Math.min(pitchAxial * 0.42, pitchAxial * tipWidthRatio));
  const flankAx = Math.min((pitchAxial - tipW) * 0.45, h * tanAlpha);
  const baseW = tipW + 2 * flankAx;
  const rootLandHalf = Math.max(pitchAxial * 0.04, (pitchAxial - baseW) * 0.5);

  // One period profile in (uAxial in [0..pitchAxial], r in [rootR..outerR])
  const profileU: Array<[number, number]> = [
    [0, rootR],
    [rootLandHalf, rootR],
    [rootLandHalf + flankAx * 0.5, rootR + h * 0.5],
    [rootLandHalf + flankAx, outerR],
    [rootLandHalf + flankAx + tipW, outerR],
    [rootLandHalf + flankAx + tipW + flankAx * 0.5, rootR + h * 0.5],
    [rootLandHalf + 2 * flankAx + tipW, rootR],
    [pitchAxial, rootR],
  ];

  const lead = pitchAxial * starts;
  const numThreadsAlongWidth = Math.max(5, Math.min(18, Math.ceil(wheelWidth / pitchAxial) + 1));
  const halfW = wheelWidth * 0.5;
  const radialSegs = 64;
  const profPtsPerPitch = profileU.length - 1;
  const totalV = numThreadsAlongWidth * profPtsPerPitch + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= radialSegs; i += 1) {
    const theta = (i / radialSegs) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const axialShift = handSign * (lead * (theta / (Math.PI * 2)));

    let vIdx = 0;
    for (let t = 0; t < numThreadsAlongWidth; t += 1) {
      const limit = t === numThreadsAlongWidth - 1 ? profileU.length : profPtsPerPitch;
      for (let p = 0; p < limit; p += 1) {
        const [uLocal, rVal] = profileU[p];
        const rawZ = -halfW - pitchAxial * 0.5 + t * pitchAxial + uLocal + axialShift;
        const clampedZ = THREE.MathUtils.clamp(rawZ, -halfW, halfW);
        // Smooth chamfer taper right at the wheel side faces so threads end cleanly
        const edgeDist = halfW - Math.abs(clampedZ);
        const edgeBlend = Math.min(1, edgeDist / Math.max(0.15, pitchAxial * 0.25));
        const rFinal = rootR + (rVal - rootR) * (0.25 + 0.75 * edgeBlend);

        positions.push(rFinal * cosT, rFinal * sinT, clampedZ);
        uvs.push((i / radialSegs) * 4, vIdx / totalV);
        vIdx += 1;
      }
    }
  }

  const stride = totalV;
  for (let i = 0; i < radialSegs; i += 1) {
    for (let j = 0; j < stride - 1; j += 1) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds the complete interactive 3D Generating Machining Scene for:
 * - 'hobbing' (Multi-flute helical gear hobbing)
 * - 'worm'    (Continuous threaded vitrified worm wheel gear grinding)
 * - 'skiving' (Crossed-axis conical power skiving for external & internal gears)
 */
export function buildGeneratingMachining3DScene(
  mode: Generating3DMode,
  hobSpecs: HobToolSpecs,
  gearType: GearType,
  gearSpecs: GearDesignSpecs,
  sim: HobSimulationResult,
  maxAniso = 4
): GeneratingMachining3DBuild {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const toolMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T, isTool = false): T => {
    disposables.push(m);
    if (isTool) toolMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  // Resolve real gear metrics from linked gearSpecs
  const metrics = calculateGearMetrics(gearType, gearSpecs);
  const isInternalGear = gearType === '스플라인(IN)';
  const isInternalWorkpiece = (mode === 'skiving' || mode === 'shaper') && isInternalGear;

  const zGear = Math.max(10, Math.round(gearSpecs.teeth || 24));
  const modN = Math.max(0.4, hobSpecs.module || gearSpecs.module || 2.5);
  const alphaN = Math.max(14, Math.min(35, hobSpecs.pressureAngle || gearSpecs.pressureAngle || 20));
  const helixGearDeg = gearSpecs.helixAngle || 0;
  const handSign = hobSpecs.hand === 'LH' ? -1 : 1;

  const rpMm = Math.max(6, sim.pitchRadius || metrics.pitchDiameter * 0.5);
  const raMm = isInternalWorkpiece
    ? Math.max(4, metrics.tipDiameter * 0.5)
    : Math.max(rpMm + modN * 0.5, sim.tipRadius || metrics.tipDiameter * 0.5);
  const rfMm = isInternalWorkpiece
    ? Math.max(rpMm + modN * 0.6, metrics.rootDiameter * 0.5)
    : Math.max(2, sim.genRootRadius || metrics.rootDiameter * 0.5);
  const rbMm = Math.max(1.5, sim.baseRadius || metrics.baseDiameter * 0.5);
  const faceMm = Math.max(modN * 4, gearSpecs.faceWidth || 24);

  // Normalize gear outer scale cleanly (~14 scene units outer radius)
  const refOuterMm = isInternalWorkpiece ? rfMm * 1.24 : raMm;
  const worldScale = 14.0 / Math.max(5, refOuterMm);

  const rp = rpMm * worldScale;
  const ra = raMm * worldScale;
  const rf = rfMm * worldScale;
  const rb = rbMm * worldScale;
  const modScene = modN * worldScale;
  const faceW = THREE.MathUtils.clamp(faceMm * worldScale, 6.2, 16.5);

  const transPitch = (2 * Math.PI * rp) / zGear;
  const cosBeta = Math.max(0.5, Math.cos(helixGearDeg * DEG));
  const genToothThickTrans = sim.genToothThicknessNormal
    ? sim.genToothThicknessNormal / cosBeta
    : metrics.toothThickness;
  const sToothScene = THREE.MathUtils.clamp(
    genToothThickTrans * worldScale,
    transPitch * 0.34,
    transPitch * 0.62
  );
  const eSpaceScene = THREE.MathUtils.clamp(
    transPitch - sToothScene,
    transPitch * 0.36,
    transPitch * 0.64
  );

  // Procedural textures
  const steelTex = trackTex(createBrushedSteelTexture(maxAniso));
  const wormTex = trackTex(createVitrifiedWormTexture(maxAniso));

  // Workpiece Steel Materials (never modified by tool opacity slider)
  const gearToothMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe3ee,
      map: steelTex,
      metalness: 0.9,
      roughness: 0.2,
      clearcoat: 0.2,
      clearcoatRoughness: 0.28,
    }),
    false
  );
  const gearHubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbac5d4,
      map: steelTex,
      metalness: 0.85,
      roughness: 0.34,
    }),
    false
  );
  const gearBoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.72,
      roughness: 0.46,
    }),
    false
  );

  // =========================================================================
  // 1. COMPOSITE WORKPIECE GEAR ASSEMBLY (Vertical Y-Axis)
  // =========================================================================
  const gearSpinGroup = new THREE.Group();
  root.add(gearSpinGroup);

  if (isInternalWorkpiece) {
    const outerRimR = rf * 1.24;
    const ringGeo = trackGeo(
      createVerticalInternalGearGeometry({
        z: zGear,
        rp,
        ra,
        rf,
        rb,
        eSpace: eSpaceScene,
        outerRimR,
        faceWidth: faceW,
        helixDeg: helixGearDeg,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, gearToothMat);
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    gearSpinGroup.add(ringMesh);

    // Outer stepped flange collar & bottom mounting seat
    const flangeGeo = trackGeo(
      new THREE.CylinderGeometry(outerRimR * 1.03, outerRimR * 1.03, faceW * 0.14, 56, 1, true)
    );
    const flangeMesh = new THREE.Mesh(flangeGeo, gearHubMat);
    flangeMesh.position.y = -faceW * 0.43;
    gearSpinGroup.add(flangeMesh);

    // Bottom backing flange ring so the internal ring reads solidly
    const backRingShape = new THREE.Shape();
    backRingShape.absarc(0, 0, outerRimR * 1.02, 0, Math.PI * 2, false);
    const backHole = new THREE.Path();
    backHole.absarc(0, 0, Math.max(1.2, ra * 0.65), 0, Math.PI * 2, true);
    backRingShape.holes.push(backHole);
    const backGeo = trackGeo(
      new THREE.ExtrudeGeometry(backRingShape, {
        depth: faceW * 0.16,
        bevelEnabled: false,
        curveSegments: 40,
      })
    );
    backGeo.rotateX(-Math.PI / 2);
    backGeo.translate(0, -faceW * 0.5 - faceW * 0.16, 0);
    const backMesh = new THREE.Mesh(backGeo, gearHubMat);
    backMesh.receiveShadow = true;
    gearSpinGroup.add(backMesh);
  } else {
    const webOuterR = Math.max(2.2, rf * 0.84);
    const hubOuterR = Math.max(1.8, rf * 0.48);
    const boreR = Math.max(1.0, rf * 0.28);

    const gearGeo = trackGeo(
      createVerticalExternalGearGeometry({
        z: zGear,
        rp,
        ra,
        rf,
        rb,
        sTooth: sToothScene,
        faceWidth: faceW,
        helixDeg: helixGearDeg,
        boreR: webOuterR * 0.96,
      })
    );
    const gearMesh = new THREE.Mesh(gearGeo, gearToothMat);
    gearMesh.castShadow = true;
    gearMesh.receiveShadow = true;
    gearSpinGroup.add(gearMesh);

    // Recessed solid web disk inside rim
    const webGeo = trackGeo(
      new THREE.CylinderGeometry(webOuterR, webOuterR, faceW * 0.62, 48)
    );
    const webMesh = new THREE.Mesh(webGeo, gearHubMat);
    webMesh.castShadow = true;
    webMesh.receiveShadow = true;
    gearSpinGroup.add(webMesh);

    // Precision stepped central hub boss (protruding slightly above & below web)
    const hubProfile = [
      new THREE.Vector2(boreR, -faceW * 0.54),
      new THREE.Vector2(hubOuterR * 0.94, -faceW * 0.54),
      new THREE.Vector2(hubOuterR, -faceW * 0.48),
      new THREE.Vector2(hubOuterR, faceW * 0.48),
      new THREE.Vector2(hubOuterR * 0.94, faceW * 0.54),
      new THREE.Vector2(boreR, faceW * 0.54),
      new THREE.Vector2(boreR, -faceW * 0.54),
    ];
    const hubGeo = trackGeo(new THREE.LatheGeometry(hubProfile, 48));
    const hubMesh = new THREE.Mesh(hubGeo, gearToothMat);
    hubMesh.castShadow = true;
    hubMesh.receiveShadow = true;
    gearSpinGroup.add(hubMesh);

    // Dark machined inner bore liner
    const boreGeo = trackGeo(
      new THREE.CylinderGeometry(boreR * 0.99, boreR * 0.99, faceW * 1.09, 36, 1, true)
    );
    const boreMesh = new THREE.Mesh(boreGeo, gearBoreMat);
    boreMesh.material.side = THREE.DoubleSide;
    gearSpinGroup.add(boreMesh);

    // Subtle top/bottom machined rim rings for crisp metallic contrast
    const rimRingGeo = trackGeo(new THREE.RingGeometry(webOuterR * 0.94, rf * 0.99, 48));
    const topRim = new THREE.Mesh(rimRingGeo, gearHubMat);
    topRim.rotation.x = -Math.PI / 2;
    topRim.position.y = faceW * 0.502;
    gearSpinGroup.add(topRim);

    const botRim = new THREE.Mesh(rimRingGeo, gearHubMat);
    botRim.rotation.x = Math.PI / 2;
    botRim.position.y = -faceW * 0.502;
    gearSpinGroup.add(botRim);
  }

  // =========================================================================
  // 2. TOOL ASSEMBLY (Mode-specific: Hobbing | Worm Grinding | Power Skiving)
  // =========================================================================
  const toolFeedGroup = new THREE.Group();
  root.add(toolFeedGroup);

  const toolSpinGroup = new THREE.Group();

  let centerDistScene = 20;
  let gearToToolRatio = 1 / zGear;
  let syncSign = 1;
  let shiftTravelScene = 0;
  let shaperReliefScene = 0;
  let boundingRadius = 26;
  let swivelDeg = 0;
  let toolTeethOrStarts = Math.max(1, Math.round(hobSpecs.starts || 1));
  let toolLabel = '호브 커터';
  let contactColor = 0xe11d48;
  let contactLocalPos = new THREE.Vector3(0, 0, 0);

  const helicalFeedCoeff = rp > 1e-4 ? Math.tan(helixGearDeg * DEG) / rp : 0;

  if (mode === 'hobbing') {
    // -----------------------------------------------------------------------
    // MODE A: HELICAL MULTI-FLUTE GEAR HOBBING (Reference Photo 2: Liebherr)
    // -----------------------------------------------------------------------
    toolLabel = '호브 커터';
    contactColor = 0xe11d48;

    const starts = Math.max(1, Math.min(5, Math.round(hobSpecs.starts || 1)));
    const gashes = Math.max(8, Math.min(14, Math.round(hobSpecs.gashes || 10)));
    const leadDeg = Math.max(0.5, Math.min(18, hobSpecs.leadAngle || 3.2));
    // Swivel angle aligns hob thread with gear helix at contact plane
    swivelDeg = helixGearDeg - handSign * leadDeg;
    toolTeethOrStarts = starts;

    const hobOuterR = THREE.MathUtils.clamp((hobSpecs.outerDia || modN * 28) * 0.5 * worldScale, 5.2, 10.5);
    const hobToothH = THREE.MathUtils.clamp(
      (hobSpecs.hobAddendum + hobSpecs.hobDedendum) * worldScale,
      modScene * 1.9,
      hobOuterR * 0.42
    );
    const hobRootR = Math.max(2.2, hobOuterR - hobToothH);
    const hobPitchR = hobRootR + hobToothH * 0.52;
    const hobBoreR = THREE.MathUtils.clamp((hobSpecs.boreDia || 27) * 0.5 * worldScale, 1.3, hobRootR * 0.65);
    const hobLength = THREE.MathUtils.clamp(
      (hobSpecs.hobLength || modN * 32) * worldScale,
      Math.max(14, faceW * 1.45),
      26.0
    );

    centerDistScene = rp + hobPitchR + (hobSpecs.radialShift || 0) * worldScale;
    gearToToolRatio = starts / zGear;
    syncSign = -handSign;
    shiftTravelScene = hobLength * 0.14;
    boundingRadius = Math.max(24, centerDistScene * 0.85 + hobOuterR * 0.85);

    // Position hob on -X side (left of vertical gear, matching Reference Photo 2)
    toolFeedGroup.position.set(-centerDistScene, 0, 0);
    // Swivel around radial X-axis so hob axis (local Z) tilts cleanly to match gear helix
    const swivelGroup = new THREE.Group();
    swivelGroup.rotation.x = swivelDeg * DEG;
    toolFeedGroup.add(swivelGroup);
    swivelGroup.add(toolSpinGroup);

    // Materials (TiAlN dark coated hob cutter + bright steel end collars)
    const hobBodyMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b4454,
        metalness: 0.82,
        roughness: 0.28,
        clearcoat: 0.18,
      }),
      true
    );
    const hobToothMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x525d70,
        metalness: 0.86,
        roughness: 0.22,
        clearcoat: 0.25,
      }),
      true
    );
    const hobCollarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb0bccb,
        metalness: 0.88,
        roughness: 0.24,
      }),
      true
    );

    // Hob central cylindrical core (aligned along local Z)
    const coreGeo = trackGeo(new THREE.CylinderGeometry(hobRootR, hobRootR, hobLength, 32));
    coreGeo.rotateX(Math.PI / 2);
    const coreMesh = new THREE.Mesh(coreGeo, hobBodyMat);
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    toolSpinGroup.add(coreMesh);

    // Precision machined end collars & hub shoulders
    const collarLen = Math.max(1.4, hobLength * 0.11);
    const collarGeo = trackGeo(
      new THREE.CylinderGeometry(hobRootR * 0.88, hobRootR * 0.96, collarLen, 32)
    );
    collarGeo.rotateX(Math.PI / 2);
    const collarFront = new THREE.Mesh(collarGeo, hobCollarMat);
    collarFront.position.z = hobLength * 0.5 + collarLen * 0.5;
    collarFront.castShadow = true;
    toolSpinGroup.add(collarFront);

    const collarBack = new THREE.Mesh(collarGeo, hobCollarMat);
    collarBack.rotation.y = Math.PI;
    collarBack.position.z = -(hobLength * 0.5 + collarLen * 0.5);
    collarBack.castShadow = true;
    toolSpinGroup.add(collarBack);

    // Dark bore hole caps on both collar ends
    const boreCapGeo = trackGeo(new THREE.CylinderGeometry(hobBoreR, hobBoreR, hobLength + collarLen * 2.04, 24));
    boreCapGeo.rotateX(Math.PI / 2);
    const boreCapMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.5 }),
      true
    );
    toolSpinGroup.add(new THREE.Mesh(boreCapGeo, boreCapMat));

    // Precision Multi-Flute Helical Hob Cutting Teeth (InstancedMesh: 1 draw call!)
    const axialPitch = Math.max(1.0, (Math.PI * modScene) / Math.max(0.7, Math.cos(leadDeg * DEG)));
    const tipWidth = Math.max(axialPitch * 0.18, (hobSpecs.hobToothThickness || modN * 1.5) * worldScale * 0.42);
    const baseWidth = Math.min(axialPitch * 0.86, tipWidth + 2 * hobToothH * Math.tan(alphaN * DEG));
    const fluteCircumPitch = (2 * Math.PI * hobPitchR) / gashes;
    const toothTangentialThick = fluteCircumPitch * 0.56;

    const singleToothGeo = trackGeo(
      createHobToothGeometry({
        radialHeight: hobToothH,
        tipWidth,
        baseWidth,
        tangentialThickness: toothTangentialThick,
      })
    );

    const leadPitch = axialPitch * starts;
    const ringsCount = Math.max(5, Math.min(18, Math.floor((hobLength - axialPitch * 0.4) / axialPitch)));
    const halfSpan = ((ringsCount - 1) * axialPitch) * 0.5;

    const toothMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const rotToZ = new THREE.Quaternion();
    const localAlign = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));

    for (let g = 0; g < gashes; g += 1) {
      const phi = (g / gashes) * Math.PI * 2;
      const helixShift = handSign * leadPitch * (g / gashes);
      for (let r = 0; r < ringsCount; r += 1) {
        let zPos = -halfSpan + r * axialPitch + helixShift;
        // Wrap within hob cutting length cleanly
        while (zPos > hobLength * 0.47) zPos -= ringsCount * axialPitch;
        while (zPos < -hobLength * 0.47) zPos += ringsCount * axialPitch;
        if (Math.abs(zPos) > hobLength * 0.47) continue;

        dummy.position.set(hobRootR * Math.cos(phi), hobRootR * Math.sin(phi), zPos);
        // Orient local +Y radially outward along (cos phi, sin phi, 0) and local +X along hob +Z
        rotToZ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), phi - Math.PI / 2);
        dummy.quaternion.copy(rotToZ).multiply(localAlign);
        dummy.updateMatrix();
        toothMatrices.push(dummy.matrix.clone());
      }
    }

    const teethInst = new THREE.InstancedMesh(singleToothGeo, hobToothMat, toothMatrices.length);
    teethInst.castShadow = true;
    teethInst.receiveShadow = true;
    teethInst.frustumCulled = false;
    toothMatrices.forEach((m, idx) => teethInst.setMatrixAt(idx, m));
    teethInst.instanceMatrix.needsUpdate = true;
    teethInst.computeBoundingSphere();
    toolSpinGroup.add(teethInst);

    contactLocalPos.set(-rp, 0, 0);
  } else if (mode === 'worm') {
    // -----------------------------------------------------------------------
    // MODE B: CONTINUOUS THREADED WORM GRINDING WHEEL (Vitrified Ceramic)
    // -----------------------------------------------------------------------
    toolLabel = '연삭 웜휠';
    contactColor = 0x0284c7;

    const starts = Math.max(1, Math.min(5, Math.round(hobSpecs.starts || 2)));
    const wormOuterR = THREE.MathUtils.clamp(rp * 1.38, 12.5, 20.5);
    const wormToothH = THREE.MathUtils.clamp(
      (hobSpecs.hobAddendum + hobSpecs.hobDedendum) * worldScale,
      modScene * 1.9,
      wormOuterR * 0.24
    );
    const wormRootR = Math.max(6.0, wormOuterR - wormToothH);
    const wormPitchR = wormRootR + wormToothH * 0.5;
    const wormWidth = THREE.MathUtils.clamp(Math.max(faceW * 1.65, 16.5), 15.0, 26.0);

    const axialPitch = Math.max(1.05, Math.PI * modScene);
    const leadDeg = Math.atan((starts * axialPitch) / (2 * Math.PI * wormPitchR)) / DEG;
    swivelDeg = helixGearDeg - handSign * leadDeg;
    toolTeethOrStarts = starts;

    centerDistScene = rp + wormPitchR + (hobSpecs.radialShift || 0) * worldScale;
    gearToToolRatio = starts / zGear;
    syncSign = -handSign;
    shiftTravelScene = wormWidth * 0.18;
    boundingRadius = Math.max(28, centerDistScene * 0.72 + wormOuterR * 0.65);

    toolFeedGroup.position.set(-centerDistScene, 0, 0);
    const swivelGroup = new THREE.Group();
    swivelGroup.rotation.x = swivelDeg * DEG;
    toolFeedGroup.add(swivelGroup);
    swivelGroup.add(toolSpinGroup);

    // Porous blue vitrified ceramic abrasive material (matte high roughness for real contrast)
    const wormAbrasiveMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8bc0f4,
        map: wormTex,
        roughness: 0.78,
        metalness: 0.05,
      }),
      true
    );
    const flangeSteelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        metalness: 0.86,
        roughness: 0.26,
      }),
      true
    );
    const flangeRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.9,
        roughness: 0.2,
      }),
      true
    );

    // Continuous 3D Helical Worm Thread Geometry
    const wormThreadGeo = trackGeo(
      createContinuousWormThreadGeometry({
        rootR: wormRootR,
        outerR: wormOuterR,
        pitchAxial: axialPitch,
        starts,
        handSign,
        wheelWidth: wormWidth,
        pressureAngleDeg: alphaN,
      })
    );
    const wormMesh = new THREE.Mesh(wormThreadGeo, wormAbrasiveMat);
    wormMesh.castShadow = true;
    wormMesh.receiveShadow = true;
    toolSpinGroup.add(wormMesh);

    // Ceramic wheel side faces (annular discs closing the ends)
    const sideDiscGeo = trackGeo(new THREE.RingGeometry(wormRootR * 0.56, wormRootR * 1.005, 56));
    const sideFront = new THREE.Mesh(sideDiscGeo, wormAbrasiveMat);
    sideFront.position.z = wormWidth * 0.5;
    toolSpinGroup.add(sideFront);

    const sideBack = new THREE.Mesh(sideDiscGeo, wormAbrasiveMat);
    sideBack.rotation.y = Math.PI;
    sideBack.position.z = -wormWidth * 0.5;
    toolSpinGroup.add(sideBack);

    // Precision metallic side clamping flanges (distinct roughness contrast)
    const flangeR = wormRootR * 0.58;
    const flangeThick = Math.max(1.2, wormWidth * 0.08);
    const flangeGeo = trackGeo(new THREE.CylinderGeometry(flangeR, flangeR * 0.95, flangeThick, 40));
    flangeGeo.rotateX(Math.PI / 2);

    const flangeF = new THREE.Mesh(flangeGeo, flangeSteelMat);
    flangeF.position.z = wormWidth * 0.5 + flangeThick * 0.45;
    toolSpinGroup.add(flangeF);

    const flangeB = new THREE.Mesh(flangeGeo, flangeSteelMat);
    flangeB.rotation.y = Math.PI;
    flangeB.position.z = -(wormWidth * 0.5 + flangeThick * 0.45);
    toolSpinGroup.add(flangeB);

    // Concentric bright steel hub ring + bore
    const hubRingGeo = trackGeo(
      new THREE.CylinderGeometry(flangeR * 0.48, flangeR * 0.48, wormWidth + flangeThick * 2.1, 32)
    );
    hubRingGeo.rotateX(Math.PI / 2);
    toolSpinGroup.add(new THREE.Mesh(hubRingGeo, flangeRingMat));

    const boreGeo = trackGeo(
      new THREE.CylinderGeometry(flangeR * 0.26, flangeR * 0.26, wormWidth + flangeThick * 2.25, 24)
    );
    boreGeo.rotateX(Math.PI / 2);
    const boreMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.5 }),
      true
    );
    toolSpinGroup.add(new THREE.Mesh(boreGeo, boreMat));

    contactLocalPos.set(-rp, 0, 0);
  } else if (mode === 'shaper') {
    // -----------------------------------------------------------------------
    // MODE C: PARALLEL-AXIS RECIPROCATING GEAR SHAPER (Pinion Cutter: Disc/Bell/Shank)
    // -----------------------------------------------------------------------
    const shaperType = hobSpecs.shaperCutterType ?? (isInternalWorkpiece ? 'shank' : 'disc');
    toolLabel = shaperType === 'shank' ? '셰이퍼 (생크형)' : shaperType === 'bell' ? '셰이퍼 (벨형)' : '셰이퍼 (디스크형)';
    contactColor = 0x059669;
    swivelDeg = 0; // Parallel vertical axes (no crossed-axis tilt)

    const fallbackTeeth = isInternalWorkpiece
      ? Math.max(10, Math.min(Math.max(10, zGear - 8), Math.round(zGear * 0.54)))
      : Math.max(14, Math.min(44, Math.round(zGear * 0.9)));
    const rawTeeth = Math.round(hobSpecs.shaperTeeth ?? fallbackTeeth);
    const zCutter = isInternalWorkpiece
      ? Math.max(10, Math.min(Math.max(10, zGear - 6), rawTeeth))
      : Math.max(12, Math.min(60, rawTeeth));
    toolTeethOrStarts = zCutter;

    // Parallel-axis meshing: external requires opposite helix hand; internal matches workpiece helix
    const betaCutterDeg = isInternalWorkpiece ? helixGearDeg : -helixGearDeg;
    const rpCutter = THREE.MathUtils.clamp(
      rp * (zCutter / zGear),
      isInternalWorkpiece ? rp * 0.34 : 4.6,
      isInternalWorkpiece ? rp * 0.7 : 12.6
    );
    const haCutter = THREE.MathUtils.clamp(
      (hobSpecs.hobAddendum || modN * 1.25) * worldScale,
      modScene * 0.88,
      modScene * 1.45
    );
    const hfCutter = THREE.MathUtils.clamp(
      (hobSpecs.hobDedendum || modN * 1.1) * worldScale,
      modScene * 0.85,
      rpCutter * 0.44
    );
    const raCutter = rpCutter + haCutter;
    const rfCutter = Math.max(1.8, rpCutter - hfCutter);
    const rbCutter = rpCutter * Math.cos(alphaN * DEG);
    const cutterPitch = (2 * Math.PI * rpCutter) / zCutter;
    const sCutter = cutterPitch * 0.49;
    const cutterFaceH = THREE.MathUtils.clamp(
      (hobSpecs.hobLength || modN * 6.5) * worldScale,
      Math.max(2.6, modScene * 2.2),
      Math.max(5.8, faceW * 0.56)
    );
    const sideClearDeg = THREE.MathUtils.clamp(hobSpecs.shaperSideClearance ?? 2.0, 0.5, 6.0);
    const topTaperScale = THREE.MathUtils.clamp(
      1 - (cutterFaceH * Math.tan(sideClearDeg * DEG) * 2.1) / Math.max(2, rpCutter),
      0.86,
      0.955
    );

    centerDistScene = isInternalWorkpiece
      ? Math.max(1.5, rp - rpCutter)
      : rp + rpCutter + (hobSpecs.radialShift || 0) * worldScale;
    gearToToolRatio = zCutter / zGear;
    syncSign = isInternalWorkpiece ? 1 : -1;
    shiftTravelScene = 0;
    shaperReliefScene = THREE.MathUtils.clamp(
      (hobSpecs.shaperReliefStroke ?? 0.5) * worldScale * 2.4,
      0.42,
      1.85
    );
    boundingRadius = Math.max(
      23,
      isInternalWorkpiece ? rp * 1.85 : centerDistScene * 0.92 + raCutter * 0.72
    );

    // Parallel vertical axis at +X (strictly vertical Y-axis reciprocating stroke)
    toolFeedGroup.position.set(centerDistScene, 0, 0);
    toolFeedGroup.add(toolSpinGroup);

    // Precision coated Gear Shaper Cutter Materials (TiAlN gunmetal + ground rake face + spindle ram)
    const shaperToothMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x525c6c,
        metalness: 0.88,
        roughness: 0.2,
        clearcoat: 0.3,
        clearcoatRoughness: 0.18,
      }),
      true
    );
    const shaperRakeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.92,
        roughness: 0.16,
      }),
      true
    );
    const shaperSpindleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.82,
        roughness: 0.28,
      }),
      true
    );
    const shaperAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x059669,
        metalness: 0.5,
        roughness: 0.34,
      }),
      true
    );

    // 1) Pinion Shaper Cutter Teeth (widest at bottom cutting edge y=0, relieved upward)
    const shaperBoreR = shaperType === 'shank' ? 0 : Math.min(rfCutter * 0.42, Math.max(0.9, (hobSpecs.boreDia || 31.75) * 0.5 * worldScale));
    const shaperGeo = trackGeo(
      createVerticalExternalGearGeometry({
        z: zCutter,
        rp: rpCutter,
        ra: raCutter,
        rf: rfCutter,
        rb: rbCutter,
        sTooth: sCutter,
        faceWidth: cutterFaceH,
        helixDeg: betaCutterDeg,
        boreR: shaperBoreR,
        taperBottomScale: 1.0,
        taperTopScale: topTaperScale,
      })
    );
    shaperGeo.translate(0, cutterFaceH * 0.5, 0);
    const shaperMesh = new THREE.Mesh(shaperGeo, shaperToothMat);
    shaperMesh.castShadow = true;
    shaperMesh.receiveShadow = true;
    toolSpinGroup.add(shaperMesh);

    // 2) Bottom Rake Face Recess & Holder / Shank Assembly
    if (shaperType === 'shank') {
      // Concave bottom front cutting rake dish
      const rakeDishGeo = trackGeo(
        new THREE.CylinderGeometry(rfCutter * 0.72, rfCutter * 0.24, cutterFaceH * 0.14, 32)
      );
      const rakeDish = new THREE.Mesh(rakeDishGeo, shaperRakeMat);
      rakeDish.position.y = cutterFaceH * 0.07;
      toolSpinGroup.add(rakeDish);

      // Integral slender cylindrical tool shank stepping into collet chuck & spindle ram
      const shankR = THREE.MathUtils.clamp(
        (hobSpecs.boreDia || 16) * 0.5 * worldScale,
        rfCutter * 0.34,
        rfCutter * 0.66
      );
      const shankLen = Math.max(4.8, cutterFaceH * 1.75);
      const colletR = Math.max(shankR * 1.48, rfCutter * 0.78);
      const ramH = Math.max(6.2, faceW * 0.72);

      const shankProfile = [
        new THREE.Vector2(0.01, cutterFaceH * 0.96),
        new THREE.Vector2(rfCutter * 0.76, cutterFaceH * 0.96),
        new THREE.Vector2(shankR, cutterFaceH + cutterFaceH * 0.22),
        new THREE.Vector2(shankR, cutterFaceH + shankLen),
        new THREE.Vector2(colletR * 0.88, cutterFaceH + shankLen + 0.6),
        new THREE.Vector2(colletR, cutterFaceH + shankLen + 1.2),
        new THREE.Vector2(colletR, cutterFaceH + shankLen + 1.2 + ramH),
        new THREE.Vector2(colletR * 0.92, cutterFaceH + shankLen + 1.6 + ramH),
        new THREE.Vector2(0.01, cutterFaceH + shankLen + 1.6 + ramH),
      ];
      const shankGeo = trackGeo(new THREE.LatheGeometry(shankProfile, 36));
      const shankMesh = new THREE.Mesh(shankGeo, shaperSpindleMat);
      shankMesh.castShadow = true;
      toolSpinGroup.add(shankMesh);

      // Bright machined steel neck sleeve on integral shank
      const sleeveGeo = trackGeo(
        new THREE.CylinderGeometry(shankR * 1.03, shankR * 1.03, shankLen * 0.78, 32)
      );
      const sleeveMesh = new THREE.Mesh(sleeveGeo, shaperRakeMat);
      sleeveMesh.position.y = cutterFaceH + shankLen * 0.52;
      toolSpinGroup.add(sleeveMesh);

      // Emerald identification ring at collet nose
      const ringGeo = trackGeo(
        new THREE.CylinderGeometry(colletR * 1.03, colletR * 1.03, 0.75, 36)
      );
      const ringMesh = new THREE.Mesh(ringGeo, shaperAccentMat);
      ringMesh.position.y = cutterFaceH + shankLen + 1.7;
      toolSpinGroup.add(ringMesh);
    } else {
      // Disc or Bell Cutter & Holder (clamping nut + counterbore recess + heavy vertical spindle ram)
      const cBoreR = Math.max(shaperBoreR * 1.25, rfCutter * 0.66);
      const cBoreGeo = trackGeo(
        new THREE.CylinderGeometry(cBoreR, cBoreR * 0.78, cutterFaceH * 0.2, 36)
      );
      const cBoreMesh = new THREE.Mesh(cBoreGeo, shaperRakeMat);
      cBoreMesh.position.y = cutterFaceH * 0.1;
      toolSpinGroup.add(cBoreMesh);

      // Recessed hexagonal clamping locknut inside counterbore
      const nutGeo = trackGeo(
        new THREE.CylinderGeometry(cBoreR * 0.44, cBoreR * 0.44, cutterFaceH * 0.24, 6)
      );
      const nutMesh = new THREE.Mesh(nutGeo, shaperSpindleMat);
      nutMesh.position.y = cutterFaceH * 0.12;
      toolSpinGroup.add(nutMesh);

      const collarR = shaperType === 'bell' ? rfCutter * 0.92 : rfCutter * 0.82;
      const collarH = shaperType === 'bell' ? Math.max(2.6, cutterFaceH * 0.72) : Math.max(1.8, cutterFaceH * 0.46);
      const ramR = Math.max(collarR * 1.06, rfCutter * 0.88);
      const ramH = Math.max(7.8, faceW * 0.85);

      const holderProfile = [
        new THREE.Vector2(0.01, cutterFaceH * 0.97),
        new THREE.Vector2(collarR, cutterFaceH * 0.97),
        new THREE.Vector2(
          shaperType === 'bell' ? collarR * 0.84 : collarR,
          cutterFaceH + collarH * 0.72
        ),
        new THREE.Vector2(ramR, cutterFaceH + collarH),
        new THREE.Vector2(ramR, cutterFaceH + collarH + ramH),
        new THREE.Vector2(ramR * 0.92, cutterFaceH + collarH + ramH + 0.45),
        new THREE.Vector2(0.01, cutterFaceH + collarH + ramH + 0.45),
      ];
      const holderGeo = trackGeo(new THREE.LatheGeometry(holderProfile, 40));
      const holderMesh = new THREE.Mesh(holderGeo, shaperSpindleMat);
      holderMesh.castShadow = true;
      toolSpinGroup.add(holderMesh);

      // Precision ground clamping flange above cutter
      const flangeGeo = trackGeo(
        new THREE.CylinderGeometry(collarR * 1.03, collarR * 1.03, collarH * 0.36, 36)
      );
      const flangeMesh = new THREE.Mesh(flangeGeo, shaperRakeMat);
      flangeMesh.position.y = cutterFaceH + collarH * 0.24;
      toolSpinGroup.add(flangeMesh);

      // Emerald collar band on reciprocating spindle ram
      const bandGeo = trackGeo(
        new THREE.CylinderGeometry(ramR * 1.025, ramR * 1.025, 0.85, 40)
      );
      const bandMesh = new THREE.Mesh(bandGeo, shaperAccentMat);
      bandMesh.position.y = cutterFaceH + collarH + ramH * 0.16;
      toolSpinGroup.add(bandMesh);
    }

    contactLocalPos.set(rp, 0, 0);
  } else {
    // -----------------------------------------------------------------------
    // MODE D: CROSSED-AXIS POWER SKIVING (Reference Photo 1)
    // -----------------------------------------------------------------------
    toolLabel = '스카이빙 커터';
    contactColor = 0x6366f1;

    // Crossed-axis shaft angle Sigma (typically 18..22 deg)
    const sigmaDeg = isInternalWorkpiece ? 18 : 20;
    swivelDeg = sigmaDeg;

    // Skiving cutter tooth count & geometry
    const zCutter = isInternalWorkpiece
      ? Math.max(10, Math.min(24, Math.round(zGear * 0.52)))
      : Math.max(14, Math.min(30, Math.round(zGear * 0.68)));
    toolTeethOrStarts = zCutter;

    // Cutter helix angle satisfies Sigma = beta_gear + beta_cutter
    const betaCutterDeg = sigmaDeg - helixGearDeg;
    const cosBetaRatio =
      Math.max(0.6, Math.cos(helixGearDeg * DEG)) / Math.max(0.6, Math.cos(betaCutterDeg * DEG));
    const rpCutter = THREE.MathUtils.clamp(
      rp * (zCutter / zGear) * cosBetaRatio,
      isInternalWorkpiece ? rp * 0.36 : 5.2,
      isInternalWorkpiece ? rp * 0.66 : 11.2
    );
    const haCutter = modScene * 1.12;
    const hfCutter = modScene * 1.05;
    const raCutter = rpCutter + haCutter;
    const rfCutter = Math.max(1.8, rpCutter - hfCutter);
    const rbCutter = rpCutter * Math.cos(alphaN * DEG);
    const cutterPitch = (2 * Math.PI * rpCutter) / zCutter;
    const sCutter = cutterPitch * 0.48;
    const cutterFaceH = THREE.MathUtils.clamp(modScene * 3.4, 3.2, 6.2);

    centerDistScene = isInternalWorkpiece
      ? Math.max(1.5, rp - rpCutter)
      : rp + rpCutter + (hobSpecs.radialShift || 0) * worldScale;
    gearToToolRatio = zCutter / zGear;
    // External meshing rotates opposite; internal meshing rotates in same direction
    syncSign = isInternalWorkpiece ? 1 : -1;
    shiftTravelScene = 0;
    boundingRadius = Math.max(23, isInternalWorkpiece ? rp * 1.85 : centerDistScene * 0.92 + raCutter * 0.7);

    // Position skiving cutter at +X (right/upper-right of gear, mirroring Reference Photo 1!)
    toolFeedGroup.position.set(centerDistScene, 0, 0);

    // Tilt cutter axis in the tangent plane (Y-Z plane) by crossed-axis angle Sigma
    // so the conical cutting teeth face cleanly toward the viewer while aligning with gear helix.
    const crossedAxisGroup = new THREE.Group();
    crossedAxisGroup.rotation.x = -sigmaDeg * DEG;
    toolFeedGroup.add(crossedAxisGroup);
    crossedAxisGroup.add(toolSpinGroup);

    // Coated Carbide Skiving Cutter Materials (dark TiSiN / anthracite + bright tool shank)
    const skivingCutterMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x4b5563,
        metalness: 0.86,
        roughness: 0.22,
        clearcoat: 0.28,
        clearcoatRoughness: 0.2,
      }),
      true
    );
    const skivingRakeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.9,
        roughness: 0.18,
      }),
      true
    );
    const skivingShankMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.78,
        roughness: 0.34,
      }),
      true
    );

    // Conical Helical Skiving Cutter Head (widest at bottom cutting face, tapered relief upward!)
    const cutterGeo = trackGeo(
      createVerticalExternalGearGeometry({
        z: zCutter,
        rp: rpCutter,
        ra: raCutter,
        rf: rfCutter,
        rb: rbCutter,
        sTooth: sCutter,
        faceWidth: cutterFaceH,
        helixDeg: betaCutterDeg,
        boreR: rfCutter * 0.28,
        taperBottomScale: 1.0,
        taperTopScale: 0.89, // Authentic conical clearance relief angle toward shank
      })
    );
    // Align bottom cutting edge face at y = 0 inside toolSpinGroup so contact sits right at the cutting edge
    cutterGeo.translate(0, cutterFaceH * 0.5, 0);
    const cutterMesh = new THREE.Mesh(cutterGeo, skivingCutterMat);
    cutterMesh.castShadow = true;
    cutterMesh.receiveShadow = true;
    toolSpinGroup.add(cutterMesh);

    // Stepped conical front rake face recess & clamping bolt head on bottom cutting face
    const frontDishGeo = trackGeo(
      new THREE.CylinderGeometry(rfCutter * 0.78, rfCutter * 0.42, cutterFaceH * 0.16, 36)
    );
    const frontDish = new THREE.Mesh(frontDishGeo, skivingRakeMat);
    frontDish.position.y = cutterFaceH * 0.08;
    toolSpinGroup.add(frontDish);

    // Compact stepped cylindrical tool arbor shank extending upward (matching Photo 1 silhouette)
    const neckR = rfCutter * 0.72;
    const neckH = Math.max(2.0, cutterFaceH * 0.55);
    const shankR = rfCutter * 0.84;
    const shankH = Math.max(5.5, cutterFaceH * 1.85);

    const arborProfile = [
      new THREE.Vector2(0.01, cutterFaceH * 0.98),
      new THREE.Vector2(neckR, cutterFaceH * 0.98),
      new THREE.Vector2(neckR, cutterFaceH + neckH * 0.65),
      new THREE.Vector2(shankR, cutterFaceH + neckH),
      new THREE.Vector2(shankR, cutterFaceH + neckH + shankH),
      new THREE.Vector2(shankR * 0.9, cutterFaceH + neckH + shankH + 0.45),
      new THREE.Vector2(0.01, cutterFaceH + neckH + shankH + 0.45),
    ];
    const arborGeo = trackGeo(new THREE.LatheGeometry(arborProfile, 40));
    const arborMesh = new THREE.Mesh(arborGeo, skivingShankMat);
    arborMesh.castShadow = true;
    toolSpinGroup.add(arborMesh);

    // Bright machined steel gauge collar ring between cutter and dark arbor shank
    const gaugeRingGeo = trackGeo(
      new THREE.CylinderGeometry(neckR * 1.05, neckR * 1.05, neckH * 0.34, 36)
    );
    const gaugeRing = new THREE.Mesh(gaugeRingGeo, skivingRakeMat);
    gaugeRing.position.y = cutterFaceH + neckH * 0.3;
    toolSpinGroup.add(gaugeRing);

    contactLocalPos.set(rp, 0, 0);
  }

  // =========================================================================
  // 3. SUBTLE CONTACT ZONE HIGHLIGHT INDICATOR (tracks toolFeedY)
  // =========================================================================
  const contactGeo = trackGeo(new THREE.TorusGeometry(Math.max(1.1, modScene * 1.15), 0.16, 12, 28));
  const contactMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: contactColor,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
    false
  );
  const contactMarker = new THREE.Mesh(contactGeo, contactMat);
  contactMarker.position.copy(contactLocalPos);
  contactMarker.rotation.y = Math.PI / 2;
  root.add(contactMarker);

  // Live tool transparency controller (dedicated tool-only materials)
  const setToolOpacity = (rawOpacity: number) => {
    const opacity = THREE.MathUtils.clamp(rawOpacity, 0.15, 1);
    const isTransparent = opacity < 0.995;
    for (const mat of toolMaterials) {
      mat.transparent = isTransparent;
      mat.opacity = opacity;
      mat.depthWrite = !isTransparent;
      mat.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    mode,
    gearSpinGroup,
    toolFeedGroup,
    toolSpinGroup,
    contactMarker,
    faceWidthScene: faceW,
    pitchRadiusScene: rp,
    centerDistScene,
    gearToToolRatio,
    syncSign,
    helicalFeedCoeff,
    shiftTravelScene,
    shaperReliefScene,
    boundingRadius,
    isInternalWorkpiece,
    summary: {
      toolLabel,
      swivelDeg,
      toolTeethOrStarts,
      gearTeeth: zGear,
      helixDeg: helixGearDeg,
    },
    setToolOpacity,
    dispose,
  };
}
