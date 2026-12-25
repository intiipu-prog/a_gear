import React, { useMemo } from 'react';
import { FormToolSpecs } from '../types/gear';
import { FormSimulationResult } from '../utils/formBevelSimulation';

interface FormToolDrawingSvgProps {
  formSpecs: FormToolSpecs;
  sim?: FormSimulationResult | null;
  className?: string;
}

const DEG = Math.PI / 180;

export const FormToolDrawingSvg: React.FC<FormToolDrawingSvgProps> = ({
  formSpecs,
  sim,
  className = '',
}) => {
  const {
    processKind,
    module: m,
    pressureAngle: alphaDeg,
    cutterOuterDia,
    boreDia,
    cutterWidth,
    flutes,
    profileDepth,
    tipWidth,
    tipRadius,
    passes,
    stockPerFlank,
    cutType,
  } = formSpecs;

  const formatMod = (val: number) =>
    Math.abs(val * 1000 - Math.round(val * 1000)) > 1e-4 ? val.toFixed(4) : val.toFixed(3);

  const kindLabel =
    processKind === 'GRINDING'
      ? '연삭 휠'
      : processKind === 'BROACH'
        ? '브로치'
        : '밀링 커터';

  const bodyLabel =
    processKind === 'GRINDING'
      ? '공구 외형 (Grinding Wheel)'
      : processKind === 'BROACH'
        ? '공구 외형 (Broach Bar)'
        : '공구 외형 (Disc Cutter)';

  const profileGeom = useMemo(() => {
    const safeM = Math.max(0.2, m || 2);
    const alpha = Math.max(10, Math.min(45, alphaDeg || 20)) * DEG;
    const tanA = Math.tan(alpha);
    const safeH = Math.max(0.4 * safeM, profileDepth || sim?.genWholeDepth || 2.25 * safeM);
    const safeTipW = Math.max(0.08 * safeM, tipWidth || 0.8 * safeM);
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const kA = (1 - sinA) / cosA;
    const tipHalfMm = safeTipW / 2;
    const fullTipR = tipHalfMm / kA;
    const safeTipR = Math.min(Math.max(0.02, tipRadius || 0.25 * safeM), fullTipR, safeH * 0.55);
    const rootW = safeTipW + 2 * safeH * tanA;
    const bodyW = Math.max(rootW * 1.18, cutterWidth || rootW * 1.35);

    const cx = 148;
    const boxTop = 32;
    const boxBottom = 132;
    const baseThick = safeH * 0.34;
    const totalH = safeH + baseThick;

    const scale = Math.min(182 / Math.max(bodyW, rootW * 1.25), (boxBottom - boxTop) / Math.max(1, totalH));

    const bodyHalfPx = (bodyW / 2) * scale;
    const rootHalfPx = (rootW / 2) * scale;
    const tipHalfPx = tipHalfMm * scale;
    const rPx = Math.max(1.2, safeTipR * scale);

    const baseBottomY = boxBottom;
    const shoulderY = baseBottomY - baseThick * scale;
    const tipY = shoulderY - safeH * scale;
    const pitchY = tipY + safeH * 0.54 * scale;

    // Exact C1-tangent circular arc geometry meeting angled flanks and tip crest
    const xcPx = Math.max(0, (tipHalfMm - safeTipR * kA) * scale);
    const xTanPx = xcPx + rPx * cosA;
    const dyTanPx = rPx * (1 - sinA);
    const yTan = tipY + dyTanPx;

    // Subtle involute flank curvature below tip tangent point
    const midY = (shoulderY + yTan) / 2;
    const flankCtrlOffset = (rootHalfPx - xTanPx) * 0.06;
    const midHalfX = (rootHalfPx + xTanPx) / 2;
    const f = (n: number) => n.toFixed(2);

    const tipArcCmds =
      xcPx <= 0.35
        ? [`A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(cx + xTanPx)} ${f(yTan)}`]
        : [
            `A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(cx - xcPx)} ${f(tipY)}`,
            `L ${f(cx + xcPx)} ${f(tipY)}`,
            `A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(cx + xTanPx)} ${f(yTan)}`,
          ];

    const profilePath = [
      `M ${f(cx - bodyHalfPx)} ${f(baseBottomY)}`,
      `L ${f(cx - bodyHalfPx)} ${f(shoulderY)}`,
      `L ${f(cx - rootHalfPx)} ${f(shoulderY)}`,
      `Q ${f(cx - midHalfX - flankCtrlOffset)} ${f(midY)} ${f(cx - xTanPx)} ${f(yTan)}`,
      ...tipArcCmds,
      `Q ${f(cx + midHalfX + flankCtrlOffset)} ${f(midY)} ${f(cx + rootHalfPx)} ${f(shoulderY)}`,
      `L ${f(cx + bodyHalfPx)} ${f(shoulderY)}`,
      `L ${f(cx + bodyHalfPx)} ${f(baseBottomY)}`,
      'Z',
    ].join(' ');

    // Pitch width at pitchY
    const pitchT = (pitchY - tipY) / Math.max(1, shoulderY - tipY);
    const pitchHalfPx = tipHalfPx + (rootHalfPx - tipHalfPx) * pitchT;

    // Equal-area pass depth lines inside the cutter profile
    const passYs = (sim?.passDepths || []).map((d) => {
      const frac = Math.max(0.05, Math.min(1, d / Math.max(0.1, safeH)));
      return tipY + frac * (shoulderY - tipY);
    });

    return {
      cx,
      bodyHalfPx,
      rootHalfPx,
      tipHalfPx,
      pitchHalfPx,
      baseBottomY,
      shoulderY,
      tipY,
      pitchY,
      profilePath,
      safeH,
      safeTipW,
      safeTipR,
      bodyW,
      passYs,
    };
  }, [m, alphaDeg, profileDepth, tipWidth, tipRadius, cutterWidth, sim?.genWholeDepth, sim?.passDepths]);

  // Right view: disc cutter / grinding wheel / broach bar schematic
  const bodyGeom = useMemo(() => {
    const cx = 382;
    const cy = 82;
    const safeD = Math.max(16, cutterOuterDia || 63);
    const safeDb = Math.max(6, Math.min(safeD * 0.65, boreDia || 22));
    const safeW = Math.max(2, cutterWidth || 10);

    const discR = 35;
    const boreR = Math.max(7, discR * (safeDb / safeD));
    const sideW = Math.max(10, Math.min(24, (safeW / safeD) * 76));
    const fluteCount = Math.min(20, Math.max(6, Math.round(flutes || 12)));

    return {
      cx,
      cy,
      discCx: cx - 18,
      sideCx: cx + 44,
      discR,
      boreR,
      sideW,
      fluteCount,
      safeD,
      safeDb,
      safeW,
    };
  }, [cutterOuterDia, boreDia, cutterWidth, flutes]);

  const toothColor = cutType === 'roughing' ? '#d97706' : '#2563eb';
  const toothFill = cutType === 'roughing' ? 'rgba(217,119,6,0.12)' : 'rgba(37,99,235,0.11)';

  return (
    <div
      className={`w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/90 overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 468 164"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`FORM ${kindLabel} 단면 및 외형 도면`}
      >
        <defs>
          <pattern id="formGridPattern" width="14" height="14" patternUnits="userSpaceOnUse">
            <path
              d="M 14 0 L 0 0 0 14"
              fill="none"
              className="stroke-slate-200/60 dark:stroke-slate-800/60"
              strokeWidth="0.5"
            />
          </pattern>
        </defs>

        {/* Background blueprint grid */}
        <rect x="0" y="0" width="468" height="164" fill="url(#formGridPattern)" />

        {/* Vertical divider */}
        <line
          x1="296"
          y1="8"
          x2="296"
          y2="156"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="1"
        />

        {/* LEFT VIEW: FORM Cutter Tooth Profile */}
        <text x="10" y="14" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold">
          공구 치형 단면 · {kindLabel}
        </text>
        <text
          x="288"
          y="14"
          textAnchor="end"
          className="fill-slate-400 dark:fill-slate-500 text-[8.5px] font-mono"
        >
          m={formatMod(m)} · α={alphaDeg.toFixed(1)}°
        </text>

        {/* Symmetry axis */}
        <line
          x1={profileGeom.cx}
          y1={profileGeom.tipY - 14}
          x2={profileGeom.cx}
          y2={profileGeom.baseBottomY + 6}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.8"
          strokeDasharray="4 2.5 1.2 2.5"
        />

        {/* Equal-area pass reference lines */}
        {profileGeom.passYs.slice(0, -1).map((py, idx) => (
          <line
            key={idx}
            x1={profileGeom.cx - profileGeom.rootHalfPx * 0.85}
            y1={py}
            x2={profileGeom.cx + profileGeom.rootHalfPx * 0.85}
            y2={py}
            stroke="#3b82f6"
            strokeOpacity="0.35"
            strokeWidth="0.7"
            strokeDasharray="2.5 2"
          />
        ))}

        {/* Cutter tooth profile body */}
        <path
          d={profileGeom.profilePath}
          fill={toothFill}
          stroke={toothColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Pitch reference line */}
        <line
          x1={profileGeom.cx - profileGeom.bodyHalfPx - 8}
          y1={profileGeom.pitchY}
          x2={profileGeom.cx + profileGeom.bodyHalfPx + 10}
          y2={profileGeom.pitchY}
          stroke="#10b981"
          strokeWidth="0.95"
          strokeDasharray="5 2.5"
        />
        <text
          x={profileGeom.cx + profileGeom.bodyHalfPx + 12}
          y={profileGeom.pitchY + 3}
          fill="#059669"
          className="text-[7.5px] font-mono font-semibold"
        >
          기준선
        </text>

        {/* Dimension: s_tip (top bar) */}
        <line
          x1={profileGeom.cx - profileGeom.tipHalfPx}
          y1={profileGeom.tipY - 7}
          x2={profileGeom.cx + profileGeom.tipHalfPx}
          y2={profileGeom.tipY - 7}
          stroke="#059669"
          strokeWidth="1.2"
        />
        <circle cx={profileGeom.cx - profileGeom.tipHalfPx} cy={profileGeom.tipY - 7} r="1.5" fill="#059669" />
        <circle cx={profileGeom.cx + profileGeom.tipHalfPx} cy={profileGeom.tipY - 7} r="1.5" fill="#059669" />
        <text
          x={profileGeom.cx}
          y={profileGeom.tipY - 11}
          textAnchor="middle"
          className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
        >
          s_tip={profileGeom.safeTipW.toFixed(3)}
        </text>

        {/* Tip radius callout */}
        <text
          x={profileGeom.cx + profileGeom.tipHalfPx + 7}
          y={profileGeom.tipY + 4}
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          R{profileGeom.safeTipR.toFixed(2)}
        </text>

        {/* Dimension: profileDepth h_c (left vertical bar) */}
        <line
          x1={profileGeom.cx - profileGeom.bodyHalfPx - 10}
          y1={profileGeom.tipY}
          x2={profileGeom.cx - profileGeom.bodyHalfPx - 10}
          y2={profileGeom.shoulderY}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.85"
        />
        <line
          x1={profileGeom.cx - profileGeom.bodyHalfPx - 13}
          y1={profileGeom.tipY}
          x2={profileGeom.cx - profileGeom.tipHalfPx - 2}
          y2={profileGeom.tipY}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.65"
          strokeDasharray="2 2"
        />
        <line
          x1={profileGeom.cx - profileGeom.bodyHalfPx - 13}
          y1={profileGeom.shoulderY}
          x2={profileGeom.cx - profileGeom.bodyHalfPx}
          y2={profileGeom.shoulderY}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.65"
        />
        <text
          x={profileGeom.cx - profileGeom.bodyHalfPx - 14}
          y={(profileGeom.tipY + profileGeom.shoulderY) / 2 + 3}
          textAnchor="end"
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          h_c={profileGeom.safeH.toFixed(2)}
        </text>

        {/* Dimension: Cutter Width W (bottom bar) */}
        <line
          x1={profileGeom.cx - profileGeom.bodyHalfPx}
          y1={profileGeom.baseBottomY + 8}
          x2={profileGeom.cx + profileGeom.bodyHalfPx}
          y2={profileGeom.baseBottomY + 8}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.85"
        />
        <circle cx={profileGeom.cx - profileGeom.bodyHalfPx} cy={profileGeom.baseBottomY + 8} r="1.4" className="fill-slate-500" />
        <circle cx={profileGeom.cx + profileGeom.bodyHalfPx} cy={profileGeom.baseBottomY + 8} r="1.4" className="fill-slate-500" />
        <text
          x={profileGeom.cx}
          y={profileGeom.baseBottomY - 4}
          textAnchor="middle"
          className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
        >
          W={cutterWidth.toFixed(2)}
        </text>

        {/* Bottom left summary */}
        <text
          x="148"
          y="156"
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
        >
          절삭깊이 h={(sim?.genWholeDepth ?? profileGeom.safeH).toFixed(3)} mm · {passes}패스
          {cutType === 'roughing' ? ` · STOCK ${stockPerFlank.toFixed(3)}` : ''}
        </text>

        {/* RIGHT VIEW: Tool Body Outline */}
        <text x="306" y="14" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold">
          {bodyLabel}
        </text>

        {processKind === 'BROACH' ? (
          /* Progressive Broach Bar Schematic */
          <g>
            <line
              x1="306"
              y1="82"
              x2="458"
              y2="82"
              className="stroke-slate-400/70 dark:stroke-slate-600"
              strokeWidth="0.8"
              strokeDasharray="5 2.5 1.2 2.5"
            />
            {/* Pull shank */}
            <rect
              x="312"
              y="72"
              width="28"
              height="20"
              rx="1.5"
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.2"
            />
            {/* Stepped cutting teeth */}
            {Array.from({ length: 8 }).map((_, idx) => {
              const x0 = 340 + idx * 12;
              const stepH = 11 + idx * 1.9;
              return (
                <path
                  key={idx}
                  d={`M ${x0} ${82 - stepH} L ${x0 + 8} ${82 - stepH + 2.5} L ${x0 + 12} ${82 - stepH + 6} L ${x0 + 12} ${82 + stepH - 6} L ${x0 + 8} ${82 + stepH - 2.5} L ${x0} ${82 + stepH} Z`}
                  fill={toothFill}
                  stroke={toothColor}
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
              );
            })}
            {/* Tail pilot */}
            <rect
              x="436"
              y="73"
              width="18"
              height="18"
              rx="1.5"
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.2"
            />
            <text
              x="384"
              y="46"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-bold"
            >
              황삭 → 중삭 → 완성 다단 브로치
            </text>
            <text
              x="384"
              y="141"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-mono font-semibold"
            >
              {passes}패스 분할 · W={cutterWidth.toFixed(1)} mm
            </text>
            <text
              x="384"
              y="155"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
            >
              총 절삭 깊이 h_c={profileGeom.safeH.toFixed(3)} mm
            </text>
          </g>
        ) : (
          /* Disc Milling Cutter / Profiled Grinding Wheel Front + Side View */
          <g>
            {/* Front circular view */}
            <line
              x1={bodyGeom.discCx - bodyGeom.discR - 7}
              y1={bodyGeom.cy}
              x2={bodyGeom.discCx + bodyGeom.discR + 7}
              y2={bodyGeom.cy}
              className="stroke-slate-400/70 dark:stroke-slate-600"
              strokeWidth="0.7"
              strokeDasharray="4 2 1 2"
            />
            <line
              x1={bodyGeom.discCx}
              y1={bodyGeom.cy - bodyGeom.discR - 7}
              x2={bodyGeom.discCx}
              y2={bodyGeom.cy + bodyGeom.discR + 7}
              className="stroke-slate-400/70 dark:stroke-slate-600"
              strokeWidth="0.7"
              strokeDasharray="4 2 1 2"
            />
            <circle
              cx={bodyGeom.discCx}
              cy={bodyGeom.cy}
              r={bodyGeom.discR}
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.4"
            />

            {processKind === 'MILLING' ? (
              Array.from({ length: bodyGeom.fluteCount }).map((_, idx) => {
                const ang = (idx / bodyGeom.fluteCount) * Math.PI * 2;
                const rIn = bodyGeom.discR * 0.7;
                const rOut = bodyGeom.discR;
                return (
                  <line
                    key={idx}
                    x1={bodyGeom.discCx + rIn * Math.cos(ang)}
                    y1={bodyGeom.cy + rIn * Math.sin(ang)}
                    x2={bodyGeom.discCx + rOut * Math.cos(ang)}
                    y2={bodyGeom.cy + rOut * Math.sin(ang)}
                    stroke={toothColor}
                    strokeWidth="1"
                    strokeOpacity="0.65"
                  />
                );
              })
            ) : (
              <circle
                cx={bodyGeom.discCx}
                cy={bodyGeom.cy}
                r={bodyGeom.discR * 0.8}
                fill="none"
                stroke={toothColor}
                strokeWidth="0.9"
                strokeDasharray="3 2.5"
                strokeOpacity="0.7"
              />
            )}

            {/* Arbor Bore & Keyway */}
            <circle
              cx={bodyGeom.discCx}
              cy={bodyGeom.cy}
              r={bodyGeom.boreR}
              className="fill-white dark:fill-slate-900 stroke-slate-600 dark:stroke-slate-400"
              strokeWidth="1.15"
            />
            <rect
              x={bodyGeom.discCx - 2.2}
              y={bodyGeom.cy - bodyGeom.boreR - 2.8}
              width="4.4"
              height="3.2"
              className="fill-white dark:fill-slate-900 stroke-slate-600 dark:stroke-slate-400"
              strokeWidth="0.85"
            />

            {/* Side profile view (showing cutter width W and tapered involute rim) */}
            <path
              d={`M ${(bodyGeom.sideCx - bodyGeom.sideW / 2).toFixed(1)} ${(bodyGeom.cy - bodyGeom.discR + 8).toFixed(1)} L ${(bodyGeom.sideCx - bodyGeom.sideW * 0.22).toFixed(1)} ${(bodyGeom.cy - bodyGeom.discR).toFixed(1)} L ${(bodyGeom.sideCx + bodyGeom.sideW * 0.22).toFixed(1)} ${(bodyGeom.cy - bodyGeom.discR).toFixed(1)} L ${(bodyGeom.sideCx + bodyGeom.sideW / 2).toFixed(1)} ${(bodyGeom.cy - bodyGeom.discR + 8).toFixed(1)} L ${(bodyGeom.sideCx + bodyGeom.sideW / 2).toFixed(1)} ${(bodyGeom.cy + bodyGeom.discR - 8).toFixed(1)} L ${(bodyGeom.sideCx + bodyGeom.sideW * 0.22).toFixed(1)} ${(bodyGeom.cy + bodyGeom.discR).toFixed(1)} L ${(bodyGeom.sideCx - bodyGeom.sideW * 0.22).toFixed(1)} ${(bodyGeom.cy + bodyGeom.discR).toFixed(1)} L ${(bodyGeom.sideCx - bodyGeom.sideW / 2).toFixed(1)} ${(bodyGeom.cy + bodyGeom.discR - 8).toFixed(1)} Z`}
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            {/* Bore hidden lines in side view */}
            <rect
              x={bodyGeom.sideCx - bodyGeom.sideW / 2}
              y={bodyGeom.cy - bodyGeom.boreR}
              width={bodyGeom.sideW}
              height={bodyGeom.boreR * 2}
              className="fill-white/85 dark:fill-slate-900/85 stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.85"
              strokeDasharray="3 2"
            />

            {/* Outer diameter callout */}
            <text
              x={bodyGeom.discCx}
              y={bodyGeom.cy - bodyGeom.discR - 9}
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[8.5px] font-mono font-bold"
            >
              Ø{cutterOuterDia}
            </text>

            {/* Width callout above side view */}
            <line
              x1={bodyGeom.sideCx - bodyGeom.sideW / 2}
              y1={bodyGeom.cy - bodyGeom.discR - 6}
              x2={bodyGeom.sideCx + bodyGeom.sideW / 2}
              y2={bodyGeom.cy - bodyGeom.discR - 6}
              className="stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.8"
            />
            <text
              x={bodyGeom.sideCx}
              y={bodyGeom.cy - bodyGeom.discR - 9}
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
            >
              W{cutterWidth}
            </text>

            {/* Bottom right meta */}
            <text
              x="384"
              y="141"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-mono font-semibold"
            >
              {processKind === 'MILLING' ? `${flutes}날 · ` : ''}d_b Ø{boreDia}
            </text>
            <text
              x="384"
              y="155"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
            >
              Ø{cutterOuterDia} × W{cutterWidth} mm
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
