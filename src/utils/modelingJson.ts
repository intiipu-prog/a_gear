import {
  AppData,
  DiameterLineStyleMap,
  GearElement,
  GearPart,
  GearType,
  NamedOption,
  PinStyleSettings,
  ShapeAsset,
  SimSubTab,
} from '../types/gear';
import { buildModelingOnlyPayload, ModelingStandalonePayload } from './exportUtils';
import { createDefaultGearSpecs } from './gearPartHelpers';
import { rehydrateWorkspaceImages } from './localStorageDb';
import { sanitizePinStyleSettings } from './pinStyle';

export interface ModelingJsonExportPayload extends ModelingStandalonePayload {
  format: 'agear-modeling-json';
  version: 1;
  exportedAt: string;
}

export interface PartJsonExportPayload {
  format: 'agear-part-json';
  version: 1;
  exportedAt: string;
  part: GearPart;
  gears: GearPart[];
  projects: NamedOption[];
  modules: NamedOption[];
  shapes: ShapeAsset[];
  settings?: {
    diameterLineStyles?: DiameterLineStyleMap;
    pinStyleSettings?: PinStyleSettings;
  };
}

export interface ParsedModelingJsonImport {
  gears: GearPart[];
  projects: NamedOption[];
  modules: NamedOption[];
  shapes: ShapeAsset[];
  diameterLineStyles?: DiameterLineStyleMap;
  pinStyleSettings?: PinStyleSettings;
  initialSimTab?: SimSubTab;
  initialSelectedGearId?: string;
  exportedAt?: string;
  sourceFormat: 'part-json' | 'modeling-json' | 'workspace-backup';
}

const VALID_GEAR_TYPES: GearType[] = ['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어'];
const VALID_SIM_TABS: SimSubTab[] = ['summary', 'parts', 'design', 'tool', 'heat', 'comp'];

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
}

function normalizeGearType(raw: unknown): GearType {
  if (typeof raw === 'string' && (VALID_GEAR_TYPES as string[]).includes(raw)) {
    return raw as GearType;
  }
  return '인볼루트';
}

function normalizeToolDesigns(rawToolDesigns: unknown): GearPart['toolDesigns'] {
  if (!Array.isArray(rawToolDesigns) || rawToolDesigns.length === 0) return undefined;
  return rawToolDesigns
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((td) => {
      const raw = String(td.toolType || '').toUpperCase();
      const normalizedType: 'GENERATING' | 'FORM' | 'BEVEL_FORM' =
        raw === 'BEVEL_FORM'
          ? 'BEVEL_FORM'
          : raw === 'FORM'
            ? 'FORM'
            : raw === 'GENERATING' || raw === 'HOB' || Boolean(td.hobSpecs)
              ? 'GENERATING'
              : 'FORM';
      return {
        ...(td as unknown as NonNullable<GearPart['toolDesigns']>[number]),
        toolType: normalizedType,
      };
    });
}

function normalizeSubGears(rawSubGears: unknown, fallbackId: string): GearElement[] | undefined {
  if (!Array.isArray(rawSubGears) || rawSubGears.length === 0) return undefined;
  const list: GearElement[] = [];
  rawSubGears.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const gearType = normalizeGearType(rec.gearType);
    const rawSpecs = rec.specs && typeof rec.specs === 'object' ? rec.specs : null;
    list.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id : `${fallbackId}-g${idx + 1}`,
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim().slice(0, 80)
          : `기어 ${idx + 1}`,
      gearType,
      specs: rawSpecs
        ? ({ ...createDefaultGearSpecs(gearType), ...(rawSpecs as Record<string, unknown>) } as GearElement['specs'])
        : createDefaultGearSpecs(gearType),
    });
  });
  return list.length > 0 ? list : undefined;
}

function normalizeImportedGears(rawGears: unknown[]): GearPart[] {
  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  const result: GearPart[] = [];

  rawGears.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim()
        : `gear-imp-${now}-${idx}`;
    const gearType = normalizeGearType(rec.gearType);
    const subGears = normalizeSubGears(rec.subGears, id);
    const rawSpecs = rec.specs && typeof rec.specs === 'object' ? rec.specs : null;
    const specs = rawSpecs
      ? ({ ...createDefaultGearSpecs(gearType), ...(rawSpecs as Record<string, unknown>) } as GearPart['specs'])
      : subGears
        ? subGears[0].specs
        : createDefaultGearSpecs(gearType);

    result.push({
      ...(rec as unknown as GearPart),
      id,
      project:
        typeof rec.project === 'string' && rec.project.trim()
          ? rec.project.trim().slice(0, 120)
          : '기본 사업',
      moduleName:
        typeof rec.moduleName === 'string' && rec.moduleName.trim()
          ? rec.moduleName.trim().slice(0, 120)
          : '기본 모듈',
      partNumber:
        typeof rec.partNumber === 'string' ? rec.partNumber.trim().slice(0, 80) : undefined,
      gearName:
        typeof rec.gearName === 'string' && rec.gearName.trim()
          ? rec.gearName.trim().slice(0, 120)
          : `가져온 부품 ${idx + 1}`,
      gearType: subGears ? subGears[0].gearType : gearType,
      specs,
      subGears,
      excludedFromReview: rec.excludedFromReview === true ? true : undefined,
      isSample: rec.isSample === true ? true : undefined,
      toolDesigns: normalizeToolDesigns(rec.toolDesigns),
      toolNote: typeof rec.toolNote === 'string' ? rec.toolNote : '',
      heatEntries: Array.isArray(rec.heatEntries) ? (rec.heatEntries as GearPart['heatEntries']) : [],
      compEntries: Array.isArray(rec.compEntries) ? (rec.compEntries as GearPart['compEntries']) : [],
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt.trim() ? rec.createdAt : today,
    });
  });

  return result;
}

function normalizeNamedOptions(raw: unknown, prefix: 'projects' | 'modules'): NamedOption[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const seen = new Set<string>();
  const out: NamedOption[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : '';
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `${prefix}-imp-${now}-${idx}`,
      name,
      description: typeof rec.description === 'string' ? rec.description : '',
    });
  });
  return out;
}

function normalizeShapes(raw: unknown): ShapeAsset[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is ShapeAsset => {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Record<string, unknown>;
    return (
      typeof rec.id === 'string' &&
      rec.id.trim().length > 0 &&
      typeof rec.dataUrl === 'string' &&
      rec.dataUrl.length > 0
    );
  });
}

function mergeNamedOptions(
  existing: NamedOption[],
  incoming: NamedOption[],
  gears: GearPart[],
  field: 'project' | 'moduleName',
  prefix: 'projects' | 'modules'
): NamedOption[] {
  const result = [...existing];
  const seen = new Set(result.map((item) => item.name.trim().toLowerCase()));

  const addIfMissing = (opt: NamedOption) => {
    const trimmed = opt.name.trim().slice(0, 120);
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ ...opt, name: trimmed });
  };

  incoming.forEach(addIfMissing);
  gears.forEach((g, idx) => {
    const rawName = (g[field] || '').trim().slice(0, 120);
    if (!rawName) return;
    const key = rawName.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      id: `${prefix}-${Date.now()}-${idx}`,
      name: rawName,
      description: '',
    });
  });

  return result;
}

function triggerJsonDownload(payload: unknown, fileName: string): void {
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports ONLY the Modeling tab dataset (gears, projects, modules, gear-referenced shapes,
 * and modeling visual settings) as a standalone `.json` file for offline exchange between
 * the main A.GEAR app and Modeling-only standalone `.html` files.
 */
export function exportModelingJsonFile(
  data: AppData,
  init?: { simTab?: SimSubTab; selectedGearId?: string }
): { ok: boolean; fileName: string; message: string } {
  const stamp = getDateStamp();
  const fileName = `A.GEAR_모델링_${stamp}.json`;
  const basePayload = buildModelingOnlyPayload(data, init);
  const payload: ModelingJsonExportPayload = {
    format: 'agear-modeling-json',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...basePayload,
  };

  triggerJsonDownload(payload, fileName);

  return {
    ok: true,
    fileName,
    message: `모델링 데이터(${data.gears.length}개 부품)를 ${fileName} 파일로 내보냈습니다.`,
  };
}

/**
 * Exports a SINGLE GearPart (with all its gear specs, multi-gear elements, tool designs,
 * heat treatment entries, machining compensation entries, and referenced images/shapes)
 * as an individual `.json` file.
 */
export function exportSinglePartJsonFile(
  data: AppData,
  gearId: string
): { ok: boolean; fileName: string; message: string } {
  const target = data.gears.find((g) => g.id === gearId);
  if (!target) {
    return {
      ok: false,
      fileName: '',
      message: '내보낼 부품을 찾을 수 없습니다.',
    };
  }

  const referencedShapeIds = new Set<string>();
  if (target.productImageId) referencedShapeIds.add(target.productImageId);
  if (target.heatImageId) referencedShapeIds.add(target.heatImageId);
  (target.heatEntries || []).forEach((h) => {
    if (h.imageId) referencedShapeIds.add(h.imageId);
  });

  const relevantShapes = (data.shapes || []).filter((s) => referencedShapeIds.has(s.id));
  const validShapeIds = new Set(
    relevantShapes.filter((s) => Boolean(s.id && s.dataUrl)).map((s) => s.id)
  );

  // Deduplicate inline data URLs when the matching ShapeAsset is included
  const stripProductUrl = Boolean(
    target.productImageId && validShapeIds.has(target.productImageId) && target.productImageUrl
  );
  const stripHeatUrl = Boolean(
    target.heatImageId && validShapeIds.has(target.heatImageId) && target.heatImageUrl
  );
  const compactHeatEntries = (target.heatEntries || []).map((h) =>
    h.imageId && validShapeIds.has(h.imageId) && h.imageUrl ? { ...h, imageUrl: '' } : h
  );

  const compactPart: GearPart = {
    ...target,
    productImageUrl: stripProductUrl ? '' : target.productImageUrl,
    heatImageUrl: stripHeatUrl ? '' : target.heatImageUrl,
    heatEntries: compactHeatEntries,
  };

  const partProjectKey = (target.project || '').trim().toLowerCase();
  const partModuleKey = (target.moduleName || '').trim().toLowerCase();
  const matchingProjects = (data.projects || []).filter(
    (p) => p.name.trim().toLowerCase() === partProjectKey
  );
  const matchingModules = (data.modules || []).filter(
    (m) => m.name.trim().toLowerCase() === partModuleKey
  );

  const stamp = getDateStamp();
  const labelPart = sanitizeFileSegment(
    [target.partNumber, target.gearName].filter(Boolean).join('_') || target.id
  );
  const fileName = `A.GEAR_부품_${labelPart}_${stamp}.json`;

  const payload: PartJsonExportPayload = {
    format: 'agear-part-json',
    version: 1,
    exportedAt: new Date().toISOString(),
    part: compactPart,
    gears: [compactPart],
    projects: matchingProjects,
    modules: matchingModules,
    shapes: relevantShapes,
    settings: {
      diameterLineStyles: data.settings.diameterLineStyles,
      pinStyleSettings: data.settings.pinStyleSettings,
    },
  };

  triggerJsonDownload(payload, fileName);

  const displayTitle = target.partNumber
    ? `[${target.partNumber}] ${target.gearName}`
    : target.gearName;

  return {
    ok: true,
    fileName,
    message: `"${displayTitle}" 부품 데이터를 ${fileName} 파일로 내보냈습니다.`,
  };
}

/**
 * Parses and validates a Single-Part `.json` file (`agear-part-json` or bare GearPart),
 * a Modeling-only `.json` file (`agear-modeling-json`),
 * or a full A.GEAR workspace backup `.json` file.
 */
export function parseModelingJsonText(
  rawText: string
): { ok: true; payload: ParsedModelingJsonImport } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'JSON 파일 형식이 올바르지 않습니다. 파일 내용을 확인해 주세요.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: '유효한 A.GEAR 부품 또는 모델링 .json 파일이 아닙니다.',
    };
  }

  const obj = parsed as Record<string, unknown>;

  // Support single-part wrapper (`part` field), standard `gears` array, or bare GearPart object
  let rawGearsList: unknown[] | null = null;
  let isSinglePartFormat = false;

  if (obj.format === 'agear-part-json') {
    isSinglePartFormat = true;
    if (obj.part && typeof obj.part === 'object' && !Array.isArray(obj.part)) {
      rawGearsList = [obj.part];
    } else if (Array.isArray(obj.gears) && obj.gears.length > 0) {
      rawGearsList = [obj.gears[0]];
    }
  } else if (Array.isArray(obj.gears)) {
    rawGearsList = obj.gears;
  } else if (obj.part && typeof obj.part === 'object' && !Array.isArray(obj.part)) {
    isSinglePartFormat = true;
    rawGearsList = [obj.part];
  } else if (
    typeof obj.gearName === 'string' &&
    (typeof obj.specs === 'object' || Array.isArray(obj.subGears))
  ) {
    isSinglePartFormat = true;
    rawGearsList = [obj];
  }

  if (!rawGearsList) {
    return {
      ok: false,
      error: '유효한 A.GEAR 부품 또는 모델링 .json 파일이 아닙니다. (부품 데이터 없음)',
    };
  }

  const gears = normalizeImportedGears(rawGearsList);
  const projects = normalizeNamedOptions(obj.projects, 'projects');
  const modules = normalizeNamedOptions(obj.modules, 'modules');
  const shapes = normalizeShapes(obj.shapes);

  const settingsObj =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : null;
  const diameterLineStyles =
    settingsObj?.diameterLineStyles && typeof settingsObj.diameterLineStyles === 'object'
      ? (settingsObj.diameterLineStyles as DiameterLineStyleMap)
      : undefined;
  const pinStyleSettings =
    settingsObj?.pinStyleSettings && typeof settingsObj.pinStyleSettings === 'object'
      ? sanitizePinStyleSettings(settingsObj.pinStyleSettings)
      : undefined;

  const initialSimTab =
    typeof obj.initialSimTab === 'string' && (VALID_SIM_TABS as string[]).includes(obj.initialSimTab)
      ? (obj.initialSimTab as SimSubTab)
      : undefined;
  const initialSelectedGearId =
    typeof obj.initialSelectedGearId === 'string' ? obj.initialSelectedGearId : undefined;
  const exportedAt = typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined;

  const sourceFormat: 'part-json' | 'modeling-json' | 'workspace-backup' = isSinglePartFormat
    ? 'part-json'
    : obj.format === 'agear-modeling-json' || (!Array.isArray(obj.basicItems) && !Array.isArray(obj.mfgItems))
      ? 'modeling-json'
      : 'workspace-backup';

  return {
    ok: true,
    payload: {
      gears,
      projects,
      modules,
      shapes,
      diameterLineStyles,
      pinStyleSettings,
      initialSimTab,
      initialSelectedGearId,
      exportedAt,
      sourceFormat,
    },
  };
}

/**
 * Applies imported Modeling JSON data onto existing AppData without touching
 * BASIC/MFG/REF documents or security/cloud settings.
 * Supports:
 * - `'replace'`: replaces entire modeling gears list
 * - `'merge'`: appends imported parts to existing gears list (auto-deduplicating IDs)
 * - `'replace-part'`: overwrites a specific existing part (`targetGearId`) in-place using the first imported part
 */
export function applyModelingJsonToAppData(
  prev: AppData,
  imported: ParsedModelingJsonImport,
  mode: 'replace' | 'merge' | 'replace-part',
  targetGearId?: string
): {
  nextData: AppData;
  nextSelectedGearId: string;
  importedCount: number;
  updatedPartName?: string;
} {
  // Merge shapes by id so BASIC/MFG drawings are never lost while imported gear images work
  const shapeMap = new Map<string, ShapeAsset>();
  (prev.shapes || []).forEach((s) => shapeMap.set(s.id, s));
  (imported.shapes || []).forEach((s) => shapeMap.set(s.id, s));
  const mergedShapes = Array.from(shapeMap.values());

  let nextGears: GearPart[];
  let nextSelectedGearId = '';
  let importedCount = imported.gears.length;
  let updatedPartName: string | undefined;

  if (mode === 'replace-part' && targetGearId && imported.gears.length > 0) {
    const incoming = imported.gears[0];
    const hasTarget = prev.gears.some((g) => g.id === targetGearId);
    if (hasTarget) {
      const remappedSubGears = Array.isArray(incoming.subGears)
        ? incoming.subGears.map((el, sIdx) => ({
            ...el,
            id: el.id || `${targetGearId}-g${sIdx + 1}`,
          }))
        : undefined;
      const replacedPart: GearPart = {
        ...incoming,
        id: targetGearId,
        subGears: remappedSubGears,
      };
      nextGears = prev.gears.map((g) => (g.id === targetGearId ? replacedPart : g));
      nextSelectedGearId = targetGearId;
      importedCount = 1;
      updatedPartName = replacedPart.partNumber
        ? `[${replacedPart.partNumber}] ${replacedPart.gearName}`
        : replacedPart.gearName;
    } else {
      // Fallback to merge if targetGearId no longer exists
      const existingIds = new Set(prev.gears.map((g) => g.id));
      const newId = existingIds.has(incoming.id) ? `gear-imp-${Date.now()}-0` : incoming.id;
      const addedPart: GearPart = { ...incoming, id: newId };
      nextGears = [...prev.gears, addedPart];
      nextSelectedGearId = newId;
      importedCount = 1;
      updatedPartName = addedPart.gearName;
    }
  } else if (mode === 'replace') {
    nextGears = imported.gears;
    const preferred = imported.initialSelectedGearId;
    nextSelectedGearId =
      preferred && nextGears.some((g) => g.id === preferred)
        ? preferred
        : nextGears[0]?.id || '';
  } else {
    const existingIds = new Set(prev.gears.map((g) => g.id));
    const stamp = Date.now();
    const appendedGears = imported.gears.map((g, idx) => {
      if (!existingIds.has(g.id)) {
        existingIds.add(g.id);
        return g;
      }
      const newId = `gear-imp-${stamp}-${idx}`;
      existingIds.add(newId);
      const remappedSubGears = Array.isArray(g.subGears)
        ? g.subGears.map((el, sIdx) => ({ ...el, id: `${newId}-g${sIdx + 1}` }))
        : undefined;
      return {
        ...g,
        id: newId,
        subGears: remappedSubGears,
      };
    });
    nextGears = [...prev.gears, ...appendedGears];
    nextSelectedGearId = appendedGears[0]?.id || prev.gears[0]?.id || '';
    if (appendedGears.length === 1) {
      const p = appendedGears[0];
      updatedPartName = p.partNumber ? `[${p.partNumber}] ${p.gearName}` : p.gearName;
    }
  }

  const nextProjects = mergeNamedOptions(
    prev.projects,
    imported.projects,
    nextGears,
    'project',
    'projects'
  );
  const nextModules = mergeNamedOptions(
    prev.modules,
    imported.modules,
    nextGears,
    'moduleName',
    'modules'
  );

  // For single-part replace/merge, keep workspace global visual settings intact unless full modeling replace
  const shouldApplyVisualSettings =
    mode === 'replace' && Boolean(imported.diameterLineStyles || imported.pinStyleSettings);

  const nextData = rehydrateWorkspaceImages({
    ...prev,
    gears: nextGears,
    projects: nextProjects,
    modules: nextModules,
    shapes: mergedShapes,
    settings: shouldApplyVisualSettings
      ? {
          ...prev.settings,
          ...(imported.diameterLineStyles
            ? { diameterLineStyles: imported.diameterLineStyles }
            : {}),
          ...(imported.pinStyleSettings
            ? { pinStyleSettings: imported.pinStyleSettings }
            : {}),
        }
      : prev.settings,
  });

  return {
    nextData,
    nextSelectedGearId,
    importedCount,
    updatedPartName,
  };
}
