import {
  DiameterLinePattern,
  DiameterLineStyle,
  DiameterLineStyleMap,
  GearDiameterLineKey,
  GearFeatureFocusKey,
} from '../types/gear';

export const DEFAULT_DIAMETER_LINE_STYLES: DiameterLineStyleMap = {
  pcd: { color: '#0891b2', width: 1.0, pattern: 'dashed', visible: true },
  bcd: { color: '#d97706', width: 0.9, pattern: 'dotted', visible: true },
  rootDia: { color: '#64748b', width: 0.8, pattern: 'solid', visible: true },
  tif: { color: '#10b981', width: 0.9, pattern: 'dashed', visible: true },
  sap: { color: '#8b5cf6', width: 0.9, pattern: 'dotted', visible: true },
  outerDia: { color: '#ec4899', width: 0.9, pattern: 'dashdot', visible: false },
  tipDia: { color: '#475569', width: 0.8, pattern: 'solid', visible: true },
  overPin: { color: '#f97316', width: 1.1, pattern: 'dashdot', visible: false },
  spanWk: { color: '#0284c7', width: 1.1, pattern: 'dashed', visible: false },
  simulationBase: { color: '#2563eb', width: 1.2, pattern: 'solid', visible: true },
  simulation: { color: '#f97316', width: 1.4, pattern: 'dashed', visible: true },
};

export const DIAMETER_LINE_META: Array<{
  key: GearDiameterLineKey;
  label: string;
  symbol: string;
  desc: string;
}> = [
  { key: 'pcd', label: 'P.C.D (피치원)', symbol: 'd', desc: '기준원 / 피치원 지름' },
  { key: 'bcd', label: 'B.C.D (기초원)', symbol: 'db', desc: '인볼루트 생성 기초원 지름' },
  { key: 'rootDia', label: '치저경', symbol: 'df', desc: '이뿌리원 / 소경 (Root Dia)' },
  { key: 'tif', label: 'TIF', symbol: 'TIF', desc: '유효 인볼루트 시작 직경 (True Involute Form)' },
  { key: 'sap', label: 'SAP (Form dia)', symbol: 'dF', desc: 'Form dia / 물림 시작 직경 (SAP = Form dia)' },
  { key: 'outerDia', label: '수정경', symbol: 'OD', desc: '외경 수정 지름 (Outer / Mod)' },
  { key: 'tipDia', label: 'TIP Dia', symbol: 'da', desc: '이끝원 / 외경 (Tip Dia)' },
  { key: 'overPin', label: 'Pin dia', symbol: 'M', desc: '오버핀 / 핀간 측정원 & 게이지 핀' },
  { key: 'spanWk', label: '걸치기', symbol: 'Wk', desc: '기초원 접선 걸치기 측정선' },
  { key: 'simulationBase', label: '시뮬레이션 기존 (기준 형상)', symbol: 'BASE', desc: '공정검토 시뮬레이션 시 기존 기어 2D/3D 선 색상 · 크기 · 형식' },
  { key: 'simulation', label: '시뮬레이션 검토 (비교 형상)', symbol: 'SIM', desc: '공정검토 시뮬레이션 시 검토 기어 2D/3D 선 색상 · 크기 · 형식' },
];

export const GEAR_FEATURE_ITEMS: Array<{
  key: GearFeatureFocusKey;
  label: string;
  shortLabel: string;
  symbol: string;
}> = [
  { key: 'pcd', label: 'P.C.D', shortLabel: 'P.C.D', symbol: 'd' },
  { key: 'bcd', label: 'B.C.D', shortLabel: 'B.C.D', symbol: 'db' },
  { key: 'rootDia', label: '치저경', shortLabel: '치저경', symbol: 'df' },
  { key: 'tif', label: 'TIF', shortLabel: 'TIF', symbol: 'TIF' },
  { key: 'sap', label: 'SAP (Form dia)', shortLabel: 'SAP(Form)', symbol: 'dF' },
  { key: 'outerDia', label: '수정경', shortLabel: '수정경', symbol: 'OD' },
  { key: 'tipDia', label: 'TIP Dia', shortLabel: 'TIP', symbol: 'da' },
  { key: 'ca', label: 'Ca (치형수정)', shortLabel: 'Ca', symbol: 'Cα' },
  { key: 'cb', label: 'Cb (치선수정)', shortLabel: 'Cb', symbol: 'Cβ' },
  { key: 'profileCrown', label: '프로파일 크라운 (Cα)', shortLabel: '프로파일Cα', symbol: 'Cα' },
  { key: 'leadCrown', label: '리드 크라운 (Cβ)', shortLabel: '리드Cβ', symbol: 'Cβ' },
  { key: 'overPin', label: 'Pin dia', shortLabel: 'Pin', symbol: 'M' },
  { key: 'spanWk', label: '걸치기', shortLabel: '걸치기', symbol: 'Wk' },
];

export const LINE_PATTERN_OPTIONS: Array<{ value: DiameterLinePattern; label: string }> = [
  { value: 'solid', label: '실선 (Solid)' },
  { value: 'dashed', label: '파선 (Dashed)' },
  { value: 'dotted', label: '점선 (Dotted)' },
  { value: 'dashdot', label: '1점쇄선 (Dash-Dot)' },
];

const VALID_PATTERNS = new Set<DiameterLinePattern>(['solid', 'dashed', 'dotted', 'dashdot']);

function clampLineStyle(raw: unknown, fallback: DiameterLineStyle): DiameterLineStyle {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  const color =
    typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color)
      ? obj.color
      : fallback.color;
  const widthNum = Number(obj.width);
  const width =
    Number.isFinite(widthNum) && widthNum >= 0.3 && widthNum <= 4
      ? Math.round(widthNum * 10) / 10
      : fallback.width;
  const pattern = VALID_PATTERNS.has(obj.pattern as DiameterLinePattern)
    ? (obj.pattern as DiameterLinePattern)
    : fallback.pattern;
  const visible = typeof obj.visible === 'boolean' ? obj.visible : fallback.visible;
  return { color, width, pattern, visible };
}

export function resolveDiameterLineStyles(
  custom?: Partial<DiameterLineStyleMap> | null
): DiameterLineStyleMap {
  const out = {} as DiameterLineStyleMap;
  (Object.keys(DEFAULT_DIAMETER_LINE_STYLES) as GearDiameterLineKey[]).forEach((k) => {
    out[k] = clampLineStyle(custom?.[k], DEFAULT_DIAMETER_LINE_STYLES[k]);
  });
  return out;
}

export function getSvgDashArray(
  pattern: DiameterLinePattern,
  unitScale: number
): string | undefined {
  switch (pattern) {
    case 'dashed':
      return `${(3.4 * unitScale).toFixed(4)} ${(2.0 * unitScale).toFixed(4)}`;
    case 'dotted':
      return `${(0.95 * unitScale).toFixed(4)} ${(1.7 * unitScale).toFixed(4)}`;
    case 'dashdot':
      return `${(4.2 * unitScale).toFixed(4)} ${(1.4 * unitScale).toFixed(4)} ${(0.95 * unitScale).toFixed(4)} ${(1.4 * unitScale).toFixed(4)}`;
    case 'solid':
    default:
      return undefined;
  }
}
