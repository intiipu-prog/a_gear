import * as THREE from 'three';
import { BevelToolSpecs } from '../types/gear';
import { BevelSimulationResult } from './formBevelSimulation';

const DEG = Math.PI / 180;

export type Bevel3DToolStyle = 'wheel' | 'cutter';

export interface BevelMachining3DBuild {
  root: THREE.Group;
  gearGroup: THREE.Group;
  pinionRollGroup: THREE.Group;
  cradleGroup: THREE.Group;
  cutterFeedGroup: THREE.Group;
  cutterSpinGroup: THREE.Group;
  bladeRingGroup: THREE.Group | null;
  abrasiveWheelMat: THREE.MeshStandardMaterial | null;
  abrasiveTex: THREE.CanvasTexture | null;
  contactHighlightGroup: THREE.Group;
  boundingRadius: number;
  retractHeight: number;
  cutterRadiusScene: number;
  handSign: number;
  isGeneratingMode: boolean;
  sinPitchCone: number;
  maxCradleRollRad: number;
  setToolOpacity: (opacity: number) => void;
  dispose: () => void;
}

/**
 * Generates a fine procedural porous ceramic abrasive texture (color + bump)
 * matching a blue vitrified spiral bevel cup grinding wheel.
 */
function createCeramicAbrasiveTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const cData = cImg.data;
    const bData = bImg.data;

    let seed = 133791;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let y = 0; y < size; y++) {
      const band = Math.sin((y / size) * Math.PI * 36) * 5;
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const n1 = rand();
        const n2 = rand();
        const sparkle = n1 > 0.94 ? 26 : n1 < 0.08 ? -24 : 0;
        const grit = (n2 - 0.5) * 28 + band + sparkle;

        cData[idx] = Math.max(60, Math.min(230, Math.round(122 + grit * 0.85)));
        cData[idx + 1] = Math.max(90, Math.min(240, Math.round(162 + grit * 0.92)));
        cData[idx + 2] = Math.max(140, Math.min(255, Math.round(216 + grit * 0.78)));
        cData[idx + 3] = 255;

        const bVal = Math.max(0, Math.min(255, Math.round(128 + (n2 - 0.5) * 180 + sparkle * 2)));
        bData[idx] = bVal;
        bData[idx + 1] = bVal;
        bData[idx + 2] = bVal;
        bData[idx + 3] = 255;
      }
    }

    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(6, 1.5);
  colorMap.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 1.5);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);

  return { colorMap, bumpMap };
}

/**
 * Generates subtle brushed-steel grain texture for machined gear & cutter parts.
 */
function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#c8d0da';
    ctx.fillRect(0, 0, size, size);
    let seed = 48271;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < size; y++) {
      const v = Math.round(182 + (rand() - 0.5) * 34);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Builds a closed partial LatheGeometry (arc from phiStart to phiStart + phiLength)
 * plus planar section end-cap meshes so cutaway sections look solid.
 */
function buildSolidLatheSector(
  profile: THREE.Vector2[],
  radialSegs: number,
  phiStart: number,
  phiLength: number
): { shellGeom: THREE.BufferGeometry; capGeom: THREE.BufferGeometry } {
  const shellGeom = new THREE.LatheGeometry(profile, radialSegs, phiStart, phiLength);
  shellGeom.computeVertexNormals();

  const capPositions: number[] = [];
  const capIndices: number[] = [];

  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i];
    const prev = contour[contour.length - 1];
    if (!prev || prev.distanceToSquared(p) > 1e-8) {
      contour.push(p.clone());
    }
  }
  if (contour.length > 2 && contour[0].distanceToSquared(contour[contour.length - 1]) < 1e-8) {
    contour.pop();
  }

  const tris = contour.length >= 3 ? THREE.ShapeUtils.triangulateShape(contour, []) : [];

  const emitCapAtAngle = (phi: number, flipWinding: boolean) => {
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    const baseIdx = capPositions.length / 3;
    for (const pt of contour) {
      capPositions.push(pt.x * s, pt.y, pt.x * c);
    }
    for (const tri of tris) {
      if (flipWinding) {
        capIndices.push(baseIdx + tri[0], baseIdx + tri[2], baseIdx + tri[1]);
      } else {
        capIndices.push(baseIdx + tri[0], baseIdx + tri[1], baseIdx + tri[2]);
      }
    }
  };

  if (tris.length > 0 && phiLength < Math.PI * 1.99) {
    emitCapAtAngle(phiStart, false);
    emitCapAtAngle(phiStart + phiLength, true);
  }

  const capGeom = new THREE.BufferGeometry();
  capGeom.setAttribute('position', new THREE.Float32BufferAttribute(capPositions, 3));
  capGeom.setIndex(capIndices);
  capGeom.computeVertexNormals();

  return { shellGeom, capGeom };
}

function evalSectorToothHalfAngle(
  rp: number,
  k: number,
  sHeel: number,
  h: number,
  alphaRad: number,
  pitchStep: number
): number {
  const halfSpaceAtPitch = Math.max(0.05, sHeel * 0.5 * k);
  const halfWidthAtH = Math.max(0.02, halfSpaceAtPitch - h * Math.tan(alphaRad));
  const rActual = Math.max(0.5, rp);
  return Math.max(pitchStep * 0.05, Math.min(pitchStep * 0.44, halfWidthAtH / rActual));
}

export function buildBevelMachining3DScene(
  bevelSpecs: BevelToolSpecs,
  sim: BevelSimulationResult,
  toolStyle: Bevel3DToolStyle,
  maxAnisotropy: number
): BevelMachining3DBuild {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Pinion cuts use Gleason Generating (synchronized Cradle Swing + Pinion Roll);
  // Gear / Formate uses Plunge (direct axial feed into stationary blank).
  const isGeneratingMode =
    sim.memberType === 'PINION' && bevelSpecs.cutterMethod !== 'FORMATE';

  // Normalize scene scale so dimensions stay consistent across modules
  const rawRe = Math.max(25, sim.outerConeDistance);
  const worldScale = 42 / rawRe;

  const Re = rawRe * worldScale;
  const faceWidth = Math.max(4, Math.min(rawRe * 0.48, sim.faceWidth)) * worldScale;
  const Ri = Math.max(Re * 0.35, Re - faceWidth);
  const Rm = (Re + Ri) * 0.5;

  const deltaDeg = Math.max(12, Math.min(78, sim.pitchConeAngleDeg));
  const rootDeg = Math.max(6, Math.min(deltaDeg - 1.5, sim.rootConeAngleDeg));
  const deltaRad = deltaDeg * DEG;
  const rootRad = rootDeg * DEG;
  const sinD = Math.sin(deltaRad);
  const cosD = Math.cos(deltaRad);
  const sinRf = Math.sin(rootRad);
  const cosRf = Math.cos(rootRad);

  const z = Math.max(
    10,
    Math.min(54, Math.round(sim.outerPitchDia / Math.max(0.25, sim.outerModule)))
  );
  const pitchStep = (2 * Math.PI) / z;

  const wholeDepth = Math.max(1.2, sim.genWholeDepth * worldScale);
  const haHeel = wholeDepth * 0.44;
  const hfHeel = wholeDepth * 0.56;
  const alphaInRad = Math.max(12, Math.min(35, bevelSpecs.innerBladeAngle || 20)) * DEG;
  const alphaOutRad = Math.max(12, Math.min(35, bevelSpecs.outerBladeAngle || 20)) * DEG;
  const avgAlphaRad = (alphaInRad + alphaOutRad) * 0.5;

  const betaDeg = Math.max(0, Math.min(46, sim.spiralAngleDeg));
  const betaRad = betaDeg * DEG;
  const handSign = sim.handOfSpiral === 'LH' ? -1 : 1;

  const rawRc = Math.max(18, sim.cutterRadiusMm);
  const rc = Math.max(Rm * 0.72, Math.min(Re * 1.42, rawRc * worldScale));

  // Cutter spindle center in World XZ so its front arc passes through Origin (0,0,0)
  // tangent to the active spiral tooth slot
  const cutterCx = handSign * rc * Math.sin(betaRad);
  const cutterCz = -rc * Math.cos(betaRad);

  const evalSpiralZAtR = (R: number): number => {
    const xRel = R - Rm;
    const dx = xRel - cutterCx;
    const radSq = rc * rc - dx * dx;
    if (radSq <= 1e-4) return 0;
    return cutterCz + Math.sqrt(radSq);
  };

  // Materials
  const brushedTex = track(createBrushedMetalTexture(maxAnisotropy));
  const { colorMap: abrasiveTex, bumpMap: abrasiveBump } = createCeramicAbrasiveTextures(maxAnisotropy);
  track(abrasiveTex);
  track(abrasiveBump);

  const gearTeethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x7b8794,
      map: brushedTex,
      metalness: 0.88,
      roughness: 0.25,
      clearcoat: 0.12,
      clearcoatRoughness: 0.35,
    })
  );

  const gearBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c6773,
      map: brushedTex,
      metalness: 0.84,
      roughness: 0.34,
    })
  );

  const gearCutCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4450,
      metalness: 0.72,
      roughness: 0.48,
      side: THREE.DoubleSide,
    })
  );

  const hubSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.86,
      roughness: 0.3,
    })
  );

  // Dedicated tool-only materials so tool transparency never affects the gear
  const toolFlangeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe2ea,
      map: brushedTex,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.25,
      clearcoatRoughness: 0.14,
    })
  );

  const toolCollarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x26303d,
      metalness: 0.85,
      roughness: 0.34,
    })
  );

  const toolCutCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4450,
      metalness: 0.72,
      roughness: 0.48,
      side: THREE.DoubleSide,
    })
  );

  const abrasiveWheelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbcd4f5,
      map: abrasiveTex,
      bumpMap: abrasiveBump,
      bumpScale: 0.14,
      metalness: 0.04,
      roughness: 0.84,
    })
  );

  const wheelCutCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c85be,
      bumpMap: abrasiveBump,
      bumpScale: 0.1,
      metalness: 0.04,
      roughness: 0.88,
      side: THREE.DoubleSide,
    })
  );

  const cutterBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      map: brushedTex,
      metalness: 0.88,
      roughness: 0.28,
    })
  );

  const obBladeMat = track(
    new THREE.MeshStandardMaterial({
      color: sim.activeFlankMode === 'IB' ? 0x64748b : 0x7c3aed,
      metalness: 0.72,
      roughness: 0.22,
      emissive: sim.activeFlankMode === 'OB' ? 0x3b0764 : 0x000000,
      emissiveIntensity: sim.activeFlankMode === 'OB' ? 0.35 : 0,
    })
  );

  const ibBladeMat = track(
    new THREE.MeshStandardMaterial({
      color: sim.activeFlankMode === 'OB' ? 0x64748b : 0xe11d48,
      metalness: 0.72,
      roughness: 0.22,
      emissive: sim.activeFlankMode === 'IB' ? 0x4c0519 : 0x000000,
      emissiveIntensity: sim.activeFlankMode === 'IB' ? 0.35 : 0,
    })
  );

  const toolOpacityMaterials: THREE.Material[] = [
    toolFlangeMat,
    toolCollarMat,
    toolCutCapMat,
    abrasiveWheelMat,
    wheelCutCapMat,
    cutterBodyMat,
    obBladeMat,
    ibBladeMat,
  ];
  let toolIndicatorMat: THREE.MeshBasicMaterial | null = null;

  const edgeLineMat = track(
    new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.32,
    })
  );

  const root = new THREE.Group();
  const gearGroup = new THREE.Group();
  root.add(gearGroup);

  /* ============================================================================
     1. PARTIAL BEVEL GEAR SECTION (in Gear Local Frame inside pinionRollGroup)
     ============================================================================ */
  const halfTeethCount = Math.max(3, Math.min(6, Math.floor((z * 0.44) / 2)));
  const sectorTeeth = Math.min(z - 1, halfTeethCount * 2); // even => active slot sits right at phi = 0
  const sectorSpan = sectorTeeth * pitchStep;
  const startPhi = -sectorSpan * 0.5;

  const apexZg = Re * cosRf;
  const rpHeel = Re * sinD;
  const pHeel = (2 * Math.PI * rpHeel) / z;
  const sHeel = pHeel * 0.49;

  // Mount Gear Axis Frame so its top root cone generatrix lies on World Y = 0
  // and its Mean Engagement Point sits at World Origin (0, 0, 0).
  // Pure right-handed rotation (det = +1):
  //   X_g -> (sinRf, cosRf, 0), Y_g -> (0, 0, -1), Z_g -> (-cosRf, sinRf, 0)
  const gearAxisFrame = new THREE.Group();
  const mGear = new THREE.Matrix4();
  mGear.set(
    sinRf, 0, -cosRf, apexZg * cosRf - Rm,
    cosRf, 0,  sinRf, -apexZg * sinRf,
    0,    -1,  0,      0,
    0,     0,  0,      1
  );
  gearAxisFrame.applyMatrix4(mGear);
  gearGroup.add(gearAxisFrame);

  // Rotating pinion/workpiece group around its own bevel axis (local +Z_g)
  const pinionRollGroup = new THREE.Group();
  gearAxisFrame.add(pinionRollGroup);

  // Build lofted partial bevel teeth sector directly in Gear Local Coordinates (xg, yg, zg)
  const uSteps = 18;
  const flankSteps = 6;
  const toothPositions: number[] = [];
  const toothIndices: number[] = [];

  type StationRing = {
    pts: Array<[number, number, number]>;
    R: number;
    rp: number;
    zp: number;
    ha: number;
    hf: number;
    spiralPhi: number;
    ptsPerTooth: number;
  };
  const stations: StationRing[] = [];

  for (let iu = 0; iu <= uSteps; iu++) {
    const u = iu / uSteps; // 0 = Heel, 1 = Toe
    const R = Re - u * faceWidth;
    const k = Math.max(0.25, R / Re);
    const rp = R * sinD;
    const zp = (Re - R) * cosD;
    const ha = haHeel * (0.28 + 0.72 * k);
    const hf = hfHeel * (0.28 + 0.72 * k);

    const zArc = evalSpiralZAtR(R);
    const spiralPhi = -zArc / Math.max(1.5, rp);

    const halfPitch = pitchStep * 0.5;
    const oneTooth: Array<{ dPhi: number; h: number }> = [];
    const rootHalf = Math.min(
      halfPitch * 0.86,
      evalSectorToothHalfAngle(rp, k, sHeel, -hf, avgAlphaRad, pitchStep) * 1.06
    );
    const filletH = -hf * 0.68;

    oneTooth.push({ dPhi: -halfPitch, h: -hf });
    oneTooth.push({ dPhi: -rootHalf, h: -hf });
    for (let s = 0; s <= flankSteps; s++) {
      const t = s / flankSteps;
      const h = filletH + (ha - filletH) * t;
      const haAng = evalSectorToothHalfAngle(rp, k, sHeel, h, alphaOutRad, pitchStep);
      oneTooth.push({ dPhi: -haAng, h });
    }
    oneTooth.push({ dPhi: 0, h: ha });
    for (let s = flankSteps; s >= 0; s--) {
      const t = s / flankSteps;
      const h = filletH + (ha - filletH) * t;
      const haAng = evalSectorToothHalfAngle(rp, k, sHeel, h, alphaInRad, pitchStep);
      oneTooth.push({ dPhi: haAng, h });
    }
    oneTooth.push({ dPhi: rootHalf, h: -hf });

    const ringPts: Array<[number, number, number]> = [];
    for (let ti = 0; ti < sectorTeeth; ti++) {
      const toothCenterPhi = startPhi + (ti + 0.5) * pitchStep + spiralPhi;
      for (const sm of oneTooth) {
        const phi = toothCenterPhi + sm.dPhi;
        const rPt = Math.max(0.6, rp + sm.h * cosD);
        const zPt = zp + sm.h * sinD;
        ringPts.push([rPt * Math.cos(phi), rPt * Math.sin(phi), zPt]);
      }
    }
    {
      const phiEnd = startPhi + sectorSpan + spiralPhi;
      const rPt = Math.max(0.6, rp - hf * cosD);
      const zPt = zp - hf * sinD;
      ringPts.push([rPt * Math.cos(phiEnd), rPt * Math.sin(phiEnd), zPt]);
    }

    stations.push({
      pts: ringPts,
      R,
      rp,
      zp,
      ha,
      hf,
      spiralPhi,
      ptsPerTooth: oneTooth.length,
    });
  }

  const ringLen = stations[0].pts.length;
  for (let iu = 0; iu <= uSteps; iu++) {
    for (const pt of stations[iu].pts) {
      toothPositions.push(pt[0], pt[1], pt[2]);
    }
  }

  for (let iu = 0; iu < uSteps; iu++) {
    const row0 = iu * ringLen;
    const row1 = (iu + 1) * ringLen;
    for (let j = 0; j < ringLen - 1; j++) {
      const v00 = row0 + j;
      const v01 = row0 + j + 1;
      const v10 = row1 + j;
      const v11 = row1 + j + 1;
      toothIndices.push(v00, v11, v01, v00, v10, v11);
    }
  }

  const appendToothCaps = (stationIdx: number, flipWinding: boolean) => {
    const st = stations[stationIdx];
    const ptsPerTooth = st.ptsPerTooth;
    for (let ti = 0; ti < sectorTeeth; ti++) {
      const toothCenterPhi = startPhi + (ti + 0.5) * pitchStep + st.spiralPhi;
      const rRoot = Math.max(0.6, st.rp - st.hf * cosD);
      const zRoot = st.zp - st.hf * sinD;
      const anchorIdx = toothPositions.length / 3;
      toothPositions.push(
        rRoot * Math.cos(toothCenterPhi),
        rRoot * Math.sin(toothCenterPhi),
        zRoot
      );

      const startIdx = toothPositions.length / 3;
      const toothOffset = ti * ptsPerTooth;
      for (let k = 1; k < ptsPerTooth; k++) {
        const pt = st.pts[toothOffset + k];
        toothPositions.push(pt[0], pt[1], pt[2]);
      }
      const capCount = ptsPerTooth - 1;
      for (let k = 0; k < capCount - 1; k++) {
        const a = startIdx + k;
        const b = startIdx + k + 1;
        if (flipWinding) {
          toothIndices.push(anchorIdx, b, a);
        } else {
          toothIndices.push(anchorIdx, a, b);
        }
      }
    }
  };

  appendToothCaps(0, false);
  appendToothCaps(uSteps, true);

  const teethGeom = track(new THREE.BufferGeometry());
  teethGeom.setAttribute('position', new THREE.Float32BufferAttribute(toothPositions, 3));
  teethGeom.setIndex(toothIndices);
  teethGeom.computeVertexNormals();
  teethGeom.computeBoundingSphere();

  const teethMesh = new THREE.Mesh(teethGeom, gearTeethMat);
  teethMesh.castShadow = true;
  teethMesh.receiveShadow = true;
  pinionRollGroup.add(teethMesh);

  const teethEdges = track(new THREE.EdgesGeometry(teethGeom, 28));
  pinionRollGroup.add(new THREE.LineSegments(teethEdges, edgeLineMat));

  // Conical Machined Gear Body Sector + Inner Web Sector (no machine arbor/nut fixtures)
  const stHeel = stations[0];
  const stToe = stations[uSteps];
  const eps = 0.08;
  const rRootHeel = Math.max(2.0, stHeel.rp - (stHeel.hf + eps) * cosD);
  const zRootHeel = stHeel.zp - (stHeel.hf + eps) * sinD;
  const rRootToe = Math.max(1.8, stToe.rp - (stToe.hf + eps) * cosD);
  const zRootToe = stToe.zp - (stToe.hf + eps) * sinD;

  const backThick = Math.max(3.6, faceWidth * 0.42);
  const zBack = zRootHeel - backThick;
  const rInnerWeb = Math.max(2.4, rRootToe * 0.46);
  const zWebFront = Math.max(zBack + backThick * 0.45, zRootToe - faceWidth * 0.14);
  const rBackOuter = Math.max(rInnerWeb + 2.5, rRootHeel * 0.95);

  const blankProfile = [
    new THREE.Vector2(rInnerWeb, zBack),
    new THREE.Vector2(rBackOuter, zBack),
    new THREE.Vector2(rRootHeel, zRootHeel - 0.6),
    new THREE.Vector2(rRootHeel, zRootHeel),
    new THREE.Vector2(rRootToe, zRootToe),
    new THREE.Vector2(rRootToe - 0.5, zWebFront),
    new THREE.Vector2(rInnerWeb, zWebFront),
    new THREE.Vector2(rInnerWeb, zBack),
  ];

  const midSpiralPhi = stations[Math.floor(uSteps / 2)].spiralPhi;
  const lathePhiStart = Math.PI / 2 + startPhi + midSpiralPhi;
  const lathePhiLen = sectorSpan;

  const { shellGeom: blankShellGeom, capGeom: blankCapGeom } = buildSolidLatheSector(
    blankProfile,
    40,
    lathePhiStart,
    lathePhiLen
  );
  blankShellGeom.rotateX(Math.PI / 2);
  blankCapGeom.rotateX(Math.PI / 2);
  track(blankShellGeom);
  track(blankCapGeom);

  const blankShellMesh = new THREE.Mesh(blankShellGeom, gearBodyMat);
  blankShellMesh.castShadow = true;
  blankShellMesh.receiveShadow = true;
  pinionRollGroup.add(blankShellMesh);

  const blankCapMesh = new THREE.Mesh(blankCapGeom, gearCutCapMat);
  blankCapMesh.receiveShadow = true;
  pinionRollGroup.add(blankCapMesh);

  // Clean Inner Gear Hub Bore Rim (part of the gear itself, no external clamping nut/stud)
  const hubOuterR = Math.max(2.2, rInnerWeb * 1.04);
  const hubBoreR = Math.max(1.1, rInnerWeb * 0.52);
  const hubProfile = [
    new THREE.Vector2(hubBoreR, zBack),
    new THREE.Vector2(hubOuterR, zBack),
    new THREE.Vector2(hubOuterR, zWebFront + 0.55),
    new THREE.Vector2(hubBoreR + 0.35, zWebFront + 0.55),
    new THREE.Vector2(hubBoreR, zWebFront + 0.2),
    new THREE.Vector2(hubBoreR, zBack),
  ];
  const { shellGeom: hubShell, capGeom: hubCap } = buildSolidLatheSector(
    hubProfile,
    32,
    lathePhiStart,
    lathePhiLen
  );
  hubShell.rotateX(Math.PI / 2);
  hubCap.rotateX(Math.PI / 2);
  track(hubShell);
  track(hubCap);

  const hubMesh = new THREE.Mesh(hubShell, hubSteelMat);
  hubMesh.receiveShadow = true;
  pinionRollGroup.add(hubMesh);
  pinionRollGroup.add(new THREE.Mesh(hubCap, gearCutCapMat));

  /* ============================================================================
     2. ACTIVE FLANK CONTACT RIBBON (rotates with pinionRollGroup)
     ============================================================================ */
  const contactHighlightGroup = new THREE.Group();
  pinionRollGroup.add(contactHighlightGroup);

  const buildFlankRibbon = (sideSign: 1 | -1, colorHex: number) => {
    const rPos: number[] = [];
    const rIdx: number[] = [];
    for (let iu = 0; iu <= uSteps; iu++) {
      const st = stations[iu];
      const k = Math.max(0.25, st.R / Re);
      const alphaSide = sideSign === 1 ? alphaOutRad : alphaInRad;
      const adjToothCenterPhi = sideSign * (pitchStep * 0.5) + st.spiralPhi;
      const hBot = -st.hf * 0.6;
      const hTop = st.ha * 0.92;
      for (const h of [hBot, hTop]) {
        const halfAng = evalSectorToothHalfAngle(st.rp, k, sHeel, h, alphaSide, pitchStep);
        const phi = adjToothCenterPhi - sideSign * (halfAng + 0.006);
        const rPt = Math.max(0.6, st.rp + h * cosD);
        const zPt = st.zp + h * sinD;
        rPos.push(rPt * Math.cos(phi), rPt * Math.sin(phi), zPt);
      }
    }
    for (let iu = 0; iu < uSteps; iu++) {
      const b = iu * 2;
      rIdx.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
    const rGeom = track(new THREE.BufferGeometry());
    rGeom.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    rGeom.setIndex(rIdx);
    rGeom.computeVertexNormals();

    const rMat = track(
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const mesh = new THREE.Mesh(rGeom, rMat);
    mesh.renderOrder = 3;
    contactHighlightGroup.add(mesh);
  };

  if (sim.activeFlankMode === 'OB' || sim.activeFlankMode === 'BOTH') {
    buildFlankRibbon(1, sim.activeFlankMode === 'OB' ? 0x8b5cf6 : 0x38bdf8);
  }
  if (sim.activeFlankMode === 'IB' || sim.activeFlankMode === 'BOTH') {
    buildFlankRibbon(-1, sim.activeFlankMode === 'IB' ? 0xf43f5e : 0x38bdf8);
  }

  /* ============================================================================
     3. GENERATING CRADLE PIVOT + PARTIAL CUP WHEEL / CUTTER HEAD SECTION
     ============================================================================ */
  // Cradle center sits directly at the Bevel Cone Apex (-Rm, 0, 0) in World space.
  // Swinging cradleGroup around +Y by phi_c while rotating pinionRollGroup around +Z_g
  // by phi_c / sin(delta) produces exact zero-slip Gleason Generating Roll!
  const cradleGroup = new THREE.Group();
  cradleGroup.position.set(-Rm, 0, 0);
  root.add(cradleGroup);

  const cutterFeedGroup = new THREE.Group();
  cutterFeedGroup.position.set(cutterCx + Rm, 0, cutterCz);
  cradleGroup.add(cutterFeedGroup);

  const cutterSpinGroup = new THREE.Group();
  cutterFeedGroup.add(cutterSpinGroup);

  const engagePhi = Math.atan2(-cutterCx, -cutterCz);
  const cutterArcSpan = Math.PI * 0.86;
  const cutterPhiStart = engagePhi - cutterArcSpan * 0.5;

  const meanSlotW = Math.max(1.2, sim.meanSlotWidth * worldScale);
  const pointW = Math.max(0.55, Math.min(meanSlotW * 0.62, (bevelSpecs.pointWidth || 1.2) * worldScale));
  const rimTipHalf = pointW * 0.46;
  const activeBevelH = wholeDepth * 1.18;
  const outerFlankFlare = activeBevelH * Math.tan(alphaOutRad);
  const innerFlankFlare = activeBevelH * Math.tan(alphaInRad);
  const wheelWallHeight = Math.max(7.2, wholeDepth * 2.55);
  const wheelOuterR = rc + rimTipHalf + outerFlankFlare + Math.max(1.1, wholeDepth * 0.32);
  const wheelInnerR = Math.max(rc * 0.52, rc - rimTipHalf - innerFlankFlare - Math.max(1.1, wholeDepth * 0.32));

  // Compact tool backplate flange (part of tool assembly only; tall machine spindle removed)
  const flangeBaseY = wheelWallHeight;
  const flangeH = Math.max(1.8, wheelWallHeight * 0.22);
  const flangeOuterR = wheelOuterR + 0.8;
  const flangeInnerR = Math.max(wheelInnerR * 0.86, rc * 0.45);

  const flangeProfile = [
    new THREE.Vector2(flangeInnerR, flangeBaseY),
    new THREE.Vector2(flangeOuterR - 0.3, flangeBaseY),
    new THREE.Vector2(flangeOuterR, flangeBaseY + 0.3),
    new THREE.Vector2(flangeOuterR, flangeBaseY + flangeH - 0.3),
    new THREE.Vector2(flangeOuterR - 0.35, flangeBaseY + flangeH),
    new THREE.Vector2(flangeInnerR, flangeBaseY + flangeH),
    new THREE.Vector2(flangeInnerR, flangeBaseY),
  ];

  const { shellGeom: flangeShell, capGeom: flangeCap } = buildSolidLatheSector(
    flangeProfile,
    48,
    cutterPhiStart,
    cutterArcSpan
  );
  track(flangeShell);
  track(flangeCap);

  const flangeMesh = new THREE.Mesh(flangeShell, toolFlangeMat);
  flangeMesh.castShadow = true;
  flangeMesh.receiveShadow = true;
  cutterSpinGroup.add(flangeMesh);
  cutterSpinGroup.add(new THREE.Mesh(flangeCap, toolCollarMat));

  // Thin bonding collar ring between wheel & backplate
  const collarProfile = [
    new THREE.Vector2(wheelInnerR * 0.96, flangeBaseY - 0.48),
    new THREE.Vector2(wheelOuterR + 0.38, flangeBaseY - 0.48),
    new THREE.Vector2(wheelOuterR + 0.38, flangeBaseY + 0.06),
    new THREE.Vector2(wheelInnerR * 0.96, flangeBaseY + 0.06),
    new THREE.Vector2(wheelInnerR * 0.96, flangeBaseY - 0.48),
  ];
  const { shellGeom: collarShell, capGeom: collarCap } = buildSolidLatheSector(
    collarProfile,
    48,
    cutterPhiStart,
    cutterArcSpan
  );
  track(collarShell);
  track(collarCap);
  cutterSpinGroup.add(new THREE.Mesh(collarShell, toolCollarMat));
  cutterSpinGroup.add(new THREE.Mesh(collarCap, toolCollarMat));

  let bladeRingGroup: THREE.Group | null = null;
  let activeAbrasiveMat: THREE.MeshStandardMaterial | null = null;

  if (toolStyle === 'wheel') {
    const obShift = sim.activeFlankMode === 'OB' ? 0.14 : sim.activeFlankMode === 'IB' ? -0.14 : 0;
    const tipCenterR = rc + obShift;
    const wheelProfile = [
      new THREE.Vector2(wheelInnerR, flangeBaseY - 0.46),
      new THREE.Vector2(wheelInnerR, activeBevelH * 1.12),
      new THREE.Vector2(tipCenterR - rimTipHalf - innerFlankFlare, activeBevelH),
      new THREE.Vector2(tipCenterR - rimTipHalf, 0.08),
      new THREE.Vector2(tipCenterR + rimTipHalf, 0.08),
      new THREE.Vector2(tipCenterR + rimTipHalf + outerFlankFlare, activeBevelH),
      new THREE.Vector2(wheelOuterR, activeBevelH * 1.2),
      new THREE.Vector2(wheelOuterR + 0.3, flangeBaseY * 0.55),
      new THREE.Vector2(wheelOuterR + 0.3, flangeBaseY - 0.46),
      new THREE.Vector2(wheelInnerR, flangeBaseY - 0.46),
    ];

    const { shellGeom: wheelShell, capGeom: wheelCap } = buildSolidLatheSector(
      wheelProfile,
      56,
      cutterPhiStart,
      cutterArcSpan
    );
    track(wheelShell);
    track(wheelCap);

    const wheelMesh = new THREE.Mesh(wheelShell, abrasiveWheelMat);
    wheelMesh.castShadow = true;
    wheelMesh.receiveShadow = true;
    cutterSpinGroup.add(wheelMesh);

    const wheelCapMesh = new THREE.Mesh(wheelCap, wheelCutCapMat);
    wheelCapMesh.receiveShadow = true;
    cutterSpinGroup.add(wheelCapMesh);
    activeAbrasiveMat = abrasiveWheelMat;

    if (sim.activeFlankMode !== 'BOTH') {
      const isOB = sim.activeFlankMode === 'OB';
      const ringR = isOB
        ? tipCenterR + rimTipHalf + outerFlankFlare * 0.55
        : tipCenterR - rimTipHalf - innerFlankFlare * 0.55;
      const ringProfile = [
        new THREE.Vector2(ringR - 0.12, activeBevelH * 0.3),
        new THREE.Vector2(ringR + 0.12, activeBevelH * 0.3),
        new THREE.Vector2(ringR + 0.12, activeBevelH * 0.72),
        new THREE.Vector2(ringR - 0.12, activeBevelH * 0.72),
      ];
      const { shellGeom: indGeom } = buildSolidLatheSector(
        ringProfile,
        44,
        cutterPhiStart + 0.06,
        cutterArcSpan - 0.12
      );
      track(indGeom);
      const indMat = track(
        new THREE.MeshBasicMaterial({
          color: isOB ? 0x8b5cf6 : 0xf43f5e,
          transparent: true,
          opacity: 0.7,
        })
      );
      toolIndicatorMat = indMat;
      cutterSpinGroup.add(new THREE.Mesh(indGeom, indMat));
    }
  } else {
    const bodyBottomY = activeBevelH * 1.15;
    const cutterRingProfile = [
      new THREE.Vector2(wheelInnerR * 0.95, flangeBaseY - 0.46),
      new THREE.Vector2(wheelInnerR * 0.95, bodyBottomY),
      new THREE.Vector2(wheelOuterR + 0.25, bodyBottomY),
      new THREE.Vector2(wheelOuterR + 0.42, bodyBottomY + 1.2),
      new THREE.Vector2(wheelOuterR + 0.42, flangeBaseY - 0.46),
      new THREE.Vector2(wheelInnerR * 0.95, flangeBaseY - 0.46),
    ];

    const { shellGeom: headShell, capGeom: headCap } = buildSolidLatheSector(
      cutterRingProfile,
      48,
      cutterPhiStart,
      cutterArcSpan
    );
    track(headShell);
    track(headCap);

    const headMesh = new THREE.Mesh(headShell, cutterBodyMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    cutterSpinGroup.add(headMesh);
    cutterSpinGroup.add(new THREE.Mesh(headCap, toolCutCapMat));

    bladeRingGroup = new THREE.Group();
    cutterSpinGroup.add(bladeRingGroup);

    const bladeThickness = Math.max(0.75, meanSlotW * 0.42);
    const bladeHeight = bodyBottomY + 0.9;
    const makeBladeGeom = (isOuter: boolean) => {
      const shape = new THREE.Shape();
      const flare = isOuter ? outerFlankFlare : innerFlankFlare;
      const wTop = rimTipHalf + flare + 0.7;
      if (isOuter) {
        shape.moveTo(-0.35, 0.08);
        shape.lineTo(rimTipHalf, 0.08);
        shape.lineTo(wTop, activeBevelH);
        shape.lineTo(wTop, bladeHeight);
        shape.lineTo(-0.55, bladeHeight);
        shape.closePath();
      } else {
        shape.moveTo(-rimTipHalf, 0.08);
        shape.lineTo(0.35, 0.08);
        shape.lineTo(0.55, bladeHeight);
        shape.lineTo(-wTop, bladeHeight);
        shape.lineTo(-wTop, activeBevelH);
        shape.closePath();
      }
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: bladeThickness,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      g.translate(0, 0, -bladeThickness * 0.5);
      return track(g);
    };

    const obGeom = makeBladeGeom(true);
    const ibGeom = makeBladeGeom(false);

    const bladeCountTotal = Math.max(8, Math.min(20, Math.round(bevelSpecs.bladeGroups || 12)));
    const bladesInArc = Math.max(5, Math.round((bladeCountTotal * cutterArcSpan) / (Math.PI * 2)) + 2);

    for (let i = 0; i < bladesInArc; i++) {
      const frac = (i + 0.5) / bladesInArc;
      const phi = cutterPhiStart + 0.1 + frac * (cutterArcSpan - 0.2);
      const isOuter =
        sim.activeFlankMode === 'OB'
          ? true
          : sim.activeFlankMode === 'IB'
          ? false
          : i % 2 === 0;

      const bladeMesh = new THREE.Mesh(
        isOuter ? obGeom : ibGeom,
        isOuter ? obBladeMat : ibBladeMat
      );
      bladeMesh.position.set(rc * Math.sin(phi), 0, rc * Math.cos(phi));
      bladeMesh.rotation.y = phi - Math.PI / 2;
      bladeMesh.castShadow = true;
      bladeMesh.userData = { basePhi: phi, arcStart: cutterPhiStart + 0.08, arcLen: cutterArcSpan - 0.16 };
      bladeRingGroup.add(bladeMesh);
    }
  }

  // Subtle Generating Roll Arc Guide (shown only for Pinion Generating mode)
  const maxWorkRollRad = Math.min(0.42, Math.max(0.22, pitchStep * 1.1));
  const maxCradleRollRad = Math.min(0.22, maxWorkRollRad * sinD);
  if (isGeneratingMode) {
    const arcPts: THREE.Vector3[] = [];
    const arcSteps = 28;
    for (let i = 0; i <= arcSteps; i++) {
      const a = -maxCradleRollRad + (2 * maxCradleRollRad * i) / arcSteps;
      arcPts.push(new THREE.Vector3(-Rm + Rm * Math.cos(a), 0.15, -Rm * Math.sin(a)));
    }
    const arcGeom = track(new THREE.BufferGeometry().setFromPoints(arcPts));
    const arcMat = track(
      new THREE.LineDashedMaterial({
        color: sim.activeFlankMode === 'OB' ? 0x7c3aed : sim.activeFlankMode === 'IB' ? 0xe11d48 : 0x0284c7,
        dashSize: 1.0,
        gapSize: 0.65,
        transparent: true,
        opacity: 0.65,
      })
    );
    const arcLine = new THREE.Line(arcGeom, arcMat);
    arcLine.computeLineDistances();
    root.add(arcLine);
  }

  const boundingRadius = Math.max(24, Math.min(48, Math.max(Re * 0.65, rc * 0.58)));
  const retractHeight = Math.max(2.6, wholeDepth * 1.15);

  const setToolOpacity = (rawOpacity: number) => {
    const opacity = Math.max(0.08, Math.min(1, rawOpacity));
    const isTrans = opacity < 0.99;
    for (const mat of toolOpacityMaterials) {
      const changed = mat.transparent !== isTrans;
      mat.transparent = isTrans;
      mat.opacity = opacity;
      mat.depthWrite = !isTrans;
      if (changed) mat.needsUpdate = true;
    }
    if (toolIndicatorMat) {
      toolIndicatorMat.opacity = 0.7 * opacity;
      toolIndicatorMat.depthWrite = false;
    }
    cutterSpinGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.renderOrder = isTrans ? 4 : 0;
        obj.castShadow = !isTrans;
      }
    });
  };

  return {
    root,
    gearGroup,
    pinionRollGroup,
    cradleGroup,
    cutterFeedGroup,
    cutterSpinGroup,
    bladeRingGroup,
    abrasiveWheelMat: activeAbrasiveMat,
    abrasiveTex,
    contactHighlightGroup,
    boundingRadius,
    retractHeight,
    cutterRadiusScene: rc,
    handSign,
    isGeneratingMode,
    sinPitchCone: sinD,
    maxCradleRollRad,
    setToolOpacity,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
