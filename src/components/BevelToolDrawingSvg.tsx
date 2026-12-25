import React, { useMemo } from 'react';
import { BevelToolSpecs } from '../types/gear';
import { BevelSimulationResult } from '../utils/formBevelSimulation';

interface BevelToolDrawingSvgProps {
  bevelSpecs: BevelToolSpecs;
  sim?: BevelSimulationResult | null;
  className?: string;
}

const DEG = Math.PI / 180;

export const BevelToolDrawingSvg: React.FC<BevelToolDrawingSvgProps> = ({
  bevelSpecs,
  sim,
  className = '',
}) => {
  const {
    cutterMethod,
    memberType = 'PINION',
    pinionFlankMode = 'OB',
    cutterRadius,
    obCutterRadius,
    ibCutterRadius,
    bladeGroups,
    innerBladeAngle,
    outerBladeAngle,
    pointWidth,
    cuttingDepth,
    edgeRadius,
    spiralAngle,
    handOfSpiral,
    outerConeDistance,
    faceWidth,
    stockPerFlank,
    cutType,
  } = bevelSpecs;

  const isPinionFaceMill = memberType === 'PINION' && cutterMethod === 'FACE_MILLING';
  const activeFlank: 'BOTH' | 'OB' | 'IB' = isPinionFaceMill
    ? pinionFlankMode === 'IB'
      ? 'IB'
      : 'OB'
    : 'BOTH';

  const activeRc =
    activeFlank === 'OB'
      ? obCutterRadius || cutterRadius || 76.2
      : activeFlank === 'IB'
        ? ibCutterRadius || cutterRadius || 76.2
        : cutterRadius || 76.2;

  const methodLabel =
    cutterMethod === 'FACE_HOBBING'
      ? 'Face Hob'
      : cutterMethod === 'FORMATE'
        ? 'Formate'
        : 'Face Mill';

  const flankBadge =
    activeFlank === 'OB'
      ? 'OB (Convex)'
      : activeFlank === 'IB'
        ? 'IB (Concave)'
        : '양면 (IB+OB)';

  const bladeGeom = useMemo(() => {
    const safeHw = Math.max(1, cuttingDepth || sim?.genWholeDepth || 5.5);
    const safePw = Math.max(0.2, pointWidth || 1.6);
    const aIn = Math.max(8, Math.min(40, innerBladeAngle || 20)) * DEG;
    const aOut = Math.max(8, Math.min(40, outerBladeAngle || 20)) * DEG;

    // For single-flank pinion cutting (OB or IB), show steep clearance relief angle on non-cutting side
    const leftAngle = activeFlank === 'OB' ? 6 * DEG : aIn;
    const rightAngle = activeFlank === 'IB' ? 6 * DEG : aOut;

    const kL = (1 - Math.sin(leftAngle)) / Math.cos(leftAngle);
    const kR = (1 - Math.sin(rightAngle)) / Math.cos(rightAngle);
    const fullTipRe = safePw / Math.max(0.2, kL + kR);
    const safeRe = Math.min(Math.max(0.05, edgeRadius || 0.4), fullTipRe, safeHw * 0.45);

    const baseHalfL = safePw / 2 + safeHw * Math.tan(leftAngle);
    const baseHalfR = safePw / 2 + safeHw * Math.tan(rightAngle);
    const totalBaseW = baseHalfL + baseHalfR;
    const shankHalfW = Math.max(baseHalfL, baseHalfR) * 1.18;
    const shankH = safeHw * 0.34;

    const cx = 148;
    const boxTop = 32;
    const boxBottom = 132;
    const scale = Math.min(174 / Math.max(shankHalfW * 2, totalBaseW * 1.15), (boxBottom - boxTop) / (safeHw + shankH));

    const baseBottomY = boxBottom;
    const rootY = baseBottomY - shankH * scale;
    const tipY = rootY - safeHw * scale;
    const pitchY = tipY + safeHw * 0.52 * scale;

    const shankHalfPx = shankHalfW * scale;
    const baseLeftPx = baseHalfL * scale;
    const baseRightPx = baseHalfR * scale;
    const tipHalfPx = (safePw / 2) * scale;
    const rPx = Math.max(1.2, safeRe * scale);

    // Exact tangent circle arcs meeting left flank (leftAngle), flat tip, and right flank (rightAngle)
    const xcL = cx - tipHalfPx + rPx * kL;
    const xcR = cx + tipHalfPx - rPx * kR;
    const xTanL = xcL - rPx * Math.cos(leftAngle);
    const yTanL = tipY + rPx * (1 - Math.sin(leftAngle));
    const xTanR = xcR + rPx * Math.cos(rightAngle);
    const yTanR = tipY + rPx * (1 - Math.sin(rightAngle));
    const f = (n: number) => n.toFixed(2);

    const tipCmds =
      xcR - xcL <= 0.35
        ? [`A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(xTanR)} ${f(yTanR)}`]
        : [
            `A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(xcL)} ${f(tipY)}`,
            `L ${f(xcR)} ${f(tipY)}`,
            `A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(xTanR)} ${f(yTanR)}`,
          ];

    const bladePath = [
      `M ${f(cx - shankHalfPx)} ${f(baseBottomY)}`,
      `L ${f(cx - shankHalfPx)} ${f(rootY)}`,
      `L ${f(cx - baseLeftPx)} ${f(rootY)}`,
      `L ${f(xTanL)} ${f(yTanL)}`,
      ...tipCmds,
      `L ${f(cx + baseRightPx)} ${f(rootY)}`,
      `L ${f(cx + shankHalfPx)} ${f(rootY)}`,
      `L ${f(cx + shankHalfPx)} ${f(baseBottomY)}`,
      'Z',
    ].join(' ');

    return {
      cx,
      baseBottomY,
      rootY,
      tipY,
      pitchY,
      shankHalfPx,
      baseLeftPx,
      baseRightPx,
      tipHalfPx,
      bladePath,
      safeHw,
      safePw,
      safeRe,
    };
  }, [cuttingDepth, pointWidth, edgeRadius, innerBladeAngle, outerBladeAngle, activeFlank, sim?.genWholeDepth]);

  // Right view: circular face cutter head schematic
  const headGeom = useMemo(() => {
    const cx = 384;
    const cy = 80;
    const headR = 39;
    const pitchR = 30;
    const boreR = 10;
    const groups = Math.min(24, Math.max(5, Math.round(bladeGroups || 12)));
    return { cx, cy, headR, pitchR, boreR, groups };
  }, [bladeGroups]);

  const bladeStroke =
    activeFlank === 'OB'
      ? '#7c3aed'
      : activeFlank === 'IB'
        ? '#e11d48'
        : cutType === 'roughing'
          ? '#d97706'
          : '#2563eb';
  const bladeFill =
    activeFlank === 'OB'
      ? 'rgba(124,58,237,0.12)'
      : activeFlank === 'IB'
        ? 'rgba(225,29,72,0.12)'
        : cutType === 'roughing'
          ? 'rgba(217,119,6,0.12)'
          : 'rgba(37,99,235,0.11)';

  return (
    <div
      className={`w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/90 overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 468 164"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`BEVEL ${methodLabel} 블레이드 단면 및 커터 헤드 도면`}
      >
        <defs>
          <pattern id="bevelGridPattern" width="14" height="14" patternUnits="userSpaceOnUse">
            <path
              d="M 14 0 L 0 0 0 14"
              fill="none"
              className="stroke-slate-200/60 dark:stroke-slate-800/60"
              strokeWidth="0.5"
            />
          </pattern>
        </defs>

        {/* Background blueprint grid */}
        <rect x="0" y="0" width="468" height="164" fill="url(#bevelGridPattern)" />

        {/* Vertical divider */}
        <line
          x1="296"
          y1="8"
          x2="296"
          y2="156"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="1"
        />

        {/* LEFT VIEW: Blade Profile Cross-Section */}
        <text x="10" y="14" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold">
          블레이드 단면 · {flankBadge}
        </text>
        <text
          x="288"
          y="14"
          textAnchor="end"
          className="fill-slate-400 dark:fill-slate-500 text-[8.5px] font-mono"
        >
          αᵢ={innerBladeAngle.toFixed(1)}° · αₒ={outerBladeAngle.toFixed(1)}°
        </text>

        {/* Symmetry center axis */}
        <line
          x1={bladeGeom.cx}
          y1={bladeGeom.tipY - 14}
          x2={bladeGeom.cx}
          y2={bladeGeom.baseBottomY + 6}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.8"
          strokeDasharray="4 2.5 1.2 2.5"
        />

        {/* Blade body */}
        <path
          d={bladeGeom.bladePath}
          fill={bladeFill}
          stroke={bladeStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Highlight active cutting flank for single-side pinion Face Mill */}
        {activeFlank === 'OB' && (
          <line
            x1={bladeGeom.cx + bladeGeom.tipHalfPx}
            y1={bladeGeom.tipY + 2}
            x2={bladeGeom.cx + bladeGeom.baseRightPx}
            y2={bladeGeom.rootY}
            stroke="#7c3aed"
            strokeWidth="2.6"
          />
        )}
        {activeFlank === 'IB' && (
          <line
            x1={bladeGeom.cx - bladeGeom.tipHalfPx}
            y1={bladeGeom.tipY + 2}
            x2={bladeGeom.cx - bladeGeom.baseLeftPx}
            y2={bladeGeom.rootY}
            stroke="#e11d48"
            strokeWidth="2.6"
          />
        )}

        {/* Mean pitch reference line */}
        <line
          x1={bladeGeom.cx - bladeGeom.shankHalfPx - 10}
          y1={bladeGeom.pitchY}
          x2={bladeGeom.cx + bladeGeom.shankHalfPx + 10}
          y2={bladeGeom.pitchY}
          stroke="#10b981"
          strokeWidth="0.95"
          strokeDasharray="5 2.5"
        />
        <text
          x={bladeGeom.cx + bladeGeom.shankHalfPx + 12}
          y={bladeGeom.pitchY + 3}
          fill="#059669"
          className="text-[7.5px] font-mono font-semibold"
        >
          기준선
        </text>

        {/* Dimension: Point Width Pw (top bar) */}
        <line
          x1={bladeGeom.cx - bladeGeom.tipHalfPx}
          y1={bladeGeom.tipY - 7}
          x2={bladeGeom.cx + bladeGeom.tipHalfPx}
          y2={bladeGeom.tipY - 7}
          stroke="#059669"
          strokeWidth="1.2"
        />
        <circle cx={bladeGeom.cx - bladeGeom.tipHalfPx} cy={bladeGeom.tipY - 7} r="1.5" fill="#059669" />
        <circle cx={bladeGeom.cx + bladeGeom.tipHalfPx} cy={bladeGeom.tipY - 7} r="1.5" fill="#059669" />
        <text
          x={bladeGeom.cx}
          y={bladeGeom.tipY - 11}
          textAnchor="middle"
          className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
        >
          Pw={bladeGeom.safePw.toFixed(3)}
        </text>

        {/* Edge radius callout */}
        <text
          x={bladeGeom.cx + bladeGeom.tipHalfPx + 7}
          y={bladeGeom.tipY + 4}
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          R{bladeGeom.safeRe.toFixed(2)}
        </text>

        {/* Dimension: Cutting Depth hw (left vertical bar) */}
        <line
          x1={bladeGeom.cx - bladeGeom.shankHalfPx - 10}
          y1={bladeGeom.tipY}
          x2={bladeGeom.cx - bladeGeom.shankHalfPx - 10}
          y2={bladeGeom.rootY}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.85"
        />
        <line
          x1={bladeGeom.cx - bladeGeom.shankHalfPx - 13}
          y1={bladeGeom.tipY}
          x2={bladeGeom.cx - bladeGeom.tipHalfPx - 2}
          y2={bladeGeom.tipY}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.65"
          strokeDasharray="2 2"
        />
        <line
          x1={bladeGeom.cx - bladeGeom.shankHalfPx - 13}
          y1={bladeGeom.rootY}
          x2={bladeGeom.cx - bladeGeom.shankHalfPx}
          y2={bladeGeom.rootY}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.65"
        />
        <text
          x={bladeGeom.cx - bladeGeom.shankHalfPx - 14}
          y={(bladeGeom.tipY + bladeGeom.rootY) / 2 + 3}
          textAnchor="end"
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          h_w={bladeGeom.safeHw.toFixed(2)}
        </text>

        {/* Flank angle callouts on left (IB) and right (OB) */}
        <text
          x={bladeGeom.cx - bladeGeom.baseLeftPx - 4}
          y={bladeGeom.rootY - 4}
          textAnchor="end"
          className={`text-[7.5px] font-mono font-semibold ${
            activeFlank === 'IB' ? 'fill-rose-600' : 'fill-slate-500 dark:fill-slate-400'
          }`}
        >
          {activeFlank === 'OB' ? '여유면' : `IB ${innerBladeAngle.toFixed(1)}°`}
        </text>
        <text
          x={bladeGeom.cx + bladeGeom.baseRightPx + 4}
          y={bladeGeom.rootY - 4}
          className={`text-[7.5px] font-mono font-semibold ${
            activeFlank === 'OB' ? 'fill-violet-600' : 'fill-slate-500 dark:fill-slate-400'
          }`}
        >
          {activeFlank === 'IB' ? '여유면' : `OB ${outerBladeAngle.toFixed(1)}°`}
        </text>

        {/* Bottom left summary */}
        <text
          x="148"
          y="156"
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
        >
          Re={outerConeDistance.toFixed(1)} · b={faceWidth.toFixed(1)} mm
          {cutType === 'roughing' ? ` · STOCK ${stockPerFlank.toFixed(3)}` : ''}
        </text>

        {/* RIGHT VIEW: Face Cutter Head Schematic */}
        <text x="306" y="14" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold">
          커터 헤드 ({methodLabel})
        </text>

        {/* Crosshair */}
        <line
          x1={headGeom.cx - headGeom.headR - 8}
          y1={headGeom.cy}
          x2={headGeom.cx + headGeom.headR + 8}
          y2={headGeom.cy}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.7"
          strokeDasharray="4 2 1 2"
        />
        <line
          x1={headGeom.cx}
          y1={headGeom.cy - headGeom.headR - 8}
          x2={headGeom.cx}
          y2={headGeom.cy + headGeom.headR + 8}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.7"
          strokeDasharray="4 2 1 2"
        />

        {/* Outer Cutter Head Body */}
        <circle
          cx={headGeom.cx}
          cy={headGeom.cy}
          r={headGeom.headR}
          fill={bladeFill}
          stroke={bladeStroke}
          strokeWidth="1.35"
        />

        {/* Nominal Cutter Radius Pitch Circle (rc) */}
        <circle
          cx={headGeom.cx}
          cy={headGeom.cy}
          r={headGeom.pitchR}
          fill="none"
          stroke="#10b981"
          strokeWidth="0.9"
          strokeDasharray="4 2.5"
        />

        {/* Blade Inserts around Head Perimeter */}
        {Array.from({ length: headGeom.groups }).map((_, idx) => {
          const ang = (idx / headGeom.groups) * Math.PI * 2;
          const bx = headGeom.cx + headGeom.pitchR * Math.cos(ang);
          const by = headGeom.cy + headGeom.pitchR * Math.sin(ang);
          const deg = (ang * 180) / Math.PI + (cutterMethod === 'FACE_HOBBING' ? 18 : 0);
          const isEven = idx % 2 === 0;
          const bladeCol =
            activeFlank === 'OB'
              ? '#7c3aed'
              : activeFlank === 'IB'
                ? '#e11d48'
                : isEven
                  ? '#7c3aed'
                  : '#e11d48';
          return (
            <rect
              key={idx}
              x={bx - 3.2}
              y={by - 1.4}
              width="6.4"
              height="2.8"
              rx="0.6"
              fill={bladeCol}
              transform={`rotate(${deg.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)})`}
            />
          );
        })}

        {/* Central Spindle Mount Bore */}
        <circle
          cx={headGeom.cx}
          cy={headGeom.cy}
          r={headGeom.boreR}
          className="fill-white dark:fill-slate-900 stroke-slate-600 dark:stroke-slate-400"
          strokeWidth="1.15"
        />

        {/* Cutter radius vector rc */}
        <line
          x1={headGeom.cx}
          y1={headGeom.cy}
          x2={headGeom.cx + headGeom.pitchR * Math.cos(-Math.PI / 4)}
          y2={headGeom.cy + headGeom.pitchR * Math.sin(-Math.PI / 4)}
          stroke="#059669"
          strokeWidth="1.1"
        />
        <text
          x={headGeom.cx + headGeom.headR + 3}
          y={headGeom.cy - headGeom.headR + 10}
          className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
        >
          rc={activeRc.toFixed(1)}
        </text>

        {/* Bottom right meta */}
        <text
          x="384"
          y="141"
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-mono font-semibold"
        >
          Ø{(activeRc * 2).toFixed(1)} · {bladeGroups}블레이드
        </text>
        <text
          x="384"
          y="155"
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
        >
          βm={spiralAngle.toFixed(1)}° ({handOfSpiral}) · {memberType === 'GEAR' ? '기어' : '피니언'}
        </text>
      </svg>
    </div>
  );
};
