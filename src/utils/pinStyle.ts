import {
  PinBadgeShape,
  PinBadgeSize,
  PinLeaderStyle,
  PinStyleSettings,
} from '../types/gear';

export const DEFAULT_PIN_STYLE_SETTINGS: PinStyleSettings = {
  badgeShape: 'circle',
  badgeSize: 'sm',
  badgeBg: '#1E3A5F',
  badgeText: '#FFFFFF',
  badgeBorder: '#FFFFFF',
  leaderColor: '#1E3A5F',
  alertColor: '#DC2626',
  leaderStyle: 'solid',
  leaderWidth: 0.6,
  showLeaderDot: true,
  showLeaderHalo: false,
};

export interface PinStylePreset {
  id: string;
  name: string;
  patch: Partial<PinStyleSettings>;
}

export const PIN_STYLE_PRESETS: PinStylePreset[] = [
  {
    id: 'navy',
    name: '기본 네이비',
    patch: {
      badgeShape: 'circle',
      badgeBg: '#1E3A5F',
      badgeText: '#FFFFFF',
      badgeBorder: '#FFFFFF',
      leaderColor: '#1E3A5F',
      alertColor: '#DC2626',
    },
  },
  {
    id: 'yellow',
    name: '고대비 옐로우',
    patch: {
      badgeShape: 'circle',
      badgeBg: '#FACC15',
      badgeText: '#111827',
      badgeBorder: '#111827',
      leaderColor: '#CA8A04',
      alertColor: '#DC2626',
    },
  },
  {
    id: 'red',
    name: '엔지니어링 레드',
    patch: {
      badgeShape: 'rounded',
      badgeBg: '#DC2626',
      badgeText: '#FFFFFF',
      badgeBorder: '#FFFFFF',
      leaderColor: '#DC2626',
      alertColor: '#991B1B',
    },
  },
  {
    id: 'blue-square',
    name: '도면 사각 블루',
    patch: {
      badgeShape: 'square',
      badgeBg: '#1D4ED8',
      badgeText: '#FFFFFF',
      badgeBorder: '#FFFFFF',
      leaderColor: '#1D4ED8',
      alertColor: '#DC2626',
    },
  },
  {
    id: 'diamond-white',
    name: '다이아몬드 화이트',
    patch: {
      badgeShape: 'diamond',
      badgeBg: '#FFFFFF',
      badgeText: '#0F172A',
      badgeBorder: '#0F172A',
      leaderColor: '#0F172A',
      alertColor: '#DC2626',
    },
  },
];

const VALID_SHAPES = new Set<PinBadgeShape>(['circle', 'rounded', 'square', 'diamond']);
const VALID_SIZES = new Set<PinBadgeSize>(['sm', 'md', 'lg']);
const VALID_LEADER_STYLES = new Set<PinLeaderStyle>(['solid', 'dashed']);

export function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function sanitizePinStyleSettings(raw: unknown): PinStyleSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PIN_STYLE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const badgeShape = VALID_SHAPES.has(obj.badgeShape as PinBadgeShape)
    ? (obj.badgeShape as PinBadgeShape)
    : DEFAULT_PIN_STYLE_SETTINGS.badgeShape;
  const badgeSize = VALID_SIZES.has(obj.badgeSize as PinBadgeSize)
    ? (obj.badgeSize as PinBadgeSize)
    : DEFAULT_PIN_STYLE_SETTINGS.badgeSize;
  const leaderStyle = VALID_LEADER_STYLES.has(obj.leaderStyle as PinLeaderStyle)
    ? (obj.leaderStyle as PinLeaderStyle)
    : DEFAULT_PIN_STYLE_SETTINGS.leaderStyle;
  const rawWidth = Number(obj.leaderWidth);
  const leaderWidth = Number.isFinite(rawWidth)
    ? Math.max(0.3, Math.min(3.0, Number(rawWidth.toFixed(1))))
    : DEFAULT_PIN_STYLE_SETTINGS.leaderWidth;

  return {
    badgeShape,
    badgeSize,
    badgeBg: normalizeHexColor(obj.badgeBg, DEFAULT_PIN_STYLE_SETTINGS.badgeBg),
    badgeText: normalizeHexColor(obj.badgeText, DEFAULT_PIN_STYLE_SETTINGS.badgeText),
    badgeBorder: normalizeHexColor(obj.badgeBorder, DEFAULT_PIN_STYLE_SETTINGS.badgeBorder),
    leaderColor: normalizeHexColor(obj.leaderColor, DEFAULT_PIN_STYLE_SETTINGS.leaderColor),
    alertColor: normalizeHexColor(obj.alertColor, DEFAULT_PIN_STYLE_SETTINGS.alertColor),
    leaderStyle,
    leaderWidth,
    showLeaderDot:
      typeof obj.showLeaderDot === 'boolean'
        ? obj.showLeaderDot
        : DEFAULT_PIN_STYLE_SETTINGS.showLeaderDot,
    showLeaderHalo:
      typeof obj.showLeaderHalo === 'boolean'
        ? obj.showLeaderHalo
        : DEFAULT_PIN_STYLE_SETTINGS.showLeaderHalo,
  };
}

export function resolvePinStyleSettings(
  raw?: Partial<PinStyleSettings> | null
): PinStyleSettings {
  if (!raw) return { ...DEFAULT_PIN_STYLE_SETTINGS };
  return sanitizePinStyleSettings({ ...DEFAULT_PIN_STYLE_SETTINGS, ...raw });
}

export function getContrastingTextColor(hex: string): string {
  const clean = normalizeHexColor(hex, '#1E3A5F').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111827' : '#FFFFFF';
}

export function getPinBadgeSizePx(
  size: PinBadgeSize,
  context: 'sidebar' | 'lightbox' | 'preview' | 'print'
): { box: number; font: number; border: number; dotR: number } {
  const table: Record<
    'sidebar' | 'lightbox' | 'preview' | 'print',
    Record<PinBadgeSize, { box: number; font: number; border: number; dotR: number }>
  > = {
    sidebar: {
      sm: { box: 20, font: 9.5, border: 1.5, dotR: 1.55 },
      md: { box: 24, font: 10.5, border: 2, dotR: 1.85 },
      lg: { box: 28, font: 12, border: 2, dotR: 2.1 },
    },
    preview: {
      sm: { box: 22, font: 10.5, border: 1.8, dotR: 1.45 },
      md: { box: 27, font: 12, border: 2, dotR: 1.75 },
      lg: { box: 32, font: 13.5, border: 2.2, dotR: 2.05 },
    },
    lightbox: {
      sm: { box: 26, font: 11.5, border: 2, dotR: 1.25 },
      md: { box: 32, font: 13, border: 2.2, dotR: 1.5 },
      lg: { box: 38, font: 15, border: 2.5, dotR: 1.8 },
    },
    print: {
      sm: { box: 17, font: 8.5, border: 1.4, dotR: 1.5 },
      md: { box: 20, font: 9.5, border: 1.6, dotR: 1.75 },
      lg: { box: 24, font: 10.5, border: 1.8, dotR: 2.0 },
    },
  };
  return table[context][size];
}

export function getPinBadgeBorderRadius(shape: PinBadgeShape): string {
  switch (shape) {
    case 'circle':
      return '9999px';
    case 'rounded':
      return '6px';
    case 'square':
      return '2px';
    case 'diamond':
      return '3px';
  }
}

export function hasPinLeaderCoords(entry: {
  pinTargetX?: number;
  pinTargetY?: number;
}): boolean {
  return (
    typeof entry.pinTargetX === 'number' &&
    Number.isFinite(entry.pinTargetX) &&
    typeof entry.pinTargetY === 'number' &&
    Number.isFinite(entry.pinTargetY)
  );
}

/**
 * Given a clicked target point (tx, ty) in 0..100 coordinates,
 * pick a clean default badge position offset outward toward the nearest open margin.
 */
export function computeDefaultBadgeFromTarget(
  targetX: number,
  targetY: number
): { pinX: number; pinY: number } {
  const dx = targetX < 50 ? -16 : 16;
  const dy = targetY < 50 ? -16 : 16;
  let pinX = targetX + dx;
  let pinY = targetY + dy;
  if (pinX < 8 || pinX > 92) pinX = targetX - dx;
  if (pinY < 8 || pinY > 92) pinY = targetY - dy;
  return {
    pinX: Math.max(6, Math.min(94, Number(pinX.toFixed(2)))),
    pinY: Math.max(6, Math.min(94, Number(pinY.toFixed(2)))),
  };
}

/**
 * Given an existing badge position (pinX, pinY), compute a sensible default
 * leader target point toward the center of the image so the user can immediately see and drag it.
 */
export function computeDefaultTargetFromBadge(
  pinX: number,
  pinY: number
): { pinTargetX: number; pinTargetY: number } {
  const dx = pinX < 50 ? 15 : -15;
  const dy = pinY < 50 ? 15 : -15;
  return {
    pinTargetX: Math.max(8, Math.min(92, Number((pinX + dx).toFixed(2)))),
    pinTargetY: Math.max(8, Math.min(92, Number((pinY + dy).toFixed(2)))),
  };
}
