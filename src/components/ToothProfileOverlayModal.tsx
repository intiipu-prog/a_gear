import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  Layers,
  Move,
  Printer,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HobCutType } from '../types/gear';
import { Point2D } from '../utils/hobSimulation';
import { CalcNumberInput } from './CalcNumberInput';

export interface ToothOverlayMetricRow {
  label: string;
  finishVal: string;
  roughVal: string;
  deltaVal: string;
}

export interface ToothOverlayData {
  modeLabel: string;
  toolName: string;
  partLabel: string;
  isInternal?: boolean;
  module: number;
  cutType: HobCutType;
  stock: number;
  pitchRadius: number;
  tipRadius: number;
  finishRootRadius: number;
  roughRootRadius: number;
  tifRadius?: number;
  transversePitch: number;
  finishProfile: Point2D[];
  roughProfile: Point2D[];
  stockPolygons?: Point2D[][];
  metrics: ToothOverlayMetricRow[];
}

interface ToothProfileOverlayModalProps {
  isOpen: boolean;
  data: ToothOverlayData;
  onChangeCutType: (cutType: HobCutType) => void;
  onChangeStock: (stock: number) => void;
  onClose: () => void;
}

type OverlayZoomMode = 'full' | 'flank' | 'root';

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

function buildBetweenRibbonPath(finishPts: Point2D[], roughPts: Point2D[]): string {
  if (finishPts.length < 2 || roughPts.length < 2) return '';
  const combined: Point2D[] = [...finishPts, ...[...roughPts].reverse()];
  return toSvgPath(combined, true);
}

function findPointNearRadius(pts: Point2D[], targetR: number, side: 'right' | 'left'): Point2D | null {
  let best: Point2D | null = null;
  let bestDiff = Infinity;
  for (const p of pts) {
    if (side === 'right' && p.x < 0) continue;
    if (side === 'left' && p.x > 0) continue;
    const r = Math.hypot(p.x, p.y);
    const diff = Math.abs(r - targetR);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = p;
    }
  }
  return best;
}

function sanitizeFileName(raw: string): string {
  return (raw || 'tooth_overlay')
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

export const ToothProfileOverlayModal: React.FC<ToothProfileOverlayModalProps> = ({
  isOpen,
  data,
  onChangeCutType,
  onChangeStock,
  onClose,
}) => {
  const [zoomMode, setZoomMode] = useState<OverlayZoomMode>('full');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [showFinish, setShowFinish] = useState(true);
  const [showRough, setShowRough] = useState(true);
  const [showStockFill, setShowStockFill] = useState(true);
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

  // Reset zoom & pan when modal opens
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
  const minRootR = Math.min(data.finishRootRadius, data.roughRootRadius);
  const maxOuterR = Math.max(data.tipRadius, data.finishRootRadius, data.roughRootRadius);
  const baseCloseR = data.isInternal
    ? maxOuterR + m * 1.4
    : Math.max(0.5, minRootR - m * 1.35);

  const finishFillPath = useMemo(
    () => buildClosedSectorFill(data.finishProfile, baseCloseR),
    [data.finishProfile, baseCloseR]
  );

  const roughFillPath = useMemo(
    () => buildClosedSectorFill(data.roughProfile, baseCloseR),
    [data.roughProfile, baseCloseR]
  );

  const fallbackRibbonPath = useMemo(
    () => buildBetweenRibbonPath(data.finishProfile, data.roughProfile),
    [data.finishProfile, data.roughProfile]
  );

  const rightPitchFinish = useMemo(
    () => findPointNearRadius(data.finishProfile, data.pitchRadius, 'right'),
    [data.finishProfile, data.pitchRadius]
  );
  const rightPitchRough = useMemo(
    () => findPointNearRadius(data.roughProfile, data.pitchRadius, 'right'),
    [data.roughProfile, data.pitchRadius]
  );

  const baseViewBox = useMemo<ViewBoxRect>(() => {
    const allPts = [...data.finishProfile, ...data.roughProfile];
    let minX = -Math.max(data.transversePitch * 0.95, m * 2.4);
    let maxX = Math.max(data.transversePitch * 0.95, m * 2.4);
    let minY = data.isInternal ? data.tipRadius - m * 0.6 : minRootR - m * 0.95;
    let maxY = data.isInternal ? maxOuterR + m * 0.95 : data.tipRadius + m * 0.75;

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

    if (zoomMode === 'flank' && rightPitchFinish) {
      const cx = rightPitchFinish.x;
      const cy = rightPitchFinish.y;
      const halfSpan = Math.max(m * 0.85, data.stock * 7.5, 0.75);
      const w = halfSpan * 2.5;
      const h = halfSpan * 1.9;
      return {
        x: cx - w * 0.5,
        y: -(cy + h * 0.5),
        w,
        h,
      };
    }

    if (zoomMode === 'root') {
      const rootY = (data.finishRootRadius + data.roughRootRadius) / 2;
      const halfSpan = Math.max(m * 1.15, data.transversePitch * 0.42);
      const w = halfSpan * 2.2;
      const h = halfSpan * 1.65;
      return {
        x: -w * 0.5,
        y: -(rootY + h * 0.58),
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
    data.finishProfile,
    data.roughProfile,
    data.transversePitch,
    data.isInternal,
    data.tipRadius,
    data.finishRootRadius,
    data.roughRootRadius,
    data.stock,
    m,
    minRootR,
    maxOuterR,
    zoomMode,
    rightPitchFinish,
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

  const handleSelectZoomPreset = (mode: OverlayZoomMode) => {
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

  // Cursor-centered mouse wheel zoom (non-passive so outer modal does not scroll)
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

      // Exact screen -> SVG world mapping with preserveAspectRatio="xMidYMid meet"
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

  // Pointer drag pan handlers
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
      // ignore if capture was already released
    }
  };

  // Build standalone serialized SVG string (white background + explicit dimensions)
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

  // Export 1: Standalone SVG download
  const handleDownloadSvg = () => {
    const svgText = buildStandaloneSvg(1400, 840);
    if (!svgText) return;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(data.toolName)}_단면중첩_ST${data.stock.toFixed(3)}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    flashExportStatus('SVG 저장 완료');
  };

  // Export 2: High-res PNG CAD Report (header + SVG + legend + comparison table)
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

      // Background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);

      // Header
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px "Pretendard", "Malgun Gothic", sans-serif';
      ctx.fillText('완성 / 황삭 치형 단면 중첩 비교', pad, pad + 30);

      ctx.fillStyle = '#475569';
      ctx.font = '16px "Pretendard", "Malgun Gothic", monospace';
      ctx.fillText(
        `${data.modeLabel}  |  ${data.toolName}  |  ${data.partLabel}  |  m=${data.module.toFixed(3)}  |  편측 STOCK ${data.stock.toFixed(3)} mm`,
        pad,
        pad + 60
      );

      // Right status tag
      const cutText = `기준: ${data.cutType === 'roughing' ? '황삭 (Roughing)' : '완성 (Finishing)'} · 배율 ${Math.round(zoomScale * 100)}%`;
      ctx.textAlign = 'right';
      ctx.fillStyle = data.cutType === 'roughing' ? '#b45309' : '#1d4ed8';
      ctx.font = 'bold 16px "Pretendard", "Malgun Gothic", monospace';
      ctx.fillText(cutText, canvasW - pad, pad + 30);
      ctx.textAlign = 'left';

      // SVG Frame
      const svgTop = pad + headerH;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad, svgTop, svgW, svgH);
      ctx.drawImage(img, pad, svgTop, svgW, svgH);

      // Legend Row
      const legY = svgTop + svgH + 25;
      ctx.font = 'bold 15px "Pretendard", "Malgun Gothic", sans-serif';
      let lx = pad;
      const drawLegendItem = (color: string, dashed: boolean, label: string) => {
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
        lx += ctx.measureText(label).width + 66;
      };
      drawLegendItem('#2563eb', false, '완성 치형 (Finishing)');
      drawLegendItem('#d97706', true, '황삭 치형 (Roughing)');
      ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.fillRect(lx, legY - 13, 18, 14);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, legY - 13, 18, 14);
      ctx.fillStyle = '#1e293b';
      ctx.fillText(`STOCK 가공여유 (${data.stock.toFixed(3)} mm/면)`, lx + 26, legY);

      // Metrics Table
      if (data.metrics.length > 0) {
        const tblTop = svgTop + svgH + legendH + 14;
        const colW = [svgW * 0.25, svgW * 0.25, svgW * 0.25, svgW * 0.25];
        const headers = ['구분', '완성 (Finishing)', '황삭 (Roughing)', '차이 (Δ)'];

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(pad, tblTop, svgW, 42);
        ctx.font = 'bold 16px "Pretendard", "Malgun Gothic", sans-serif';
        ctx.textAlign = 'center';
        let cx = pad;
        headers.forEach((h, idx) => {
          ctx.fillStyle = idx === 1 ? '#93c5fd' : idx === 2 ? '#fcd34d' : '#ffffff';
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

          const vals = [row.label, row.finishVal, row.roughVal, row.deltaVal];
          let xPos = pad;
          vals.forEach((v, cIdx) => {
            ctx.font =
              cIdx === 0
                ? 'bold 15px "Pretendard", "Malgun Gothic", sans-serif'
                : 'bold 16px monospace';
            ctx.fillStyle =
              cIdx === 1
                ? '#1d4ed8'
                : cIdx === 2
                  ? '#b45309'
                  : cIdx === 3
                    ? '#334155'
                    : '#0f172a';
            if (cIdx === 0) {
              ctx.textAlign = 'center';
              ctx.fillText(v, xPos + colW[cIdx] / 2, ry + 25);
            } else {
              ctx.textAlign = 'right';
              ctx.fillText(v, xPos + colW[cIdx] - 24, ry + 25);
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
      a.download = `${sanitizeFileName(data.toolName)}_단면중첩_ST${data.stock.toFixed(3)}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      flashExportStatus('PNG 저장 완료');
    };
    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
    };
    img.src = svgUrl;
  };

  // Export 3: Print / PDF via hidden iframe (no window.open)
  const handlePrintReport = () => {
    const svgText = buildStandaloneSvg(1100, 620);
    if (!svgText) return;

    const metricRowsHtml = data.metrics
      .map(
        (r) => `
        <tr>
          <td class="label">${escapeHtml(r.label)}</td>
          <td class="num finish">${escapeHtml(r.finishVal)}</td>
          <td class="num rough">${escapeHtml(r.roughVal)}</td>
          <td class="num">${escapeHtml(r.deltaVal)}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <title>완성 / 황삭 치형 단면 중첩 비교 — ${escapeHtml(data.toolName)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Pretendard", "Malgun Gothic", -apple-system, sans-serif; color: #0f172a; background: #fff; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1e293b; padding-bottom: 8px; margin-bottom: 12px; }
    .hdr h1 { margin: 0; font-size: 17px; }
    .hdr .sub { font-size: 11px; color: #475569; margin-top: 3px; font-family: monospace; }
    .hdr .tag { font-size: 11px; font-weight: 700; color: ${data.cutType === 'roughing' ? '#b45309' : '#1d4ed8'}; font-family: monospace; }
    .svg-box { border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; text-align: center; background: #fff; }
    .svg-box svg { width: 100%; height: auto; max-height: 115mm; display: block; margin: 0 auto; }
    .legend { display: flex; gap: 18px; align-items: center; font-size: 11px; margin: 8px 0 10px; color: #334155; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
    .ln-fin { display: inline-block; width: 18px; height: 2.5px; background: #2563eb; }
    .ln-rgh { display: inline-block; width: 18px; height: 0; border-top: 2.5px dashed #d97706; }
    .bx-stk { display: inline-block; width: 12px; height: 12px; background: rgba(245,158,11,0.3); border: 1px solid #d97706; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 10px; }
    thead th { background: #1e293b; color: #fff; font-weight: 700; text-align: center; }
    td.label { text-align: center; font-weight: 700; background: #f8fafc; }
    td.num { text-align: right; font-family: monospace; font-weight: 600; }
    td.finish { color: #1d4ed8; }
    td.rough { color: #b45309; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>완성 / 황삭 치형 단면 중첩 비교</h1>
      <div class="sub">${escapeHtml(data.modeLabel)} · ${escapeHtml(data.toolName)} · ${escapeHtml(data.partLabel)} · m=${data.module.toFixed(3)} · 편측 STOCK ${data.stock.toFixed(3)} mm</div>
    </div>
    <div class="tag">기준: ${data.cutType === 'roughing' ? '황삭 (Roughing)' : '완성 (Finishing)'} · 배율 ${Math.round(zoomScale * 100)}%</div>
  </div>
  <div class="svg-box">${svgText}</div>
  <div class="legend">
    <span><i class="ln-fin"></i>완성 치형 (Finishing)</span>
    <span><i class="ln-rgh"></i>황삭 치형 (Roughing)</span>
    <span><i class="bx-stk"></i>STOCK 가공여유 (${data.stock.toFixed(3)} mm/면)</span>
  </div>
  ${
    data.metrics.length > 0
      ? `<table>
          <thead><tr><th>구분</th><th>완성 (Finishing)</th><th>황삭 (Roughing)</th><th>차이 (Δ)</th></tr></thead>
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

    const cleanup = () => {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 600);
    };

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        cleanup();
      }
    }, 150);
  };

  if (!isOpen) return null;

  const pxUnit = Math.max(effectiveViewBox.w, effectiveViewBox.h) / 560;
  const viewBox = `${effectiveViewBox.x.toFixed(4)} ${effectiveViewBox.y.toFixed(4)} ${effectiveViewBox.w.toFixed(4)} ${effectiveViewBox.h.toFixed(4)}`;

  const rootDiaDelta = (data.roughRootRadius - data.finishRootRadius) * 2;
  const hasRootDiaDelta = Math.abs(rootDiaDelta) > 0.0015;

  const refCircles = [
    { label: 'Tip da', r: data.tipRadius, color: '#64748b' },
    { label: 'PCD d', r: data.pitchRadius, color: '#0ea5e9' },
    ...(data.tifRadius && Number.isFinite(data.tifRadius) && data.tifRadius > 0
      ? [{ label: 'TIF', r: data.tifRadius, color: '#f59e0b' }]
      : []),
    ...(hasRootDiaDelta
      ? [
          { label: '황삭 Root df', r: data.roughRootRadius, color: '#d97706' },
          { label: '완성 Root df', r: data.finishRootRadius, color: '#ef4444' },
        ]
      : [{ label: 'Root df', r: data.finishRootRadius, color: '#ef4444' }]),
  ];

  const isRoughActive = data.cutType === 'roughing';
  const hasExplicitStockPolys = Boolean(data.stockPolygons && data.stockPolygons.length > 0);
  const hasAnyAllowance = data.stock > 1e-5 || hasRootDiaDelta;
  const stockPresets = [0.03, 0.05, 0.08, 0.1, 0.15, 0.2];
  const isViewTransformed =
    Math.abs(zoomScale - 1) > 0.01 || Math.hypot(panOffset.x, panOffset.y) > 1e-4;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="완성 및 황삭 치형 단면 중첩 비교"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/70">
          <div className="flex items-center gap-2 min-w-0">
            <div
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
            >
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  완성 / 황삭 치형 단면 중첩 비교
                </h3>
                <span className="px-1.5 py-0.5 text-[10px] font-bold font-mono rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {data.modeLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {data.toolName} · {data.partLabel} · m={data.module.toFixed(3)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {exportStatus && (
              <span className="px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-md">
                {exportStatus}
              </span>
            )}
            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden divide-x divide-slate-200 dark:divide-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold">
              <button
                type="button"
                onClick={handleDownloadPng}
                title="현재 단면 중첩 화면과 비교표를 PNG 이미지로 저장"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                title="현재 확대/이동된 치형 단면을 벡터 SVG 도면으로 저장"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                title="치형 단면 중첩 비교 리포트 인쇄 / PDF 출력"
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

        {/* Control Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
          {/* Active Process Selector (완성 / 황삭) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeCutType('finishing')}
                style={!isRoughActive ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  !isRoughActive
                    ? 'text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                완성 (Finishing)
              </button>
              <button
                type="button"
                onClick={() => onChangeCutType('roughing')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  isRoughActive
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                황삭 (Roughing)
              </button>
            </div>

            {/* Live STOCK control */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                편측 STOCK
              </span>
              <div className="relative w-24">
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
                  aria-label="편측 STOCK (mm)"
                  className="w-full pr-7 pl-2 py-1 text-xs font-mono-num tabular-nums font-bold text-right bg-amber-50/80 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-md text-slate-900 dark:text-slate-100 outline-none"
                />
                <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400">
                  mm
                </span>
              </div>
              <div className="hidden lg:inline-flex items-stretch rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700">
                {stockPresets.map((preset) => {
                  const active = Math.abs(data.stock - preset) < 1e-4;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChangeStock(preset)}
                      className={`px-1.5 py-1 text-[10.5px] font-mono-num cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-600 text-white font-bold'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                      }`}
                    >
                      {preset.toFixed(2)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Preset & Interactive Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[11px] font-semibold">
              {(
                [
                  { id: 'full', label: '전체 단면' },
                  { id: 'flank', label: '치면 확대' },
                  { id: 'root', label: '치저 확대' },
                ] as const
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => handleSelectZoomPreset(z.id)}
                  style={zoomMode === z.id ? { backgroundColor: 'var(--agear-accent)' } : undefined}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    zoomMode === z.id
                      ? 'text-white shadow-xs'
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
              <span
                className="px-2 py-0.5 font-mono-num font-bold text-[10.5px] text-slate-700 dark:text-slate-200 min-w-[46px] text-center select-none"
                title="현재 확대 배율"
              >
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
            {/* Layer visibility bar */}
            <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-blue-700">
                  <input
                    type="checkbox"
                    checked={showFinish}
                    onChange={(e) => setShowFinish(e.target.checked)}
                    className="accent-blue-600 rounded"
                  />
                  <span className="inline-block w-3.5 h-0.5 bg-blue-600 rounded" />
                  <span>완성 치형 (Finishing)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-amber-700">
                  <input
                    type="checkbox"
                    checked={showRough}
                    onChange={(e) => setShowRough(e.target.checked)}
                    className="accent-amber-600 rounded"
                  />
                  <span className="inline-block w-3.5 h-0.5 border-t-2 border-dashed border-amber-600" />
                  <span>황삭 치형 (Roughing)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-amber-600">
                  <input
                    type="checkbox"
                    checked={showStockFill}
                    onChange={(e) => setShowStockFill(e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                  <span className="inline-block w-3 h-3 rounded-xs bg-amber-400/45 border border-amber-500/70" />
                  <span>
                    STOCK 가공여유 ({data.stock.toFixed(3)} mm/면
                    {hasRootDiaDelta
                      ? ` · 치저 Δdf ${rootDiaDelta >= 0 ? '+' : ''}${rootDiaDelta.toFixed(3)} mm`
                      : ''}
                    )
                  </span>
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
              <span className="font-mono text-[10.5px] text-slate-500">
                현재 선택:{' '}
                <strong className={isRoughActive ? 'text-amber-700' : 'text-blue-700'}>
                  {isRoughActive ? '황삭 (Roughing)' : '완성 (Finishing)'}
                </strong>
              </span>
            </div>

            {/* Interactive Zoomable & Pannable Viewport */}
            <div
              ref={viewportRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onDoubleClick={handleResetView}
              className={`relative h-[340px] sm:h-[400px] w-full flex items-center justify-center bg-white touch-none select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <svg
                ref={svgRef}
                viewBox={viewBox}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-full block select-none pointer-events-none"
                role="img"
                aria-label="완성 및 황삭 기어 치형 단면 중첩도"
              >
                <defs>
                  <pattern
                    id="agear-stock-hatch"
                    width={pxUnit * 7}
                    height={pxUnit * 7}
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width={pxUnit * 7} height={pxUnit * 7} fill="rgba(245, 158, 11, 0.22)" />
                    <line
                      x1={0}
                      y1={0}
                      x2={0}
                      y2={pxUnit * 7}
                      stroke="rgba(217, 119, 6, 0.55)"
                      strokeWidth={pxUnit * 1.3}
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

                {/* Roughing Sector Fill */}
                {showRough && roughFillPath && (
                  <path
                    d={roughFillPath}
                    fill={isRoughActive ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.06)'}
                    stroke="none"
                  />
                )}

                {/* Finishing Sector Fill */}
                {showFinish && finishFillPath && (
                  <path
                    d={finishFillPath}
                    fill={!isRoughActive ? 'rgba(37, 99, 235, 0.14)' : 'rgba(37, 99, 235, 0.07)'}
                    stroke="none"
                  />
                )}

                {/* Shaded STOCK Allowance Area between Roughing & Finishing (flanks + root bottom) */}
                {showStockFill && hasAnyAllowance && (
                  hasExplicitStockPolys ? (
                    data.stockPolygons!.map((poly, idx) => (
                      <path
                        key={idx}
                        d={toSvgPath(poly, true)}
                        fill="url(#agear-stock-hatch)"
                        fillRule="evenodd"
                        stroke="rgba(217, 119, 6, 0.35)"
                        strokeWidth={pxUnit * 0.55}
                      />
                    ))
                  ) : (
                    fallbackRibbonPath && (
                      <path
                        d={fallbackRibbonPath}
                        fill="url(#agear-stock-hatch)"
                        fillRule="evenodd"
                        stroke="none"
                      />
                    )
                  )
                )}

                {/* Finishing Contour */}
                {showFinish && data.finishProfile.length > 1 && (
                  <path
                    d={toSvgPath(data.finishProfile, false)}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={pxUnit * (!isRoughActive ? 2.5 : 1.9)}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Roughing Contour */}
                {showRough && data.roughProfile.length > 1 && (
                  <path
                    d={toSvgPath(data.roughProfile, false)}
                    fill="none"
                    stroke="#d97706"
                    strokeWidth={pxUnit * (isRoughActive ? 2.5 : 1.9)}
                    strokeDasharray={isRoughActive ? undefined : `${pxUnit * 5.5} ${pxUnit * 3}`}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Pitch-Circle STOCK Callout Marker */}
                {rightPitchFinish && rightPitchRough && data.stock > 1e-5 && (
                  <g>
                    <circle
                      cx={rightPitchFinish.x}
                      cy={-rightPitchFinish.y}
                      r={pxUnit * 3.0}
                      fill="#2563eb"
                      stroke="#ffffff"
                      strokeWidth={pxUnit * 1.0}
                    />
                    <circle
                      cx={rightPitchRough.x}
                      cy={-rightPitchRough.y}
                      r={pxUnit * 3.0}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth={pxUnit * 1.0}
                    />
                    <line
                      x1={rightPitchFinish.x}
                      y1={-rightPitchFinish.y}
                      x2={rightPitchRough.x}
                      y2={-rightPitchRough.y}
                      stroke="#b45309"
                      strokeWidth={pxUnit * 1.6}
                    />
                    <line
                      x1={(rightPitchFinish.x + rightPitchRough.x) / 2}
                      y1={-((rightPitchFinish.y + rightPitchRough.y) / 2)}
                      x2={(rightPitchFinish.x + rightPitchRough.x) / 2 + pxUnit * 38}
                      y2={-((rightPitchFinish.y + rightPitchRough.y) / 2) - pxUnit * 24}
                      stroke="#b45309"
                      strokeWidth={pxUnit * 1.1}
                    />
                    <text
                      x={(rightPitchFinish.x + rightPitchRough.x) / 2 + pxUnit * 42}
                      y={-((rightPitchFinish.y + rightPitchRough.y) / 2) - pxUnit * 22}
                      fontSize={pxUnit * 11.5}
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#b45309"
                    >
                      STOCK {data.stock.toFixed(3)} mm
                    </text>
                  </g>
                )}

                {/* Root Diameter Δdf Callout Marker when Finishing & Roughing roots differ */}
                {hasRootDiaDelta && (
                  <g>
                    <circle
                      cx={0}
                      cy={-data.finishRootRadius}
                      r={pxUnit * 2.8}
                      fill="#2563eb"
                      stroke="#ffffff"
                      strokeWidth={pxUnit * 0.9}
                    />
                    <circle
                      cx={0}
                      cy={-data.roughRootRadius}
                      r={pxUnit * 2.8}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth={pxUnit * 0.9}
                    />
                    <line
                      x1={0}
                      y1={-data.finishRootRadius}
                      x2={0}
                      y2={-data.roughRootRadius}
                      stroke="#dc2626"
                      strokeWidth={pxUnit * 1.8}
                    />
                    <line
                      x1={0}
                      y1={-((data.finishRootRadius + data.roughRootRadius) / 2)}
                      x2={pxUnit * 34}
                      y2={-((data.finishRootRadius + data.roughRootRadius) / 2) + pxUnit * 18}
                      stroke="#dc2626"
                      strokeWidth={pxUnit * 1.1}
                    />
                    <text
                      x={pxUnit * 38}
                      y={-((data.finishRootRadius + data.roughRootRadius) / 2) + pxUnit * 22}
                      fontSize={pxUnit * 11}
                      fontWeight="700"
                      fontFamily="monospace"
                      fill="#dc2626"
                    >
                      치저 Δdf {rootDiaDelta >= 0 ? '+' : ''}{rootDiaDelta.toFixed(3)} mm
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
                    <th className="py-1.5 px-3 text-center font-bold border-r border-slate-700 text-blue-300">
                      완성 (Finishing)
                    </th>
                    <th className="py-1.5 px-3 text-center font-bold border-r border-slate-700 text-amber-300">
                      황삭 (Roughing)
                    </th>
                    <th className="py-1.5 px-3 text-center font-bold">차이 (Δ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono-num tabular-nums">
                  {data.metrics.map((row) => (
                    <tr key={row.label} className="bg-white dark:bg-slate-900">
                      <td className="py-1.5 px-3 text-center font-sans font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                        {row.label}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-blue-700 dark:text-blue-400 border-r border-slate-200 dark:border-slate-800">
                        {row.finishVal}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-800">
                        {row.roughVal}
                      </td>
                      <td className="py-1.5 px-3 text-right font-semibold text-slate-700 dark:text-slate-300">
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
