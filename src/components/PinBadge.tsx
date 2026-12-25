import React from 'react';
import { PinStyleSettings } from '../types/gear';
import { getPinBadgeBorderRadius, getPinBadgeSizePx } from '../utils/pinStyle';

interface PinBadgeProps {
  label: string;
  styleSettings: PinStyleSettings;
  context?: 'sidebar' | 'lightbox' | 'preview' | 'print';
  isAlert?: boolean;
  isFocused?: boolean;
  sizeOverride?: { box: number; font: number; border: number };
  className?: string;
}

/**
 * Renders a numbered pin badge matching the configured PinStyleSettings
 * (circle, rounded, square, or diamond — keeping text upright on diamonds).
 */
export const PinBadgeVisual: React.FC<PinBadgeProps> = ({
  label,
  styleSettings,
  context = 'sidebar',
  isAlert = false,
  isFocused = false,
  sizeOverride,
  className = '',
}) => {
  const dims = sizeOverride ?? getPinBadgeSizePx(styleSettings.badgeSize, context);
  const bg = isAlert ? styleSettings.alertColor : styleSettings.badgeBg;
  const textColor = isAlert ? '#FFFFFF' : styleSettings.badgeText;
  const borderColor = styleSettings.badgeBorder;
  const isDiamond = styleSettings.badgeShape === 'diamond';
  const radius = getPinBadgeBorderRadius(styleSettings.badgeShape);

  const isWide = label.length >= 3;
  const fontScale = label.length >= 4 ? 0.76 : label.length === 3 ? 0.85 : 1;
  const fontSize = Math.max(8, Number((dims.font * fontScale).toFixed(1)));

  if (isDiamond) {
    // Slightly scale box for diamond so rotated square visually matches circular size
    const diamondSide = Math.round(dims.box * 0.86);
    const outerBox = Math.round(dims.box * 1.12);
    return (
      <span
        style={{
          width: outerBox,
          height: outerBox,
        }}
        className={`relative inline-flex items-center justify-center select-none ${className}`}
      >
        <span
          style={{
            width: diamondSide,
            height: diamondSide,
            backgroundColor: bg,
            borderColor,
            borderWidth: dims.border,
            borderStyle: 'solid',
            borderRadius: radius,
            transform: 'rotate(45deg)',
            boxShadow: isFocused
              ? '0 0 0 2.5px rgba(59,130,246,0.55), 0 2px 6px rgba(15,23,42,0.32)'
              : '0 2px 5px rgba(15,23,42,0.28)',
          }}
          className="absolute inset-0 m-auto transition-transform"
        />
        <span
          style={{
            color: textColor,
            fontSize,
            lineHeight: 1,
          }}
          className="relative z-10 font-bold font-mono-num tabular-nums tracking-tight whitespace-nowrap"
        >
          {label}
        </span>
      </span>
    );
  }

  return (
    <span
      style={{
        minWidth: dims.box,
        height: dims.box,
        paddingLeft: isWide ? 5 : 2,
        paddingRight: isWide ? 5 : 2,
        backgroundColor: bg,
        color: textColor,
        borderColor,
        borderWidth: dims.border,
        borderStyle: 'solid',
        borderRadius: radius,
        fontSize,
        lineHeight: 1,
        boxShadow: isFocused
          ? '0 0 0 2.5px rgba(59,130,246,0.55), 0 2px 6px rgba(15,23,42,0.32)'
          : '0 2px 5px rgba(15,23,42,0.28)',
      }}
      className={`inline-flex items-center justify-center font-bold font-mono-num tabular-nums whitespace-nowrap select-none transition-transform ${className}`}
    >
      {label}
    </span>
  );
};

interface PinLeaderSvgLineProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  styleSettings: PinStyleSettings;
  context?: 'sidebar' | 'lightbox' | 'preview' | 'print';
  isAlert?: boolean;
  isFocused?: boolean;
}

/**
 * Renders an SVG leader line (with optional white halo and target end dot)
 * inside a `viewBox="0 0 100 100"` overlay.
 */
export const PinLeaderSvgLine: React.FC<PinLeaderSvgLineProps> = ({
  x1,
  y1,
  x2,
  y2,
  styleSettings,
  context = 'sidebar',
  isAlert = false,
  isFocused = false,
}) => {
  const color = isAlert ? styleSettings.alertColor : styleSettings.leaderColor;
  const dims = getPinBadgeSizePx(styleSettings.badgeSize, context);
  const strokeW = Math.max(0.3, Math.min(3.0, styleSettings.leaderWidth));
  const dashArray =
    styleSettings.leaderStyle === 'dashed'
      ? `${(strokeW * 2.6).toFixed(2)} ${(strokeW * 1.9).toFixed(2)}`
      : undefined;
  const dotR = Math.max(dims.dotR, strokeW * 1.55);

  return (
    <g>
      {styleSettings.showLeaderHalo && (
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="#FFFFFF"
          strokeWidth={strokeW + 0.85}
          strokeLinecap="round"
          strokeDasharray={dashArray}
          opacity={0.92}
        />
      )}
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={isFocused ? strokeW + 0.2 : strokeW}
        strokeLinecap="round"
        strokeDasharray={dashArray}
      />
      {styleSettings.showLeaderDot && (
        <>
          <circle
            cx={x2}
            cy={y2}
            r={dotR + 0.55}
            fill="#FFFFFF"
            opacity={0.95}
          />
          <circle
            cx={x2}
            cy={y2}
            r={dotR}
            fill={color}
          />
        </>
      )}
    </g>
  );
};
