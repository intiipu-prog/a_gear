import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, WORKSPACE_PUBLISHER_EMAIL } from '../firebase';
import {
  AppData,
  AppSettings,
  GearPart,
  NamedOption,
  NoteItem,
  RefItem,
  ShapeAsset,
} from '../types/gear';
import { resolveDiameterLineStyles } from '../utils/diameterLineStyles';
import { sanitizePinStyleSettings } from '../utils/pinStyle';
import { sanitizeSlideThemeSettings } from '../utils/slideTheme';

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampStr(val: string | undefined, maxLen: number, fallback = ''): string {
  const s = (val ?? fallback).toString();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonEmpty(val: string | undefined, maxLen: number, fallback: string): string {
  const s = clampStr(val, maxLen).trim();
  return s.length > 0 ? s : fallback;
}

function clampHexColor(val: string | undefined): string {
  return val && /^#[0-9a-fA-F]{6}$/.test(val) ? val : '#2563eb';
}

function sanitizeHtmlPagesForFirestore(
  pages: NoteItem['htmlPages']
): Array<{ id: string; title: string; html: string }> {
  if (!Array.isArray(pages) || pages.length === 0) return [];
  const maxPages = 30;
  const maxPerPageHtml = 25000;
  const maxTotalHtml = 350000;
  let remainingBudget = maxTotalHtml;
  const result: Array<{ id: string; title: string; html: string }> = [];

  for (let idx = 0; idx < Math.min(pages.length, maxPages); idx += 1) {
    const p = pages[idx];
    if (!p || typeof p !== 'object') continue;
    const allowedHtmlLen = Math.min(maxPerPageHtml, Math.max(0, remainingBudget));
    const html = clampStr(typeof p.html === 'string' ? p.html : '', allowedHtmlLen);
    remainingBudget -= html.length;
    result.push({
      id: sanitizeId(typeof p.id === 'string' ? p.id : `pg_${idx + 1}`, 'pg'),
      title: clampStr(typeof p.title === 'string' ? p.title : '', 120),
      html,
    });
  }
  return result;
}

function buildNotePayload(
  uid: string,
  menuType: 'BASIC' | 'MFG',
  item: NoteItem,
  order: number,
  isCreate: boolean
) {
  const base: Record<string, unknown> = {
    ownerId: uid,
    menuType,
    order,
    groupName: clampStr(item.groupName, 100, ''),
    title: clampNonEmpty(item.title, 200, '제목 없음'),
    content: clampStr(item.content, 20000),
    slideSize: item.slideSize === '4:3' ? '4:3' : '16:9',
    htmlPages: sanitizeHtmlPagesForFirestore(item.htmlPages),
    updatedDate: clampStr(item.updatedAt, 20, new Date().toISOString().slice(0, 10)),
    imageId: clampStr(item.imageId, 128, ''),
    imageUrl: item.imageUrl && item.imageUrl.length <= 350000 ? item.imageUrl : '',
    updatedAt: serverTimestamp(),
  };
  if (isCreate) base.createdAt = serverTimestamp();
  return base;
}

function sanitizeSpecsForFirestore(specs: GearPart['specs']): Record<string, unknown> {
  const cleanSpecs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(specs)) {
    if (k === 'fineTune') {
      if (v && typeof v === 'object') {
        const cleanFt: Record<string, number> = {};
        for (const [fk, fv] of Object.entries(v as Record<string, unknown>)) {
          if (typeof fv === 'number' && Number.isFinite(fv)) {
            cleanFt[fk] = fv;
          }
        }
        if (Object.keys(cleanFt).length > 0) {
          cleanSpecs.fineTune = cleanFt;
        }
      }
    } else if (k === 'fineTuneTolerances') {
      if (v && typeof v === 'object') {
        const cleanTol: Record<string, { min?: string; max?: string }> = {};
        for (const [tk, tv] of Object.entries(v as Record<string, unknown>)) {
          if (typeof tv === 'string') {
            const trimmed = clampStr(tv, 24).trim();
            if (trimmed.length > 0) {
              cleanTol[tk] = { min: trimmed };
            }
          } else if (tv && typeof tv === 'object') {
            const obj = tv as Record<string, unknown>;
            const entry: { min?: string; max?: string } = {};
            if (typeof obj.min === 'string') {
              const mMin = clampStr(obj.min, 24).trim();
              if (mMin.length > 0) entry.min = mMin;
            }
            if (typeof obj.max === 'string') {
              const mMax = clampStr(obj.max, 24).trim();
              if (mMax.length > 0) entry.max = mMax;
            }
            if (entry.min || entry.max) {
              cleanTol[tk] = entry;
            }
          }
        }
        if (Object.keys(cleanTol).length > 0) {
          cleanSpecs.fineTuneTolerances = cleanTol;
        }
      }
    } else if (k === 'bevelSpecs') {
      if (v && typeof v === 'object') {
        const cleanBevel: Record<string, string | number> = {};
        const src = v as Record<string, unknown>;
        const strFields: Array<[string, number]> = [
          ['summaryNo', 120],
          ['faceWidthTol', 40],
          ['datumRef', 80],
          ['toothFlanksFormTol', 160],
        ];
        for (const [sf, maxLen] of strFields) {
          if (typeof src[sf] === 'string') {
            const trimmed = clampStr(src[sf] as string, maxLen).trim();
            if (trimmed.length > 0) cleanBevel[sf] = trimmed;
          }
        }
        if (src.handOfSpiral === 'RH' || src.handOfSpiral === 'LH') {
          cleanBevel.handOfSpiral = src.handOfSpiral;
        }
        if (src.cutterRadiusUnit === 'inch' || src.cutterRadiusUnit === 'mm') {
          cleanBevel.cutterRadiusUnit = src.cutterRadiusUnit;
        }
        if (src.minWheelEdgeRadiusUnit === 'inch' || src.minWheelEdgeRadiusUnit === 'mm') {
          cleanBevel.minWheelEdgeRadiusUnit = src.minWheelEdgeRadiusUnit;
        }
        const numFields = [
          'pitchAngleDeg',
          'rootAngleDeg',
          'faceAngleDeg',
          'outerConeDistance',
          'outsideDiameter',
          'backlashMin',
          'backlashMax',
          'normalChordalThickness',
          'cutterRadius',
          'minWheelEdgeRadius',
          'maxAdjacentSpacingError',
          'maxOperatingSpacingError',
          'maxProfileErrorAdjacent',
        ];
        for (const nf of numFields) {
          const val = src[nf];
          if (typeof val === 'number' && Number.isFinite(val)) {
            cleanBevel[nf] = val;
          }
        }
        if (Object.keys(cleanBevel).length > 0) {
          cleanSpecs.bevelSpecs = cleanBevel;
        }
      }
    } else if (v !== undefined) {
      cleanSpecs[k] = v;
    }
  }
  return cleanSpecs;
}

function sanitizeSubGearsForFirestore(
  subGears: GearPart['subGears']
): Array<Record<string, unknown>> {
  if (!Array.isArray(subGears) || subGears.length === 0) return [];
  const validTypes = new Set(['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어']);
  return subGears.slice(0, 20).map((el, idx) => ({
    id: sanitizeId(el.id || `sub_${idx + 1}`, 'sub'),
    label: clampNonEmpty(el.label, 80, `기어 ${idx + 1}`),
    gearType: validTypes.has(el.gearType) ? el.gearType : '인볼루트',
    specs: sanitizeSpecsForFirestore(el.specs),
  }));
}

function sanitizeIOInfoForFirestore(ioInfo: GearPart['ioInfo']): Record<string, unknown> {
  if (!ioInfo || typeof ioInfo !== 'object') return {};
  const result: Record<string, unknown> = {};
  if (ioInfo.role === 'INPUT' || ioInfo.role === 'OUTPUT') {
    result.role = ioInfo.role;
    return result;
  }
  const cleanConn = (conn?: Record<string, unknown>) => {
    if (!conn || typeof conn !== 'object') return undefined;
    const out: Record<string, string> = {};
    const fields: Array<[string, number]> = [
      ['target', 120],
      ['rpm', 40],
      ['torque', 40],
      ['power', 40],
      ['note', 200],
    ];
    for (const [f, maxLen] of fields) {
      if (typeof conn[f] === 'string') {
        const trimmed = clampStr(conn[f] as string, maxLen).trim();
        if (trimmed.length > 0) out[f] = trimmed;
      }
    }
    if (conn.direction === 'CW' || conn.direction === 'CCW' || conn.direction === '양방향') {
      out.direction = conn.direction;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const input = cleanConn(ioInfo.input as Record<string, unknown> | undefined);
  const output = cleanConn(ioInfo.output as Record<string, unknown> | undefined);
  if (input) result.input = input;
  if (output) result.output = output;
  return result;
}

function normalizeToolProcessType(
  rawType: unknown,
  hasHobSpecs: boolean
): 'GENERATING' | 'FORM' | 'BEVEL_FORM' {
  if (rawType === 'BEVEL_FORM') return 'BEVEL_FORM';
  if (rawType === 'FORM') return 'FORM';
  if (rawType === 'GENERATING' || rawType === 'HOB') return 'GENERATING';
  return hasHobSpecs ? 'GENERATING' : 'FORM';
}

function hydrateToolDesignsFromFirestore(rawToolDesigns: unknown): GearPart['toolDesigns'] {
  if (!Array.isArray(rawToolDesigns) || rawToolDesigns.length === 0) return undefined;
  return rawToolDesigns
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      ...(item as unknown as NonNullable<GearPart['toolDesigns']>[number]),
      toolType: normalizeToolProcessType(item.toolType, Boolean(item.hobSpecs)),
    }));
}

function sanitizeToolDesignsForFirestore(
  toolDesigns: GearPart['toolDesigns']
): Array<Record<string, unknown>> {
  if (!Array.isArray(toolDesigns) || toolDesigns.length === 0) return [];
  const validGearTypes = new Set(['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어']);
  const num = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;

  const cleanSnapshot = (
    lg: NonNullable<GearPart['toolDesigns']>[number]['linkedGear']
  ): Record<string, unknown> => ({
    partId: clampStr(lg.partId, 128),
    partNumber: clampStr(lg.partNumber, 80),
    gearName: clampStr(lg.gearName, 120),
    elementId: clampStr(lg.elementId, 128),
    elementLabel: clampStr(lg.elementLabel, 80),
    gearType: validGearTypes.has(lg.gearType) ? lg.gearType : '인볼루트',
    module: num(lg.module, 2),
    teeth: Math.round(num(lg.teeth, 20)),
    pressureAngle: num(lg.pressureAngle, 20),
    helixAngle: num(lg.helixAngle, 0),
    profileShift: num(lg.profileShift, 0),
    faceWidth: num(lg.faceWidth, 20),
    pitchDia: num(lg.pitchDia, 40),
    outerDia: num(lg.outerDia, 44),
    rootDia: num(lg.rootDia, 35),
    baseDia: num(lg.baseDia, 37.588),
    tifDia: num(lg.tifDia, 35.7),
    toothThickness: num(lg.toothThickness, 3.142),
    measurePinDia: num(lg.measurePinDia, 3.456),
  });

  return toolDesigns.slice(0, 30).map((td, idx) => {
    const lg = td.linkedGear || ({} as NonNullable<GearPart['toolDesigns']>[number]['linkedGear']);
    const cleanLinked = cleanSnapshot(lg);

    const entry: Record<string, unknown> = {
      id: sanitizeId(td.id || `tool_${idx + 1}`, 'tool'),
      toolType: normalizeToolProcessType(td.toolType, Boolean(td.hobSpecs)),
      toolName: clampNonEmpty(td.toolName, 120, `공구 ${idx + 1}`),
      toolCode: clampStr(td.toolCode, 80),
      elementId: clampStr(td.elementId, 128),
      linkedGear: cleanLinked,
      note: clampStr(td.note, 2000),
      createdAt: clampStr(td.createdAt, 20, new Date().toISOString().slice(0, 10)),
      updatedAt: clampStr(td.updatedAt, 20, new Date().toISOString().slice(0, 10)),
    };

    if (Array.isArray(td.appliedParts) && td.appliedParts.length > 0) {
      entry.appliedParts = td.appliedParts
        .slice(0, 20)
        .filter((ap) => Boolean(ap && typeof ap === 'object'))
        .map((ap) => cleanSnapshot(ap));
    }

    if (td.hobSpecs && typeof td.hobSpecs === 'object') {
      const hs = td.hobSpecs;
      entry.hobSpecs = {
        generatingKind:
          hs.generatingKind === 'SHP' || hs.generatingKind === 'SKYVING'
            ? hs.generatingKind
            : 'HOB',
        cutType: hs.cutType === 'roughing' ? 'roughing' : 'finishing',
        stockPerFlank: num(hs.stockPerFlank, 0),
        module: num(hs.module, 2),
        pressureAngle: num(hs.pressureAngle, 20),
        outerDia: num(hs.outerDia, 70),
        boreDia: num(hs.boreDia, 27),
        hobLength: num(hs.hobLength, 80),
        starts: Math.max(1, Math.min(6, Math.round(num(hs.starts, 1)))),
        gashes: Math.max(4, Math.min(32, Math.round(num(hs.gashes, 12)))),
        hand: hs.hand === 'LH' ? 'LH' : 'RH',
        leadAngle: num(hs.leadAngle, 2),
        hobAddendum: num(hs.hobAddendum, 2.5),
        hobDedendum: num(hs.hobDedendum, 2.3),
        tipRadius: num(hs.tipRadius, 0.6),
        hobToothThickness: num(hs.hobToothThickness, 3.142),
        protuberance: num(hs.protuberance, 0),
        protuberanceHeight: num(hs.protuberanceHeight, 0),
        radialShift: num(hs.radialShift, 0),
        autoSyncThickness: hs.autoSyncThickness !== false,
        ...(hs.shaperCutterType === 'disc' ||
        hs.shaperCutterType === 'shank' ||
        hs.shaperCutterType === 'bell'
          ? { shaperCutterType: hs.shaperCutterType }
          : {}),
        ...(typeof hs.shaperTeeth === 'number' && Number.isFinite(hs.shaperTeeth)
          ? { shaperTeeth: Math.max(8, Math.min(120, Math.round(hs.shaperTeeth))) }
          : {}),
        ...(typeof hs.shaperTopAngle === 'number' && Number.isFinite(hs.shaperTopAngle)
          ? { shaperTopAngle: num(hs.shaperTopAngle, 5) }
          : {}),
        ...(typeof hs.shaperSideClearance === 'number' && Number.isFinite(hs.shaperSideClearance)
          ? { shaperSideClearance: num(hs.shaperSideClearance, 2) }
          : {}),
        ...(typeof hs.shaperReliefStroke === 'number' && Number.isFinite(hs.shaperReliefStroke)
          ? { shaperReliefStroke: num(hs.shaperReliefStroke, 0.5) }
          : {}),
      };
    }

    if (td.formSpecs && typeof td.formSpecs === 'object') {
      const fs = td.formSpecs;
      entry.formSpecs = {
        processKind:
          fs.processKind === 'GRINDING' || fs.processKind === 'BROACH'
            ? fs.processKind
            : 'MILLING',
        cutType: fs.cutType === 'roughing' ? 'roughing' : 'finishing',
        stockPerFlank: num(fs.stockPerFlank, 0),
        module: num(fs.module, 2),
        pressureAngle: num(fs.pressureAngle, 20),
        cutterOuterDia: num(fs.cutterOuterDia, 80),
        boreDia: num(fs.boreDia, 27),
        cutterWidth: num(fs.cutterWidth, 12),
        flutes: Math.max(1, Math.min(60, Math.round(num(fs.flutes, 12)))),
        profileDepth: num(fs.profileDepth, 4.5),
        tipWidth: num(fs.tipWidth, 1.2),
        tipRadius: num(fs.tipRadius, 0.5),
        radialInfeed: num(fs.radialInfeed, 0),
        passes: Math.max(1, Math.min(20, Math.round(num(fs.passes, 3)))),
        autoSyncProfile: fs.autoSyncProfile !== false,
      };
    }

    if (td.bevelSpecs && typeof td.bevelSpecs === 'object') {
      const bs = td.bevelSpecs;
      const baseRc = num(bs.cutterRadius, 76.2);
      const baseOff = num(bs.radialOffset, 0);
      entry.bevelSpecs = {
        memberType: bs.memberType === 'GEAR' ? 'GEAR' : 'PINION',
        pinionFlankMode: bs.pinionFlankMode === 'IB' ? 'IB' : 'OB',
        cutterMethod:
          bs.cutterMethod === 'FACE_HOBBING' || bs.cutterMethod === 'FORMATE'
            ? bs.cutterMethod
            : 'FACE_MILLING',
        cutType: bs.cutType === 'roughing' ? 'roughing' : 'finishing',
        stockPerFlank: num(bs.stockPerFlank, 0),
        cutterRadius: baseRc,
        obCutterRadius: num(bs.obCutterRadius, baseRc),
        ibCutterRadius: num(bs.ibCutterRadius, baseRc),
        bladeGroups: Math.max(1, Math.min(48, Math.round(num(bs.bladeGroups, 12)))),
        innerBladeAngle: num(bs.innerBladeAngle, 20),
        outerBladeAngle: num(bs.outerBladeAngle, 20),
        pointWidth: num(bs.pointWidth, 1.5),
        edgeRadius: num(bs.edgeRadius, 0.5),
        cuttingDepth: num(bs.cuttingDepth, 4.5),
        spiralAngle: num(bs.spiralAngle, 35),
        handOfSpiral: bs.handOfSpiral === 'LH' ? 'LH' : 'RH',
        pitchConeAngle: num(bs.pitchConeAngle, 35),
        rootConeAngle: num(bs.rootConeAngle, 31),
        outerConeDistance: num(bs.outerConeDistance, 65),
        faceWidth: num(bs.faceWidth, 20),
        radialOffset: baseOff,
        obRadialOffset: num(bs.obRadialOffset, baseOff),
        ibRadialOffset: num(bs.ibRadialOffset, baseOff),
        autoSyncBlade: bs.autoSyncBlade !== false,
      };
    }

    return entry;
  });
}

function sanitizeHeatEntriesForFirestore(
  heatEntries: GearPart['heatEntries']
): Array<Record<string, unknown>> {
  if (!Array.isArray(heatEntries) || heatEntries.length === 0) return [];
  const cleanNumOrEmpty = (v: unknown): number | '' => {
    if (v === '' || v === null || v === undefined) return '';
    const n = Number(v);
    return Number.isFinite(n) ? n : '';
  };

  return heatEntries.slice(0, 200).map((h, idx) => {
    const entry: Record<string, unknown> = {
      id: sanitizeId(h.id || `ht_${idx + 1}`, 'ht'),
      label: clampStr(h.label, 120, `측정항목 ${idx + 1}`),
      unit: h.unit === 'μm' ? 'μm' : 'mm',
      beforeHT: cleanNumOrEmpty(h.beforeHT),
      afterHT: cleanNumOrEmpty(h.afterHT),
      afterMachining: cleanNumOrEmpty(h.afterMachining),
    };
    const batchNo = clampStr(h.batchNo, 80).trim();
    if (batchNo) entry.batchNo = batchNo;
    const changeNote = clampStr(h.changeNote, 200).trim();
    if (changeNote) entry.changeNote = changeNote;
    const pinNo = clampStr(h.pinNo, 16).trim();
    if (pinNo) entry.pinNo = pinNo;
    if (h.customPinNo === true) entry.customPinNo = true;
    if (typeof h.pinX === 'number' && Number.isFinite(h.pinX)) {
      entry.pinX = Math.max(0, Math.min(100, Number(h.pinX.toFixed(2))));
    }
    if (typeof h.pinY === 'number' && Number.isFinite(h.pinY)) {
      entry.pinY = Math.max(0, Math.min(100, Number(h.pinY.toFixed(2))));
    }
    if (typeof h.pinTargetX === 'number' && Number.isFinite(h.pinTargetX)) {
      entry.pinTargetX = Math.max(0, Math.min(100, Number(h.pinTargetX.toFixed(2))));
    }
    if (typeof h.pinTargetY === 'number' && Number.isFinite(h.pinTargetY)) {
      entry.pinTargetY = Math.max(0, Math.min(100, Number(h.pinTargetY.toFixed(2))));
    }
    if (h.pinAlert === true) entry.pinAlert = true;
    const imgId = clampStr(h.imageId, 128).trim();
    if (imgId) {
      entry.imageId = imgId;
    } else if (typeof h.imageUrl === 'string' && h.imageUrl.length > 0 && h.imageUrl.length <= 60000) {
      entry.imageUrl = h.imageUrl;
    }
    return entry;
  });
}

function buildGearPayload(uid: string, gear: GearPart, order: number, isCreate: boolean) {
  const validGearTypes = new Set(['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어']);
  const safeGearType = validGearTypes.has(gear.gearType) ? gear.gearType : '인볼루트';
  const cleanSubGears = sanitizeSubGearsForFirestore(gear.subGears);
  const cleanIO = sanitizeIOInfoForFirestore(gear.ioInfo);
  const cleanToolDesigns = sanitizeToolDesignsForFirestore(gear.toolDesigns);
  const cleanHeatEntries = sanitizeHeatEntriesForFirestore(gear.heatEntries);
  const productImgId = clampStr(gear.productImageId, 128).trim();
  const productImgUrl =
    !productImgId &&
    typeof gear.productImageUrl === 'string' &&
    gear.productImageUrl.length <= 250000
      ? gear.productImageUrl
      : '';
  const heatImgId = clampStr(gear.heatImageId, 128).trim();
  const heatImgUrl =
    !heatImgId && typeof gear.heatImageUrl === 'string' && gear.heatImageUrl.length <= 250000
      ? gear.heatImageUrl
      : '';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    order,
    project: clampNonEmpty(gear.project, 120, '기본 사업'),
    moduleName: clampNonEmpty(gear.moduleName, 120, '기본 모듈'),
    partNumber: clampStr(gear.partNumber, 80),
    gearName: clampNonEmpty(gear.gearName, 120, '기어 부품'),
    gearType: safeGearType,
    specs: sanitizeSpecsForFirestore(gear.specs),
    subGears: cleanSubGears,
    ioInfo: cleanIO,
    excludedFromReview: Boolean(gear.excludedFromReview),
    isSample: Boolean(gear.isSample),
    toolNote: clampStr(gear.toolNote, 5000),
    toolDesigns: cleanToolDesigns,
    productImageId: productImgId,
    productImageUrl: productImgUrl,
    heatImageId: heatImgId,
    heatImageUrl: heatImgUrl,
    heatEntries: cleanHeatEntries,
    compEntries: (gear.compEntries || []).slice(0, 50),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.createdDate = clampStr(gear.createdAt, 20, new Date().toISOString().slice(0, 10));
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildRefPayload(uid: string, item: RefItem, order: number, isCreate: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    order,
    code: clampNonEmpty(item.code, 100, 'STD'),
    category: clampStr(item.category, 80, '일반'),
    title: clampNonEmpty(item.title, 200, '참조 규격'),
    content: clampStr(item.content, 20000),
    updatedDate: clampStr(item.updatedAt, 20, new Date().toISOString().slice(0, 10)),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return payload;
}

function buildOptionPayload(
  uid: string,
  kind: 'project' | 'module',
  item: NamedOption,
  order: number,
  isCreate: boolean
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    kind,
    order,
    name: clampNonEmpty(item.name, 120, '항목'),
    description: clampStr(item.description, 500),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return payload;
}

function buildShapePayload(uid: string, shape: ShapeAsset, isCreate: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clampNonEmpty(shape.name, 150, '형상 이미지'),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.dataUrl = clampNonEmpty(shape.dataUrl, 350000, 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    payload.width = Number(shape.width) || 100;
    payload.height = Number(shape.height) || 100;
    payload.sourceMenu = clampStr(shape.sourceMenu, 60);
    payload.createdDate = clampStr(shape.createdAt, 20, new Date().toISOString().slice(0, 10));
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildSettingsPayload(uid: string, s: AppSettings, isCreate: boolean) {
  const pw = clampStr(s.password, 64, '0000');
  const slideSanitized = sanitizeSlideThemeSettings(s.slideSettings);

  // Keep combined inline DataURL images across settings/main safely under Firestore's 1 MiB document limit
  let remainingImgBudget = 720000;
  const takeImage = (raw: string | undefined, maxSingle: number): string => {
    if (!raw || raw.length > maxSingle || raw.length > remainingImgBudget) return '';
    remainingImgBudget -= raw.length;
    return raw;
  };

  const ciLogoDataUrl = takeImage(s.ciLogoDataUrl, 350000);
  const bannerDataUrl = takeImage(s.bannerDataUrl, 350000);
  const slideBgUrl = takeImage(slideSanitized.backgroundImageDataUrl, 350000);
  const safeSlideSettings = {
    ...slideSanitized,
    backgroundImageDataUrl: slideBgUrl,
  };

  const payload: Record<string, unknown> = {
    ownerId: uid,
    accentColor: clampHexColor(s.accentColor),
    darkMode: Boolean(s.darkMode),
    ciLogoDataUrl,
    ciName: clampStr(s.ciName, 120),
    showCiInHeader: Boolean(s.showCiInHeader),
    bannerDataUrl,
    showBanner: s.showBanner !== undefined ? Boolean(s.showBanner) : true,
    password: pw.length >= 2 ? pw : '0000',
    requirePasswordOnEdit: Boolean(s.requirePasswordOnEdit),
    diameterLineStyles: resolveDiameterLineStyles(s.diameterLineStyles),
    slideSettings: safeSlideSettings,
    pinStyleSettings: sanitizePinStyleSettings(s.pinStyleSettings),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return payload;
}

type BatchOp =
  | { kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
  | { kind: 'delete'; ref: ReturnType<typeof doc> };

async function commitBatchOpsInChunks(ops: BatchOp[], chunkSize = 400): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.kind === 'set') {
        batch.set(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

/**
 * Ensures /users/{uid} exists and seeds initial workspace if the user has no cloud data yet.
 */
export async function ensureUserWorkspace(user: User, seedData: AppData): Promise<void> {
  const uid = user.uid;
  const userDocRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      await setDoc(userDocRef, {
        uid,
        email: clampStr(user.email || '', 200),
        displayName: clampStr(user.displayName || user.email || 'Engineer', 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await seedWorkspaceToFirestore(uid, seedData);
    } else {
      // Check if settings exist; if not, seed workspace
      const settingsSnap = await getDoc(doc(db, 'users', uid, 'settings', 'main'));
      if (!settingsSnap.exists()) {
        await seedWorkspaceToFirestore(uid, seedData);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

function collectWorkspaceSetOps(uid: string, data: AppData, includeSettings: boolean): BatchOp[] {
  const ops: BatchOp[] = [];
  if (includeSettings) {
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'settings', 'main'),
      data: buildSettingsPayload(uid, data.settings, true),
    });
  }

  data.basicItems.forEach((item, idx) => {
    const id = sanitizeId(item.id, 'basic');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'notes', id),
      data: buildNotePayload(uid, 'BASIC', item, idx, true),
    });
  });

  data.mfgItems.forEach((item, idx) => {
    const id = sanitizeId(item.id, 'mfg');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'notes', id),
      data: buildNotePayload(uid, 'MFG', item, idx, true),
    });
  });

  data.gears.forEach((gear, idx) => {
    const id = sanitizeId(gear.id, 'gear');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'gears', id),
      data: buildGearPayload(uid, gear, idx, true),
    });
  });

  data.refItems.forEach((refItem, idx) => {
    const id = sanitizeId(refItem.id, 'ref');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'refs', id),
      data: buildRefPayload(uid, refItem, idx, true),
    });
  });

  data.projects.forEach((proj, idx) => {
    const id = sanitizeId(proj.id, 'proj');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'options', id),
      data: buildOptionPayload(uid, 'project', proj, idx, true),
    });
  });

  data.modules.forEach((mod, idx) => {
    const id = sanitizeId(mod.id, 'mod');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'options', id),
      data: buildOptionPayload(uid, 'module', mod, idx, true),
    });
  });

  data.shapes.forEach((shape) => {
    const id = sanitizeId(shape.id, 'shape');
    ops.push({
      kind: 'set',
      ref: doc(db, 'users', uid, 'shapes', id),
      data: buildShapePayload(uid, shape, true),
    });
  });

  return ops;
}

export async function seedWorkspaceToFirestore(uid: string, data: AppData): Promise<void> {
  try {
    const ops = collectWorkspaceSetOps(uid, data, true);
    await commitBatchOpsInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/seed`);
  }
}

export async function replaceWorkspaceInFirestore(uid: string, data: AppData): Promise<void> {
  const subCols = ['notes', 'gears', 'refs', 'options', 'shapes'] as const;
  try {
    const deleteOps: BatchOp[] = [];
    for (const colName of subCols) {
      const q = query(collection(db, 'users', uid, colName), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      snap.forEach((d) => deleteOps.push({ kind: 'delete', ref: d.ref }));
    }
    await commitBatchOpsInChunks(deleteOps);

    // Update or create settings/main
    const settingsRef = doc(db, 'users', uid, 'settings', 'main');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      const updatePayload = buildSettingsPayload(uid, data.settings, false);
      delete updatePayload.ownerId;
      await updateDoc(settingsRef, updatePayload);
    } else {
      await setDoc(settingsRef, buildSettingsPayload(uid, data.settings, true));
    }

    // Re-seed subcollections in 400-op chunks
    const setOps = collectWorkspaceSetOps(uid, data, false);
    await commitBatchOpsInChunks(setOps);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/replace`);
  }
}

/**
 * Ensures root /users/{uid} profile exists and writes the entire workspace to Firestore.
 */
export async function saveFullWorkspaceToFirestore(user: User, data: AppData): Promise<void> {
  const uid = user.uid;
  const userDocRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      await setDoc(userDocRef, {
        uid,
        email: clampStr(user.email || '', 200),
        displayName: clampStr(user.displayName || user.email || 'Engineer', 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
  await replaceWorkspaceInFirestore(uid, data);
}

/**
 * One-shot load of all user workspace collections from Firestore.
 */
export async function loadWorkspaceFromFirestore(uid: string): Promise<Partial<AppData>> {
  const patch: Partial<AppData> = {};
  try {
    const [notesSnap, gearsSnap, refsSnap, optionsSnap, shapesSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'notes'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'gears'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'refs'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'options'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'shapes'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'settings'), where('ownerId', '==', uid))),
    ]);

    const basics: Array<{ order: number; item: NoteItem }> = [];
    const mfgs: Array<{ order: number; item: NoteItem }> = [];
    notesSnap.forEach((d) => {
      const raw = d.data();
      const hydratedPages =
        Array.isArray(raw.htmlPages) && raw.htmlPages.length > 0
          ? raw.htmlPages
              .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
              .slice(0, 30)
              .map((p: Record<string, unknown>, idx: number) => ({
                id: typeof p.id === 'string' && p.id ? p.id : `pg-${d.id}-${idx + 1}`,
                title: typeof p.title === 'string' ? p.title : '',
                html: typeof p.html === 'string' ? p.html : '',
              }))
          : undefined;
      const item: NoteItem = {
        id: d.id,
        groupName: raw.groupName || '',
        title: raw.title || '',
        content: raw.content || '',
        slideSize: raw.slideSize === '4:3' ? '4:3' : raw.slideSize === '16:9' ? '16:9' : undefined,
        htmlPages: hydratedPages,
        imageId: raw.imageId,
        imageUrl: raw.imageUrl,
        updatedAt: raw.updatedDate || '',
      };
      const entry = { order: Number(raw.order) || 0, item };
      if (raw.menuType === 'MFG') mfgs.push(entry);
      else basics.push(entry);
    });
    basics.sort((a, b) => a.order - b.order);
    mfgs.sort((a, b) => a.order - b.order);
    patch.basicItems = basics.map((x) => x.item);
    patch.mfgItems = mfgs.map((x) => x.item);

    const gears: Array<{ order: number; item: GearPart }> = [];
    gearsSnap.forEach((d) => {
      const raw = d.data();
      gears.push({
        order: Number(raw.order) || 0,
        item: {
          id: d.id,
          project: raw.project || '',
          moduleName: raw.moduleName || '',
          partNumber: raw.partNumber || '',
          gearName: raw.gearName || '',
          gearType: raw.gearType || '인볼루트',
          specs: raw.specs,
          subGears: Array.isArray(raw.subGears) && raw.subGears.length > 0 ? raw.subGears : undefined,
          ioInfo:
            raw.ioInfo && typeof raw.ioInfo === 'object' && Object.keys(raw.ioInfo).length > 0
              ? raw.ioInfo
              : undefined,
          excludedFromReview: raw.excludedFromReview === true ? true : undefined,
          isSample: raw.isSample === true ? true : undefined,
          toolNote: raw.toolNote || '',
          toolDesigns: hydrateToolDesignsFromFirestore(raw.toolDesigns),
          productImageId: raw.productImageId || undefined,
          productImageUrl: raw.productImageUrl || undefined,
          heatImageId: raw.heatImageId || undefined,
          heatImageUrl: raw.heatImageUrl || undefined,
          heatEntries: raw.heatEntries || [],
          compEntries: raw.compEntries || [],
          createdAt: raw.createdDate || '',
        },
      });
    });
    gears.sort((a, b) => a.order - b.order);
    patch.gears = gears.map((x) => x.item);

    const refs: Array<{ order: number; item: RefItem }> = [];
    refsSnap.forEach((d) => {
      const raw = d.data();
      refs.push({
        order: Number(raw.order) || 0,
        item: {
          id: d.id,
          code: raw.code || '',
          category: raw.category || '',
          title: raw.title || '',
          content: raw.content || '',
          updatedAt: raw.updatedDate || '',
        },
      });
    });
    refs.sort((a, b) => a.order - b.order);
    patch.refItems = refs.map((x) => x.item);

    const projs: Array<{ order: number; item: NamedOption }> = [];
    const mods: Array<{ order: number; item: NamedOption }> = [];
    optionsSnap.forEach((d) => {
      const raw = d.data();
      const entry = {
        order: Number(raw.order) || 0,
        item: { id: d.id, name: raw.name || '', description: raw.description || '' },
      };
      if (raw.kind === 'module') mods.push(entry);
      else projs.push(entry);
    });
    projs.sort((a, b) => a.order - b.order);
    mods.sort((a, b) => a.order - b.order);
    patch.projects = projs.map((x) => x.item);
    patch.modules = mods.map((x) => x.item);

    const shapes: ShapeAsset[] = [];
    shapesSnap.forEach((d) => {
      const raw = d.data();
      shapes.push({
        id: d.id,
        name: raw.name || '',
        dataUrl: raw.dataUrl || '',
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0,
        sourceMenu: raw.sourceMenu || '',
        createdAt: raw.createdDate || '',
      });
    });
    shapes.sort((a, b) => b.id.localeCompare(a.id));
    patch.shapes = shapes;

    const settingDoc = settingsSnap.docs.find((d) => d.id === 'main') || settingsSnap.docs[0];
    if (settingDoc) {
      const raw = settingDoc.data();
      patch.settings = {
        accentColor: raw.accentColor || '#2563eb',
        darkMode: Boolean(raw.darkMode),
        ciLogoDataUrl: raw.ciLogoDataUrl || '',
        ciName: raw.ciName || '',
        showCiInHeader: Boolean(raw.showCiInHeader),
        bannerDataUrl: raw.bannerDataUrl || '',
        showBanner: raw.showBanner !== undefined ? Boolean(raw.showBanner) : true,
        password: raw.password || '0000',
        requirePasswordOnEdit: Boolean(raw.requirePasswordOnEdit),
        diameterLineStyles: resolveDiameterLineStyles(raw.diameterLineStyles),
        slideSettings: sanitizeSlideThemeSettings(raw.slideSettings),
        pinStyleSettings: sanitizePinStyleSettings(raw.pinStyleSettings),
      };
    }

    return patch;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export function subscribeToWorkspace(
  uid: string,
  onPatch: (patch: Partial<AppData>) => void
): () => void {
  const notesQ = query(collection(db, 'users', uid, 'notes'), where('ownerId', '==', uid));
  const gearsQ = query(collection(db, 'users', uid, 'gears'), where('ownerId', '==', uid));
  const refsQ = query(collection(db, 'users', uid, 'refs'), where('ownerId', '==', uid));
  const optionsQ = query(collection(db, 'users', uid, 'options'), where('ownerId', '==', uid));
  const shapesQ = query(collection(db, 'users', uid, 'shapes'), where('ownerId', '==', uid));
  const settingsQ = query(collection(db, 'users', uid, 'settings'), where('ownerId', '==', uid));

  const unsubNotes = onSnapshot(
    notesQ,
    (snap) => {
      const basics: Array<{ order: number; item: NoteItem }> = [];
      const mfgs: Array<{ order: number; item: NoteItem }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        const hydratedPages =
          Array.isArray(raw.htmlPages) && raw.htmlPages.length > 0
            ? raw.htmlPages
                .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
                .slice(0, 30)
                .map((p: Record<string, unknown>, idx: number) => ({
                  id: typeof p.id === 'string' && p.id ? p.id : `pg-${d.id}-${idx + 1}`,
                  title: typeof p.title === 'string' ? p.title : '',
                  html: typeof p.html === 'string' ? p.html : '',
                }))
            : undefined;
        const item: NoteItem = {
          id: d.id,
          groupName: raw.groupName || '',
          title: raw.title || '',
          content: raw.content || '',
          slideSize: raw.slideSize === '4:3' ? '4:3' : raw.slideSize === '16:9' ? '16:9' : undefined,
          htmlPages: hydratedPages,
          imageId: raw.imageId,
          imageUrl: raw.imageUrl,
          updatedAt: raw.updatedDate || '',
        };
        const entry = { order: Number(raw.order) || 0, item };
        if (raw.menuType === 'MFG') mfgs.push(entry);
        else basics.push(entry);
      });
      basics.sort((a, b) => a.order - b.order);
      mfgs.sort((a, b) => a.order - b.order);
      onPatch({
        basicItems: basics.map((x) => x.item),
        mfgItems: mfgs.map((x) => x.item),
      });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/notes`)
  );

  const unsubGears = onSnapshot(
    gearsQ,
    (snap) => {
      const list: Array<{ order: number; item: GearPart }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          order: Number(raw.order) || 0,
          item: {
            id: d.id,
            project: raw.project || '',
            moduleName: raw.moduleName || '',
            partNumber: raw.partNumber || '',
            gearName: raw.gearName || '',
            gearType: raw.gearType || '인볼루트',
            specs: raw.specs,
            subGears: Array.isArray(raw.subGears) && raw.subGears.length > 0 ? raw.subGears : undefined,
            ioInfo:
              raw.ioInfo && typeof raw.ioInfo === 'object' && Object.keys(raw.ioInfo).length > 0
                ? raw.ioInfo
                : undefined,
            excludedFromReview: raw.excludedFromReview === true ? true : undefined,
            isSample: raw.isSample === true ? true : undefined,
            toolNote: raw.toolNote || '',
            toolDesigns: hydrateToolDesignsFromFirestore(raw.toolDesigns),
            productImageId: raw.productImageId || undefined,
            productImageUrl: raw.productImageUrl || undefined,
            heatImageId: raw.heatImageId || undefined,
            heatImageUrl: raw.heatImageUrl || undefined,
            heatEntries: raw.heatEntries || [],
            compEntries: raw.compEntries || [],
            createdAt: raw.createdDate || '',
          },
        });
      });
      list.sort((a, b) => a.order - b.order);
      onPatch({ gears: list.map((x) => x.item) });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/gears`)
  );

  const unsubRefs = onSnapshot(
    refsQ,
    (snap) => {
      const list: Array<{ order: number; item: RefItem }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          order: Number(raw.order) || 0,
          item: {
            id: d.id,
            code: raw.code || '',
            category: raw.category || '',
            title: raw.title || '',
            content: raw.content || '',
            updatedAt: raw.updatedDate || '',
          },
        });
      });
      list.sort((a, b) => a.order - b.order);
      onPatch({ refItems: list.map((x) => x.item) });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/refs`)
  );

  const unsubOptions = onSnapshot(
    optionsQ,
    (snap) => {
      const projs: Array<{ order: number; item: NamedOption }> = [];
      const mods: Array<{ order: number; item: NamedOption }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        const entry = {
          order: Number(raw.order) || 0,
          item: { id: d.id, name: raw.name || '', description: raw.description || '' },
        };
        if (raw.kind === 'module') mods.push(entry);
        else projs.push(entry);
      });
      projs.sort((a, b) => a.order - b.order);
      mods.sort((a, b) => a.order - b.order);
      onPatch({
        projects: projs.map((x) => x.item),
        modules: mods.map((x) => x.item),
      });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/options`)
  );

  const unsubShapes = onSnapshot(
    shapesQ,
    (snap) => {
      const list: ShapeAsset[] = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          id: d.id,
          name: raw.name || '',
          dataUrl: raw.dataUrl || '',
          width: Number(raw.width) || 0,
          height: Number(raw.height) || 0,
          sourceMenu: raw.sourceMenu || '',
          createdAt: raw.createdDate || '',
        });
      });
      list.sort((a, b) => b.id.localeCompare(a.id));
      onPatch({ shapes: list });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/shapes`)
  );

  const unsubSettings = onSnapshot(
    settingsQ,
    (snap) => {
      const docSnap = snap.docs.find((d) => d.id === 'main') || snap.docs[0];
      if (docSnap) {
        const raw = docSnap.data();
        onPatch({
          settings: {
            accentColor: raw.accentColor || '#2563eb',
            darkMode: Boolean(raw.darkMode),
            ciLogoDataUrl: raw.ciLogoDataUrl || '',
            ciName: raw.ciName || '',
            showCiInHeader: Boolean(raw.showCiInHeader),
            bannerDataUrl: raw.bannerDataUrl || '',
            showBanner: raw.showBanner !== undefined ? Boolean(raw.showBanner) : true,
            password: raw.password || '0000',
            requirePasswordOnEdit: Boolean(raw.requirePasswordOnEdit),
            diameterLineStyles: resolveDiameterLineStyles(raw.diameterLineStyles),
            slideSettings: sanitizeSlideThemeSettings(raw.slideSettings),
            pinStyleSettings: sanitizePinStyleSettings(raw.pinStyleSettings),
          },
        });
      }
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/settings`)
  );

  return () => {
    unsubNotes();
    unsubGears();
    unsubRefs();
    unsubOptions();
    unsubShapes();
    unsubSettings();
  };
}

function isNotFoundFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  const msg = (error as { message?: unknown }).message;
  return (
    code === 'not-found' ||
    (typeof msg === 'string' && /no document to update|not[- ]found/i.test(msg))
  );
}

/**
 * Syncs local mutations between prev and next AppData to Firestore.
 * Each collection runs independently so an issue in one collection never blocks images/shapes or other tabs.
 */
export async function syncAppDataDiff(uid: string, prev: AppData, next: AppData): Promise<void> {
  const errors: string[] = [];

  const runSafely = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${label}: ${msg}`);
    }
  };

  // 1. Settings
  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) {
    await runSafely('settings', async () => {
      const path = `users/${uid}/settings/main`;
      const ref = doc(db, 'users', uid, 'settings', 'main');
      try {
        const payload = buildSettingsPayload(uid, next.settings, false);
        delete payload.ownerId;
        await updateDoc(ref, payload);
      } catch (error) {
        if (isNotFoundFirestoreError(error)) {
          try {
            await setDoc(ref, buildSettingsPayload(uid, next.settings, true));
            return;
          } catch (createErr) {
            handleFirestoreError(createErr, OperationType.CREATE, path);
          }
        }
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    });
  }

  // 2. Shapes (sync shapes before/alongside notes so shape assets are always persisted first)
  await runSafely('shapes', () =>
    syncCollectionList(
      uid,
      'shapes',
      prev.shapes,
      next.shapes,
      (s) => sanitizeId(s.id, 'shape'),
      (s, isCreate) => buildShapePayload(uid, s, isCreate),
      ['name', 'updatedAt']
    )
  );

  // 3. Notes (BASIC + MFG)
  await runSafely('notes', () =>
    syncCollectionList(
      uid,
      'notes',
      [
        ...prev.basicItems.map((it, idx) => ({ item: it, menuType: 'BASIC' as const, order: idx })),
        ...prev.mfgItems.map((it, idx) => ({ item: it, menuType: 'MFG' as const, order: idx })),
      ],
      [
        ...next.basicItems.map((it, idx) => ({ item: it, menuType: 'BASIC' as const, order: idx })),
        ...next.mfgItems.map((it, idx) => ({ item: it, menuType: 'MFG' as const, order: idx })),
      ],
      (x) => sanitizeId(x.item.id, 'note'),
      (x, isCreate) => buildNotePayload(uid, x.menuType, x.item, x.order, isCreate),
      ['order', 'groupName', 'title', 'content', 'slideSize', 'htmlPages', 'imageId', 'imageUrl', 'updatedDate', 'updatedAt']
    )
  );

  // 4. Gears
  await runSafely('gears', () =>
    syncCollectionList(
      uid,
      'gears',
      prev.gears.map((g, idx) => ({ g, order: idx })),
      next.gears.map((g, idx) => ({ g, order: idx })),
      (x) => sanitizeId(x.g.id, 'gear'),
      (x, isCreate) => buildGearPayload(uid, x.g, x.order, isCreate),
      ['order', 'project', 'moduleName', 'partNumber', 'gearName', 'gearType', 'specs', 'subGears', 'ioInfo', 'excludedFromReview', 'isSample', 'toolNote', 'toolDesigns', 'productImageId', 'productImageUrl', 'heatImageId', 'heatImageUrl', 'heatEntries', 'compEntries', 'updatedAt']
    )
  );

  // 5. Refs
  await runSafely('refs', () =>
    syncCollectionList(
      uid,
      'refs',
      prev.refItems.map((r, idx) => ({ r, order: idx })),
      next.refItems.map((r, idx) => ({ r, order: idx })),
      (x) => sanitizeId(x.r.id, 'ref'),
      (x, isCreate) => buildRefPayload(uid, x.r, x.order, isCreate),
      ['order', 'code', 'category', 'title', 'content', 'updatedDate', 'updatedAt']
    )
  );

  // 6. Options (projects + modules)
  await runSafely('options', () =>
    syncCollectionList(
      uid,
      'options',
      [
        ...prev.projects.map((o, idx) => ({ o, kind: 'project' as const, order: idx })),
        ...prev.modules.map((o, idx) => ({ o, kind: 'module' as const, order: idx })),
      ],
      [
        ...next.projects.map((o, idx) => ({ o, kind: 'project' as const, order: idx })),
        ...next.modules.map((o, idx) => ({ o, kind: 'module' as const, order: idx })),
      ],
      (x) => sanitizeId(x.o.id, 'opt'),
      (x, isCreate) => buildOptionPayload(uid, x.kind, x.o, x.order, isCreate),
      ['order', 'name', 'description', 'updatedAt']
    )
  );

  if (errors.length > 0) {
    throw new Error(errors.join(' | '));
  }
}

async function syncCollectionList<T>(
  uid: string,
  colName: string,
  prevList: T[],
  nextList: T[],
  getId: (item: T) => string,
  buildPayload: (item: T, isCreate: boolean) => Record<string, unknown>,
  allowedUpdateKeys: string[]
) {
  const prevMap = new Map<string, T>();
  prevList.forEach((item) => prevMap.set(getId(item), item));

  const nextMap = new Map<string, T>();
  nextList.forEach((item) => nextMap.set(getId(item), item));

  // Deletes
  for (const [id] of prevMap) {
    if (!nextMap.has(id)) {
      const path = `users/${uid}/${colName}/${id}`;
      try {
        await deleteDoc(doc(db, 'users', uid, colName, id));
      } catch (error) {
        if (!isNotFoundFirestoreError(error)) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
    }
  }

  // Creates & Updates
  for (const [id, nextItem] of nextMap) {
    const prevItem = prevMap.get(id);
    const path = `users/${uid}/${colName}/${id}`;
    const docRef = doc(db, 'users', uid, colName, id);
    if (!prevItem) {
      try {
        await setDoc(docRef, buildPayload(nextItem, true));
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    } else if (JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
      try {
        const rawPayload = buildPayload(nextItem, false);
        const filtered: Record<string, unknown> = {};
        allowedUpdateKeys.forEach((k) => {
          if (k in rawPayload) filtered[k] = rawPayload[k];
        });
        await updateDoc(docRef, filtered);
      } catch (error) {
        if (isNotFoundFirestoreError(error)) {
          try {
            await setDoc(docRef, buildPayload(nextItem, true));
            continue;
          } catch (createErr) {
            handleFirestoreError(createErr, OperationType.CREATE, path);
          }
        }
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }
}

// ============================================================================
// Public Read-Only Workspace Mirror (/public_workspace/main)
// Allows any visitor (Viewer Mode / Mobile / First Open) to automatically hydrate
// from Google Firebase Firestore DB while strictly excluding password & PII.
// ============================================================================

export function isWorkspacePublisherUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      (user.email || '').trim().toLowerCase() === WORKSPACE_PUBLISHER_EMAIL
  );
}

function buildPublicSettingsPayload(
  uid: string,
  s: AppSettings,
  isCreate: boolean
): Record<string, unknown> {
  const base = buildSettingsPayload(uid, s, isCreate);
  delete base.password;
  return {
    ...base,
    isPublic: true,
  };
}

function collectPublicWorkspaceSetOps(uid: string, data: AppData, includeSettings: boolean): BatchOp[] {
  const ops: BatchOp[] = [];
  if (includeSettings) {
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'settings', 'main'),
      data: buildPublicSettingsPayload(uid, data.settings, true),
    });
  }

  data.basicItems.forEach((item, idx) => {
    const id = sanitizeId(item.id, 'basic');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'notes', id),
      data: { ...buildNotePayload(uid, 'BASIC', item, idx, true), isPublic: true },
    });
  });

  data.mfgItems.forEach((item, idx) => {
    const id = sanitizeId(item.id, 'mfg');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'notes', id),
      data: { ...buildNotePayload(uid, 'MFG', item, idx, true), isPublic: true },
    });
  });

  data.gears.forEach((gear, idx) => {
    const id = sanitizeId(gear.id, 'gear');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'gears', id),
      data: { ...buildGearPayload(uid, gear, idx, true), isPublic: true },
    });
  });

  data.refItems.forEach((refItem, idx) => {
    const id = sanitizeId(refItem.id, 'ref');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'refs', id),
      data: { ...buildRefPayload(uid, refItem, idx, true), isPublic: true },
    });
  });

  data.projects.forEach((proj, idx) => {
    const id = sanitizeId(proj.id, 'proj');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'options', id),
      data: { ...buildOptionPayload(uid, 'project', proj, idx, true), isPublic: true },
    });
  });

  data.modules.forEach((mod, idx) => {
    const id = sanitizeId(mod.id, 'mod');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'options', id),
      data: { ...buildOptionPayload(uid, 'module', mod, idx, true), isPublic: true },
    });
  });

  data.shapes.forEach((shape) => {
    const id = sanitizeId(shape.id, 'shape');
    ops.push({
      kind: 'set',
      ref: doc(db, 'public_workspace', 'main', 'shapes', id),
      data: { ...buildShapePayload(uid, shape, true), isPublic: true },
    });
  });

  return ops;
}

async function ensurePublicWorkspaceRoot(uid: string): Promise<void> {
  const rootRef = doc(db, 'public_workspace', 'main');
  const rootSnap = await getDoc(rootRef);
  if (!rootSnap.exists()) {
    await setDoc(rootRef, {
      ownerId: uid,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(rootRef, { updatedAt: serverTimestamp() });
  }
}

export async function publishWorkspaceToPublicFirestore(user: User, data: AppData): Promise<void> {
  if (!isWorkspacePublisherUser(user)) return;
  const uid = user.uid;
  const subCols = ['notes', 'gears', 'refs', 'options', 'shapes'] as const;
  try {
    await ensurePublicWorkspaceRoot(uid);

    const deleteOps: BatchOp[] = [];
    for (const colName of subCols) {
      const q = query(collection(db, 'public_workspace', 'main', colName), where('isPublic', '==', true));
      const snap = await getDocs(q);
      snap.forEach((d) => deleteOps.push({ kind: 'delete', ref: d.ref }));
    }
    await commitBatchOpsInChunks(deleteOps);

    const settingsRef = doc(db, 'public_workspace', 'main', 'settings', 'main');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      const updatePayload = buildPublicSettingsPayload(uid, data.settings, false);
      delete updatePayload.ownerId;
      delete updatePayload.isPublic;
      await updateDoc(settingsRef, updatePayload);
    } else {
      await setDoc(settingsRef, buildPublicSettingsPayload(uid, data.settings, true));
    }

    const setOps = collectPublicWorkspaceSetOps(uid, data, false);
    await commitBatchOpsInChunks(setOps);
  } catch (error) {
    console.warn('Public workspace publish skipped:', error);
  }
}

export async function ensurePublicWorkspaceSeeded(user: User, data: AppData): Promise<void> {
  if (!isWorkspacePublisherUser(user)) return;
  try {
    const rootSnap = await getDoc(doc(db, 'public_workspace', 'main'));
    if (!rootSnap.exists()) {
      await publishWorkspaceToPublicFirestore(user, data);
    }
  } catch (error) {
    console.warn('Public workspace seed check skipped:', error);
  }
}

async function syncPublicCollectionList<T>(
  colName: string,
  prevList: T[],
  nextList: T[],
  getId: (item: T) => string,
  buildPayload: (item: T, isCreate: boolean) => Record<string, unknown>,
  allowedUpdateKeys: string[]
) {
  const prevMap = new Map<string, T>();
  prevList.forEach((item) => prevMap.set(getId(item), item));

  const nextMap = new Map<string, T>();
  nextList.forEach((item) => nextMap.set(getId(item), item));

  for (const [id] of prevMap) {
    if (!nextMap.has(id)) {
      try {
        await deleteDoc(doc(db, 'public_workspace', 'main', colName, id));
      } catch (error) {
        if (!isNotFoundFirestoreError(error)) throw error;
      }
    }
  }

  for (const [id, nextItem] of nextMap) {
    const prevItem = prevMap.get(id);
    const docRef = doc(db, 'public_workspace', 'main', colName, id);
    if (!prevItem) {
      await setDoc(docRef, { ...buildPayload(nextItem, true), isPublic: true });
    } else if (JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
      try {
        const rawPayload = buildPayload(nextItem, false);
        const filtered: Record<string, unknown> = {};
        allowedUpdateKeys.forEach((k) => {
          if (k in rawPayload) filtered[k] = rawPayload[k];
        });
        await updateDoc(docRef, filtered);
      } catch (error) {
        if (isNotFoundFirestoreError(error)) {
          await setDoc(docRef, { ...buildPayload(nextItem, true), isPublic: true });
          continue;
        }
        throw error;
      }
    }
  }
}

export async function syncPublicWorkspaceDiff(
  user: User,
  prev: AppData,
  next: AppData
): Promise<void> {
  if (!isWorkspacePublisherUser(user)) return;
  const uid = user.uid;
  try {
    const rootSnap = await getDoc(doc(db, 'public_workspace', 'main'));
    if (!rootSnap.exists()) {
      await publishWorkspaceToPublicFirestore(user, next);
      return;
    }

    if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) {
      const ref = doc(db, 'public_workspace', 'main', 'settings', 'main');
      try {
        const payload = buildPublicSettingsPayload(uid, next.settings, false);
        delete payload.ownerId;
        delete payload.isPublic;
        await updateDoc(ref, payload);
      } catch (error) {
        if (isNotFoundFirestoreError(error)) {
          await setDoc(ref, buildPublicSettingsPayload(uid, next.settings, true));
        }
      }
    }

    await syncPublicCollectionList(
      'shapes',
      prev.shapes,
      next.shapes,
      (s) => sanitizeId(s.id, 'shape'),
      (s, isCreate) => buildShapePayload(uid, s, isCreate),
      ['name', 'updatedAt']
    );

    await syncPublicCollectionList(
      'notes',
      [
        ...prev.basicItems.map((it, idx) => ({ item: it, menuType: 'BASIC' as const, order: idx })),
        ...prev.mfgItems.map((it, idx) => ({ item: it, menuType: 'MFG' as const, order: idx })),
      ],
      [
        ...next.basicItems.map((it, idx) => ({ item: it, menuType: 'BASIC' as const, order: idx })),
        ...next.mfgItems.map((it, idx) => ({ item: it, menuType: 'MFG' as const, order: idx })),
      ],
      (x) => sanitizeId(x.item.id, 'note'),
      (x, isCreate) => buildNotePayload(uid, x.menuType, x.item, x.order, isCreate),
      ['order', 'groupName', 'title', 'content', 'slideSize', 'htmlPages', 'imageId', 'imageUrl', 'updatedDate', 'updatedAt']
    );

    await syncPublicCollectionList(
      'gears',
      prev.gears.map((g, idx) => ({ g, order: idx })),
      next.gears.map((g, idx) => ({ g, order: idx })),
      (x) => sanitizeId(x.g.id, 'gear'),
      (x, isCreate) => buildGearPayload(uid, x.g, x.order, isCreate),
      ['order', 'project', 'moduleName', 'partNumber', 'gearName', 'gearType', 'specs', 'subGears', 'ioInfo', 'excludedFromReview', 'isSample', 'toolNote', 'toolDesigns', 'productImageId', 'productImageUrl', 'heatImageId', 'heatImageUrl', 'heatEntries', 'compEntries', 'updatedAt']
    );

    await syncPublicCollectionList(
      'refs',
      prev.refItems.map((r, idx) => ({ r, order: idx })),
      next.refItems.map((r, idx) => ({ r, order: idx })),
      (x) => sanitizeId(x.r.id, 'ref'),
      (x, isCreate) => buildRefPayload(uid, x.r, x.order, isCreate),
      ['order', 'code', 'category', 'title', 'content', 'updatedDate', 'updatedAt']
    );

    await syncPublicCollectionList(
      'options',
      [
        ...prev.projects.map((o, idx) => ({ o, kind: 'project' as const, order: idx })),
        ...prev.modules.map((o, idx) => ({ o, kind: 'module' as const, order: idx })),
      ],
      [
        ...next.projects.map((o, idx) => ({ o, kind: 'project' as const, order: idx })),
        ...next.modules.map((o, idx) => ({ o, kind: 'module' as const, order: idx })),
      ],
      (x) => sanitizeId(x.o.id, 'opt'),
      (x, isCreate) => buildOptionPayload(uid, x.kind, x.o, x.order, isCreate),
      ['order', 'name', 'description', 'updatedAt']
    );
  } catch (error) {
    console.warn('Public workspace diff sync skipped:', error);
  }
}

export type PublicAppDataPatch = Omit<Partial<AppData>, 'settings'> & {
  settings?: Omit<AppSettings, 'password'>;
};

/**
 * One-shot load of the shared read-only Google Firestore workspace for automatic Viewer Mode hydration.
 */
export async function loadPublicWorkspaceFromFirestore(): Promise<PublicAppDataPatch | null> {
  try {
    const rootSnap = await getDoc(doc(db, 'public_workspace', 'main'));
    if (!rootSnap.exists()) return null;

    const [notesSnap, gearsSnap, refsSnap, optionsSnap, shapesSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'public_workspace', 'main', 'notes'), where('isPublic', '==', true))),
      getDocs(query(collection(db, 'public_workspace', 'main', 'gears'), where('isPublic', '==', true))),
      getDocs(query(collection(db, 'public_workspace', 'main', 'refs'), where('isPublic', '==', true))),
      getDocs(query(collection(db, 'public_workspace', 'main', 'options'), where('isPublic', '==', true))),
      getDocs(query(collection(db, 'public_workspace', 'main', 'shapes'), where('isPublic', '==', true))),
      getDocs(query(collection(db, 'public_workspace', 'main', 'settings'), where('isPublic', '==', true))),
    ]);

    const patch: PublicAppDataPatch = {};

    const basics: Array<{ order: number; item: NoteItem }> = [];
    const mfgs: Array<{ order: number; item: NoteItem }> = [];
    notesSnap.forEach((d) => {
      const raw = d.data();
      const hydratedPages =
        Array.isArray(raw.htmlPages) && raw.htmlPages.length > 0
          ? raw.htmlPages
              .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
              .slice(0, 30)
              .map((p: Record<string, unknown>, idx: number) => ({
                id: typeof p.id === 'string' && p.id ? p.id : `pg-${d.id}-${idx + 1}`,
                title: typeof p.title === 'string' ? p.title : '',
                html: typeof p.html === 'string' ? p.html : '',
              }))
          : undefined;
      const item: NoteItem = {
        id: d.id,
        groupName: raw.groupName || '',
        title: raw.title || '',
        content: raw.content || '',
        slideSize: raw.slideSize === '4:3' ? '4:3' : raw.slideSize === '16:9' ? '16:9' : undefined,
        htmlPages: hydratedPages,
        imageId: raw.imageId,
        imageUrl: raw.imageUrl,
        updatedAt: raw.updatedDate || '',
      };
      const entry = { order: Number(raw.order) || 0, item };
      if (raw.menuType === 'MFG') mfgs.push(entry);
      else basics.push(entry);
    });
    basics.sort((a, b) => a.order - b.order);
    mfgs.sort((a, b) => a.order - b.order);
    if (notesSnap.size > 0) {
      patch.basicItems = basics.map((x) => x.item);
      patch.mfgItems = mfgs.map((x) => x.item);
    }

    const gears: Array<{ order: number; item: GearPart }> = [];
    gearsSnap.forEach((d) => {
      const raw = d.data();
      gears.push({
        order: Number(raw.order) || 0,
        item: {
          id: d.id,
          project: raw.project || '',
          moduleName: raw.moduleName || '',
          partNumber: raw.partNumber || '',
          gearName: raw.gearName || '',
          gearType: raw.gearType || '인볼루트',
          specs: raw.specs,
          subGears: Array.isArray(raw.subGears) && raw.subGears.length > 0 ? raw.subGears : undefined,
          ioInfo:
            raw.ioInfo && typeof raw.ioInfo === 'object' && Object.keys(raw.ioInfo).length > 0
              ? raw.ioInfo
              : undefined,
          excludedFromReview: raw.excludedFromReview === true ? true : undefined,
          isSample: raw.isSample === true ? true : undefined,
          toolNote: raw.toolNote || '',
          toolDesigns: hydrateToolDesignsFromFirestore(raw.toolDesigns),
          productImageId: raw.productImageId || undefined,
          productImageUrl: raw.productImageUrl || undefined,
          heatImageId: raw.heatImageId || undefined,
          heatImageUrl: raw.heatImageUrl || undefined,
          heatEntries: raw.heatEntries || [],
          compEntries: raw.compEntries || [],
          createdAt: raw.createdDate || '',
        },
      });
    });
    gears.sort((a, b) => a.order - b.order);
    if (gearsSnap.size > 0) patch.gears = gears.map((x) => x.item);

    const refs: Array<{ order: number; item: RefItem }> = [];
    refsSnap.forEach((d) => {
      const raw = d.data();
      refs.push({
        order: Number(raw.order) || 0,
        item: {
          id: d.id,
          code: raw.code || '',
          category: raw.category || '',
          title: raw.title || '',
          content: raw.content || '',
          updatedAt: raw.updatedDate || '',
        },
      });
    });
    refs.sort((a, b) => a.order - b.order);
    if (refsSnap.size > 0) patch.refItems = refs.map((x) => x.item);

    const projs: Array<{ order: number; item: NamedOption }> = [];
    const mods: Array<{ order: number; item: NamedOption }> = [];
    optionsSnap.forEach((d) => {
      const raw = d.data();
      const entry = {
        order: Number(raw.order) || 0,
        item: { id: d.id, name: raw.name || '', description: raw.description || '' },
      };
      if (raw.kind === 'module') mods.push(entry);
      else projs.push(entry);
    });
    projs.sort((a, b) => a.order - b.order);
    mods.sort((a, b) => a.order - b.order);
    if (optionsSnap.size > 0) {
      patch.projects = projs.map((x) => x.item);
      patch.modules = mods.map((x) => x.item);
    }

    const shapes: ShapeAsset[] = [];
    shapesSnap.forEach((d) => {
      const raw = d.data();
      shapes.push({
        id: d.id,
        name: raw.name || '',
        dataUrl: raw.dataUrl || '',
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0,
        sourceMenu: raw.sourceMenu || '',
        createdAt: raw.createdDate || '',
      });
    });
    shapes.sort((a, b) => b.id.localeCompare(a.id));
    if (shapesSnap.size > 0) patch.shapes = shapes;

    const settingDoc = settingsSnap.docs.find((d) => d.id === 'main') || settingsSnap.docs[0];
    if (settingDoc) {
      const raw = settingDoc.data();
      patch.settings = {
        accentColor: raw.accentColor || '#2563eb',
        darkMode: Boolean(raw.darkMode),
        ciLogoDataUrl: raw.ciLogoDataUrl || '',
        ciName: raw.ciName || '',
        showCiInHeader: Boolean(raw.showCiInHeader),
        bannerDataUrl: raw.bannerDataUrl || '',
        showBanner: raw.showBanner !== undefined ? Boolean(raw.showBanner) : true,
        requirePasswordOnEdit: Boolean(raw.requirePasswordOnEdit),
        diameterLineStyles: resolveDiameterLineStyles(raw.diameterLineStyles),
        slideSettings: sanitizeSlideThemeSettings(raw.slideSettings),
        pinStyleSettings: sanitizePinStyleSettings(raw.pinStyleSettings),
      };
    }

    return patch;
  } catch (error) {
    console.warn('Public workspace load skipped:', error);
    return null;
  }
}

/**
 * Realtime read-only subscription to /public_workspace/main for automatic Google DB sync in Viewer Mode.
 */
export function subscribeToPublicWorkspace(
  onPatch: (patch: PublicAppDataPatch) => void,
  onConnected?: (connected: boolean) => void
): () => void {
  const notesQ = query(collection(db, 'public_workspace', 'main', 'notes'), where('isPublic', '==', true));
  const gearsQ = query(collection(db, 'public_workspace', 'main', 'gears'), where('isPublic', '==', true));
  const refsQ = query(collection(db, 'public_workspace', 'main', 'refs'), where('isPublic', '==', true));
  const optionsQ = query(collection(db, 'public_workspace', 'main', 'options'), where('isPublic', '==', true));
  const shapesQ = query(collection(db, 'public_workspace', 'main', 'shapes'), where('isPublic', '==', true));
  const settingsQ = query(collection(db, 'public_workspace', 'main', 'settings'), where('isPublic', '==', true));

  const onErr = (err: unknown) => {
    console.warn('Public workspace listener:', err);
  };

  const unsubNotes = onSnapshot(
    notesQ,
    (snap) => {
      if (snap.empty) return;
      onConnected?.(true);
      const basics: Array<{ order: number; item: NoteItem }> = [];
      const mfgs: Array<{ order: number; item: NoteItem }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        const hydratedPages =
          Array.isArray(raw.htmlPages) && raw.htmlPages.length > 0
            ? raw.htmlPages
                .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
                .slice(0, 30)
                .map((p: Record<string, unknown>, idx: number) => ({
                  id: typeof p.id === 'string' && p.id ? p.id : `pg-${d.id}-${idx + 1}`,
                  title: typeof p.title === 'string' ? p.title : '',
                  html: typeof p.html === 'string' ? p.html : '',
                }))
            : undefined;
        const item: NoteItem = {
          id: d.id,
          groupName: raw.groupName || '',
          title: raw.title || '',
          content: raw.content || '',
          slideSize: raw.slideSize === '4:3' ? '4:3' : raw.slideSize === '16:9' ? '16:9' : undefined,
          htmlPages: hydratedPages,
          imageId: raw.imageId,
          imageUrl: raw.imageUrl,
          updatedAt: raw.updatedDate || '',
        };
        const entry = { order: Number(raw.order) || 0, item };
        if (raw.menuType === 'MFG') mfgs.push(entry);
        else basics.push(entry);
      });
      basics.sort((a, b) => a.order - b.order);
      mfgs.sort((a, b) => a.order - b.order);
      onPatch({
        basicItems: basics.map((x) => x.item),
        mfgItems: mfgs.map((x) => x.item),
      });
    },
    onErr
  );

  const unsubGears = onSnapshot(
    gearsQ,
    (snap) => {
      if (snap.empty) return;
      onConnected?.(true);
      const list: Array<{ order: number; item: GearPart }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          order: Number(raw.order) || 0,
          item: {
            id: d.id,
            project: raw.project || '',
            moduleName: raw.moduleName || '',
            partNumber: raw.partNumber || '',
            gearName: raw.gearName || '',
            gearType: raw.gearType || '인볼루트',
            specs: raw.specs,
            subGears: Array.isArray(raw.subGears) && raw.subGears.length > 0 ? raw.subGears : undefined,
            ioInfo:
              raw.ioInfo && typeof raw.ioInfo === 'object' && Object.keys(raw.ioInfo).length > 0
                ? raw.ioInfo
                : undefined,
            excludedFromReview: raw.excludedFromReview === true ? true : undefined,
            isSample: raw.isSample === true ? true : undefined,
            toolNote: raw.toolNote || '',
            toolDesigns: hydrateToolDesignsFromFirestore(raw.toolDesigns),
            productImageId: raw.productImageId || undefined,
            productImageUrl: raw.productImageUrl || undefined,
            heatImageId: raw.heatImageId || undefined,
            heatImageUrl: raw.heatImageUrl || undefined,
            heatEntries: raw.heatEntries || [],
            compEntries: raw.compEntries || [],
            createdAt: raw.createdDate || '',
          },
        });
      });
      list.sort((a, b) => a.order - b.order);
      onPatch({ gears: list.map((x) => x.item) });
    },
    onErr
  );

  const unsubRefs = onSnapshot(
    refsQ,
    (snap) => {
      if (snap.empty) return;
      onConnected?.(true);
      const list: Array<{ order: number; item: RefItem }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          order: Number(raw.order) || 0,
          item: {
            id: d.id,
            code: raw.code || '',
            category: raw.category || '',
            title: raw.title || '',
            content: raw.content || '',
            updatedAt: raw.updatedDate || '',
          },
        });
      });
      list.sort((a, b) => a.order - b.order);
      onPatch({ refItems: list.map((x) => x.item) });
    },
    onErr
  );

  const unsubOptions = onSnapshot(
    optionsQ,
    (snap) => {
      if (snap.empty) return;
      onConnected?.(true);
      const projs: Array<{ order: number; item: NamedOption }> = [];
      const mods: Array<{ order: number; item: NamedOption }> = [];
      snap.forEach((d) => {
        const raw = d.data();
        const entry = {
          order: Number(raw.order) || 0,
          item: { id: d.id, name: raw.name || '', description: raw.description || '' },
        };
        if (raw.kind === 'module') mods.push(entry);
        else projs.push(entry);
      });
      projs.sort((a, b) => a.order - b.order);
      mods.sort((a, b) => a.order - b.order);
      onPatch({
        projects: projs.map((x) => x.item),
        modules: mods.map((x) => x.item),
      });
    },
    onErr
  );

  const unsubShapes = onSnapshot(
    shapesQ,
    (snap) => {
      if (snap.empty) return;
      onConnected?.(true);
      const list: ShapeAsset[] = [];
      snap.forEach((d) => {
        const raw = d.data();
        list.push({
          id: d.id,
          name: raw.name || '',
          dataUrl: raw.dataUrl || '',
          width: Number(raw.width) || 0,
          height: Number(raw.height) || 0,
          sourceMenu: raw.sourceMenu || '',
          createdAt: raw.createdDate || '',
        });
      });
      list.sort((a, b) => b.id.localeCompare(a.id));
      onPatch({ shapes: list });
    },
    onErr
  );

  const unsubSettings = onSnapshot(
    settingsQ,
    (snap) => {
      const docSnap = snap.docs.find((d) => d.id === 'main') || snap.docs[0];
      if (docSnap) {
        onConnected?.(true);
        const raw = docSnap.data();
        onPatch({
          settings: {
            accentColor: raw.accentColor || '#2563eb',
            darkMode: Boolean(raw.darkMode),
            ciLogoDataUrl: raw.ciLogoDataUrl || '',
            ciName: raw.ciName || '',
            showCiInHeader: Boolean(raw.showCiInHeader),
            bannerDataUrl: raw.bannerDataUrl || '',
            showBanner: raw.showBanner !== undefined ? Boolean(raw.showBanner) : true,
            requirePasswordOnEdit: Boolean(raw.requirePasswordOnEdit),
            diameterLineStyles: resolveDiameterLineStyles(raw.diameterLineStyles),
            slideSettings: sanitizeSlideThemeSettings(raw.slideSettings),
            pinStyleSettings: sanitizePinStyleSettings(raw.pinStyleSettings),
          },
        });
      }
    },
    onErr
  );

  return () => {
    unsubNotes();
    unsubGears();
    unsubRefs();
    unsubOptions();
    unsubShapes();
    unsubSettings();
  };
}
