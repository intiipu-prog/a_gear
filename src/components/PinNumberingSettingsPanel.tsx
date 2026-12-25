import React, { useEffect, useState } from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import { PinBadgeShape, PinBadgeSize, PinStyleSettings } from '../types/gear';
import {
  DEFAULT_PIN_STYLE_SETTINGS,
  getContrastingTextColor,
  normalizeHexColor,
  PIN_STYLE_PRESETS,
  resolvePinStyleSettings,
} from '../utils/pinStyle';
import { PinBadgeVisual, PinLeaderSvgLine } from './PinBadge';

interface PinNumberingSettingsPanelProps {
  pinStyleSettings?: PinStyleSettings;
  accentColor: string;
  onChange: (next: PinStyleSettings) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

const SHAPE_OPTIONS: Array<{ key: PinBadgeShape; label: string }> = [
  { key: 'circle', label: '원형' },
  { key: 'rounded', label: '둥근 사각' },
  { key: 'square', label: '사각' },
  { key: 'diamond', label: '다이아몬드' },
];

const SIZE_OPTIONS: Array<{ key: PinBadgeSize; label: string }> = [
  { key: 'sm', label: '작게 (S)' },
  { key: 'md', label: '보통 (M)' },
  { key: 'lg', label: '크게 (L)' },
];

const ColorFieldRow: React.FC<{
  label: string;
  value: string;
  onCommit: (hex: string) => void;
}> = ({ label, value, onCommit }) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commitDraft = () => {
    const clean = normalizeHexColor(draft, value);
    setDraft(clean);
    if (clean !== value) {
      onCommit(clean);
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
        {label}
      </span>
      <div className="flex items-center gap-1.5 shrink-0">
        <label className="relative w-7 h-7 rounded border border-slate-300 dark:border-slate-600 overflow-hidden cursor-pointer shrink-0 shadow-2xs">
          <span
            className="block w-full h-full"
            style={{ backgroundColor: value }}
          />
          <input
            type="color"
            value={value}
            onChange={(e) => onCommit(e.target.value.toUpperCase())}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </label>
        <input
          type="text"
          value={draft}
          maxLength={7}
          onChange={(e) => setDraft(e.target.value.toUpperCase())}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className="w-[82px] h-7 px-2 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:border-blue-500 rounded outline-none"
        />
      </div>
    </div>
  );
};

/**
 * Clean precision bevel-gear vector graphic used in the Settings > Numbering live preview.
 */
const PreviewGearIllustration: React.FC = () => (
  <svg
    viewBox="0 0 260 220"
    className="w-full h-full select-none pointer-events-none"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="agearPrevRingOuter" cx="45%" cy="42%" r="55%">
        <stop offset="0%" stopColor="#F8FAFC" />
        <stop offset="55%" stopColor="#CBD5E1" />
        <stop offset="85%" stopColor="#94A3B8" />
        <stop offset="100%" stopColor="#475569" />
      </radialGradient>
      <radialGradient id="agearPrevRingInner" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="82%" stopColor="#F1F5F9" />
        <stop offset="100%" stopColor="#CBD5E1" />
      </radialGradient>
      <linearGradient id="agearPrevPinion" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#E2E8F0" />
        <stop offset="45%" stopColor="#94A3B8" />
        <stop offset="75%" stopColor="#475569" />
        <stop offset="100%" stopColor="#CBD5E1" />
      </linearGradient>
    </defs>

    {/* Subtle technical drafting grid */}
    <g stroke="#E2E8F0" strokeWidth="0.6" opacity="0.65">
      <line x1="115" y1="18" x2="115" y2="205" strokeDasharray="3 3" />
      <line x1="20" y1="122" x2="215" y2="122" strokeDasharray="3 3" />
    </g>

    {/* Spiral Bevel Ring Gear body */}
    <g transform="translate(112, 124)">
      {/* Outer tooth crown */}
      {Array.from({ length: 28 }).map((_, idx) => {
        const angle = (idx * 360) / 28;
        return (
          <path
            key={idx}
            d="M -3.6 -72 L 4.4 -72 L 6.2 -54 L -1.8 -54 Z"
            fill={idx % 2 === 0 ? '#64748B' : '#94A3B8'}
            stroke="#334155"
            strokeWidth="0.55"
            transform={`rotate(${angle}) skewX(14)`}
          />
        );
      })}
      <circle r="58" fill="url(#agearPrevRingOuter)" stroke="#475569" strokeWidth="1.2" />
      <circle r="48" fill="#E2E8F0" stroke="#64748B" strokeWidth="0.9" />
      {/* Mounting bolt holes */}
      {Array.from({ length: 12 }).map((_, idx) => {
        const rad = ((idx * 30) * Math.PI) / 180;
        const bx = Math.cos(rad) * 43;
        const by = Math.sin(rad) * 43;
        return (
          <circle
            key={idx}
            cx={bx}
            cy={by}
            r="2.6"
            fill="#334155"
            stroke="#94A3B8"
            strokeWidth="0.6"
          />
        );
      })}
      <circle r="36" fill="url(#agearPrevRingInner)" stroke="#64748B" strokeWidth="1.1" />
      <circle r="32" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.8" />
    </g>

    {/* Mating Drive Pinion */}
    <g transform="translate(182, 66) rotate(-32)">
      {/* Shaft */}
      <rect
        x="16"
        y="-14"
        width="44"
        height="28"
        rx="3"
        fill="url(#agearPrevPinion)"
        stroke="#475569"
        strokeWidth="1"
      />
      {/* Spline lines */}
      {[-9, -4.5, 0, 4.5, 9].map((sy) => (
        <line key={sy} x1="34" y1={sy} x2="58" y2={sy} stroke="#334155" strokeWidth="0.9" />
      ))}
      {/* Conical pinion head */}
      <polygon
        points="-22,-18 18,-28 18,28 -22,18"
        fill="url(#agearPrevPinion)"
        stroke="#334155"
        strokeWidth="1.1"
      />
      {[-16, -9, -2, 5, 12, 19].map((ty) => (
        <path
          key={ty}
          d={`M -20 ${ty * 0.72} Q 0 ${ty - 2} 17 ${ty}`}
          fill="none"
          stroke="#1E293B"
          strokeWidth="1.1"
          opacity="0.7"
        />
      ))}
      <ellipse cx="-22" cy="0" rx="5.5" ry="18" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
    </g>
  </svg>
);

const PREVIEW_PINS: Array<{
  no: string;
  label: string;
  value: string;
  status: 'OK' | 'NC';
  pinX: number;
  pinY: number;
  targetX?: number;
  targetY?: number;
}> = [
  { no: '1', label: '치면 외관 상태', value: '양호', status: 'OK', pinX: 30, pinY: 31 },
  {
    no: '2',
    label: '외경 치수 (Ø84.0)',
    value: '84.01 mm',
    status: 'OK',
    pinX: 18,
    pinY: 75,
    targetX: 43,
    targetY: 56,
  },
  {
    no: '3',
    label: '내경 보어 (Ø32 H7)',
    value: '32.012 mm',
    status: 'OK',
    pinX: 83,
    pinY: 22,
    targetX: 59,
    targetY: 44,
  },
  {
    no: '4',
    label: '모따기 버/찍힘',
    value: '국부 찍힘',
    status: 'NC',
    pinX: 82,
    pinY: 78,
    targetX: 57,
    targetY: 61,
  },
];

export const PinNumberingSettingsPanel: React.FC<PinNumberingSettingsPanelProps> = ({
  pinStyleSettings,
  accentColor,
  onChange,
  requireUnlock,
}) => {
  const current = resolvePinStyleSettings(pinStyleSettings);

  const applyPatch = (patch: Partial<PinStyleSettings>, desc?: string) => {
    requireUnlock(
      () => onChange(resolvePinStyleSettings({ ...current, ...patch })),
      desc || '이미지 넘버링 및 지시선 스타일을 변경하려면 비밀번호를 입력하세요.'
    );
  };

  const handleSyncWithTheme = () => {
    const cleanAccent = normalizeHexColor(accentColor, '#1E3A5F');
    const textOnAccent = getContrastingTextColor(cleanAccent);
    applyPatch(
      {
        badgeBg: cleanAccent,
        badgeText: textOnAccent,
        badgeBorder: '#FFFFFF',
        leaderColor: cleanAccent,
      },
      '테마 색상과 넘버링 색상을 동기화하려면 비밀번호를 입력하세요.'
    );
  };

  const handleResetDefaults = () => {
    requireUnlock(
      () => onChange({ ...DEFAULT_PIN_STYLE_SETTINGS }),
      '넘버링 및 지시선 디자인을 기본값으로 복원하려면 비밀번호를 입력하세요.'
    );
  };

  const renderShapeIcon = (shape: PinBadgeShape, active: boolean) => {
    const stroke = active ? 'currentColor' : '#64748B';
    if (shape === 'circle') {
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
          <circle cx="8" cy="8" r="5.5" fill="none" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    }
    if (shape === 'rounded') {
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
          <rect x="2.5" y="2.5" width="11" height="11" rx="3" fill="none" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    }
    if (shape === 'square') {
      return (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
          <rect x="2.5" y="2.5" width="11" height="11" rx="0.8" fill="none" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
        <rect
          x="4.2"
          y="4.2"
          width="7.6"
          height="7.6"
          rx="0.8"
          fill="none"
          stroke={stroke}
          strokeWidth="1.5"
          transform="rotate(45 8 8)"
        />
      </svg>
    );
  };

  return (
    <div className="space-y-5">
      {/* Section Header + Sync / Reset Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            이미지 넘버링 &amp; 지시선 디자인
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            부품 이미지에 번호를 부여하거나 지시선으로 위치를 지정할 때 적용되는 배지 모양·크기·색상·선 스타일을 설정합니다.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncWithTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>테마 색상과 동기화</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>기본값 복원</span>
          </button>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
          넘버링 빠른 프리셋
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PIN_STYLE_PRESETS.map((preset) => {
            const presetResolved = resolvePinStyleSettings({ ...current, ...preset.patch });
            const isMatched =
              current.badgeShape === presetResolved.badgeShape &&
              current.badgeBg === presetResolved.badgeBg &&
              current.badgeText === presetResolved.badgeText &&
              current.leaderColor === presetResolved.leaderColor;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPatch(preset.patch)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  isMatched
                    ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                <PinBadgeVisual
                  label="1"
                  styleSettings={presetResolved}
                  sizeOverride={{ box: 18, font: 9.5, border: 1.4 }}
                />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Layout: Left Controls / Right Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Shape & Size Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 번호 배지 모양 */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                번호 배지 모양
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SHAPE_OPTIONS.map((opt) => {
                  const active = current.badgeShape === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => applyPatch({ badgeShape: opt.key })}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                          : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {renderShapeIcon(opt.key, active)}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 번호 배지 크기 */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                번호 배지 크기
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SIZE_OPTIONS.map((opt) => {
                  const active = current.badgeSize === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => applyPatch({ badgeSize: opt.key })}
                      className={`px-2 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                          : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Colors */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              배지 및 지시선 색상
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <ColorFieldRow
                label="번호 배지 배경색"
                value={current.badgeBg}
                onCommit={(hex) => applyPatch({ badgeBg: hex })}
              />
              <ColorFieldRow
                label="번호 글자색"
                value={current.badgeText}
                onCommit={(hex) => applyPatch({ badgeText: hex })}
              />
              <ColorFieldRow
                label="배지 테두리색"
                value={current.badgeBorder}
                onCommit={(hex) => applyPatch({ badgeBorder: hex })}
              />
              <ColorFieldRow
                label="지시선 · 지시점 색상"
                value={current.leaderColor}
                onCommit={(hex) => applyPatch({ leaderColor: hex })}
              />
              <ColorFieldRow
                label="NC(불합격) 배지 · 선색"
                value={current.alertColor}
                onCommit={(hex) => applyPatch({ alertColor: hex })}
              />
            </div>
          </div>

          {/* Leader Line Detail Settings */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              지시선 세부 설정
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  지시선 종류
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { key: 'solid', label: '실선 (Solid)' },
                      { key: 'dashed', label: '점선 (Dashed)' },
                    ] as const
                  ).map((opt) => {
                    const active = current.leaderStyle === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => applyPatch({ leaderStyle: opt.key })}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                            : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    지시선 굵기
                  </span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                    {current.leaderWidth.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.4}
                  step={0.1}
                  value={current.leaderWidth}
                  onChange={(e) =>
                    applyPatch({ leaderWidth: Number(Number(e.target.value).toFixed(1)) })
                  }
                  className="w-full accent-slate-900 dark:accent-blue-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={current.showLeaderDot}
                  onChange={(e) => applyPatch({ showLeaderDot: e.target.checked })}
                  className="rounded border-slate-300 dark:border-slate-600 accent-blue-600"
                />
                <span>지시점(끝점 도트) 표시</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={current.showLeaderHalo}
                  onChange={(e) => applyPatch({ showLeaderHalo: e.target.checked })}
                  className="rounded border-slate-300 dark:border-slate-600 accent-blue-600"
                />
                <span>지시선 흰색 외곽선(가독성 Halo) 표시</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right Live Preview Card */}
        <div className="xl:col-span-5 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              넘버링 · 지시선 적용 예시 화면
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
              #1 위치핀 · #2~3 지시선 · #4 NC
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-3">
            {/* Square Graphic + Live Pins & Leader Lines */}
            <div className="relative w-full max-w-[270px] aspect-[10/9] mx-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white overflow-hidden">
              <PreviewGearIllustration />

              {/* Leader Lines SVG Overlay */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-10"
              >
                {PREVIEW_PINS.filter(
                  (p) => typeof p.targetX === 'number' && typeof p.targetY === 'number'
                ).map((p) => (
                  <PinLeaderSvgLine
                    key={p.no}
                    x1={p.pinX}
                    y1={p.pinY}
                    x2={p.targetX as number}
                    y2={p.targetY as number}
                    styleSettings={current}
                    context="preview"
                    isAlert={p.status === 'NC'}
                  />
                ))}
              </svg>

              {/* Pin Badges Overlay */}
              {PREVIEW_PINS.map((p) => (
                <div
                  key={p.no}
                  style={{ left: `${p.pinX}%`, top: `${p.pinY}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                >
                  <PinBadgeVisual
                    label={p.no}
                    styleSettings={current}
                    context="preview"
                    isAlert={p.status === 'NC'}
                  />
                </div>
              ))}
            </div>

            {/* Miniature Reference Table */}
            <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-900 dark:bg-slate-800 text-white">
                    <th className="py-1.5 px-2 text-center font-semibold w-10">No.</th>
                    <th className="py-1.5 px-2 text-left font-semibold">항목명</th>
                    <th className="py-1.5 px-2 text-left font-semibold">측정값</th>
                    <th className="py-1.5 px-2 text-center font-semibold w-12">판정</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {PREVIEW_PINS.map((p) => (
                    <tr
                      key={p.no}
                      className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                    >
                      <td className="py-1.5 px-2 text-center">
                        <PinBadgeVisual
                          label={p.no}
                          styleSettings={current}
                          isAlert={p.status === 'NC'}
                          sizeOverride={{ box: 18, font: 9.5, border: 1.3 }}
                        />
                      </td>
                      <td className="py-1.5 px-2 font-medium">{p.label}</td>
                      <td className="py-1.5 px-2 font-mono-num tabular-nums">{p.value}</td>
                      <td className="py-1.5 px-2 text-center font-bold">
                        <span
                          className={
                            p.status === 'NC'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
