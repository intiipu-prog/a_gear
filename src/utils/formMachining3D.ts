import * as THREE from 'three';
import { FormProcessKind, FormToolSpecs, GearDesignSpecs, GearType } from '../types/gear';
import { calculateGearMetrics, inv } from './gearMath';
import { FormSimulationResult } from './formBevelSimulation';

export interface FormMachining3DBuild {
  root: THREE.Group;
  processKind: FormProcessKind;
  gearGroup: THREE.Group;
  toolFeedGroup: THREE.Group;
  toolSpinGroup: THREE.Group;
  contactMarker: THREE.Mesh;
  /** Scene units: gear face width along X */
  faceWidthScene: number;
  /** Scene units: gear tip radius */
  tipRadiusScene: number;
  /** Scene units: gear root radius */
  rootRadiusScene: number;
  /** Scene units: whole cutting depth */
  wholeDepthScene: number;
  /** Scene units: cutter outer radius */
  cutterRadiusScene: number;
  /** Scene units: radial Z coordinate of cutter center at 0 depth (touching blank OD) */
  baseArborZ: number;
  /** Scene units: axial X start & end positions of cutter center */
  axialStartX: number;
  axialEndX: number;
  /** Cumulative pass depths converted to scene units (equal-area schedule) */
  passDepthsScene: number[];
  /** Suggested camera framing radius */
  boundingRadius: number;
  isInternalWorkpiece: boolean;
  setToolOpacity: (opacity: number) => void;
  dispose: () => void;
}

const DEG = Math.PI / 180;

function createBrushedSteelTexture(maxAniso: number, tint: 'cool' | 'warm' | 'dark' = 'cool'): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base =
      tint === 'dark' ? [96, 108, 124] : tint === 'warm' ? [208, 200, 184] : [196, 206, 218];
    ctx.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const wave = Math.sin(y * 0.48) * 7 + Math.sin(y * 2.1) * 4;
      const noise = ((y * 79) % 17) - 8;
      const delta = Math.round(wave + noise * 0.7);
      const r = Math.max(40, Math.min(242, base[0] + delta));
      const g = Math.max(44, Math.min(245, base[1] + delta));
      const b = Math.max(50, Math.min(250, base[2] + delta + (tint === 'cool' ? 4 : 0)));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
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

function createVitrifiedGrindTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6da4de';
    ctx.fillRect(0, 0, size, size);
    let seed = 4201;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let y = 0; y < size; y += 2) {
      const band = Math.round(Math.sin(y * 0.4) * 7);
      ctx.fillStyle = `rgba(${108 + band}, ${164 + band}, ${222 + band}, 0.3)`;
      ctx.fillRect(0, y, size, 2);
    }
    for (let i = 0; i < 3800; i += 1) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const r = rand();
      ctx.fillStyle =
        r < 0.45
          ? 'rgba(235, 246, 255, 0.55)'
          : r < 0.8
          ? 'rgba(54, 102, 166, 0.42)'
          : 'rgba(30, 64, 118, 0.38)';
      ctx.fillRect(x, y, 2, 1 + (i % 2));
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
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
  const rootAngle = baseHalfAngle + (rf < rb ? 0.016 : 0);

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
 * Builds a complete external gear/spline ExtrudeGeometry aligned along local Z,
 * with a tooth SPACE centered strictly at angle = PI (local -X, which maps to world +Z after rotateY(+PI/2)).
 */
function buildExternalGearGeometry(
  zTeeth: number,
  rp: number,
  ra: number,
  rf: number,
  rb: number,
  sTooth: number,
  faceWidth: number,
  boreR: number
): THREE.ExtrudeGeometry {
  const pitchAngle = (2 * Math.PI) / zTeeth;
  const flankSteps = zTeeth > 45 ? 4 : 6;
  const shape = new THREE.Shape();
  let started = false;

  // Offset by +0.5 * pitchAngle from PI so angle = PI is exact tooth-space center (-> world +Z!)
  for (let i = 0; i < zTeeth; i += 1) {
    const toothCenter = Math.PI + (i + 0.5) * pitchAngle;
    const pts = buildExternalInvoluteTooth2D(toothCenter, rp, ra, rf, rb, sTooth, flankSteps);
    for (let j = 0; j < pts.length; j += 1) {
      const [px, py] = pts[j];
      if (!started) {
        shape.moveTo(px, py);
        started = true;
      } else {
        shape.lineTo(px, py);
      }
    }
  }
  shape.closePath();

  if (boreR > 0.3 && boreR < rf * 0.85) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const bevelSize = Math.min(faceWidth * 0.035, Math.max(0.06, (ra - rf) * 0.09));
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.4, faceWidth - bevelSize * 2),
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.85,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -(faceWidth - bevelSize * 2) / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a cutaway internal spline ring (230° arc) so internal teeth & FORM cutter contact remain clearly visible.
 */
function buildInternalSplineCutawayGeometry(
  zTeeth: number,
  rp: number,
  rMinor: number,
  rMajor: number,
  rOuter: number,
  faceWidth: number
): THREE.ExtrudeGeometry {
  const pitchAngle = (2 * Math.PI) / zTeeth;
  const shape = new THREE.Shape();
  // Keep bottom/back 240° of ring; open front-top sector for clear visibility while keeping active tooth space at angle=PI
  const startAng = -Math.PI * 0.25;
  const endAng = Math.PI * 1.32;
  const outerSegs = 48;

  for (let i = 0; i <= outerSegs; i += 1) {
    const a = startAng + ((endAng - startAng) * i) / outerSegs;
    const x = rOuter * Math.cos(a);
    const y = rOuter * Math.sin(a);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  // Trace inner teeth backward from endAng to startAng
  const innerSamples = Math.max(60, zTeeth * 6);
  for (let i = innerSamples; i >= 0; i -= 1) {
    const a = startAng + ((endAng - startAng) * i) / innerSamples;
    const phase = ((((a - Math.PI) / pitchAngle) % 1) + 1) % 1; // 0 = tooth space center at angle=PI
    const distFromSpace = Math.min(phase, 1 - phase); // 0 at space center, 0.5 at tooth center
    let r = rMinor;
    if (distFromSpace < 0.19) {
      r = rMajor;
    } else if (distFromSpace < 0.31) {
      const t = (distFromSpace - 0.19) / 0.12;
      r = rMajor + (rMinor - rMajor) * t;
    } else {
      r = rMinor;
    }
    shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  shape.closePath();

  const bevelSize = Math.min(faceWidth * 0.03, Math.max(0.05, (rMajor - rMinor) * 0.08));
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.4, faceWidth - bevelSize * 2),
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.75,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geom.translate(0, 0, -(faceWidth - bevelSize * 2) / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the vertical-spindle ER collet chuck + stepped arbor + horizontal multi-flute FORM disc cutter
 * matching real-world FORM gear milling setup (vertical arbor descending over shaft, horizontal profiled disc cutter).
 */
function buildFormMillingCutterAssembly(
  cutterR: number,
  cutterThickness: number,
  tipWidth: number,
  wholeDepth: number,
  flutes: number,
  arborR: number,
  materials: {
    colletNutMat: THREE.MeshPhysicalMaterial;
    colletInnerMat: THREE.MeshStandardMaterial;
    arborSteelMat: THREE.MeshPhysicalMaterial;
    cutterBodyMat: THREE.MeshPhysicalMaterial;
    cutterToothMat: THREE.MeshPhysicalMaterial;
    boltMat: THREE.MeshStandardMaterial;
  },
  geometriesToDispose: THREE.BufferGeometry[]
): {
  spindleHolderGroup: THREE.Group;
  cutterSpinGroup: THREE.Group;
} {
  const spindleHolderGroup = new THREE.Group();
  const cutterSpinGroup = new THREE.Group();

  const arborLen = Math.max(cutterR * 1.45, 11.5);
  const colletNutR = Math.max(arborR * 2.15, cutterR * 0.88);
  const colletNutH = Math.max(arborLen * 0.78, 8.2);
  const discHalfT = cutterThickness / 2;

  // 1) Precision Stepped Vertical Arbor / Shank (blue-tinted ground tool steel)
  const shankGeo = new THREE.CylinderGeometry(arborR * 0.96, arborR, arborLen, 36);
  geometriesToDispose.push(shankGeo);
  const shankMesh = new THREE.Mesh(shankGeo, materials.arborSteelMat);
  shankMesh.position.y = discHalfT + arborLen / 2;
  shankMesh.castShadow = true;
  shankMesh.receiveShadow = true;
  cutterSpinGroup.add(shankMesh);

  // Subtle step shoulder ring midway along the arbor (matches real collet-held arbor detail)
  const stepRingGeo = new THREE.CylinderGeometry(arborR * 1.04, arborR * 1.04, arborLen * 0.42, 36);
  geometriesToDispose.push(stepRingGeo);
  const stepRing = new THREE.Mesh(stepRingGeo, materials.arborSteelMat);
  stepRing.position.y = discHalfT + arborLen * 0.34;
  stepRing.castShadow = true;
  cutterSpinGroup.add(stepRing);

  // Tapered bottom transition collar meeting disc cutter hub
  const neckGeo = new THREE.CylinderGeometry(arborR * 1.08, arborR * 1.24, Math.max(0.8, discHalfT * 0.9), 36);
  geometriesToDispose.push(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, materials.arborSteelMat);
  neckMesh.position.y = discHalfT + Math.max(0.4, discHalfT * 0.45);
  cutterSpinGroup.add(neckMesh);

  // 2) ER Collet Clamping Nut + Slotted Collet Nose (mounted above arbor)
  const colletBaseY = discHalfT + arborLen * 0.82;
  const nutProfile = [
    new THREE.Vector2(arborR * 1.48, 0),
    new THREE.Vector2(colletNutR * 0.92, 0),
    new THREE.Vector2(colletNutR, colletNutH * 0.12),
    new THREE.Vector2(colletNutR, colletNutH * 0.88),
    new THREE.Vector2(colletNutR * 0.9, colletNutH),
    new THREE.Vector2(colletNutR * 0.72, colletNutH),
    new THREE.Vector2(colletNutR * 0.72, colletNutH * 1.28),
    new THREE.Vector2(0.01, colletNutH * 1.28),
  ];
  const nutGeo = new THREE.LatheGeometry(nutProfile, 48);
  geometriesToDispose.push(nutGeo);
  const nutMesh = new THREE.Mesh(nutGeo, materials.colletNutMat);
  nutMesh.position.y = colletBaseY;
  nutMesh.castShadow = true;
  nutMesh.receiveShadow = true;
  spindleHolderGroup.add(nutMesh);

  // 6 Machined Wrench Flutes around ER Collet Nut exterior
  const notchCount = 6;
  const notchGeo = new THREE.BoxGeometry(colletNutR * 0.24, colletNutH * 0.56, colletNutR * 0.28);
  geometriesToDispose.push(notchGeo);
  for (let i = 0; i < notchCount; i += 1) {
    const a = (i / notchCount) * Math.PI * 2;
    const notch = new THREE.Mesh(notchGeo, materials.colletInnerMat);
    notch.position.set(
      Math.cos(a) * colletNutR * 0.93,
      colletBaseY + colletNutH * 0.52,
      Math.sin(a) * colletNutR * 0.93
    );
    notch.rotation.y = -a;
    spindleHolderGroup.add(notch);
  }

  // Dark Hardened Slotted ER Collet Face Ring recessed inside nut bottom
  const colletRingGeo = new THREE.CylinderGeometry(arborR * 1.46, arborR * 1.42, 0.9, 32);
  geometriesToDispose.push(colletRingGeo);
  const colletRing = new THREE.Mesh(colletRingGeo, materials.colletInnerMat);
  colletRing.position.y = colletBaseY + 0.35;
  spindleHolderGroup.add(colletRing);

  // 3) Multi-Flute Profiled FORM Disc Milling Cutter (central hub + individual involute-profiled radial cutting teeth)
  const innerHubR = Math.max(arborR * 1.25, cutterR - wholeDepth * 1.15);
  const hubGeo = new THREE.CylinderGeometry(innerHubR, innerHubR, cutterThickness * 0.94, 40);
  geometriesToDispose.push(hubGeo);
  const hubMesh = new THREE.Mesh(hubGeo, materials.cutterBodyMat);
  hubMesh.castShadow = true;
  hubMesh.receiveShadow = true;
  cutterSpinGroup.add(hubMesh);

  // Countersunk Retaining Washer & Torx Clamping Screw on bottom face of disc cutter (signature detail)
  const washerR = Math.min(innerHubR * 0.64, Math.max(arborR * 0.85, 2.2));
  const washerGeo = new THREE.CylinderGeometry(washerR, washerR * 0.96, 0.42, 32);
  geometriesToDispose.push(washerGeo);
  const washerMesh = new THREE.Mesh(washerGeo, materials.colletNutMat);
  washerMesh.position.y = -discHalfT + 0.1;
  cutterSpinGroup.add(washerMesh);

  const boltSocketGeo = new THREE.CylinderGeometry(washerR * 0.44, washerR * 0.44, 0.48, 6);
  geometriesToDispose.push(boltSocketGeo);
  const boltSocket = new THREE.Mesh(boltSocketGeo, materials.boltMat);
  boltSocket.position.y = -discHalfT + 0.04;
  cutterSpinGroup.add(boltSocket);

  // Build individual involute-profiled radial cutting teeth around disc circumference
  // Each tooth's radial cross-section in (r, y) tapers from full cutterThickness at innerHubR -> tipWidth at cutterR!
  const toothCount = Math.max(6, Math.min(18, Math.round(flutes || 10)));
  const toothRadialLen = Math.max(0.8, cutterR - innerHubR * 0.92);
  const toothHalfBaseY = Math.max(tipWidth * 0.6, cutterThickness * 0.5);
  const toothHalfTipY = Math.max(0.16, Math.min(toothHalfBaseY * 0.82, tipWidth * 0.5));
  const toothArcThickness = Math.max(
    0.55,
    ((2 * Math.PI * innerHubR) / toothCount) * 0.36
  );

  // Create one profiled tooth shape in XY (X = radial distance from innerHubR to cutterR, Y = axial +/- flank profile)
  const toothShape = new THREE.Shape();
  const r0 = innerHubR * 0.92;
  const rMid = r0 + toothRadialLen * 0.52;
  const rOut = cutterR;
  const midY = toothHalfTipY + (toothHalfBaseY - toothHalfTipY) * 0.58;

  toothShape.moveTo(r0, -toothHalfBaseY);
  toothShape.quadraticCurveTo(rMid, -midY, rOut - toothRadialLen * 0.08, -toothHalfTipY);
  toothShape.quadraticCurveTo(rOut, -toothHalfTipY * 0.65, rOut, 0);
  toothShape.quadraticCurveTo(rOut, toothHalfTipY * 0.65, rOut - toothRadialLen * 0.08, toothHalfTipY);
  toothShape.quadraticCurveTo(rMid, midY, r0, toothHalfBaseY);
  toothShape.closePath();

  const toothGeo = new THREE.ExtrudeGeometry(toothShape, {
    depth: toothArcThickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.14, toothArcThickness * 0.16),
    bevelSize: Math.min(0.1, toothHalfTipY * 0.18),
    bevelSegments: 2,
    curveSegments: 10,
  });
  toothGeo.translate(0, 0, -toothArcThickness / 2);
  toothGeo.computeVertexNormals();
  geometriesToDispose.push(toothGeo);

  for (let i = 0; i < toothCount; i += 1) {
    const angle = (i / toothCount) * Math.PI * 2;
    const toothMesh = new THREE.Mesh(toothGeo, materials.cutterToothMat);
    // Slight positive radial rake tilt for authentic carbide cutter appearance
    toothMesh.rotation.y = angle;
    toothMesh.castShadow = true;
    toothMesh.receiveShadow = true;
    cutterSpinGroup.add(toothMesh);
  }

  return { spindleHolderGroup, cutterSpinGroup };
}

/**
 * Builds a profiled vitrified/CBN FORM grinding wheel mounted on horizontal-style flange arbor.
 */
function buildFormGrindingWheelAssembly(
  cutterR: number,
  cutterThickness: number,
  tipWidth: number,
  wholeDepth: number,
  arborR: number,
  materials: {
    wheelMat: THREE.MeshStandardMaterial;
    flangeMat: THREE.MeshPhysicalMaterial;
    arborSteelMat: THREE.MeshPhysicalMaterial;
  },
  geometriesToDispose: THREE.BufferGeometry[]
): {
  spindleHolderGroup: THREE.Group;
  cutterSpinGroup: THREE.Group;
} {
  const spindleHolderGroup = new THREE.Group();
  const cutterSpinGroup = new THREE.Group();

  const halfBase = cutterThickness * 0.5;
  const halfTip = Math.max(0.18, Math.min(halfBase * 0.8, tipWidth * 0.5));
  const profStartR = Math.max(arborR * 1.45, cutterR - wholeDepth * 1.05);

  // Profiled wheel LatheGeometry around Y axis
  const lathePts: THREE.Vector2[] = [
    new THREE.Vector2(arborR * 1.1, -halfBase),
    new THREE.Vector2(profStartR, -halfBase),
    new THREE.Vector2(profStartR + (cutterR - profStartR) * 0.52, -(halfTip + (halfBase - halfTip) * 0.56)),
    new THREE.Vector2(cutterR - wholeDepth * 0.08, -halfTip),
    new THREE.Vector2(cutterR, -halfTip * 0.45),
    new THREE.Vector2(cutterR, halfTip * 0.45),
    new THREE.Vector2(cutterR - wholeDepth * 0.08, halfTip),
    new THREE.Vector2(profStartR + (cutterR - profStartR) * 0.52, halfTip + (halfBase - halfTip) * 0.56),
    new THREE.Vector2(profStartR, halfBase),
    new THREE.Vector2(arborR * 1.1, halfBase),
  ];
  const wheelGeo = new THREE.LatheGeometry(lathePts, 64);
  wheelGeo.computeVertexNormals();
  geometriesToDispose.push(wheelGeo);
  const wheelMesh = new THREE.Mesh(wheelGeo, materials.wheelMat);
  wheelMesh.castShadow = true;
  wheelMesh.receiveShadow = true;
  cutterSpinGroup.add(wheelMesh);

  // Steel clamping flanges + vertical spindle arbor
  const flangeR = Math.max(arborR * 1.6, profStartR * 0.68);
  const flangeGeo = new THREE.CylinderGeometry(flangeR, flangeR, cutterThickness * 1.28, 36);
  geometriesToDispose.push(flangeGeo);
  const flange = new THREE.Mesh(flangeGeo, materials.flangeMat);
  cutterSpinGroup.add(flange);

  const arborLen = Math.max(cutterR * 1.3, 12);
  const arborGeo = new THREE.CylinderGeometry(arborR, arborR * 1.05, arborLen, 32);
  geometriesToDispose.push(arborGeo);
  const arbor = new THREE.Mesh(arborGeo, materials.arborSteelMat);
  arbor.position.y = cutterThickness * 0.6 + arborLen / 2;
  cutterSpinGroup.add(arbor);

  return { spindleHolderGroup, cutterSpinGroup };
}

/**
 * Builds a stepped multi-tooth linear FORM broach bar aligned along X axis.
 */
function buildFormBroachAssembly(
  faceWidth: number,
  cutterThickness: number,
  tipWidth: number,
  wholeDepth: number,
  materials: {
    arborSteelMat: THREE.MeshPhysicalMaterial;
    cutterToothMat: THREE.MeshPhysicalMaterial;
  },
  geometriesToDispose: THREE.BufferGeometry[]
): {
  spindleHolderGroup: THREE.Group;
  cutterSpinGroup: THREE.Group;
} {
  const spindleHolderGroup = new THREE.Group();
  const cutterSpinGroup = new THREE.Group();

  const barLen = Math.max(faceWidth * 2.2, 26);
  const barH = Math.max(cutterThickness * 0.92, 1.4);
  const barDepth = Math.max(wholeDepth * 1.2, 2.2);

  // Main broach spine bar along X, positioned in +Z behind teeth
  const spineGeo = new THREE.BoxGeometry(barLen, barH, barDepth);
  geometriesToDispose.push(spineGeo);
  const spine = new THREE.Mesh(spineGeo, materials.arborSteelMat);
  spine.position.set(0, 0, barDepth * 0.5 + wholeDepth * 0.25);
  spine.castShadow = true;
  cutterSpinGroup.add(spine);

  // Progressive stepped cutting teeth along X protruding toward -Z into the tooth space
  const toothCount = 12;
  const toothPitch = (barLen * 0.78) / toothCount;
  for (let i = 0; i < toothCount; i += 1) {
    const riseFrac = 0.35 + 0.65 * (i / Math.max(1, toothCount - 1));
    const tDepth = Math.max(0.35, wholeDepth * riseFrac);
    const tWidth = Math.max(0.25, tipWidth + (cutterThickness - tipWidth) * (1 - riseFrac * 0.45));
    const toothGeo = new THREE.BoxGeometry(toothPitch * 0.52, tWidth, tDepth);
    geometriesToDispose.push(toothGeo);
    const tooth = new THREE.Mesh(toothGeo, materials.cutterToothMat);
    tooth.position.set(-barLen * 0.38 + i * toothPitch, 0, barDepth * 0.05 + (wholeDepth - tDepth) * 0.5);
    tooth.castShadow = true;
    cutterSpinGroup.add(tooth);
  }

  return { spindleHolderGroup, cutterSpinGroup };
}

export function buildFormMachining3DScene(
  formSpecs: FormToolSpecs,
  gearType: GearType,
  gearSpecs: GearDesignSpecs,
  sim: FormSimulationResult,
  maxAniso: number
): FormMachining3DBuild {
  const root = new THREE.Group();
  const gearGroup = new THREE.Group();
  const toolFeedGroup = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];
  const toolMaterials: THREE.Material[] = [];

  const isInternal = gearType === '스플라인(IN)';
  const m = Math.max(0.15, Number(gearSpecs.module) || Number(formSpecs.module) || 1.5);
  const z = Math.max(6, Math.round(Number(gearSpecs.teeth) || 24));
  const betaDeg = Number(gearSpecs.helixAngle) || 0;
  const cosBeta = Math.max(0.35, Math.cos(Math.abs(betaDeg) * DEG));
  const metrics = calculateGearMetrics(gearType, gearSpecs);

  const rpMm = Math.max(4, sim.pitchRadius || metrics.pitchDiameter / 2);
  const rTipMm = Math.max(2, sim.tipRadius || metrics.tipDiameter / 2);
  const rRootMm = Math.max(1.5, sim.genRootRadius || metrics.rootDiameter / 2);
  const rbMm = Math.max(1, sim.baseRadius || metrics.baseDiameter / 2);
  const faceWidthMm = Math.max(6, sim.faceWidth || Number(gearSpecs.faceWidth) || 20);
  const wholeDepthMm = Math.max(0.3, sim.genWholeDepth || Math.abs(rTipMm - rRootMm));

  // Normalize gear pitch radius to ~12 scene units for balanced studio framing
  const scale = 12 / Math.max(8, rpMm);
  const rpS = rpMm * scale;
  const rTipS = rTipMm * scale;
  const rRootS = rRootMm * scale;
  const rbS = rbMm * scale;
  const faceWidthS = THREE.MathUtils.clamp(faceWidthMm * scale, 6.5, 22);
  const wholeDepthS = Math.max(0.55, wholeDepthMm * scale);
  const sToothS = Math.max(0.35, (sim.genToothThicknessNormal / cosBeta) * scale);

  // Cutter dimensions scaled aesthetically yet faithfully relative to the gear
  const rawCutterRS = Math.max(12, (formSpecs.cutterOuterDia || m * 36) / 2) * scale;
  const cutterRS = THREE.MathUtils.clamp(rawCutterRS, rpS * 0.46, rpS * 0.88);
  const arborRS = THREE.MathUtils.clamp(
    ((formSpecs.boreDia || 22) / 2) * scale * 0.55,
    cutterRS * 0.24,
    cutterRS * 0.44
  );
  const cutterThicknessS = THREE.MathUtils.clamp(
    Math.max(sim.genSpaceWidthNormal * 1.12, (formSpecs.cutterWidth || m * 2.2) * 0.55) * scale,
    wholeDepthS * 0.72,
    Math.max(wholeDepthS * 1.55, 2.8)
  );
  const tipWidthS = THREE.MathUtils.clamp(
    (formSpecs.tipWidth || m * 0.42) * scale,
    0.25,
    cutterThicknessS * 0.78
  );

  // Procedural PBR Textures
  const coolSteelTex = createBrushedSteelTexture(maxAniso, 'cool');
  const warmSteelTex = createBrushedSteelTexture(maxAniso, 'warm');
  const darkSteelTex = createBrushedSteelTexture(maxAniso, 'dark');
  const gritTex = createVitrifiedGrindTexture(maxAniso);
  texturesToDispose.push(coolSteelTex, warmSteelTex, darkSteelTex, gritTex);

  // Workpiece Materials (machined blue-silver gear teeth + bright turned shaft + subtle warm end face)
  const gearSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0xd5e0ec,
    map: coolSteelTex,
    metalness: 0.86,
    roughness: 0.27,
    clearcoat: 0.12,
    clearcoatRoughness: 0.3,
  });
  const shaftSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2eaf2,
    map: coolSteelTex,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.22,
    clearcoatRoughness: 0.18,
  });
  const hubAccentMat = new THREE.MeshPhysicalMaterial({
    color: 0xdccfa8,
    map: warmSteelTex,
    metalness: 0.84,
    roughness: 0.24,
  });
  materialsToDispose.push(gearSteelMat, shaftSteelMat, hubAccentMat);

  // Tool Materials (all registered in toolMaterials so transparency slider modulates tool only)
  const colletNutMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe3ec,
    map: coolSteelTex,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.18,
  });
  const colletInnerMat = new THREE.MeshStandardMaterial({
    color: 0x3b4452,
    map: darkSteelTex,
    metalness: 0.78,
    roughness: 0.42,
  });
  const arborSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0x9ab4d2,
    map: coolSteelTex,
    metalness: 0.92,
    roughness: 0.18,
    clearcoat: 0.2,
  });
  const cutterBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x8ea0b5,
    map: darkSteelTex,
    metalness: 0.88,
    roughness: 0.24,
  });
  const cutterToothMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2d4e8,
    map: coolSteelTex,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.15,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0x2a313c,
    metalness: 0.75,
    roughness: 0.45,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x7ab0e8,
    map: gritTex,
    metalness: 0.12,
    roughness: 0.68,
  });

  [colletNutMat, colletInnerMat, arborSteelMat, cutterBodyMat, cutterToothMat, boltMat, wheelMat].forEach(
    (mat) => {
      materialsToDispose.push(mat);
      toolMaterials.push(mat);
    }
  );

  // =========================================================================
  // 1) BUILD HORIZONTAL GEAR / SPLINE SHAFT WORKPIECE (axis along world X)
  // =========================================================================
  if (isInternal) {
    const rMinorS = Math.min(rTipS, rRootS);
    const rMajorS = Math.max(rTipS, rRootS);
    const rOuterS = rMajorS + Math.max(2.2, rpS * 0.28);
    const ringGeo = buildInternalSplineCutawayGeometry(z, rpS, rMinorS, rMajorS, rOuterS, faceWidthS);
    geometriesToDispose.push(ringGeo);
    const ringMesh = new THREE.Mesh(ringGeo, gearSteelMat);
    ringMesh.rotation.y = Math.PI / 2;
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    gearGroup.add(ringMesh);
  } else {
    const boreR = Math.min(
      rRootS * 0.46,
      Math.max(1.2, ((Number(gearSpecs.boreDiameter) || rpMm * 0.45) / 2) * scale)
    );
    const gearGeo = buildExternalGearGeometry(z, rpS, rTipS, rRootS, rbS, sToothS, faceWidthS, boreR);
    geometriesToDispose.push(gearGeo);
    const gearMesh = new THREE.Mesh(gearGeo, gearSteelMat);
    gearMesh.rotation.y = Math.PI / 2;
    gearMesh.castShadow = true;
    gearMesh.receiveShadow = true;
    gearGroup.add(gearMesh);

    // Smooth precision cylindrical shaft journal extending to -X (left side, exact Screenshot 3 silhouette!)
    const shaftR = Math.max(rRootS * 0.74, rRootS - wholeDepthS * 0.65);
    const shaftLen = Math.max(faceWidthS * 1.15, 14);
    const shaftGeo = new THREE.CylinderGeometry(shaftR, shaftR, shaftLen, 48);
    geometriesToDispose.push(shaftGeo);
    const shaftMesh = new THREE.Mesh(shaftGeo, shaftSteelMat);
    shaftMesh.rotation.z = Math.PI / 2;
    shaftMesh.position.x = -(faceWidthS / 2 + shaftLen / 2 - 0.15);
    shaftMesh.castShadow = true;
    shaftMesh.receiveShadow = true;
    gearGroup.add(shaftMesh);

    // Chamfered transition collar at shaft-to-gear junction
    const collarGeo = new THREE.CylinderGeometry(shaftR * 1.03, rRootS * 0.96, 0.7, 48);
    geometriesToDispose.push(collarGeo);
    const collarMesh = new THREE.Mesh(collarGeo, shaftSteelMat);
    collarMesh.rotation.z = Math.PI / 2;
    collarMesh.position.x = -faceWidthS / 2 - 0.35;
    gearGroup.add(collarMesh);

    // Subtle machined right-end flange face (+X side)
    const rightFlangeGeo = new THREE.CylinderGeometry(rRootS * 0.94, rRootS * 0.94, 0.85, 48);
    geometriesToDispose.push(rightFlangeGeo);
    const rightFlange = new THREE.Mesh(rightFlangeGeo, hubAccentMat);
    rightFlange.rotation.z = Math.PI / 2;
    rightFlange.position.x = faceWidthS / 2 + 0.38;
    gearGroup.add(rightFlange);
  }
  root.add(gearGroup);

  // =========================================================================
  // 2) BUILD FORM CUTTER + ARBOR + ER COLLET ASSEMBLY
  // =========================================================================
  const processKind = formSpecs.processKind || 'MILLING';
  let cutterSpinGroup: THREE.Group;

  if (processKind === 'GRINDING') {
    const built = buildFormGrindingWheelAssembly(
      cutterRS,
      cutterThicknessS,
      tipWidthS,
      wholeDepthS,
      arborRS,
      { wheelMat, flangeMat: colletNutMat, arborSteelMat },
      geometriesToDispose
    );
    toolFeedGroup.add(built.spindleHolderGroup);
    toolFeedGroup.add(built.cutterSpinGroup);
    cutterSpinGroup = built.cutterSpinGroup;
  } else if (processKind === 'BROACH') {
    const built = buildFormBroachAssembly(
      faceWidthS,
      cutterThicknessS,
      tipWidthS,
      wholeDepthS,
      { arborSteelMat, cutterToothMat },
      geometriesToDispose
    );
    toolFeedGroup.add(built.spindleHolderGroup);
    toolFeedGroup.add(built.cutterSpinGroup);
    cutterSpinGroup = built.cutterSpinGroup;
  } else {
    const built = buildFormMillingCutterAssembly(
      cutterRS,
      cutterThicknessS,
      tipWidthS,
      wholeDepthS,
      formSpecs.flutes || 10,
      arborRS,
      {
        colletNutMat,
        colletInnerMat,
        arborSteelMat,
        cutterBodyMat,
        cutterToothMat,
        boltMat,
      },
      geometriesToDispose
    );
    toolFeedGroup.add(built.spindleHolderGroup);
    toolFeedGroup.add(built.cutterSpinGroup);
    cutterSpinGroup = built.cutterSpinGroup;
  }

  root.add(toolFeedGroup);

  // Subtle cutting-zone engagement marker at tooth-space root contact point
  const markerGeo = new THREE.SphereGeometry(Math.max(0.35, wholeDepthS * 0.24), 16, 16);
  geometriesToDispose.push(markerGeo);
  const markerMat = new THREE.MeshBasicMaterial({
    color: 0x2563eb,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  materialsToDispose.push(markerMat);
  const contactMarker = new THREE.Mesh(markerGeo, markerMat);
  contactMarker.position.set(0, 0, isInternal ? rTipS : rRootS);
  root.add(contactMarker);

  // Radial & axial kinematics coordinates
  // For external gear: active tooth space opens toward +Z; at 0 cut depth, cutter outer edge touches rTipS (+Z),
  // so cutter center sits at baseArborZ = rTipS + cutterRS (or for Broach: rTipS).
  // Plunging inward by depth H moves cutter along -Z to z = baseArborZ - H.
  const baseArborZ =
    processKind === 'BROACH'
      ? isInternal
        ? rTipS - wholeDepthS * 0.2
        : rTipS
      : isInternal
      ? Math.max(rTipS - cutterRS, 1.5)
      : rTipS + cutterRS;

  const axialMargin = processKind === 'BROACH' ? faceWidthS * 0.55 : cutterRS * 0.68;
  const axialStartX = -(faceWidthS / 2 + axialMargin);
  const axialEndX = faceWidthS / 2 + axialMargin;

  const passDepthsScene =
    sim.equalAreaPasses.length > 0
      ? sim.equalAreaPasses.map((p) => THREE.MathUtils.clamp(p.cumulativeDepthMm * scale, 0.1, wholeDepthS))
      : [wholeDepthS];

  const boundingRadius = Math.max(rpS * 1.35, faceWidthS * 0.9, cutterRS * 1.4, 18);

  const setToolOpacity = (opacity: number) => {
    const clamped = THREE.MathUtils.clamp(opacity, 0.15, 1);
    const isTransparent = clamped < 0.99;
    for (const mat of toolMaterials) {
      mat.transparent = isTransparent;
      mat.opacity = clamped;
      mat.depthWrite = !isTransparent;
      mat.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const g of geometriesToDispose) g.dispose();
    for (const m of materialsToDispose) m.dispose();
    for (const t of texturesToDispose) t.dispose();
  };

  return {
    root,
    processKind,
    gearGroup,
    toolFeedGroup,
    toolSpinGroup: cutterSpinGroup,
    contactMarker,
    faceWidthScene: faceWidthS,
    tipRadiusScene: rTipS,
    rootRadiusScene: rRootS,
    wholeDepthScene: wholeDepthS,
    cutterRadiusScene: cutterRS,
    baseArborZ,
    axialStartX,
    axialEndX,
    passDepthsScene,
    boundingRadius,
    isInternalWorkpiece: isInternal,
    setToolOpacity,
    dispose,
  };
}
