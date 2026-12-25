import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileCode2,
  Layers,
  Move,
  Printer,
  RotateCcw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HobCutType } from '../types/gear';
import { computeRecommendedProtuberanceByHeight, Point2D } from '../utils/hobSimulation';
import { CalcNumberInput } from './CalcNumberInput';

export interface ProtuberanceOverlayMetricRow {
  label: string;
  standardVal: string;
  protoVal: string;
  deltaVal: string;
  highlight?: 'ok' | 'warn' | 'danger';
}

export interface ProtuberanceOverlayData {
  modeLabel: string;
  toolName: string;
  partLabel: string;
  module: number;
  cutType: HobCutType;
  stock: number;
  protuberance: number;
  protuberanceHeight: number;
  hobAddendum: number;
  hobTipRadius: number;
  pressureAngle: number;
  pitchRadius: number;
  tipRadius: number;
  rootRadius: number;
  finishRootRadius: number;
  targetTifRadius: number;
  standardTifRadius: number;
  protoTifRadius: number;
  transversePitch: number;
  standardProfile: Point2D[];
  protoProfile: Point2D[];
  finishTargetProfile: Point2D[];
  protoUndercutPolygons: Point2D[][];
  flankStockPolygons: Point2D[][];
  maxUndercutPoint: Point2D | null;
  maxUndercutDepthMm: number;
  metrics: ProtuberanceOverlayMetricRow[];
}

interface ProtuberanceOverlayModalProps {
  isOpen: boolean;
  data: ProtuberanceOverlayData;
  onChangeProtuberance: (pr: number, height?: number) => void;
  onChangeProtuberanceHeight: (height: number) => void;
  onChangeStock: (stock: number) => void;
  onOpenGuide?: () => void;
  onClose: () => void;
}

type ProtoZoomMode = 'rootFillet' | 'rootFull' | 'full';

interface ViewBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 24;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

function toSvgPath(points: Point2D[], close = false): string {
  if (points.length === 0) return '';
  const cmds = points.map(
    (p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${(-p.y).toFixed(4)}`
  );
  return close ? `${cmds.join(' ')} Z` : cmds.join(' ');
}

function buildClosedSectorFill(profile: Point2D[], closeRadius: number): string {
  if (profile.length < 2) return '';
  const first = profile[0];
  const last = profile[profile.length - 1];
  const aLast = Math.atan2(last.y, last.x);
  const aFirst = Math.atan2(first.y, first.x);
  const pts: Point2D[] = [...profile];
  const steps = 12;
  for (let i = 0; i <= steps; i += 1) {
    const a = aLast + ((aFirst - aLast) * i) / steps;
    pts.push({ x: closeRadius * Math.cos(a), y: closeRadius * Math.sin(a) });
  }
  return toSvgPath(pts, true);
}

function sanitizeFileName(raw: string): string {
  return (raw || 'protuberance_overlay')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 64);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const ProtuberanceOverlayModal: React.FC<ProtuberanceOverlayModalProps> = ({
  isOpen,
  data,
  onChangeProtuberance,
  onChangeProtuberanceHeight,
  onChangeStock,
  onOpenGuide,
  onClose,
}) => {
  const [zoomMode, setZoomMode] = useState<ProtoZoomMode>('rootFillet');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [showProto, setShowProto] = useState(true);
  const [showStandard, setShowStandard] = useState(true);
  const [showFinishTarget, setShowFinishTarget] = useState(true);
  const [showAllowanceFill, setShowAllowanceFill] = useState(true);
  const [showRefCircles, setShowRefCircles] = useState(true);
  const [exportStatus, setExportStatus] = useState<string>('');

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    unitsPerPx: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setExportStatus('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const m = Math.max(0.2, data.module || 2);
  const minRootR = Math.min(data.rootRadius, data.finishRootRadius);
  const baseCloseR = Math.max(0.5, minRootR - m * 1.35);

  const protoFillPath = useMemo(
    () => buildClosedSectorFill(data.protoProfile, baseCloseR),
    [data.protoProfile, baseCloseR]
  );

  const finishFillPath = useMemo(
    () => buildClosedSectorFill(data.finishTargetProfile, baseCloseR),
    [data.finishTargetProfile, baseCloseR]
  );

  const baseViewBox = useMemo<ViewBoxRect>(() => {
    const allPts = [...data.standardProfile, ...data.protoProfile, ...data.finishTargetProfile];
    let minX = -Math.max(data.transversePitch * 0.95, m * 2.4);
    let maxX = Math.max(data.transversePitch * 0.95, m * 2.4);
    let minY = minRootR - m * 0.95;
    let maxY = data.tipRadius + m * 0.75;

    if (allPts.length > 0) {
      const xs = allPts.map((p) => p.x);
      const ys = allPts.map((p) => p.y);
      const pMinX = Math.min(...xs);
      const pMaxX = Math.max(...xs);
      const pMinY = Math.min(...ys);
      const pMaxY = Math.max(...ys);
      const padX = Math.max((pMaxX - pMinX) * 0.14, m * 0.45);
      const padY = Math.max((pMaxY - pMinY) * 0.18, m * 0.45);
      minX = pMinX - padX;
      maxX = pMaxX + padX;
      minY = pMinY - padY;
      maxY = pMaxY + padY;
    }

    if (zoomMode === 'rootFillet') {
      // Focus directly on the right-side root fillet + TIF transition zone where protuberance undercuts
      const focusX = data.maxUndercutPoint
        ? data.maxUndercutPoint.x * 0.92
        : data.transversePitch * 0.22;
      const focusY = data.maxUndercutPoint
        ? (data.maxUndercutPoint.y + data.protoTifRadius) * 0.5
        : (data.rootRadius + data.protoTifRadius) * 0.52;
      const halfSpan = Math.max(m * 0.72, data.protuberance * 8.5, 0.85);
      const w = halfSpan * 2.55;
      const h = halfSpan * 1.75;
      return {
        x: focusX - w * 0.46,
        y: -(focusY + h * 0.52),
        w,
        h,
      };
    }

    if (zoomMode === 'rootFull') {
      const focusY = (data.rootRadius + data.protoTifRadius) * 0.52;
      const halfSpan = Math.max(m * 1.15, data.transversePitch * 0.44);
      const w = halfSpan * 2.35;
      const h = halfSpan * 1.6;
      return {
        x: -w * 0.5,
        y: -(focusY + h * 0.54),
        w,
        h,
      };
    }

    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    return {
      x: minX,
      y: -maxY,
      w,
      h,
    };
  }, [
    data.standardProfile,
    data.protoProfile,
    data.finishTargetProfile,
    data.transversePitch,
    data.tipRadius,
    data.rootRadius,
    data.protoTifRadius,
    data.protuberance,
    data.maxUndercutPoint,
    m,
    minRootR,
    zoomMode,
  ]);

  const effectiveViewBox = useMemo<ViewBoxRect>(() => {
    const w = baseViewBox.w / zoomScale;
    const h = baseViewBox.h / zoomScale;
    const cx = baseViewBox.x + baseViewBox.w / 2 + panOffset.x;
    const cy = baseViewBox.y + baseViewBox.h / 2 + panOffset.y;
    return {
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
    };
  }, [baseViewBox, zoomScale, panOffset]);

  const viewStateRef = useRef({
    baseViewBox,
    effectiveViewBox,
    zoomScale,
    panOffset,
  });
  viewStateRef.current = { baseViewBox, effectiveViewBox, zoomScale, panOffset };

  const handleSelectZoomPreset = (mode: ProtoZoomMode) => {
    setZoomMode(mode);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleResetView = useCallback(() => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  const handleStepZoom = useCallback((factor: number) => {
    setZoomScale((prev) => clampZoom(prev * factor));
  }, []);

  // Cursor-centered wheel zoom
  useEffect(() => {
    if (!isOpen) return;
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const { baseViewBox: base, effectiveViewBox: eff, zoomScale: curScale } = viewStateRef.current;
      const zoomFactor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextScale = clampZoom(curScale * zoomFactor);
      if (Math.abs(nextScale - curScale) < 1e-6) return;

      const unitsPerPx = Math.max(eff.w / rect.width, eff.h / rect.height);
      const renderedW = eff.w / unitsPerPx;
      const renderedH = eff.h / unitsPerPx;
      const offsetX = (rect.width - renderedW) / 2;
      const offsetY = (rect.height - renderedH) / 2;

      const pxFromSvgLeft = e.clientX - rect.left - offsetX;
      const pyFromSvgTop = e.clientY - rect.top - offsetY;
      const worldX = eff.x + pxFromSvgLeft * unitsPerPx;
      const worldY = eff.y + pyFromSvgTop * unitsPerPx;

      const nextW = base.w / nextScale;
      const nextH = base.h / nextScale;
      const nextUnitsPerPx = Math.max(nextW / rect.width, nextH / rect.height);
      const nextRenderedW = nextW / nextUnitsPerPx;
      const nextRenderedH = nextH / nextUnitsPerPx;
      const nextOffsetX = (rect.width - nextRenderedW) / 2;
      const nextOffsetY = (rect.height - nextRenderedH) / 2;

      const nextX = worldX - (e.clientX - rect.left - nextOffsetX) * nextUnitsPerPx;
      const nextY = worldY - (e.clientY - rect.top - nextOffsetY) * nextUnitsPerPx;
      const nextCx = nextX + nextW / 2;
      const nextCy = nextY + nextH / 2;

      setZoomScale(nextScale);
      setPanOffset({
        x: nextCx - (base.x + base.w / 2),
        y: nextCy - (base.y + base.h / 2),
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const eff = viewStateRef.current.effectiveViewBox;
    const unitsPerPx = Math.max(eff.w / rect.width, eff.h / rect.height);

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: panOffset.x,
      panY: panOffset.y,
      unitsPerPx,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    setPanOffset({
      x: start.panX - dx * start.unitsPerPx,
      y: start.panY - dy * start.unitsPerPx,
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const buildStandaloneSvg = useCallback((widthPx = 1280, heightPx = 760): string | null => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(widthPx));
    clone.setAttribute('height', String(heightPx));
    clone.removeAttribute('class');

    const eff = viewStateRef.current.effectiveViewBox;
    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('x', String(eff.x - eff.w));
    bgRect.setAttribute('y', String(eff.y - eff.h));
    bgRect.setAttribute('width', String(eff.w * 3));
    bgRect.setAttribute('height', String(eff.h * 3));
    bgRect.setAttribute('fill', '#ffffff');
    clone.insertBefore(bgRect, clone.firstChild);

    return new XMLSerializer().serializeToString(clone);
  }, []);

  const flashExportStatus = (msg: string) => {
    setExportStatus(msg);
    window.setTimeout(() => setExportStatus(''), 2200);
  };

  const handleDownloadSvg = () => {
    const svgText = buildStandaloneSvg(1400, 840);
    if (!svgText) return;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(data.toolName)}_프로튜버런스_PR${data.protuberance.toFixed(3)}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    flashExportStatus('SVG 저장 완료');
  };

  const handleDownloadPng = () => {
    const svgW = 1480;
    const svgH = 820;
    const svgText = buildStandaloneSvg(svgW, svgH);
    if (!svgText) return;

    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const pad = 44;
      const headerH = 86;
      const legendH = 38;
      const rowH = 38;
      const tableH = data.metrics.length > 0 ? 46 + data.metrics.length * rowH + 20 : 0;
      const canvasW = svgW + pad * 2;
      const canvasH = pad + headerH + svgH + legendH + tableH + pad;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(svgUrl);
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px "Pretendard", "Malgun Gothic", sans-serif';
      ctx.fillText('프로튜버런스 (Protuberance) 가공 결과 단면 중첩 비교', pad, pad + 30);

      ctx.fillStyle = '#475569';
      ctx.font = '16px "Pretendard", "Malgun Gothic", monospace';
      ctx.fillText(
        `${data.modeLabel}  |  ${data.toolName}  |  ${data.partLabel}  |  pr=${data.protuberance.toFixed(3)} mm · h_pr=${data.protuberanceHeight.toFixed(3)} mm · STOCK=${data.stock.toFixed(3)} mm`,
        pad,
        pad + 60
      );

      const svgTop = pad + headerH;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad, svgTop, svgW, svgH);
      ctx.drawImage(img, pad, svgTop, svgW, svgH);

      const legY = svgTop + svgH + 25;
      ctx.font = 'bold 15px "Pretendard", "Malgun Gothic", sans-serif';
      let lx = pad;
      const drawLegend = (color: string, dashed: boolean, label: string) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        if (dashed) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(lx, legY - 5);
        ctx.lineTo(lx + 26, legY - 5);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#1e293b';
        ctx.fillText(label, lx + 34, legY);
        lx += ctx.measureText(label).width + 64;
      };
      drawLegend('#7c3aed', false, `프로튜버런스 가공 (pr=${data.protuberance.toFixed(3)})`);
      drawLegend('#64748b', true, '표준 공구 (pr=0)');
      drawLegend('#2563eb', false, '완성 목표 치형 (연삭 후)');

      if (data.metrics.length > 0) {
        const tblTop = svgTop + svgH + legendH + 14;
        const colW = [svgW * 0.28, svgW * 0.24, svgW * 0.24, svgW * 0.24];
        const headers = ['구분', '표준 공구 (pr=0)', '프로튜버런스 적용', '차이 / 판정'];
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(pad, tblTop, svgW, 42);
        ctx.font = 'bold 16px "Pretendard", "Malgun Gothic", sans-serif';
        ctx.textAlign = 'center';
        let cx = pad;
        headers.forEach((h, idx) => {
          ctx.fillStyle = idx === 2 ? '#ddd6fe' : '#ffffff';
          ctx.fillText(h, cx + colW[idx] / 2, tblTop + 27);
          cx += colW[idx];
        });
        data.metrics.forEach((row, rIdx) => {
          const ry = tblTop + 42 + rIdx * rowH;
          ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
          ctx.fillRect(pad, ry, svgW, rowH);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          ctx.strokeRect(pad, ry, svgW, rowH);
          const vals = [row.label, row.standardVal, row.protoVal, row.deltaVal];
          let xPos = pad;
          vals.forEach((v, cIdx) => {
            ctx.font =
              cIdx === 0
                ? 'bold 15px "Pretendard", "Malgun Gothic", sans-serif'
                : 'bold 15px monospace';
            ctx.fillStyle =
              cIdx === 2
                ? '#6d28d9'
                : cIdx === 3 && row.highlight === 'danger'
                  ? '#dc2626'
                  : cIdx === 3 && row.highlight === 'ok'
                    ? '#059669'
                    : '#0f172a';
            if (cIdx === 0) {
              ctx.textAlign = 'center';
              ctx.fillText(v, xPos + colW[cIdx] / 2, ry + 25);
            } else {
              ctx.textAlign = 'right';
              ctx.fillText(v, xPos + colW[cIdx] - 20, ry + 25);
            }
            xPos += colW[cIdx];
          });
        });
        ctx.textAlign = 'left';
      }

      URL.revokeObjectURL(svgUrl);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${sanitizeFileName(data.toolName)}_프로튜버런스_PR${data.protuberance.toFixed(3)}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      flashExportStatus('PNG 저장 완료');
    };
    img.onerror = () => URL.revokeObjectURL(svgUrl);
    img.src = svgUrl;
  };

  const handlePrintReport = () => {
    const svgText = buildStandaloneSvg(1100, 620);
    if (!svgText) return;

    const metricRowsHtml = data.metrics
      .map(
        (r) => `
        <tr>
          <td class="label">${escapeHtml(r.label)}</td>
          <td class="num">${escapeHtml(r.standardVal)}</td>
          <td class="num proto">${escapeHtml(r.protoVal)}</td>
          <td class="num">${escapeHtml(r.deltaVal)}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <title>프로튜버런스 가공 결과 단면 중첩 비교 — ${escapeHtml(data.toolName)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Pretendard", "Malgun Gothic", -apple-system, sans-serif; color: #0f172a; background: #fff; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #4c1d95; padding-bottom: 8px; margin-bottom: 12px; }
    .hdr h1 { margin: 0; font-size: 17px; }
    .hdr .sub { font-size: 11px; color: #475569; margin-top: 3px; font-family: monospace; }
    .svg-box { border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #fff; }
    .svg-box svg { width: 100%; height: auto; max-height: 115mm; display: block; margin: 0 auto; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 10px; }
    thead th { background: #1e293b; color: #fff; font-weight: 700; text-align: center; }
    td.label { text-align: center; font-weight: 700; background: #f8fafc; }
    td.num { text-align: right; font-family: monospace; font-weight: 600; }
    td.proto { color: #6d28d9; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>프로튜버런스 (Protuberance) 가공 결과 단면 중첩 비교</h1>
      <div class="sub">${escapeHtml(data.modeLabel)} · ${escapeHtml(data.toolName)} · ${escapeHtml(data.partLabel)} · pr=${data.protuberance.toFixed(3)} mm · h_pr=${data.protuberanceHeight.toFixed(3)} mm · STOCK=${data.stock.toFixed(3)} mm</div>
    </div>
  </div>
  <div class="svg-box">${svgText}</div>
  ${
    data.metrics.length > 0
      ? `<table>
          <thead><tr><th>구분</th><th>표준 공구 (pr=0)</th><th>프로튜버런스 적용</th><th>차이 / 판정</th></tr></thead>
          <tbody>${metricRowsHtml}</tbody>
        </table>`
      : ''
  }
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 600);
      }
    }, 150);
  };

  if (!isOpen) return null;

  const pxUnit = Math.max(effectiveViewBox.w, effectiveViewBox.h) / 560;
  const viewBox = `${effectiveViewBox.x.toFixed(4)} ${effectiveViewBox.y.toFixed(4)} ${effectiveViewBox.w.toFixed(4)} ${effectiveViewBox.h.toFixed(4)}`;

  const hasProto = data.protuberance > 1e-4;
  const effStock = data.cutType === 'roughing' ? data.stock : data.stock;
  const notchMargin = data.protuberance - effStock;
  const notchStatus: 'none' | 'ok' | 'borderline' | 'risk' = !hasProto
    ? 'none'
    : notchMargin >= 0.015
      ? 'ok'
      : notchMargin >= -0.001
        ? 'borderline'
        : 'risk';

  const recommendedH = Number((m * 0.35).toFixed(3));
  const recommendedPr = computeRecommendedProtuberanceByHeight(
    data.protuberanceHeight > 0 ? data.protuberanceHeight : recommendedH,
    m,
    data.pressureAngle,
    effStock
  );
  const protoPresets = [0, 0.03, 0.05, 0.08, 0.1, 0.12];

  const tifShifted = Math.abs(data.protoTifRadius - data.standardTifRadius) > 0.002;
  const refCircles = [
    { label: 'Tip da', r: data.tipRadius, color: '#64748b' },
    { label: 'PCD d', r: data.pitchRadius, color: '#0ea5e9' },
    { label: '목표 TIF', r: data.targetTifRadius, color: '#2563eb' },
    ...(tifShifted
      ? [{ label: '가공 TIF(Pr)', r: data.protoTifRadius, color: '#7c3aed' }]
      : []),
    { label: 'Root df', r: data.rootRadius, color: '#ef4444' },
  ];

  const isViewTransformed =
    Math.abs(zoomScale - 1) > 0.01 || Math.hypot(panOffset.x, panOffset.y) > 1e-4;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="프로튜버런스 가공 결과 단면 중첩 비교"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/70">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-violet-600 text-white shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  프로튜버런스 (Protuberance) 가공 결과 단면 중첩
                </h3>
                <span className="px-1.5 py-0.5 text-[10px] font-bold font-mono rounded bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300">
                  {data.modeLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {data.toolName} · {data.partLabel} · m={data.module.toFixed(3)} · 이뿌리 언더컷 및 연삭 단차 검토
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {exportStatus && (
              <span className="px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-md">
                {exportStatus}
              </span>
            )}
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                title="프로튜버런스 추가 항목 및 도식 안내 팝업 열기"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>도식 안내</span>
              </button>
            )}
            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden divide-x divide-slate-200 dark:divide-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold">
              <button
                type="button"
                onClick={handleDownloadPng}
                title="현재 단면 중첩 화면과 비교표를 PNG 이미지로 저장"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                title="현재 확대/이동된 단면을 벡터 SVG 도면으로 저장"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                title="프로튜버런스 가공 결과 리포트 인쇄 / PDF 출력"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span>인쇄</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Control Toolbar: Live Protuberance pr, Height h_pr, STOCK, and Zoom */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            {/* Protuberance pr */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                돌출량 pr
              </span>
              <div className="relative w-24">
                <CalcNumberInput
                  min={0}
                  max={1}
                  step={0.005}
                  value={data.protuberance}
                  onCommit={(val) => {
                    const p =
                      typeof val === 'number' && Number.isFinite(val)
                        ? Math.max(0, Math.min(1, Math.round(val * 10000) / 10000))
                        : 0;
                    onChangeProtuberance(p, p > 0 && data.protuberanceHeight <= 0 ? recommendedH : undefined);
                  }}
                  className="w-full pr-7 pl-2 py-1 text-xs font-mono-num tabular-nums font-bold text-right bg-violet-50/80 dark:bg-violet-950/40 border border-violet-300 dark:border-violet-700 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                />
                <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400">
                  mm
                </span>
              </div>
              <div className="hidden lg:inline-flex items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                {protoPresets.map((preset) => {
                  const active = Math.abs(data.protuberance - preset) < 1e-4;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onChangeProtuberance(
                          preset,
                          preset > 0 && data.protuberanceHeight <= 0 ? recommendedH : undefined
                        )
                      }
                      className={`px-1.5 py-1 text-[10.5px] font-mono-num cursor-pointer transition-colors ${
                        active
                          ? 'bg-violet-600 text-white font-bold'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950/30'
                      }`}
                    >
                      {preset.toFixed(2)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onChangeProtuberance(recommendedPr, recommendedH)}
                  title={`연삭여유(${effStock.toFixed(3)}) + 0.030 mm 추천 프로튜버런스 자동 적용`}
                  className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10.5px] font-semibold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>추천</span>
                </button>
              </div>
            </div>

            {/* Protuberance Height h_pr */}
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                높이 h<sub>pr</sub>
              </span>
              <div className="relative w-20">
                <CalcNumberInput
                  min={0}
                  max={Math.max(2, data.hobAddendum * 0.85)}
                  step={0.01}
                  value={data.protuberanceHeight}
                  onCommit={(val) =>
                    onChangeProtuberanceHeight(
                      typeof val === 'number' && Number.isFinite(val)
                        ? Math.max(0, Math.round(val * 1000) / 1000)
                        : 0
                    )
                  }
                  className="w-full pr-6 pl-1.5 py-1 text-xs font-mono-num tabular-nums font-semibold text-right bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                />
                <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[9.5px] font-mono text-slate-400">
                  mm
                </span>
              </div>
            </div>

            {/* Reference STOCK */}
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                STOCK
              </span>
              <div className="relative w-20">
                <CalcNumberInput
                  min={0}
                  max={2}
                  step={0.01}
                  value={data.stock}
                  onCommit={(val) =>
                    onChangeStock(
                      typeof val === 'number' && Number.isFinite(val)
                        ? Math.max(0, Math.round(val * 10000) / 10000)
                        : 0
                    )
                  }
                  className="w-full pr-6 pl-1.5 py-1 text-xs font-mono-num tabular-nums font-semibold text-right bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                />
                <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[9.5px] font-mono text-slate-400">
                  mm
                </span>
              </div>
            </div>
          </div>

          {/* Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[11px] font-semibold">
              {(
                [
                  { id: 'rootFillet', label: '이뿌리 확대' },
                  { id: 'rootFull', label: '치저 전체' },
                  { id: 'full', label: '전체 단면' },
                ] as const
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => handleSelectZoomPreset(z.id)}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    zoomMode === z.id
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden divide-x divide-slate-200 dark:divide-slate-700 bg-white dark:bg-slate-900 text-[11px]">
              <button
                type="button"
                onClick={() => handleStepZoom(1 / 1.3)}
                disabled={zoomScale <= MIN_ZOOM + 0.01}
                title="축소"
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 py-0.5 font-mono-num font-bold text-[10.5px] text-slate-700 dark:text-slate-200 min-w-[46px] text-center select-none">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => handleStepZoom(1.3)}
                disabled={zoomScale >= MAX_ZOOM - 0.01}
                title="확대"
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                disabled={!isViewTransformed}
                title="확대 / 이동 초기화"
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main SVG Overlay Canvas */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          <div className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white overflow-hidden">
            {/* Layer Toggles & Grinding Notch Verdict */}
            <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-violet-700">
                  <input
                    type="checkbox"
                    checked={showProto}
                    onChange={(e) => setShowProto(e.target.checked)}
                    className="accent-violet-600 rounded"
                  />
                  <span className="inline-block w-3.5 h-0.5 bg-violet-600 rounded" />
                  <span>프로튜버런스 가공 (pr={data.protuberance.toFixed(3)})</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={showStandard}
                    onChange={(e) => setShowStandard(e.target.checked)}
                    className="accent-slate-600 rounded"
                  />
                  <span className="inline-block w-3.5 h-0.5 border-t-2 border-dashed border-slate-500" />
                  <span>표준 공구 (pr=0)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-blue-700">
                  <input
                    type="checkbox"
                    checked={showFinishTarget}
                    onChange={(e) => setShowFinishTarget(e.target.checked)}
                    className="accent-blue-600 rounded"
                  />
                  <span className="inline-block w-3.5 h-0.5 bg-blue-600 rounded" />
                  <span>완성 목표 (연삭 후)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-violet-600">
                  <input
                    type="checkbox"
                    checked={showAllowanceFill}
                    onChange={(e) => setShowAllowanceFill(e.target.checked)}
                    className="accent-violet-500 rounded"
                  />
                  <span className="inline-block w-3 h-3 rounded-xs bg-violet-400/35 border border-violet-500/70" />
                  <span>언더컷 / 여유 영역</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={showRefCircles}
                    onChange={(e) => setShowRefCircles(e.target.checked)}
                    className="accent-slate-600 rounded"
                  />
                  <span>기준원</span>
                </label>
              </div>

              {/* Grinding Notch Clearance Verdict */}
              {notchStatus === 'ok' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold text-[10.5px]">
                  <CheckCircle2 className="w-3 h-3" />
                  치뿌리 단차 방지 양호 (여유 +{notchMargin.toFixed(3)} mm)
                </span>
              )}
              {notchStatus === 'borderline' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700 font-semibold text-[10.5px]">
                  <AlertTriangle className="w-3 h-3" />
                  단차 여유 경계 (+{notchMargin.toFixed(3)} mm · +0.02 이상 권장)
                </span>
              )}
              {notchStatus === 'risk' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 font-semibold text-[10.5px]">
                  <AlertTriangle className="w-3 h-3" />
                  돌출량 부족 ({notchMargin.toFixed(3)} mm) · 연삭 단차(Notch) 주의
                </span>
              )}
              {notchStatus === 'none' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-100 text-slate-600 font-semibold text-[10.5px]">
                  프로튜버런스 미적용 (상단 돌출량 pr 입력 시 즉시 중첩)
                </span>
              )}
            </div>

            {/* Interactive SVG Viewport */}
            <div
              ref={viewportRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onDoubleClick={handleResetView}
              className={`relative h-[350px] sm:h-[405px] w-full flex items-center justify-center bg-white touch-none select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <svg
                ref={svgRef}
                viewBox={viewBox}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-full block select-none pointer-events-none"
                role="img"
                aria-label="프로튜버런스 적용 및 표준 공구 치형 단면 중첩도"
              >
                <defs>
                  <pattern
                    id="agear-proto-undercut-hatch"
                    width={pxUnit * 6.5}
                    height={pxUnit * 6.5}
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(-45)"
                  >
                    <rect width={pxUnit * 6.5} height={pxUnit * 6.5} fill="rgba(124, 58, 237, 0.22)" />
                    <line
                      x1={0}
                      y1={0}
                      x2={0}
                      y2={pxUnit * 6.5}
                      stroke="rgba(109, 40, 217, 0.65)"
                      strokeWidth={pxUnit * 1.25}
                    />
                  </pattern>
                  <pattern
                    id="agear-proto-stock-hatch"
                    width={pxUnit * 7}
                    height={pxUnit * 7}
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width={pxUnit * 7} height={pxUnit * 7} fill="rgba(245, 158, 11, 0.16)" />
                    <line
                      x1={0}
                      y1={0}
                      x2={0}
                      y2={pxUnit * 7}
                      stroke="rgba(217, 119, 6, 0.45)"
                      strokeWidth={pxUnit * 1.15}
                    />
                  </pattern>
                </defs>

                {/* Reference Circles */}
                {showRefCircles &&
                  refCircles.map((c) => (
                    <circle
                      key={c.label}
                      cx={0}
                      cy={0}
                      r={c.r}
                      fill="none"
                      stroke={c.color}
                      strokeWidth={pxUnit * 1.0}
                      strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
                      opacity={0.55}
                    />
                  ))}

                {/* Symmetry Axis */}
                <line
                  x1={0}
                  x2={0}
                  y1={effectiveViewBox.y}
                  y2={effectiveViewBox.y + effectiveViewBox.h}
                  stroke="#94a3b8"
                  strokeOpacity={0.45}
                  strokeWidth={pxUnit * 0.9}
                  strokeDasharray={`${pxUnit * 5} ${pxUnit * 3}`}
                />

                {/* Gear Body Fill */}
                {showFinishTarget && finishFillPath && (
                  <path d={finishFillPath} fill="rgba(37, 99, 235, 0.06)" stroke="none" />
                )}
                {showProto && protoFillPath && (
                  <path d={protoFillPath} fill="rgba(124, 58, 237, 0.09)" stroke="none" />
                )}

                {/* Flank Grinding Stock Allowance Area (Amber) */}
                {showAllowanceFill &&
                  data.stock > 1e-5 &&
                  data.flankStockPolygons.map((poly, idx) => (
                    <path
                      key={`flank-stk-${idx}`}
                      d={toSvgPath(poly, true)}
                      fill="url(#agear-proto-stock-hatch)"
                      fillRule="evenodd"
                      stroke="rgba(217, 119, 6, 0.3)"
                      strokeWidth={pxUnit * 0.5}
                    />
                  ))}

                {/* Protuberance Undercut Relief Area (Violet) */}
                {showAllowanceFill &&
                  hasProto &&
                  data.protoUndercutPolygons.map((poly, idx) => (
                    <path
                      key={`proto-cut-${idx}`}
                      d={toSvgPath(poly, true)}
                      fill="url(#agear-proto-undercut-hatch)"
                      fillRule="evenodd"
                      stroke="rgba(109, 40, 217, 0.5)"
                      strokeWidth={pxUnit * 0.65}
                    />
                  ))}

                {/* Finishing Target Contour (Blue) */}
                {showFinishTarget && data.finishTargetProfile.length > 1 && (
                  <path
                    d={toSvgPath(data.finishTargetProfile, false)}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={pxUnit * 2.0}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Standard Tool Contour (pr = 0, Slate Dashed) */}
                {showStandard && data.standardProfile.length > 1 && (
                  <path
                    d={toSvgPath(data.standardProfile, false)}
                    fill="none"
                    stroke="#64748b"
                    strokeWidth={pxUnit * 1.9}
                    strokeDasharray={`${pxUnit * 5.5} ${pxUnit * 3}`}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Protuberance Machined Contour (Bold Violet) */}
                {showProto && data.protoProfile.length > 1 && (
                  <path
                    d={toSvgPath(data.protoProfile, false)}
                    fill="none"
                    stroke="#7c3aed"
                    strokeWidth={pxUnit * 2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Undercut Relief Callout Marker */}
                {hasProto && data.maxUndercutPoint && (
                  <g>
                    <circle
                      cx={data.maxUndercutPoint.x}
                      cy={-data.maxUndercutPoint.y}
                      r={pxUnit * 3.2}
                      fill="#7c3aed"
                      stroke="#ffffff"
                      strokeWidth={pxUnit * 1.1}
                    />
                    <line
                      x1={data.maxUndercutPoint.x}
                      y1={-data.maxUndercutPoint.y}
                      x2={data.maxUndercutPoint.x + pxUnit * 36}
                      y2={-data.maxUndercutPoint.y + pxUnit * 20}
                      stroke="#6d28d9"
                      strokeWidth={pxUnit * 1.2}
                    />
                    <text
                      x={data.maxUndercutPoint.x + pxUnit * 40}
                      y={-data.maxUndercutPoint.y + pxUnit * 23}
                      fontSize={pxUnit * 11}
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#6d28d9"
                    >
                      언더컷 {data.maxUndercutDepthMm.toFixed(3)} mm (pr {data.protuberance.toFixed(3)})
                    </text>
                  </g>
                )}

                {/* Reference Circle Labels */}
                {showRefCircles &&
                  refCircles.map((c) => {
                    const labelY = -c.r;
                    if (
                      labelY < effectiveViewBox.y + pxUnit * 14 ||
                      labelY > effectiveViewBox.y + effectiveViewBox.h - pxUnit * 10
                    ) {
                      return null;
                    }
                    return (
                      <text
                        key={`lbl-${c.label}`}
                        x={effectiveViewBox.x + pxUnit * 10}
                        y={labelY - pxUnit * 3.5}
                        fontSize={pxUnit * 9.5}
                        fontWeight="600"
                        fontFamily="monospace"
                        fill={c.color}
                      >
                        {c.label} (Ø{(c.r * 2).toFixed(2)})
                      </text>
                    );
                  })}
              </svg>

              {/* Top-right Compact Hob Tip Protuberance Schematic Inset */}
              <div className="pointer-events-none absolute right-2.5 top-2.5 w-[132px] rounded-lg bg-white/92 border border-violet-200/80 shadow-xs p-1.5">
                <div className="text-[9px] font-bold text-violet-700 flex items-center justify-between mb-0.5">
                  <span>공구 치끝 형상</span>
                  <span className="font-mono">pr {data.protuberance.toFixed(2)}</span>
                </div>
                <svg viewBox="0 0 110 56" className="w-full h-[50px] block">
                  {/* Standard dashed hob tooth tip (smooth tangent arcs) */}
                  <path
                    d="M 14 52 L 32 14 A 9 9 0 0 1 40 6 L 70 6 A 9 9 0 0 1 78 14 L 96 52"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="1.2"
                    strokeDasharray="3 2"
                  />
                  {/* Protuberance flared hob tooth tip (smooth tangent arcs) */}
                  <path
                    d={
                      hasProto
                        ? (() => {
                            const dx = Math.min(8, data.protuberance * 55);
                            const xL = (29 - dx).toFixed(1);
                            const xR = (81 + dx).toFixed(1);
                            const xcL = (37 - dx * 0.65).toFixed(1);
                            const xcR = (73 + dx * 0.65).toFixed(1);
                            return `M 14 52 L 26 27 L ${xL} 14 A 9 9 0 0 1 ${xcL} 6 L ${xcR} 6 A 9 9 0 0 1 ${xR} 14 L 84 27 L 96 52 Z`;
                          })()
                        : 'M 14 52 L 32 14 A 9 9 0 0 1 40 6 L 70 6 A 9 9 0 0 1 78 14 L 96 52 Z'
                    }
                    fill={hasProto ? 'rgba(124, 58, 237, 0.16)' : 'rgba(148, 163, 184, 0.12)'}
                    stroke={hasProto ? '#7c3aed' : '#64748b'}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  {hasProto && (
                    <>
                      <line x1="82" y1="6" x2="104" y2="6" stroke="#7c3aed" strokeWidth="0.8" />
                      <line x1="84" y1="27" x2="104" y2="27" stroke="#7c3aed" strokeWidth="0.8" />
                      <line x1="100" y1="6" x2="100" y2="27" stroke="#7c3aed" strokeWidth="1" />
                      <text x="88" y="42" fontSize="8" fontFamily="monospace" fill="#6d28d9" fontWeight="700">
                        h={data.protuberanceHeight.toFixed(2)}
                      </text>
                    </>
                  )}
                </svg>
              </div>

              {/* Bottom-left Pan/Zoom Hint */}
              <div className="pointer-events-none absolute left-2.5 bottom-2 px-2 py-0.5 rounded-md bg-white/85 border border-slate-200/80 text-[10px] text-slate-500 inline-flex items-center gap-1 shadow-2xs">
                <Move className="w-3 h-3 text-slate-400" />
                <span>휠 확대/축소 · 드래그 이동 · 더블클릭 초기화</span>
              </div>
            </div>
          </div>

          {/* Numeric Comparison Table */}
          {data.metrics.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <table className="w-full table-fixed border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 dark:bg-slate-950 text-white">
                    <th className="py-1.5 px-3 text-center font-bold border-r border-slate-700">구분</th>
                    <th className="py-1.5 px-3 text-center font-bold border-r border-slate-700 text-slate-300">
                      표준 공구 (pr=0)
                    </th>
                    <th className="py-1.5 px-3 text-center font-bold border-r border-slate-700 text-violet-300">
                      프로튜버런스 적용
                    </th>
                    <th className="py-1.5 px-3 text-center font-bold">차이 / 판정</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono-num tabular-nums">
                  {data.metrics.map((row) => (
                    <tr key={row.label} className="bg-white dark:bg-slate-900">
                      <td className="py-1.5 px-3 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                        {row.label}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800">
                        {row.standardVal}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-violet-700 dark:text-violet-300 border-r border-slate-200 dark:border-slate-800">
                        {row.protoVal}
                      </td>
                      <td
                        className={`py-1.5 px-3 text-right font-semibold ${
                          row.highlight === 'danger'
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.highlight === 'warn'
                              ? 'text-amber-600 dark:text-amber-400'
                              : row.highlight === 'ok'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.deltaVal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
