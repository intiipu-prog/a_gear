import type React from 'react';
import { AppSettings, NoteSlideSize, SlideBackgroundPattern, SlideThemeSettings } from '../types/gear';

export interface ResolvedSlideTheme {
  backgroundColor: string;
  backgroundPattern: SlideBackgroundPattern;
  backgroundImageDataUrl: string;
  backgroundImageOpacity: number;
  headerBgColor: string;
  headerTextColor: string;
  showHeaderBar: boolean;
  showAccentBar: boolean;
  showFooter: boolean;
  footerText: string;
  defaultSlideSize: NoteSlideSize;
  isDarkBackground: boolean;
}

export const DEFAULT_SLIDE_THEME: SlideThemeSettings = {
  backgroundColor: '#ffffff',
  backgroundPattern: 'none',
  backgroundImageDataUrl: '',
  backgroundImageOpacity: 0.2,
  headerBgColor: '#0f172a',
  headerTextColor: '#ffffff',
  showHeaderBar: true,
  showAccentBar: true,
  showFooter: true,
  footerText: '',
  defaultSlideSize: '16:9',
};

export interface SlideThemePreset {
  id: string;
  name: string;
  description: string;
  settings: Partial<SlideThemeSettings>;
}

export const SLIDE_THEME_PRESETS: SlideThemePreset[] = [
  {
    id: 'clean-white',
    name: '화이트 표준',
    description: '깔끔한 보고서용 흰 배경',
    settings: {
      backgroundColor: '#ffffff',
      backgroundPattern: 'none',
      headerBgColor: '#0f172a',
      headerTextColor: '#ffffff',
      showHeaderBar: true,
      showAccentBar: true,
      showFooter: true,
    },
  },
  {
    id: 'engineering-grid',
    name: '엔지니어링 모눈',
    description: '설계 검토용 미세 모눈 격자',
    settings: {
      backgroundColor: '#f8fafc',
      backgroundPattern: 'grid',
      headerBgColor: '#1e293b',
      headerTextColor: '#ffffff',
      showHeaderBar: true,
      showAccentBar: true,
      showFooter: true,
    },
  },
  {
    id: 'blueprint',
    name: '블루프린트',
    description: '도면 스타일 코발트 격자',
    settings: {
      backgroundColor: '#eff6ff',
      backgroundPattern: 'blueprint',
      headerBgColor: '#1e3a8a',
      headerTextColor: '#ffffff',
      showHeaderBar: true,
      showAccentBar: true,
      showFooter: true,
    },
  },
  {
    id: 'warm-paper',
    name: '웜 페이퍼',
    description: '부드러운 아이보리 도트',
    settings: {
      backgroundColor: '#fafaf9',
      backgroundPattern: 'dots',
      headerBgColor: '#292524',
      headerTextColor: '#fafaf9',
      showHeaderBar: true,
      showAccentBar: true,
      showFooter: true,
    },
  },
  {
    id: 'dark-technical',
    name: '다크 테크니컬',
    description: '발표용 고대비 다크 슬라이드',
    settings: {
      backgroundColor: '#0f172a',
      backgroundPattern: 'grid',
      headerBgColor: '#020617',
      headerTextColor: '#f8fafc',
      showHeaderBar: true,
      showAccentBar: true,
      showFooter: true,
    },
  },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val) ? val.toLowerCase() : fallback;
}

function safePattern(val: unknown): SlideBackgroundPattern {
  if (val === 'grid' || val === 'dots' || val === 'blueprint' || val === 'none') {
    return val;
  }
  return 'none';
}

function safeSlideSize(val: unknown): NoteSlideSize {
  return val === '4:3' ? '4:3' : '16:9';
}

function clampOpacity(val: unknown, fallback = 0.2): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0.05, Math.min(1, Number(n.toFixed(2))));
}

/**
 * Returns true if the given #RRGGBB hex color has low perceptual luminance (dark background).
 */
export function isDarkHex(hex: string): boolean {
  const clean = safeHex(hex, '#ffffff').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45;
}

export function sanitizeSlideThemeSettings(raw: unknown): SlideThemeSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawImg = typeof obj.backgroundImageDataUrl === 'string' ? obj.backgroundImageDataUrl : '';
  const safeImg = rawImg.startsWith('data:image/') && rawImg.length <= 350000 ? rawImg : '';
  const rawFooter = typeof obj.footerText === 'string' ? obj.footerText.slice(0, 120) : '';

  return {
    backgroundColor: safeHex(obj.backgroundColor, DEFAULT_SLIDE_THEME.backgroundColor),
    backgroundPattern: safePattern(obj.backgroundPattern),
    backgroundImageDataUrl: safeImg,
    backgroundImageOpacity: clampOpacity(obj.backgroundImageOpacity, 0.2),
    headerBgColor: safeHex(obj.headerBgColor, DEFAULT_SLIDE_THEME.headerBgColor),
    headerTextColor: safeHex(obj.headerTextColor, DEFAULT_SLIDE_THEME.headerTextColor),
    showHeaderBar: obj.showHeaderBar !== undefined ? Boolean(obj.showHeaderBar) : true,
    showAccentBar: obj.showAccentBar !== undefined ? Boolean(obj.showAccentBar) : true,
    showFooter: obj.showFooter !== undefined ? Boolean(obj.showFooter) : true,
    footerText: rawFooter,
    defaultSlideSize: safeSlideSize(obj.defaultSlideSize),
  };
}

export function resolveSlideTheme(settings?: AppSettings): ResolvedSlideTheme {
  const s = sanitizeSlideThemeSettings(settings?.slideSettings);
  const dark = isDarkHex(s.backgroundColor);
  return {
    backgroundColor: s.backgroundColor,
    backgroundPattern: s.backgroundPattern,
    backgroundImageDataUrl: s.backgroundImageDataUrl || '',
    backgroundImageOpacity: s.backgroundImageOpacity ?? 0.2,
    headerBgColor: s.headerBgColor,
    headerTextColor: s.headerTextColor,
    showHeaderBar: s.showHeaderBar,
    showAccentBar: s.showAccentBar,
    showFooter: s.showFooter,
    footerText: s.footerText?.trim() || settings?.ciName?.trim() || 'A.GEAR Engineering Note',
    defaultSlideSize: s.defaultSlideSize || '16:9',
    isDarkBackground: dark,
  };
}

/**
 * Generates CSS background properties (color + subtle engineering pattern) for HTML slides.
 */
export function getSlideSurfaceStyle(theme: ResolvedSlideTheme): React.CSSProperties {
  const style: React.CSSProperties = {
    backgroundColor: theme.backgroundColor,
    color: theme.isDarkBackground ? '#f1f5f9' : '#0f172a',
  };

  const lineRgba = theme.isDarkBackground ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.22)';
  const dotRgba = theme.isDarkBackground ? 'rgba(148, 163, 184, 0.24)' : 'rgba(100, 116, 139, 0.22)';
  const blueprintMajor = theme.isDarkBackground ? 'rgba(96, 165, 250, 0.22)' : 'rgba(37, 99, 235, 0.14)';
  const blueprintMinor = theme.isDarkBackground ? 'rgba(96, 165, 250, 0.09)' : 'rgba(37, 99, 235, 0.06)';

  if (theme.backgroundPattern === 'grid') {
    style.backgroundImage = `linear-gradient(to right, ${lineRgba} 1px, transparent 1px), linear-gradient(to bottom, ${lineRgba} 1px, transparent 1px)`;
    style.backgroundSize = '24px 24px';
  } else if (theme.backgroundPattern === 'dots') {
    style.backgroundImage = `radial-gradient(${dotRgba} 1.25px, transparent 1.25px)`;
    style.backgroundSize = '18px 18px';
  } else if (theme.backgroundPattern === 'blueprint') {
    style.backgroundImage = `linear-gradient(to right, ${blueprintMajor} 1px, transparent 1px), linear-gradient(to bottom, ${blueprintMajor} 1px, transparent 1px), linear-gradient(to right, ${blueprintMinor} 1px, transparent 1px), linear-gradient(to bottom, ${blueprintMinor} 1px, transparent 1px)`;
    style.backgroundSize = '96px 96px, 96px 96px, 24px 24px, 24px 24px';
  }

  return style;
}
