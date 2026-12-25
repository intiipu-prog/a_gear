import React, { useMemo } from 'react';
import { HobToolSpecs } from '../types/gear';

interface HobToolDrawingSvgProps {
  hobSpecs: HobToolSpecs;
}

const DEG = Math.PI / 180;

export const HobToolDrawingSvg: React.FC<HobToolDrawingSvgProps> = ({ hobSpecs }) => {
  const {
    module: m,
    pressureAngle: alphaDeg,
    outerDia,
    boreDia,
    hobLength,
    starts,
    gashes,
    hand,
    leadAngle,
    hobAddendum: ha0,
    hobDedendum: hf0,
    tipRadius: rho,
    hobToothThickness: s0,
    protuberance,
    protuberanceHeight,
    cutType,
    generatingKind = 'HOB',
    shaperCutterType = 'disc',
    shaperTeeth,
    shaperTopAngle = 5.0,
    shaperSideClearance = 2.0,
  } = hobSpecs;

  const resolvedShaperZ = Math.max(
    8,
    Math.round(shaperTeeth ?? Math.max(14, outerDia / Math.max(0.4, m || 2)))
  );
  const shaperTypeLabel =
    shaperCutterType === 'shank'
      ? '생크형 (Shank)'
      : shaperCutterType === 'bell'
        ? '벨형 (Bell)'
        : '디스크형 (Disc)';

  const formatMod = (val: number) =>
    Math.abs(val * 1000 - Math.round(val * 1000)) > 1e-4 ? val.toFixed(4) : val.toFixed(3);
  const bodyLabel =
    generatingKind === 'SHP'
      ? '공구 외형 (Gear Shaper)'
      : generatingKind === 'SKYVING'
        ? '공구 외형 (Skiving)'
        : '공구 외형 (Hob Body)';

  const drawing = useMemo(() => {
    const safeM = Math.max(0.2, m || 2);
    const pitch = Math.PI * safeM;
    const alpha = Math.max(10, Math.min(45, alphaDeg || 20)) * DEG;
    const tanA = Math.tan(alpha);
    const safeHa = Math.max(0.2 * safeM, ha0 || 1.25 * safeM);
    const safeHf = Math.max(0.2 * safeM, hf0 || 1.25 * safeM);
    const totalH = safeHa + safeHf;
    const halfS = Math.min(pitch * 0.44, Math.max(0.15 * safeM, (s0 || pitch / 2) / 2));

    // Coordinate mapping into left multi-tooth (3치) tool cross-section box
    const cx = 152;
    const boxTop = 28;
    const boxBottom = 128;

    const spanW = pitch * 3.12;
    const spanH = totalH + safeM * 1.1;
    const scale = Math.min(204 / spanW, (boxBottom - boxTop) / spanH);

    const pitchPx = pitch * scale;
    const pitchY = boxTop + (safeHa + safeM * 0.65) * scale;
    const tipY = pitchY - safeHa * scale;
    const rootY = pitchY + safeHf * scale;
    const baseBottomY = Math.min(140, rootY + Math.max(10, safeM * 0.36 * scale));

    // Half width at tip & root (clamped so adjacent 3 teeth never self-intersect and tips never pinch into needle points)
    const tipHalfRaw = Math.max(0.14 * safeM, halfS - safeHa * tanA);
    const rootHalf = Math.min(pitch * 0.485, halfS + safeHf * tanA);

    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const kA = (1 - sinA) / cosA; // tan((pi/2 - alpha)/2)
    const fullTipRhoStd = tipHalfRaw / kA;
    const requestedRho = Math.max(0.04 * safeM, rho || 0.3 * safeM);
    const safeRhoStd = Math.min(requestedRho, fullTipRhoStd, safeHa * 0.72);

    const prot = Math.max(0, protuberance || 0);
    const protH =
      prot > 0
        ? Math.min(safeHa * 0.7, Math.max(0.15 * safeM, protuberanceHeight || safeM * 0.35))
        : 0;

    // Effective tip geometry (with protuberance ramp if pr > 0)
    let effTipHalf = tipHalfRaw;
    let effSafeRho = safeRhoStd;
    let effXc = Math.max(0, tipHalfRaw - safeRhoStd * kA);
    let effXTan = effXc + safeRhoStd * cosA;
    let effDyTan = safeRhoStd * (1 - sinA);
    let xFlankAtProtMm = tipHalfRaw;

    if (prot > 0 && protH > 0) {
      xFlankAtProtMm = Math.max(0.1 * safeM, tipHalfRaw + protH * tanA);
      const tipHalfProt = Math.min(pitch * 0.45, tipHalfRaw + prot);
      const alphaP = Math.max(-35 * DEG, Math.min(60 * DEG, Math.atan2(xFlankAtProtMm - tipHalfProt, protH)));
      const sinP = Math.sin(alphaP);
      const cosP = Math.cos(alphaP);
      const kP = (1 - sinP) / cosP;
      const fullTipRhoP = tipHalfProt / kP;
      const maxRhoByProtH = (protH * 0.9) / Math.max(0.15, 1 - sinP);
      effSafeRho = Math.min(requestedRho, fullTipRhoP, maxRhoByProtH);
      effTipHalf = tipHalfProt;
      effXc = Math.max(0, tipHalfProt - effSafeRho * kP);
      effXTan = effXc + effSafeRho * cosP;
      effDyTan = effSafeRho * (1 - sinP);
    }

    // Subtle root fillet radius between tooth flank and root floor
    const halfRootGap = Math.max(0, pitch / 2 - rootHalf);
    const rootFilletK = (1 - sinA) / cosA;
    const rootFilletMm = Math.min(0.12 * safeM, halfRootGap * 0.75 / Math.max(0.2, rootFilletK), safeHf * 0.25);

    const f = (n: number) => n.toFixed(2);

    // Build exact SVG path commands for a single rack tooth centered at `centerOffsetMm`
    const buildToothCommands = (centerOffsetMm: number): string[] => {
      const ox = cx + centerOffsetMm * scale;
      const xRootL = ox - rootHalf * scale;
      const xRootR = ox + rootHalf * scale;

      const rPx = effSafeRho * scale;
      const xcPx = effXc * scale;
      const xTanPx = effXTan * scale;
      const dyTanPx = effDyTan * scale;

      const rfPx = rootFilletMm * scale;
      const rfExtPx = rootFilletMm * rootFilletK * scale;
      const rfDxFlankPx = rootFilletMm * cosA * scale;
      const rfDyFlankPx = rootFilletMm * (1 - sinA) * scale;

      const cmds: string[] = [];

      // Left root floor -> smooth concave root fillet into left flank
      if (rfPx > 0.6) {
        const xFilletBaseL = xRootL - rfExtPx;
        const xFilletTanL = xRootL - rfExtPx + rfDxFlankPx;
        const yFilletTanL = rootY - rfDyFlankPx;
        cmds.push(`L ${f(xFilletBaseL)} ${f(rootY)}`);
        cmds.push(`A ${f(rfPx)} ${f(rfPx)} 0 0 0 ${f(xFilletTanL)} ${f(yFilletTanL)}`);
      } else {
        cmds.push(`L ${f(xRootL)} ${f(rootY)}`);
      }

      // Left flank up to protuberance start (if active)
      if (prot > 0 && protH > 0) {
        const yProtBase = tipY + protH * scale;
        const xProtBaseL = ox - xFlankAtProtMm * scale;
        cmds.push(`L ${f(xProtBaseL)} ${f(yProtBase)}`);
      }

      // Left flank / protuberance ramp up to exact tip arc tangent point
      cmds.push(`L ${f(ox - xTanPx)} ${f(tipY + dyTanPx)}`);

      // Smooth C1-tangent circular tip arc(s)
      if (xcPx <= 0.35) {
        // Full-radius smooth circular dome connecting left tangent directly to right tangent
        cmds.push(`A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(ox + xTanPx)} ${f(tipY + dyTanPx)}`);
      } else {
        // Left circular corner arc -> flat crest -> right circular corner arc
        cmds.push(`A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(ox - xcPx)} ${f(tipY)}`);
        cmds.push(`L ${f(ox + xcPx)} ${f(tipY)}`);
        cmds.push(`A ${f(rPx)} ${f(rPx)} 0 0 1 ${f(ox + xTanPx)} ${f(tipY + dyTanPx)}`);
      }

      // Right protuberance ramp down (if active)
      if (prot > 0 && protH > 0) {
        const yProtBase = tipY + protH * scale;
        const xProtBaseR = ox + xFlankAtProtMm * scale;
        cmds.push(`L ${f(xProtBaseR)} ${f(yProtBase)}`);
      }

      // Right flank -> smooth concave root fillet into right root floor
      if (rfPx > 0.6) {
        const xFilletTanR = xRootR + rfExtPx - rfDxFlankPx;
        const yFilletTanR = rootY - rfDyFlankPx;
        const xFilletBaseR = xRootR + rfExtPx;
        cmds.push(`L ${f(xFilletTanR)} ${f(yFilletTanR)}`);
        cmds.push(`A ${f(rfPx)} ${f(rfPx)} 0 0 0 ${f(xFilletBaseR)} ${f(rootY)}`);
      } else {
        cmds.push(`L ${f(xRootR)} ${f(rootY)}`);
      }

      return cmds;
    };

    // Dashed standard tooth reference contour on center tooth when protuberance > 0
    let stdCenterTipPath = '';
    if (prot > 0 && protH > 0) {
      const rStdPx = safeRhoStd * scale;
      const xcStdPx = Math.max(0, tipHalfRaw - safeRhoStd * kA) * scale;
      const xTanStdPx = (Math.max(0, tipHalfRaw - safeRhoStd * kA) + safeRhoStd * cosA) * scale;
      const dyTanStdPx = safeRhoStd * (1 - sinA) * scale;
      const yProtBase = tipY + protH * scale;
      const xProtBase = xFlankAtProtMm * scale;
      const parts = [
        `M ${f(cx - xProtBase)} ${f(yProtBase)}`,
        `L ${f(cx - xTanStdPx)} ${f(tipY + dyTanStdPx)}`,
      ];
      if (xcStdPx <= 0.35) {
        parts.push(`A ${f(rStdPx)} ${f(rStdPx)} 0 0 1 ${f(cx + xTanStdPx)} ${f(tipY + dyTanStdPx)}`);
      } else {
        parts.push(`A ${f(rStdPx)} ${f(rStdPx)} 0 0 1 ${f(cx - xcStdPx)} ${f(tipY)}`);
        parts.push(`L ${f(cx + xcStdPx)} ${f(tipY)}`);
        parts.push(`A ${f(rStdPx)} ${f(rStdPx)} 0 0 1 ${f(cx + xTanStdPx)} ${f(tipY + dyTanStdPx)}`);
      }
      parts.push(`L ${f(cx + xProtBase)} ${f(yProtBase)}`);
      stdCenterTipPath = parts.join(' ');
    }

    // 3 full teeth across [-1, 0, +1] pitches
    const toothOffsets = [-pitch, 0, pitch];
    const allTeethCmds = toothOffsets.flatMap((offset) => buildToothCommands(offset));

    const leftEdgeX = Math.max(46, cx - pitchPx - rootHalf * scale - 4);
    const rightEdgeX = Math.min(258, cx + pitchPx + rootHalf * scale + 4);

    const fullRackPath = [
      `M ${f(leftEdgeX)} ${f(baseBottomY)}`,
      `L ${f(leftEdgeX)} ${f(rootY)}`,
      ...allTeethCmds,
      `L ${f(rightEdgeX)} ${f(rootY)}`,
      `L ${f(rightEdgeX)} ${f(baseBottomY)}`,
      'Z',
    ].join(' ');

    return {
      cx,
      pitch,
      pitchPx,
      pitchY,
      tipY,
      rootY,
      baseBottomY,
      halfSPx: halfS * scale,
      tipHalfPx: effTipHalf * scale,
      fullRackPath,
      stdCenterTipPath,
      protBaseY: prot > 0 && protH > 0 ? tipY + protH * scale : tipY,
      leftEdgeX,
      rightEdgeX,
      hasProt: prot > 0,
    };
  }, [m, alphaDeg, ha0, hf0, rho, s0, protuberance, protuberanceHeight, cutType]);

  // Right side hob cylindrical body schematic proportions (scaled to 80% vertical height)
  const bodyGeom = useMemo(() => {
    const safeDa = Math.max(20, outerDia || 70);
    const safeDb = Math.max(8, Math.min(safeDa * 0.72, boreDia || 27));
    const safeL = Math.max(20, hobLength || 70);

    const cx = 386;
    const cy = 83;
    const maxW = 96;
    const maxH = 72;
    const s = Math.min(maxW / safeL, maxH / safeDa);
    const w = Math.max(44, safeL * s);
    const h = Math.max(38, safeDa * s);
    const boreH = Math.max(11, safeDb * s);

    return {
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
      cx,
      cy,
      boreH,
      boreY: cy - boreH / 2,
    };
  }, [outerDia, boreDia, hobLength]);

  // Right side Gear Shaper Pinion Cutter blueprint (Upper half pinion tooth view + lower axial section)
  const shaperSvg = useMemo(() => {
    const cx = 384;
    const planCy = 66;
    const rOuter = 30;
    const rPitch = 25.5;
    const rRoot = 21.5;
    const safeDa = Math.max(16, outerDia || 70);
    const safeDb = Math.max(6, Math.min(safeDa * 0.65, boreDia || 27));
    const rHole = Math.max(5.5, Math.min(13.5, (safeDb / safeDa) * rOuter));
    const rCbore = Math.min(rRoot - 2.5, rHole + 3.8);

    // Draw top half-circle of involute-like pinion cutter teeth (from -10° to 190°)
    const visTeeth = Math.max(12, Math.min(28, resolvedShaperZ));
    const stepA = (Math.PI * 2) / visTeeth;
    const pts: string[] = [];
    const startAngle = -Math.PI; // left (-180 deg) -> sweep over top (-90 deg) -> right (0 deg)
    const endAngle = 0;
    const toothCountHalf = Math.max(5, Math.round(visTeeth / 2));
    for (let i = 0; i < toothCountHalf; i += 1) {
      const a0 = startAngle + (i / toothCountHalf) * (endAngle - startAngle);
      const aSpan = (endAngle - startAngle) / toothCountHalf;
      const aRootL = a0 + aSpan * 0.08;
      const aTipL = a0 + aSpan * 0.3;
      const aTipR = a0 + aSpan * 0.7;
      const aRootR = a0 + aSpan * 0.92;
      const coords: Array<[number, number]> = [
        [cx + rRoot * Math.cos(aRootL), planCy + rRoot * Math.sin(aRootL)],
        [cx + rOuter * Math.cos(aTipL), planCy + rOuter * Math.sin(aTipL)],
        [cx + rOuter * Math.cos(aTipR), planCy + rOuter * Math.sin(aTipR)],
        [cx + rRoot * Math.cos(aRootR), planCy + rRoot * Math.sin(aRootR)],
      ];
      coords.forEach(([px, py], cIdx) => {
        pts.push(`${i === 0 && cIdx === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      });
    }
    // Close straight along horizontal centerline
    pts.push(`L ${(cx + rRoot).toFixed(1)} ${planCy.toFixed(1)}`);
    pts.push(`L ${(cx - rRoot).toFixed(1)} ${planCy.toFixed(1)} Z`);

    // Axial side cross-section below (y = 84..122)
    const secTopY = 85;
    const secH = Math.max(20, Math.min(30, (hobLength || 22) * 0.85));
    const secBotY = secTopY + secH;
    const halfTopW = 34;
    const taperPx = Math.max(2.2, Math.min(5.5, (shaperSideClearance || 2) * 1.4));
    const halfBotW = halfTopW - taperPx;
    const topDropPx = Math.max(1.5, Math.min(4.2, (shaperTopAngle || 5) * 0.42));
    const halfHolePx = Math.max(6, Math.min(14, (safeDb / safeDa) * halfTopW));

    return {
      cx,
      planCy,
      rOuter,
      rPitch,
      rRoot,
      rHole,
      rCbore,
      stepA,
      halfGearPath: pts.join(' '),
      secTopY,
      secBotY,
      secH,
      halfTopW,
      halfBotW,
      topDropPx,
      halfHolePx,
    };
  }, [outerDia, boreDia, hobLength, resolvedShaperZ, shaperTopAngle, shaperSideClearance]);

  const toothColor = cutType === 'roughing' ? '#d97706' : '#2563eb';
  const toothFill = cutType === 'roughing' ? 'rgba(217,119,6,0.12)' : 'rgba(37,99,235,0.11)';

  return (
    <div className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/90 overflow-hidden">
      <svg
        viewBox="0 0 468 164"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="호브 공구 단면(3치) 및 외형 도면"
      >
        <defs>
          <pattern id="hobGridPattern" width="14" height="14" patternUnits="userSpaceOnUse">
            <path
              d="M 14 0 L 0 0 0 14"
              fill="none"
              className="stroke-slate-200/60 dark:stroke-slate-800/60"
              strokeWidth="0.5"
            />
          </pattern>
        </defs>

        {/* Background blueprint grid */}
        <rect x="0" y="0" width="468" height="164" fill="url(#hobGridPattern)" />

        {/* Vertical divider between Tool Section (Left) and Hob Body (Right) */}
        <line
          x1="296"
          y1="8"
          x2="296"
          y2="156"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="1"
        />

        {/* LEFT VIEW: Tool Section (공구 단면 · 3개의 잇수) */}
        <text
          x="10"
          y="14"
          className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold"
        >
          공구 단면 (3치) · {generatingKind}
        </text>
        <text
          x="288"
          y="14"
          textAnchor="end"
          className="fill-slate-400 dark:fill-slate-500 text-[8.5px] font-mono"
        >
          mₙ={formatMod(m)} · αₙ={alphaDeg.toFixed(1)}°
        </text>

        {/* Center tooth symmetry lines (3 teeth) */}
        {[-1, 0, 1].map((idx) => (
          <line
            key={idx}
            x1={drawing.cx + idx * drawing.pitchPx}
            y1={idx === 0 ? drawing.tipY - 12 : drawing.tipY - 8}
            x2={drawing.cx + idx * drawing.pitchPx}
            y2={drawing.baseBottomY + (idx === 0 ? 4 : 1)}
            className="stroke-slate-400/60 dark:stroke-slate-600"
            strokeWidth={idx === 0 ? '0.8' : '0.6'}
            strokeDasharray="4 2.5 1.2 2.5"
          />
        ))}

        {/* 3-Tooth Rack Section fill & stroke */}
        <path
          d={drawing.fullRackPath}
          fill={toothFill}
          stroke={toothColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Standard tooth tip dashed reference on center tooth when protuberance > 0 */}
        {drawing.hasProt && drawing.stdCenterTipPath && (
          <g>
            <path
              d={drawing.stdCenterTipPath}
              fill="none"
              stroke="#7c3aed"
              strokeOpacity="0.6"
              strokeWidth="0.9"
              strokeDasharray="2.5 2"
            />
            <line
              x1={drawing.cx + drawing.tipHalfPx + 1}
              y1={drawing.protBaseY}
              x2={drawing.cx + drawing.tipHalfPx + 14}
              y2={drawing.protBaseY}
              stroke="#7c3aed"
              strokeOpacity="0.7"
              strokeWidth="0.7"
              strokeDasharray="1.8 1.5"
            />
          </g>
        )}

        {/* Pitch (p) dimension bar between left tooth & center tooth */}
        <line
          x1={drawing.cx - drawing.pitchPx}
          y1={drawing.tipY - 7}
          x2={drawing.cx}
          y2={drawing.tipY - 7}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.8"
        />
        <circle cx={drawing.cx - drawing.pitchPx} cy={drawing.tipY - 7} r="1.4" className="fill-slate-500 dark:fill-slate-400" />
        <circle cx={drawing.cx} cy={drawing.tipY - 7} r="1.4" className="fill-slate-500 dark:fill-slate-400" />
        <text
          x={drawing.cx - drawing.pitchPx / 2}
          y={drawing.tipY - 10}
          textAnchor="middle"
          className="fill-slate-600 dark:fill-slate-300 text-[8px] font-mono font-semibold"
        >
          p={drawing.pitch.toFixed(2)}
        </text>

        {/* Pitch reference line */}
        <line
          x1={drawing.leftEdgeX - 6}
          y1={drawing.pitchY}
          x2={drawing.rightEdgeX + 6}
          y2={drawing.pitchY}
          stroke="#10b981"
          strokeWidth="0.95"
          strokeDasharray="5 2.5"
        />
        <text
          x={drawing.rightEdgeX + 4}
          y={drawing.pitchY - 3}
          fill="#059669"
          className="text-[7.5px] font-mono font-semibold"
        >
          기준선
        </text>

        {/* Dimension: s0 along center tooth pitch line */}
        <line
          x1={drawing.cx - drawing.halfSPx}
          y1={drawing.pitchY}
          x2={drawing.cx + drawing.halfSPx}
          y2={drawing.pitchY}
          stroke="#059669"
          strokeWidth="1.8"
        />
        <circle cx={drawing.cx - drawing.halfSPx} cy={drawing.pitchY} r="1.8" fill="#059669" />
        <circle cx={drawing.cx + drawing.halfSPx} cy={drawing.pitchY} r="1.8" fill="#059669" />
        <text
          x={drawing.cx}
          y={drawing.baseBottomY - 2}
          textAnchor="middle"
          className="fill-slate-800 dark:fill-slate-100 text-[8.5px] font-mono font-bold"
        >
          s₀={s0.toFixed(3)}
        </text>

        {/* Dimension: ha0 (left vertical bar above pitch line) */}
        <line
          x1={drawing.leftEdgeX - 4}
          y1={drawing.tipY}
          x2={drawing.leftEdgeX - 4}
          y2={drawing.pitchY}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.85"
        />
        <line
          x1={drawing.leftEdgeX - 7}
          y1={drawing.tipY}
          x2={drawing.cx - drawing.pitchPx - drawing.tipHalfPx - 2}
          y2={drawing.tipY}
          className="stroke-slate-400/70 dark:stroke-slate-600"
          strokeWidth="0.65"
          strokeDasharray="2 2"
        />
        <text
          x={drawing.leftEdgeX - 7}
          y={(drawing.tipY + drawing.pitchY) / 2 + 3}
          textAnchor="end"
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          hₐ₀={ha0.toFixed(2)}
        </text>

        {/* Dimension: hf0 (right vertical bar below pitch line) */}
        <line
          x1={drawing.rightEdgeX + 4}
          y1={drawing.pitchY}
          x2={drawing.rightEdgeX + 4}
          y2={drawing.rootY}
          className="stroke-slate-500 dark:stroke-slate-400"
          strokeWidth="0.85"
        />
        <text
          x={drawing.rightEdgeX + 7}
          y={(drawing.pitchY + drawing.rootY) / 2 + 3}
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          h_f₀={hf0.toFixed(2)}
        </text>

        {/* Tip radius callout on center tooth */}
        <text
          x={drawing.cx + drawing.tipHalfPx + 4}
          y={drawing.tipY + 2}
          className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-semibold"
        >
          R{rho.toFixed(2)}
        </text>

        {/* Bottom tool section summary */}
        <text
          x="152"
          y="156"
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
        >
          전치높이 h₀={(ha0 + hf0).toFixed(3)} mm · 피치 p={drawing.pitch.toFixed(3)} mm
          {drawing.hasProt ? ` · 프로튜버런스 ${protuberance.toFixed(3)}` : ''}
        </text>

        {/* RIGHT VIEW: Gear Shaper Pinion Cutter Blueprint vs Cylindrical Hob Body */}
        <text
          x="306"
          y="14"
          className="fill-slate-700 dark:fill-slate-200 text-[9px] font-bold"
        >
          {bodyLabel}
        </text>

        {generatingKind === 'SHP' ? (
          <g>
            {/* Vertical symmetry axis */}
            <line
              x1={shaperSvg.cx}
              y1="22"
              x2={shaperSvg.cx}
              y2="132"
              className="stroke-slate-400/75 dark:stroke-slate-600"
              strokeWidth="0.75"
              strokeDasharray="4 2.5 1.2 2.5"
            />

            {/* Upper: Half-Pinion Cutter Plan View (Outside / Pitch / Bore) */}
            <path
              d={shaperSvg.halfGearPath}
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Pitch circle dashed arc */}
            <path
              d={`M ${(shaperSvg.cx - shaperSvg.rPitch).toFixed(1)} ${shaperSvg.planCy} A ${shaperSvg.rPitch} ${shaperSvg.rPitch} 0 0 1 ${(shaperSvg.cx + shaperSvg.rPitch).toFixed(1)} ${shaperSvg.planCy}`}
              fill="none"
              stroke="#10b981"
              strokeWidth="0.85"
              strokeDasharray="3.5 2"
            />
            {/* Inner bore / C'Bore or Shank circle */}
            {shaperCutterType === 'shank' ? (
              <path
                d={`M ${(shaperSvg.cx - shaperSvg.rHole).toFixed(1)} ${shaperSvg.planCy} A ${shaperSvg.rHole} ${shaperSvg.rHole} 0 0 1 ${(shaperSvg.cx + shaperSvg.rHole).toFixed(1)} ${shaperSvg.planCy} Z`}
                className="fill-slate-200/80 dark:fill-slate-700/80 stroke-slate-500 dark:stroke-slate-400"
                strokeWidth="0.9"
              />
            ) : (
              <>
                <path
                  d={`M ${(shaperSvg.cx - shaperSvg.rCbore).toFixed(1)} ${shaperSvg.planCy} A ${shaperSvg.rCbore} ${shaperSvg.rCbore} 0 0 1 ${(shaperSvg.cx + shaperSvg.rCbore).toFixed(1)} ${shaperSvg.planCy}`}
                  fill="none"
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth="0.75"
                  strokeDasharray="2.5 1.8"
                />
                <path
                  d={`M ${(shaperSvg.cx - shaperSvg.rHole).toFixed(1)} ${shaperSvg.planCy} A ${shaperSvg.rHole} ${shaperSvg.rHole} 0 0 1 ${(shaperSvg.cx + shaperSvg.rHole).toFixed(1)} ${shaperSvg.planCy} Z`}
                  className="fill-white dark:fill-slate-950 stroke-slate-500 dark:stroke-slate-400"
                  strokeWidth="0.9"
                />
              </>
            )}

            {/* Outside Dia callout */}
            <text
              x={shaperSvg.cx + shaperSvg.rOuter + 4}
              y={shaperSvg.planCy - 18}
              className="fill-slate-700 dark:fill-slate-200 text-[7.5px] font-mono font-bold"
            >
              Ø{outerDia}
            </text>
            <text
              x={shaperSvg.cx + shaperSvg.rOuter + 4}
              y={shaperSvg.planCy - 8}
              fill="#059669"
              className="text-[7px] font-mono font-semibold"
            >
              d₀≈{(resolvedShaperZ * m).toFixed(1)}
            </text>

            {/* Lower: Axial Cross-Section (Tapered Side Clearance + Top Rake Angle + Bore/Shank) */}
            {shaperCutterType === 'shank' ? (
              <>
                {/* Integral vertical Shank extending downward/upward from cutter head */}
                <rect
                  x={shaperSvg.cx - shaperSvg.halfHolePx}
                  y={shaperSvg.secTopY - 12}
                  width={shaperSvg.halfHolePx * 2}
                  height={12}
                  className="fill-slate-200/80 dark:fill-slate-700/75 stroke-slate-500 dark:stroke-slate-400"
                  strokeWidth="0.95"
                />
                {/* Tapered cutting head (widest at cutting face bottom, relieved toward shank) */}
                <polygon
                  points={`${(shaperSvg.cx - shaperSvg.halfBotW).toFixed(1)},${shaperSvg.secTopY} ${(shaperSvg.cx + shaperSvg.halfBotW).toFixed(1)},${shaperSvg.secTopY} ${(shaperSvg.cx + shaperSvg.halfTopW).toFixed(1)},${(shaperSvg.secBotY - shaperSvg.topDropPx).toFixed(1)} ${(shaperSvg.cx + shaperSvg.halfHolePx).toFixed(1)},${shaperSvg.secBotY} ${(shaperSvg.cx - shaperSvg.halfHolePx).toFixed(1)},${shaperSvg.secBotY} ${(shaperSvg.cx - shaperSvg.halfTopW).toFixed(1)},${(shaperSvg.secBotY - shaperSvg.topDropPx).toFixed(1)}`}
                  fill={toothFill}
                  stroke={toothColor}
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
                <text
                  x={shaperSvg.cx}
                  y={shaperSvg.secTopY + shaperSvg.secH * 0.58}
                  textAnchor="middle"
                  className="fill-slate-700 dark:fill-slate-200 text-[7.5px] font-mono font-bold"
                >
                  d_s Ø{boreDia}
                </text>
              </>
            ) : (
              <>
                {/* Disc / Bell Tapered Cutter Body with Top Angle & Side Clearance */}
                <polygon
                  points={`${(shaperSvg.cx - shaperSvg.halfTopW).toFixed(1)},${(shaperSvg.secTopY + shaperSvg.topDropPx).toFixed(1)} ${(shaperSvg.cx - shaperSvg.halfHolePx).toFixed(1)},${shaperSvg.secTopY} ${(shaperSvg.cx + shaperSvg.halfHolePx).toFixed(1)},${shaperSvg.secTopY} ${(shaperSvg.cx + shaperSvg.halfTopW).toFixed(1)},${(shaperSvg.secTopY + shaperSvg.topDropPx).toFixed(1)} ${(shaperSvg.cx + shaperSvg.halfBotW).toFixed(1)},${shaperSvg.secBotY} ${(shaperSvg.cx - shaperSvg.halfBotW).toFixed(1)},${shaperSvg.secBotY}`}
                  fill={toothFill}
                  stroke={toothColor}
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
                {/* Recessed C'Bore & Arbor Hole */}
                <rect
                  x={shaperSvg.cx - shaperSvg.halfHolePx}
                  y={shaperSvg.secTopY}
                  width={shaperSvg.halfHolePx * 2}
                  height={shaperSvg.secH}
                  className="fill-white/90 dark:fill-slate-950/90 stroke-slate-500 dark:stroke-slate-400"
                  strokeWidth="0.9"
                  strokeDasharray="3 1.8"
                />
                {shaperCutterType === 'bell' && (
                  <rect
                    x={shaperSvg.cx - shaperSvg.halfHolePx * 1.45}
                    y={shaperSvg.secTopY}
                    width={shaperSvg.halfHolePx * 2.9}
                    height={shaperSvg.secH * 0.45}
                    fill="none"
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth="0.8"
                  />
                )}
                <text
                  x={shaperSvg.cx}
                  y={shaperSvg.secTopY + shaperSvg.secH * 0.62}
                  textAnchor="middle"
                  className="fill-slate-700 dark:fill-slate-200 text-[7.5px] font-mono font-bold"
                >
                  d_b Ø{boreDia}
                </text>
              </>
            )}

            {/* Width (L) vertical dimension on right of axial section */}
            <line
              x1={shaperSvg.cx + shaperSvg.halfTopW + 6}
              y1={shaperSvg.secTopY}
              x2={shaperSvg.cx + shaperSvg.halfTopW + 6}
              y2={shaperSvg.secBotY}
              className="stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.8"
            />
            <text
              x={shaperSvg.cx + shaperSvg.halfTopW + 9}
              y={shaperSvg.secTopY + shaperSvg.secH * 0.56}
              className="fill-slate-700 dark:fill-slate-200 text-[7.5px] font-mono font-bold"
            >
              W={hobLength}
            </text>

            {/* Reciprocating stroke indicator arrow on left */}
            <line
              x1={shaperSvg.cx - shaperSvg.halfTopW - 8}
              y1={shaperSvg.secTopY + 2}
              x2={shaperSvg.cx - shaperSvg.halfTopW - 8}
              y2={shaperSvg.secBotY - 2}
              stroke="#059669"
              strokeWidth="1.05"
            />
            <polygon
              points={`${shaperSvg.cx - shaperSvg.halfTopW - 10.5},${shaperSvg.secTopY + 5} ${shaperSvg.cx - shaperSvg.halfTopW - 5.5},${shaperSvg.secTopY + 5} ${shaperSvg.cx - shaperSvg.halfTopW - 8},${shaperSvg.secTopY + 1}`}
              fill="#059669"
            />
            <polygon
              points={`${shaperSvg.cx - shaperSvg.halfTopW - 10.5},${shaperSvg.secBotY - 5} ${shaperSvg.cx - shaperSvg.halfTopW - 5.5},${shaperSvg.secBotY - 5} ${shaperSvg.cx - shaperSvg.halfTopW - 8},${shaperSvg.secBotY - 1}`}
              fill="#059669"
            />

            {/* Bottom Shaper Cutter Metadata */}
            <text
              x="384"
              y="141"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-mono font-semibold"
            >
              z₀={resolvedShaperZ}치 · {shaperTypeLabel}
            </text>
            <text
              x="384"
              y="155"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
            >
              상면각 {shaperTopAngle.toFixed(1)}° · 측면여유 {shaperSideClearance.toFixed(1)}°
            </text>
          </g>
        ) : (
          <g>
            {/* Hob center axis */}
            <line
              x1={bodyGeom.x - 14}
              y1={bodyGeom.cy}
              x2={bodyGeom.x + bodyGeom.w + 14}
              y2={bodyGeom.cy}
              className="stroke-slate-400/80 dark:stroke-slate-600"
              strokeWidth="0.8"
              strokeDasharray="5 2.5 1.2 2.5"
            />

            {/* Hob outer body rectangle */}
            <rect
              x={bodyGeom.x}
              y={bodyGeom.y}
              width={bodyGeom.w}
              height={bodyGeom.h}
              rx="2.5"
              fill={toothFill}
              stroke={toothColor}
              strokeWidth="1.35"
            />

            {/* Hob cutting gashes / helical grooves representation */}
            {[0.18, 0.34, 0.5, 0.66, 0.82].map((t, idx) => {
              const gx = bodyGeom.x + bodyGeom.w * t;
              const slant = hand === 'RH' ? 5 : -5;
              return (
                <line
                  key={idx}
                  x1={gx - slant}
                  y1={bodyGeom.y + 2.5}
                  x2={gx + slant}
                  y2={bodyGeom.y + bodyGeom.h - 2.5}
                  stroke={toothColor}
                  strokeOpacity="0.35"
                  strokeWidth="0.95"
                />
              );
            })}

            {/* Bore (Arbor hole) dashed lines */}
            <rect
              x={bodyGeom.x}
              y={bodyGeom.boreY}
              width={bodyGeom.w}
              height={bodyGeom.boreH}
              className="fill-white/85 dark:fill-slate-900/85 stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.95"
              strokeDasharray="3.5 2"
            />

            {/* Dimension: Length L (top) */}
            <line
              x1={bodyGeom.x}
              y1={bodyGeom.y - 8}
              x2={bodyGeom.x + bodyGeom.w}
              y2={bodyGeom.y - 8}
              className="stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.85"
            />
            <line
              x1={bodyGeom.x}
              y1={bodyGeom.y - 11}
              x2={bodyGeom.x}
              y2={bodyGeom.y - 2}
              className="stroke-slate-400"
              strokeWidth="0.65"
            />
            <line
              x1={bodyGeom.x + bodyGeom.w}
              y1={bodyGeom.y - 11}
              x2={bodyGeom.x + bodyGeom.w}
              y2={bodyGeom.y - 2}
              className="stroke-slate-400"
              strokeWidth="0.65"
            />
            <text
              x={bodyGeom.cx}
              y={bodyGeom.y - 11}
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[8.5px] font-mono font-bold"
            >
              L={hobLength}
            </text>

            {/* Dimension: Da (left side of body) */}
            <line
              x1={bodyGeom.x - 8}
              y1={bodyGeom.y}
              x2={bodyGeom.x - 8}
              y2={bodyGeom.y + bodyGeom.h}
              className="stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="0.85"
            />
            <text
              x={bodyGeom.x - 11}
              y={bodyGeom.cy - 2}
              textAnchor="end"
              className="fill-slate-800 dark:fill-slate-100 text-[8px] font-mono font-bold"
            >
              Ø{outerDia}
            </text>

            {/* Dimension: db (bore inside label) */}
            <text
              x={bodyGeom.cx}
              y={bodyGeom.cy + 3}
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8px] font-mono font-bold"
            >
              d_b Ø{boreDia}
            </text>

            {/* Body bottom meta */}
            <text
              x="386"
              y="141"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 text-[8.5px] font-mono font-semibold"
            >
              {starts}줄 ({hand}) · {gashes}홈
            </text>
            <text
              x="386"
              y="155"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[8px] font-mono"
            >
              리드각 γ₀={leadAngle.toFixed(2)}°
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
