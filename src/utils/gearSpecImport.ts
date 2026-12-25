import * as XLSX from 'xlsx';
import {
  BevelGearSpecs,
  GearDesignSpecs,
  GearFineTuneSpecs,
  GearFineTuneTolerances,
  GearType,
} from '../types/gear';
import { calculateGearMetrics } from './gearMath';
import { evaluateMathExpression } from './mathEval';

export type ImportSequenceMode = 'auto' | 'detailSequence' | 'basicSequence';

export interface ParsedMatchedItem {
  key: string;
  section:
    | '기어종류'
    | '기본 정보'
    | '치형 세부'
    | '전위량 상세'
    | '두께 측정'
    | '베벨 원추·치수'
    | '베벨 가공·공차';
  label: string;
  valueDisplay: string;
  tolDisplay?: string;
}

export interface ParsedGearImport {
  gearType?: GearType;
  basicSpecs: Partial<GearDesignSpecs>;
  bevelSpecs?: Partial<BevelGearSpecs>;
  fineTune: Partial<GearFineTuneSpecs>;
  fineTuneTolerances: GearFineTuneTolerances;
  matchedItems: ParsedMatchedItem[];
  unmatchedLines: string[];
}

export const DETAIL_SEQUENCE_ORDER: Array<{
  key: keyof GearFineTuneSpecs;
  label: string;
  allowZero?: boolean;
}> = [
  { key: 'rootDia', label: '치저경' },
  { key: 'tif', label: 'TIF' },
  { key: 'sap', label: 'SAP (Form dia)' },
  { key: 'outerDia', label: '수정경' },
  { key: 'tipDia', label: 'TIP Dia' },
  { key: 'ca', label: 'Ca', allowZero: true },
  { key: 'cb', label: 'Cb', allowZero: true },
  { key: 'profileCrown', label: '프로파일 크라운 (Cα)', allowZero: true },
  { key: 'leadCrown', label: '리드 크라운 (Cβ)', allowZero: true },
  { key: 'overPin', label: 'Pin dia' },
  { key: 'spanWk', label: '걸치기' },
];

export const BASIC_SEQUENCE_ORDER: Array<{
  kind: 'spec' | 'fineTune';
  key: keyof GearDesignSpecs | keyof GearFineTuneSpecs;
  label: string;
}> = [
  { kind: 'spec', key: 'module', label: '모듈 (m)' },
  { kind: 'spec', key: 'teeth', label: '잇수 (z)' },
  { kind: 'spec', key: 'pressureAngle', label: '압력각 (α)' },
  { kind: 'spec', key: 'helixAngle', label: '비틀림각 (β)' },
  { kind: 'fineTune', key: 'gearDepth', label: '치고 (depth)' },
  { kind: 'spec', key: 'faceWidth', label: '치폭 (b)' },
  { kind: 'spec', key: 'boreDiameter', label: '축내경' },
];

type FieldDef =
  | {
      kind: 'gearType';
      key: 'gearType';
      label: string;
      section: ParsedMatchedItem['section'];
      aliases: string[];
    }
  | {
      kind: 'spec';
      key: keyof GearDesignSpecs;
      label: string;
      section: ParsedMatchedItem['section'];
      aliases: string[];
      roundInt?: boolean;
    }
  | {
      kind: 'fineTune';
      key: keyof GearFineTuneSpecs;
      label: string;
      section: ParsedMatchedItem['section'];
      aliases: string[];
      allowZero?: boolean;
    };

const FIELD_DEFS: FieldDef[] = [
  {
    kind: 'gearType',
    key: 'gearType',
    label: '기어종류',
    section: '기어종류',
    aliases: ['기어종류', '기어타입', '종류', 'geartype', 'type'],
  },
  {
    kind: 'spec',
    key: 'module',
    label: '모듈 (m)',
    section: '기본 정보',
    aliases: ['모듈', 'module', 'normalmodule', 'mn', 'm'],
  },
  {
    kind: 'spec',
    key: 'teeth',
    label: '잇수 (z)',
    section: '기본 정보',
    aliases: ['잇수', '치수', 'numberofteeth', 'teeth', 'z1', 'z'],
    roundInt: true,
  },
  {
    kind: 'spec',
    key: 'pressureAngle',
    label: '압력각 (α)',
    section: '기본 정보',
    aliases: ['압력각', 'pressureangle', 'alpha', 'α', 'pa'],
  },
  {
    kind: 'spec',
    key: 'helixAngle',
    label: '비틀림각 (β)',
    section: '기본 정보',
    aliases: ['비틀림각', '헬리컬각', 'helixangle', 'helix', 'beta', 'β'],
  },
  {
    kind: 'spec',
    key: 'faceWidth',
    label: '치폭 (b)',
    section: '기본 정보',
    aliases: ['치폭', 'facewidth', 'width', 'b'],
  },
  {
    kind: 'spec',
    key: 'boreDiameter',
    label: '축내경',
    section: '기본 정보',
    aliases: ['축내경', '내경', '외경dout', 'dout', 'borediameter', 'bore'],
  },
  {
    kind: 'spec',
    key: 'profileShift',
    label: '전위계수 (x)',
    section: '기본 정보',
    aliases: ['전위계수', '전위', 'profileshift', 'shift', 'x'],
  },
  {
    kind: 'spec',
    key: 'backlash',
    label: '백래시 (jt)',
    section: '기본 정보',
    aliases: ['백래시', 'backlash', 'jt'],
  },
  {
    kind: 'spec',
    key: 'addendumCoef',
    label: '이끝계수 (ha*)',
    section: '기본 정보',
    aliases: ['이끝계수', 'ha*', 'addendumcoef'],
  },
  {
    kind: 'spec',
    key: 'dedendumCoef',
    label: '이뿌리계수 (hf*)',
    section: '기본 정보',
    aliases: ['이뿌리계수', 'hf*', 'dedendumcoef'],
  },
  {
    kind: 'spec',
    key: 'mateTeeth',
    label: '상대 잇수 (z₂)',
    section: '기본 정보',
    aliases: ['상대잇수', 'mateteeth', 'z2'],
    roundInt: true,
  },
  {
    kind: 'spec',
    key: 'shaftAngle',
    label: '축교차각 (Σ)',
    section: '기본 정보',
    aliases: ['축교차각', 'shaftangle', 'sigma', 'Σ'],
  },
  {
    kind: 'spec',
    key: 'filletRootRadius',
    label: 'Fillet Root',
    section: '기본 정보',
    aliases: ['filletroot', 'fillet', '필렛루트', '이뿌리필렛', 'rf'],
  },
  {
    kind: 'fineTune',
    key: 'gearDepth',
    label: '치고 (h)',
    section: '전위량 상세',
    aliases: ['치고', '전치높이', 'geardepth', 'depth', 'wholedpeth', 'wholedepth', 'h'],
  },
  {
    kind: 'fineTune',
    key: 'rootDia',
    label: '치저경',
    section: '치형 세부',
    aliases: ['치저경', '이뿌리경', '이뿌리원', 'rootdia', 'rootdiameter', 'root', 'df', 'd_f', '대경'],
  },
  {
    kind: 'fineTune',
    key: 'tif',
    label: 'TIF',
    section: '치형 세부',
    aliases: ['tif', 'trueinvoluteform', '유효인볼루트경', '유효인볼루트', 'dtif'],
  },
  {
    kind: 'fineTune',
    key: 'sap',
    label: 'SAP (Form dia)',
    section: '치형 세부',
    aliases: [
      'sap',
      'formdia',
      'formdiameter',
      'sapform',
      'sapformdia',
      '폼경',
      '폼지름',
      '물림시작경',
      'startofactiveprofile',
      'dsap',
      'sapdia',
      'sapdiameter',
      'dff',
      'dfa',
    ],
  },
  {
    kind: 'fineTune',
    key: 'outerDia',
    label: '수정경',
    section: '치형 세부',
    aliases: ['수정경', 'outerdia', 'moddia', 'outer', 'od'],
  },
  {
    kind: 'fineTune',
    key: 'tipDia',
    label: 'TIP Dia',
    section: '치형 세부',
    aliases: ['tipdia', 'tipdiameter', 'tip', '이끝경', '이끝원', 'da', 'd_a', '소경'],
  },
  {
    kind: 'fineTune',
    key: 'ca',
    label: 'Ca',
    section: '치형 세부',
    aliases: ['ca', 'cα', '치형수정량', '치형수정', 'profilerelief'],
    allowZero: true,
  },
  {
    kind: 'fineTune',
    key: 'cb',
    label: 'Cb',
    section: '치형 세부',
    aliases: ['cb', 'cβ', '치선수정량', '치선수정'],
    allowZero: true,
  },
  {
    kind: 'fineTune',
    key: 'profileCrown',
    label: '프로파일 크라운 (Cα)',
    section: '치형 세부',
    aliases: ['프로파일크라운', '프로파일cα', 'profilecrown', 'profilecrowning'],
    allowZero: true,
  },
  {
    kind: 'fineTune',
    key: 'leadCrown',
    label: '리드 크라운 (Cβ)',
    section: '치형 세부',
    aliases: ['리드크라운', '리드cβ', 'leadcrown', 'leadcrowning', 'crowning'],
    allowZero: true,
  },
  {
    kind: 'fineTune',
    key: 'overPin',
    label: 'Pin dia (M)',
    section: '치형 세부',
    aliases: ['pindia', '오버핀', '핀간', '핀간거리', 'overpin', 'mop', 'mbp', 'mri', 'pinmeasurement'],
  },
  {
    kind: 'fineTune',
    key: 'spanWk',
    label: '걸치기 (Wk)',
    section: '치형 세부',
    aliases: ['걸치기', '걸치기이두께', 'span', 'wk', 'w_k', 'basetangent'],
  },
  {
    kind: 'fineTune',
    key: 'addendum',
    label: 'Addendum (ha)',
    section: '전위량 상세',
    aliases: ['addendum', 'adendem', '이끝높이', 'ha'],
  },
  {
    kind: 'fineTune',
    key: 'dedendum',
    label: 'Dedendum (hf)',
    section: '전위량 상세',
    aliases: ['dedendum', 'dedendem', '이뿌리높이', 'hf'],
  },
  {
    kind: 'fineTune',
    key: 'toothThickness',
    label: '이두께 (s/e)',
    section: '전위량 상세',
    aliases: ['이두께', '기준원이두께', '이홈폭', 'tooththickness', 'thickness', 'spacewidth', 's', 'e'],
  },
  {
    kind: 'fineTune',
    key: 'measurePinDia',
    label: '기준핀 (dp)',
    section: '두께 측정',
    aliases: ['기준핀', '권장핀', '핀경', '핀지름', 'measurepin', 'pindiameter', 'dp', 'd_p', 'pin'],
  },
];

function normalizeKeyToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[\s_.\-:/\\[\]]+/g, '')
    .trim();
}

function matchFieldDef(rawLabel: string): FieldDef | null {
  const normFull = rawLabel
    .toLowerCase()
    .replace(/[\s_.\-:/\\()[\]]+/g, '')
    .trim();
  const normNoParen = normalizeKeyToken(rawLabel);

  if (!normFull && !normNoParen) return null;

  // Exact alias match first
  for (const def of FIELD_DEFS) {
    for (const alias of def.aliases) {
      const aNorm = alias.toLowerCase().replace(/[\s_.\-:/\\()[\]]+/g, '');
      if (normNoParen === aNorm || normFull === aNorm) {
        return def;
      }
    }
  }

  // StartsWith / includes match for longer labels (avoid matching 1-char aliases loosely)
  for (const def of FIELD_DEFS) {
    for (const alias of def.aliases) {
      const aNorm = alias.toLowerCase().replace(/[\s_.\-:/\\()[\]]+/g, '');
      if (aNorm.length >= 2 && (normNoParen.includes(aNorm) || normFull.includes(aNorm))) {
        return def;
      }
    }
  }

  return null;
}

function parseGearTypeValue(val: string): GearType | undefined {
  const t = val.toLowerCase().replace(/\s+/g, '');
  if (t.includes('인볼루트') || t.includes('involute') || t.includes('spur') || t.includes('helical')) {
    return '인볼루트';
  }
  if (t.includes('스플라인(in)') || t.includes('내접') || t.includes('internal')) {
    return '스플라인(IN)';
  }
  if (t.includes('스플라인') || t.includes('외접') || t.includes('spline')) {
    return '스플라인(EX)';
  }
  if (t.includes('베벨') || t.includes('bevel')) {
    return '베벨기어';
  }
  return undefined;
}

function parseNumericToken(raw: string): number | null {
  const cleaned = raw
    .replace(/,/g, '')
    .replace(/(mm|deg|°|inch|in|ea|teeth)$/i, '')
    .trim();
  if (!cleaned) return null;
  const evaluated = evaluateMathExpression(cleaned);
  return evaluated !== null && Number.isFinite(evaluated) ? evaluated : null;
}

function parseInlineTolerance(raw: string): { min?: string; max?: string } | null {
  const t = raw.trim();
  if (!t) return null;
  // ±0.015 or +/-0.015
  const symMatch = t.match(/^(?:±|\+\/-)\s*([0-9]*\.?[0-9]+)$/);
  if (symMatch) {
    return { min: `-${symMatch[1]}`, max: `+${symMatch[1]}` };
  }
  // +0.02/-0.01 or -0.010 ~ +0.020 or -0.010 / +0.020
  const pairMatch = t.match(/^([+\-]?\d*\.?\d+)\s*(?:\/|~|,)\s*([+\-]?\d*\.?\d+)$/);
  if (pairMatch) {
    const a = Number(pairMatch[1]);
    const b = Number(pairMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a > b) {
      return { min: pairMatch[2], max: pairMatch[1] };
    }
    return { min: pairMatch[1], max: pairMatch[2] };
  }
  return null;
}

export function parseClipboardGrid(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      if (line.includes('\t')) {
        return line.split('\t').map((c) => c.trim());
      }
      if (line.includes(',')) {
        return line.split(',').map((c) => c.trim());
      }
      return [line.trim()];
    });
}

function splitRowCells(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim());
  }
  if (line.includes(',')) {
    return line.split(',').map((c) => c.trim());
  }
  if (line.includes('=')) {
    const idx = line.indexOf('=');
    return [line.slice(0, idx).trim(), ...line.slice(idx + 1).trim().split(/\s+/)];
  }
  if (line.includes(':')) {
    const idx = line.indexOf(':');
    return [line.slice(0, idx).trim(), ...line.slice(idx + 1).trim().split(/\s+/)];
  }
  // Space-separated fallback: keep label prefix before first numeric token
  const tokens = line.trim().split(/\s+/);
  const firstNumIdx = tokens.findIndex((tok) => parseNumericToken(tok) !== null || /^[±+\-]/.test(tok));
  if (firstNumIdx > 0) {
    return [tokens.slice(0, firstNumIdx).join(' '), ...tokens.slice(firstNumIdx)];
  }
  return tokens;
}

export function parseGearSpecRows(
  rows: string[][],
  mode: ImportSequenceMode = 'auto'
): ParsedGearImport {
  const basicSpecs: Partial<GearDesignSpecs> = {};
  const fineTune: Partial<GearFineTuneSpecs> = {};
  const fineTuneTolerances: GearFineTuneTolerances = {};
  const matchedItems: ParsedMatchedItem[] = [];
  const unmatchedLines: string[] = [];
  let gearType: GearType | undefined;

  const upsertMatch = (item: ParsedMatchedItem) => {
    const idx = matchedItems.findIndex((m) => m.key === item.key);
    if (idx >= 0) matchedItems[idx] = item;
    else matchedItems.push(item);
  };

  if (mode === 'detailSequence') {
    let seqIdx = 0;
    for (const cells of rows) {
      if (seqIdx >= DETAIL_SEQUENCE_ORDER.length) break;
      const cleanCells = cells.map((c) => c.trim());
      if (cleanCells.every((c) => !c)) continue;

      // Skip header row if first cell is non-numeric label and second is non-numeric header
      const firstNum = parseNumericToken(cleanCells[0]);
      const secondNum = cleanCells[1] !== undefined ? parseNumericToken(cleanCells[1]) : null;
      if (firstNum === null && secondNum === null) continue;

      const field = DETAIL_SEQUENCE_ORDER[seqIdx];
      // Support either [val, min, max] or [label, val, min, max]
      const valIdx = firstNum !== null ? 0 : 1;
      const val = parseNumericToken(cleanCells[valIdx] || '');
      const minRaw = cleanCells[valIdx + 1]?.trim();
      const maxRaw = cleanCells[valIdx + 2]?.trim();

      if (val !== null && (field.allowZero ? val >= 0 : val > 0)) {
        fineTune[field.key] = val;
      }
      const tolObj: { min?: string; max?: string } = {};
      if (minRaw) {
        const inline = parseInlineTolerance(minRaw);
        if (inline) {
          if (inline.min) tolObj.min = inline.min;
          if (inline.max) tolObj.max = inline.max;
        } else {
          tolObj.min = minRaw.slice(0, 24);
        }
      }
      if (maxRaw) {
        tolObj.max = maxRaw.slice(0, 24);
      }
      if (tolObj.min || tolObj.max) {
        fineTuneTolerances[field.key] = tolObj;
      }

      if (val !== null || tolObj.min || tolObj.max) {
        upsertMatch({
          key: field.key,
          section: '치형 세부',
          label: field.label,
          valueDisplay: val !== null ? String(val) : '(공차만)',
          tolDisplay:
            tolObj.min || tolObj.max ? `${tolObj.min || '-'} ~ ${tolObj.max || '-'}` : undefined,
        });
      }
      seqIdx++;
    }
    return { gearType, basicSpecs, fineTune, fineTuneTolerances, matchedItems, unmatchedLines };
  }

  if (mode === 'basicSequence') {
    let seqIdx = 0;
    for (const cells of rows) {
      if (seqIdx >= BASIC_SEQUENCE_ORDER.length) break;
      const cleanCells = cells.map((c) => c.trim()).filter(Boolean);
      if (cleanCells.length === 0) continue;
      const num = parseNumericToken(cleanCells[0]) ?? parseNumericToken(cleanCells[1] || '');
      if (num === null) continue;

      const target = BASIC_SEQUENCE_ORDER[seqIdx];
      if (target.kind === 'spec') {
        const sKey = target.key as keyof GearDesignSpecs;
        const finalVal = sKey === 'teeth' ? Math.round(num) : num;
        (basicSpecs as Record<string, unknown>)[sKey] = finalVal;
      } else {
        const fKey = target.key as keyof GearFineTuneSpecs;
        if (num > 0) fineTune[fKey] = num;
      }
      upsertMatch({
        key: String(target.key),
        section: '기본 정보',
        label: target.label,
        valueDisplay: String(num),
      });
      seqIdx++;
    }
    return { gearType, basicSpecs, fineTune, fineTuneTolerances, matchedItems, unmatchedLines };
  }

  // Auto mode (label-based recognition)
  for (const rawCells of rows) {
    const cells = rawCells.map((c) => c.trim());
    if (cells.every((c) => !c)) continue;

    let labelIdx = 0;
    let def = matchFieldDef(cells[0]);
    if (!def && cells.length >= 3) {
      const secondDef = matchFieldDef(cells[1]);
      if (secondDef) {
        def = secondDef;
        labelIdx = 1;
      }
    }

    if (!def) {
      // Skip obvious table header lines silently
      const joined = cells.join(' ').toLowerCase();
      if (
        joined.includes('항목') ||
        joined.includes('세부재원') ||
        joined.includes('치형 세부') ||
        joined.includes('기준값') ||
        joined.includes('구분')
      ) {
        continue;
      }
      unmatchedLines.push(cells.filter(Boolean).join(' | '));
      continue;
    }

    if (def.kind === 'gearType') {
      const gt = parseGearTypeValue(cells.slice(labelIdx + 1).join(' '));
      if (gt) {
        gearType = gt;
        upsertMatch({
          key: 'gearType',
          section: '기어종류',
          label: '기어종류',
          valueDisplay: gt,
        });
      }
      continue;
    }

    const valCell = cells[labelIdx + 1] || '';
    const numVal = parseNumericToken(valCell);

    if (def.kind === 'spec') {
      if (numVal !== null) {
        const finalVal = def.roundInt ? Math.round(numVal) : numVal;
        (basicSpecs as Record<string, unknown>)[def.key] = finalVal;
        upsertMatch({
          key: String(def.key),
          section: def.section,
          label: def.label,
          valueDisplay: String(finalVal),
        });
      }
      continue;
    }

    // fineTune field: also extract optional min/max tolerances from next columns or inline
    let tolObj: { min?: string; max?: string } | undefined;
    const c2 = cells[labelIdx + 2]?.trim();
    const c3 = cells[labelIdx + 3]?.trim();

    if (c2 || c3) {
      tolObj = {};
      if (c2) {
        const inline = !c3 ? parseInlineTolerance(c2) : null;
        if (inline) {
          tolObj = inline;
        } else {
          tolObj.min = c2.slice(0, 24);
        }
      }
      if (c3) {
        tolObj.max = c3.slice(0, 24);
      }
    } else if (valCell) {
      const parenMatch = valCell.match(/\(([^)]+)\)/);
      if (parenMatch) {
        tolObj = parseInlineTolerance(parenMatch[1]) || undefined;
      }
    }

    const validVal =
      numVal !== null && (def.allowZero ? numVal >= 0 : numVal > 0);
    if (validVal && numVal !== null) {
      fineTune[def.key] = numVal;
    }
    if (tolObj && (tolObj.min || tolObj.max)) {
      fineTuneTolerances[def.key] = tolObj;
    }
    if (validVal || (tolObj && (tolObj.min || tolObj.max))) {
      upsertMatch({
        key: String(def.key),
        section: def.section,
        label: def.label,
        valueDisplay: validVal && numVal !== null ? String(numVal) : '(공차만)',
        tolDisplay:
          tolObj && (tolObj.min || tolObj.max)
            ? `${tolObj.min || '-'} ~ ${tolObj.max || '-'}`
            : undefined,
      });
    }
  }

  return {
    gearType,
    basicSpecs,
    fineTune,
    fineTuneTolerances,
    matchedItems,
    unmatchedLines,
  };
}

export function parseGearSpecText(
  rawText: string,
  mode: ImportSequenceMode = 'auto'
): ParsedGearImport {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  const rows = lines.map((line) => splitRowCells(line));
  return parseGearSpecRows(rows, mode);
}

export async function readExcelFileToSheets(file: File): Promise<{
  sheetNames: string[];
  sheets: Record<string, string[][]>;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheets: Record<string, string[][]> = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
    });
    sheets[name] = rawRows.map((r) =>
      (Array.isArray(r) ? r : []).map((cell) =>
        cell === null || cell === undefined ? '' : String(cell).trim()
      )
    );
  }
  return { sheetNames: wb.SheetNames, sheets };
}

export function downloadGearSpecTemplate(
  gearName: string,
  gearType: GearType,
  specs: GearDesignSpecs
) {
  const metrics = calculateGearMetrics(gearType, specs);
  const tol = specs.fineTuneTolerances || {};
  const ft = specs.fineTune || {};

  const getTol = (key: keyof GearFineTuneSpecs) => {
    const raw = tol[key] as { min?: string; max?: string } | string | undefined;
    if (!raw) return ['', ''];
    if (typeof raw === 'string') return [raw, ''];
    return [raw.min || '', raw.max || ''];
  };

  const rows: Array<Array<string | number>> = [
    ['구분', '항목명', '기준값 / 치수', '공차 min', '공차 max', '비고'],
    ['기어종류', '기어종류', gearType, '', '', '인볼루트 / 스플라인(EX) / 스플라인(IN) / 베벨기어'],
    ['기본 정보', '모듈 (m)', specs.module, '', '', 'mm'],
    ['기본 정보', '잇수 (z)', specs.teeth, '', '', 'ea'],
    ['기본 정보', '압력각 (α)', specs.pressureAngle, '', '', 'deg'],
    ['기본 정보', '비틀림각 (β)', specs.helixAngle, '', '', 'deg'],
    ['기본 정보', '치폭 (b)', specs.faceWidth, '', '', 'mm'],
    ['기본 정보', '축내경', specs.boreDiameter, '', '', 'mm'],
    ['기본 정보', 'Fillet Root', specs.filletRootRadius ?? Number(metrics.filletRootRadius.toFixed(3)), '', '', 'mm'],
    ['기본 정보', '전위계수 (x)', specs.profileShift, '', '', ''],
    ['기본 정보', '백래시 (jt)', specs.backlash, '', '', 'mm'],
    ['치형 세부', '치저경', ft.rootDia ?? Number(metrics.rootDiameter.toFixed(3)), ...getTol('rootDia'), 'mm'],
    ['치형 세부', 'TIF', ft.tif ?? Number(metrics.formDiameter.toFixed(3)), ...getTol('tif'), 'mm'],
    ['치형 세부', 'SAP (Form dia)', ft.sap ?? Number(metrics.sapDiameter.toFixed(3)), ...getTol('sap'), 'mm'],
    ['치형 세부', '수정경', ft.outerDia ?? Number(metrics.outerDiameter.toFixed(3)), ...getTol('outerDia'), 'mm'],
    ['치형 세부', 'TIP Dia', ft.tipDia ?? Number(metrics.tipDiameter.toFixed(3)), ...getTol('tipDia'), 'mm'],
    ['치형 세부', 'Ca', ft.ca ?? metrics.ca, ...getTol('ca'), 'mm'],
    ['치형 세부', 'Cb', ft.cb ?? metrics.cb, ...getTol('cb'), 'mm'],
    ['치형 세부', '프로파일 크라운', ft.profileCrown ?? metrics.profileCrown, ...getTol('profileCrown'), 'mm'],
    ['치형 세부', '리드 크라운', ft.leadCrown ?? metrics.leadCrown, ...getTol('leadCrown'), 'mm'],
    ['치형 세부', 'Pin dia', ft.overPin ?? Number(metrics.overPinMeasurement.toFixed(4)), ...getTol('overPin'), 'mm'],
    ['치형 세부', '걸치기', ft.spanWk ?? Number(metrics.baseTangentLengthWk.toFixed(4)), ...getTol('spanWk'), 'mm'],
    ['전위량 상세', '치고 (h)', ft.gearDepth ?? Number(metrics.gearDepth.toFixed(3)), '', '', 'mm'],
    ['전위량 상세', 'Addendum', ft.addendum ?? Number(metrics.addendum.toFixed(3)), '', '', 'mm'],
    ['전위량 상세', 'Dedendum', ft.dedendum ?? Number(metrics.dedendum.toFixed(3)), '', '', 'mm'],
    ['전위량 상세', '이두께', ft.toothThickness ?? Number(metrics.toothThickness.toFixed(4)), '', '', 'mm'],
    ['두께 측정', '기준핀', ft.measurePinDia ?? Number(metrics.measurePinDia.toFixed(3)), '', '', 'mm'],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, ws, '기어제원');
  const safeName = (gearName || 'gear').replace(/[^\w가-힣-]+/g, '_');
  XLSX.writeFile(wb, `A.GEAR_${safeName}_입력양식.xlsx`);
}
