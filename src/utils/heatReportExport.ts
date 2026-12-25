import { jsPDF } from 'jspdf';
import PptxGenJS from 'pptxgenjs';
import { AppSettings, GearPart, HeatTreatmentEntry, PinStyleSettings, ShapeAsset } from '../types/gear';
import { calculateGearMetrics } from './gearMath';
import { formatIORoleLabel, getPartGearElements, hasIOInfo } from './gearPartHelpers';
import { hasPinLeaderCoords, resolvePinStyleSettings } from './pinStyle';

interface ExportOrderItem {
  entry: HeatTreatmentEntry;
  pinCode: string;
}

interface ExportOrderGroup {
  key: string;
  batchNo: string;
  changeNote: string;
  items: ExportOrderItem[];
}

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function formatDateDisplay(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildSafeFileBase(gear: GearPart): string {
  const raw = `${gear.partNumber ? `${gear.partNumber}_` : ''}${gear.gearName || '기어'}`;
  return raw.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_').slice(0, 60);
}

function resolveGearImages(gear: GearPart, shapes: ShapeAsset[]) {
  const shapeMap = new Map<string, string>();
  shapes.forEach((s) => shapeMap.set(s.id, s.dataUrl));

  const productImageUrl =
    (gear.productImageId ? shapeMap.get(gear.productImageId) : undefined) ||
    gear.productImageUrl ||
    '';

  const drawingImageUrl =
    (gear.heatImageId ? shapeMap.get(gear.heatImageId) : undefined) ||
    gear.heatImageUrl ||
    '';

  return { productImageUrl, drawingImageUrl };
}

function buildOrderGroups(gear: GearPart): ExportOrderGroup[] {
  const map = new Map<string, ExportOrderGroup>();
  const list: ExportOrderGroup[] = [];

  (gear.heatEntries || []).forEach((entry) => {
    const key = (entry.batchNo || '').trim();
    let grp = map.get(key);
    if (!grp) {
      grp = {
        key,
        batchNo: key || '오더 1',
        changeNote: (entry.changeNote || '').trim(),
        items: [],
      };
      map.set(key, grp);
      list.push(grp);
    } else if (!grp.changeNote && (entry.changeNote || '').trim()) {
      grp.changeNote = (entry.changeNote || '').trim();
    }
    const orderIndex = grp.items.length + 1;
    const pinCode = (entry.pinNo || '').trim() || String(orderIndex);
    grp.items.push({ entry, pinCode });
  });

  return list;
}

function computeDeltas(entry: HeatTreatmentEntry) {
  const b = entry.beforeHT === '' ? null : Number(entry.beforeHT);
  const a = entry.afterHT === '' ? null : Number(entry.afterHT);
  const m = entry.afterMachining === '' ? null : Number(entry.afterMachining);
  const vb = b !== null && Number.isFinite(b) ? b : null;
  const va = a !== null && Number.isFinite(a) ? a : null;
  const vm = m !== null && Number.isFinite(m) ? m : null;

  return {
    before: vb,
    after: va,
    mach: vm,
    dHT: vb !== null && va !== null ? va - vb : null,
    dMach: va !== null && vm !== null ? vm - va : null,
    dTot: vb !== null && vm !== null ? vm - vb : null,
  };
}

function fmtVal(v: number | null, unit: 'mm' | 'μm'): string {
  if (v === null || !Number.isFinite(v)) return '-';
  return v.toFixed(unit === 'mm' ? 3 : 1);
}

function fmtDelta(v: number | null, unit: 'mm' | 'μm'): string {
  if (v === null || !Number.isFinite(v)) return '-';
  const fixed = Math.abs(v) < 1e-9 ? '0' : v.toFixed(unit === 'mm' ? 3 : 1);
  return v > 0 ? `+${fixed}` : fixed;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawImageContained(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  align: CanvasTextAlign = 'left'
) {
  ctx.textAlign = align;
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, x, y);
    return;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}…`, x, y);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders the square heat-treatment drawing image with leader lines and numbered pin badges
 * composited on top as a clean PNG data URL (used by both PDF and PPT exports).
 */
async function renderAnnotatedDrawingPng(
  drawingUrl: string,
  pinnedItems: ExportOrderItem[],
  pinStyle: PinStyleSettings
): Promise<string | null> {
  if (!drawingUrl) return null;
  const img = await loadImage(drawingUrl);
  if (!img) return null;

  const size = 900;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  drawImageContained(ctx, img, 12, 12, size - 24, size - 24);

  // Deduplicate pins by pinCode/coordinates for clean callouts
  const uniqueItems: Array<{
    entry: HeatTreatmentEntry;
    pinCode: string;
    px: number;
    py: number;
  }> = [];
  const seen = new Set<string>();
  pinnedItems.forEach(({ entry, pinCode }) => {
    if (typeof entry.pinX !== 'number' || typeof entry.pinY !== 'number') return;
    const dedupKey = `${pinCode}@${entry.pinX.toFixed(1)},${entry.pinY.toFixed(1)}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    uniqueItems.push({
      entry,
      pinCode,
      px: (Math.max(2, Math.min(98, entry.pinX)) / 100) * size,
      py: (Math.max(2, Math.min(98, entry.pinY)) / 100) * size,
    });
  });

  const baseRadius =
    pinStyle.badgeSize === 'lg' ? 27 : pinStyle.badgeSize === 'md' ? 23 : 19;
  const linePx = Math.max(2, Math.min(18, pinStyle.leaderWidth * 5.2));
  const dotRadius = Math.max(6.5, linePx * 1.45);

  // 1. Draw all leader lines & target dots underneath badges
  uniqueItems.forEach(({ entry, px, py }) => {
    if (!hasPinLeaderCoords(entry)) return;
    const tx = (Math.max(2, Math.min(98, entry.pinTargetX!)) / 100) * size;
    const ty = (Math.max(2, Math.min(98, entry.pinTargetY!)) / 100) * size;
    const color = entry.pinAlert ? pinStyle.alertColor : pinStyle.leaderColor;

    ctx.save();
    ctx.lineCap = 'round';
    if (pinStyle.leaderStyle === 'dashed') {
      ctx.setLineDash([linePx * 2.6, linePx * 1.9]);
    }
    if (pinStyle.showLeaderHalo) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.lineWidth = linePx + 4.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = color;
    ctx.lineWidth = linePx;
    ctx.stroke();
    ctx.setLineDash([]);

    if (pinStyle.showLeaderDot) {
      ctx.beginPath();
      ctx.arc(tx, ty, dotRadius + 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(tx, ty, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
  });

  // 2. Draw pin badges on top
  uniqueItems.forEach(({ entry, pinCode, px, py }) => {
    const isAlert = entry.pinAlert === true;
    const bg = isAlert ? pinStyle.alertColor : pinStyle.badgeBg;
    const textColor = isAlert ? '#ffffff' : pinStyle.badgeText;
    const borderColor = pinStyle.badgeBorder;

    const isWide = pinCode.length >= 3 && pinStyle.badgeShape !== 'diamond';
    const boxW = isWide ? Math.max(baseRadius * 2 + 12, pinCode.length * 13 + 18) : baseRadius * 2;
    const boxH = baseRadius * 2;

    const traceBadgePath = () => {
      if (pinStyle.badgeShape === 'diamond') {
        const d = baseRadius * 1.15;
        ctx.beginPath();
        ctx.moveTo(px, py - d);
        ctx.lineTo(px + d, py);
        ctx.lineTo(px, py + d);
        ctx.lineTo(px - d, py);
        ctx.closePath();
      } else if (pinStyle.badgeShape === 'square') {
        drawRoundedRect(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, 4);
      } else if (pinStyle.badgeShape === 'rounded') {
        drawRoundedRect(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, 10);
      } else if (isWide) {
        drawRoundedRect(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, baseRadius);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, baseRadius, 0, Math.PI * 2);
      }
    };

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    traceBadgePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    traceBadgePath();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = textColor;
    const baseFont =
      pinStyle.badgeSize === 'lg' ? 23 : pinStyle.badgeSize === 'md' ? 20 : 17.5;
    const pinFontSize =
      pinCode.length >= 4
        ? baseFont * 0.72
        : pinCode.length === 3
          ? baseFont * 0.84
          : baseFont;
    ctx.font = `700 ${pinFontSize}px "JetBrains Mono", "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pinCode, px, py + 1);
  });

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function getPrimarySpecLine(gear: GearPart): string {
  const elements = getPartGearElements(gear);
  const first = elements[0];
  if (!first) return '';
  const m = calculateGearMetrics(first.gearType, first.specs);
  const extra = elements.length > 1 ? ` 외 ${elements.length - 1}` : '';
  return `${first.gearType} · m=${first.specs.module} · z=${first.specs.teeth} · PCD ${m.pitchDiameter.toFixed(2)}${extra}`;
}

/**
 * Direct downloadable Landscape A4 PDF report for Heat Treatment Distortion.
 * Renders crisp high-DPI pages via Canvas -> jsPDF so Korean typography, product image,
 * pinned drawing, and multi-order tables export cleanly without iframe print blocks.
 */
export async function exportHeatReportToPdf(
  gear: GearPart,
  shapes: ShapeAsset[],
  settings: AppSettings
): Promise<void> {
  const accent = settings.accentColor || '#2563eb';
  const pinStyle = resolvePinStyleSettings(settings.pinStyleSettings);
  const orderGroups = buildOrderGroups(gear);
  const { productImageUrl, drawingImageUrl } = resolveGearImages(gear, shapes);

  const primaryPinned = orderGroups[0]?.items.filter(
    (it) => typeof it.entry.pinX === 'number' && typeof it.entry.pinY === 'number'
  ) || [];
  const annotatedDrawingUrl = await renderAnnotatedDrawingPng(
    drawingImageUrl,
    primaryPinned,
    pinStyle
  );

  const [productImg, drawingImg, ciImg] = await Promise.all([
    loadImage(productImageUrl),
    loadImage(annotatedDrawingUrl || drawingImageUrl),
    settings.ciLogoDataUrl && settings.showCiInHeader
      ? loadImage(settings.ciLogoDataUrl)
      : Promise.resolve(null),
  ]);

  // Paginate orders: 2 orders side-by-side per Landscape A4 page
  const orderPages: ExportOrderGroup[][] = [];
  if (orderGroups.length === 0) {
    orderPages.push([]);
  } else {
    for (let i = 0; i < orderGroups.length; i += 2) {
      orderPages.push(orderGroups.slice(i, i + 2));
    }
  }

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // High-DPI canvas matching A4 landscape aspect ratio (297 x 210 mm -> 2376 x 1680 px)
  const W = 2376;
  const H = 1680;
  const fontSans = '"Pretendard", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const fontMono = '"JetBrains Mono", "Consolas", "Malgun Gothic", monospace';

  const specSummary = getPrimarySpecLine(gear);
  const ioSummary = hasIOInfo(gear.ioInfo) ? formatIORoleLabel(gear.ioInfo) : '';

  const totalPages = orderPages.length;

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageOrders = orderPages[pageIdx];
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    // White sheet background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Top Header Bar
    const headerH = 112;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, headerH, W, 8);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 38px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('A.GEAR', 56, 56);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 26px ${fontSans}`;
    ctx.fillText('|  열처리 변화량 리포트', 230, 56);

    const rightTitle = `${gear.gearName}${gear.partNumber ? `  /  ${gear.partNumber}` : ''}`;
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 28px ${fontSans}`;
    drawTruncatedText(ctx, rightTitle, ciImg ? W - 260 : W - 56, 46, 1050, 'right');

    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 20px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `${formatDateDisplay()}   ·   Page ${pageIdx + 1} / ${totalPages}`,
      ciImg ? W - 260 : W - 56,
      82
    );

    if (ciImg) {
      drawImageContained(ctx, ciImg, W - 230, 18, 174, 76);
    }

    // Main content frame
    const padX = 48;
    const contentTop = headerH + 36;
    const contentBottom = H - 56;
    const contentH = contentBottom - contentTop;

    // Left Panel: Part info + Product Image + Square Drawing with Pins
    const leftW = 540;
    drawRoundedRect(ctx, padX, contentTop, leftW, contentH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Left Panel Header
    ctx.save();
    drawRoundedRect(ctx, padX, contentTop, leftW, 60, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(padX, contentTop + 60);
    ctx.lineTo(padX + leftW, contentTop + 60);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 24px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('부품정보', padX + 24, contentTop + 31);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 20px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`오더 ${orderGroups.length}건`, padX + leftW - 24, contentTop + 31);

    // Product Image + Part Metadata Row
    const infoTop = contentTop + 80;
    const prodBoxSize = 136;
    const prodX = padX + 22;
    drawRoundedRect(ctx, prodX, infoTop, prodBoxSize, prodBoxSize, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (productImg) {
      drawImageContained(ctx, productImg, prodX + 6, infoTop + 6, prodBoxSize - 12, prodBoxSize - 12);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 18px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('제품 이미지', prodX + prodBoxSize / 2, infoTop + prodBoxSize / 2 - 12);
      ctx.fillText('미등록', prodX + prodBoxSize / 2, infoTop + prodBoxSize / 2 + 14);
    }

    const metaX = prodX + prodBoxSize + 18;
    const metaW = padX + leftW - metaX - 20;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 24px ${fontSans}`;
    drawTruncatedText(ctx, gear.gearName || '-', metaX, infoTop + 4, metaW, 'left');

    if (gear.partNumber) {
      ctx.fillStyle = '#475569';
      ctx.font = `600 20px ${fontMono}`;
      drawTruncatedText(ctx, gear.partNumber, metaX, infoTop + 38, metaW, 'left');
    }

    ctx.fillStyle = '#64748b';
    ctx.font = `500 19px ${fontSans}`;
    drawTruncatedText(
      ctx,
      `${gear.project} · ${gear.moduleName}`,
      metaX,
      infoTop + (gear.partNumber ? 70 : 42),
      metaW,
      'left'
    );

    if (specSummary) {
      ctx.fillStyle = '#334155';
      ctx.font = `500 17px ${fontMono}`;
      drawTruncatedText(
        ctx,
        specSummary,
        metaX,
        infoTop + (gear.partNumber ? 100 : 74),
        metaW,
        'left'
      );
    }

    if (ioSummary) {
      ctx.fillStyle = '#64748b';
      ctx.font = `500 16px ${fontSans}`;
      drawTruncatedText(ctx, ioSummary, padX + 22, infoTop + prodBoxSize + 14, leftW - 44, 'left');
    }

    // Square Drawing Box
    const drawTitleY = infoTop + prodBoxSize + (ioSummary ? 52 : 28);
    ctx.beginPath();
    ctx.moveTo(padX, drawTitleY - 12);
    ctx.lineTo(padX + leftW, drawTitleY - 12);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `700 20px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('측정 위치 도면', padX + 22, drawTitleY + 4);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 18px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `핀 ${primaryPinned.length}/${orderGroups[0]?.items.length || 0}`,
      padX + leftW - 22,
      drawTitleY + 6
    );

    const drawBoxTop = drawTitleY + 40;
    const drawSize = Math.min(leftW - 44, contentBottom - drawBoxTop - 26);
    const drawBoxX = padX + (leftW - drawSize) / 2;
    drawRoundedRect(ctx, drawBoxX, drawBoxTop, drawSize, drawSize, 12);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (drawingImg) {
      drawImageContained(ctx, drawingImg, drawBoxX + 6, drawBoxTop + 6, drawSize - 12, drawSize - 12);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 22px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('등록된 도면 이미지 없음', drawBoxX + drawSize / 2, drawBoxTop + drawSize / 2);
    }

    // Right Panel: 1 or 2 Order Cards side-by-side
    const rightX = padX + leftW + 24;
    const rightW = W - rightX - padX;

    if (pageOrders.length === 0) {
      drawRoundedRect(ctx, rightX, contentTop, rightW, contentH, 16);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = `600 28px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('등록된 열처리 변화량 오더 데이터가 없습니다.', rightX + rightW / 2, contentTop + contentH / 2);
    } else {
      const colGap = 20;
      const colCount = pageOrders.length;
      const cardW = colCount === 1 ? rightW : (rightW - colGap) / 2;

      pageOrders.forEach((grp, gIdx) => {
        const cx = rightX + gIdx * (cardW + colGap);
        drawRoundedRect(ctx, cx, contentTop, cardW, contentH, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Order Header Bar
        const ordHdrH = grp.changeNote ? 92 : 62;
        ctx.save();
        drawRoundedRect(ctx, cx, contentTop, cardW, ordHdrH, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(cx, contentTop + ordHdrH);
        ctx.lineTo(cx + cardW, contentTop + ordHdrH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Order badge + name
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, cx + 18, contentTop + 14, 10, 32, 4);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 24px ${fontSans}`;
        ctx.textBaseline = 'middle';
        drawTruncatedText(ctx, grp.batchNo, cx + 38, contentTop + 31, cardW - 180, 'left');

        ctx.fillStyle = '#64748b';
        ctx.font = `600 18px ${fontMono}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${grp.items.length}개 항목`, cx + cardW - 20, contentTop + 31);

        if (grp.changeNote) {
          ctx.fillStyle = '#475569';
          ctx.font = `700 18px ${fontSans}`;
          ctx.textAlign = 'left';
          ctx.fillText('변경사항:', cx + 22, contentTop + 70);
          ctx.fillStyle = '#1e293b';
          ctx.font = `500 18px ${fontSans}`;
          drawTruncatedText(ctx, grp.changeNote, cx + 114, contentTop + 70, cardW - 134, 'left');
        }

        // Table layout
        const tblTop = contentTop + ordHdrH;
        const thH = 44;
        const maxRowsArea = contentBottom - (tblTop + thH) - 12;
        const rowCount = Math.max(1, grp.items.length);
        const rowH = Math.max(30, Math.min(54, Math.floor(maxRowsArea / rowCount)));

        // Column fractions summing to 1.0
        const colSpec = [
          { label: '핀', frac: 0.06, align: 'center' as CanvasTextAlign },
          { label: '측정 항목', frac: 0.25, align: 'left' as CanvasTextAlign },
          { label: '단위', frac: 0.065, align: 'center' as CanvasTextAlign },
          { label: '열처리 전', frac: 0.11, align: 'right' as CanvasTextAlign },
          { label: '열처리 후', frac: 0.11, align: 'right' as CanvasTextAlign },
          { label: '가공 후', frac: 0.11, align: 'right' as CanvasTextAlign },
          { label: 'ΔHT', frac: 0.098, align: 'right' as CanvasTextAlign },
          { label: 'Δ가공', frac: 0.098, align: 'right' as CanvasTextAlign },
          { label: 'Δ총합', frac: 0.099, align: 'right' as CanvasTextAlign },
        ];

        const colWidths = colSpec.map((c) => c.frac * cardW);
        const colStarts: number[] = [];
        let acc = cx;
        colWidths.forEach((cw) => {
          colStarts.push(acc);
          acc += cw;
        });

        // Table Header Row
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(cx + 1, tblTop, cardW - 2, thH);
        ctx.beginPath();
        ctx.moveTo(cx, tblTop + thH);
        ctx.lineTo(cx + cardW, tblTop + thH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `700 ${colCount === 2 ? 15 : 18}px ${fontSans}`;
        ctx.textBaseline = 'middle';
        colSpec.forEach((col, ci) => {
          const cellX = colStarts[ci];
          const cw = colWidths[ci];
          const tx =
            col.align === 'center'
              ? cellX + cw / 2
              : col.align === 'right'
              ? cellX + cw - 8
              : cellX + 8;
          drawTruncatedText(ctx, col.label, tx, tblTop + thH / 2, cw - 12, col.align);
        });

        // Data Rows
        const dataFontSize = colCount === 2 ? Math.min(16, Math.max(13, rowH - 17)) : Math.min(19, Math.max(15, rowH - 16));
        grp.items.forEach(({ entry, pinCode }, rIdx) => {
          const ry = tblTop + thH + rIdx * rowH;
          if (ry + rowH > contentBottom - 4) return;

          if (rIdx % 2 === 1) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(cx + 1, ry, cardW - 2, rowH);
          }

          ctx.beginPath();
          ctx.moveTo(cx, ry + rowH);
          ctx.lineTo(cx + cardW, ry + rowH);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          ctx.stroke();

          const d = computeDeltas(entry);
          const midY = ry + rowH / 2;

          // 0: Pin badge
          const pinX = colStarts[0] + colWidths[0] / 2;
          const isPinned = typeof entry.pinX === 'number' && typeof entry.pinY === 'number';
          const isAlert = entry.pinAlert === true;
          const badgeR = Math.min(13, rowH * 0.34);
          const badgeBg = isAlert
            ? pinStyle.alertColor
            : isPinned
              ? pinStyle.badgeBg
              : '#e2e8f0';
          const badgeFg = isAlert
            ? '#ffffff'
            : isPinned
              ? pinStyle.badgeText
              : '#475569';
          if (pinStyle.badgeShape === 'diamond' && pinCode.length < 3) {
            ctx.beginPath();
            ctx.moveTo(pinX, midY - badgeR * 1.1);
            ctx.lineTo(pinX + badgeR * 1.1, midY);
            ctx.lineTo(pinX, midY + badgeR * 1.1);
            ctx.lineTo(pinX - badgeR * 1.1, midY);
            ctx.closePath();
            ctx.fillStyle = badgeBg;
            ctx.fill();
          } else if (pinCode.length >= 3 || pinStyle.badgeShape === 'square' || pinStyle.badgeShape === 'rounded') {
            const pillW =
              pinCode.length >= 3
                ? Math.min(colWidths[0] - 4, Math.max(badgeR * 2 + 6, pinCode.length * 7 + 8))
                : badgeR * 2;
            const pillH = badgeR * 2;
            const cornerR =
              pinStyle.badgeShape === 'square'
                ? 2
                : pinStyle.badgeShape === 'rounded'
                  ? 5
                  : badgeR;
            drawRoundedRect(ctx, pinX - pillW / 2, midY - pillH / 2, pillW, pillH, cornerR);
            ctx.fillStyle = badgeBg;
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(pinX, midY, badgeR, 0, Math.PI * 2);
            ctx.fillStyle = badgeBg;
            ctx.fill();
          }
          ctx.fillStyle = badgeFg;
          const badgeFont = pinCode.length >= 3 ? Math.max(9.5, dataFontSize - 3.5) : Math.max(11, dataFontSize - 2);
          ctx.font = `700 ${badgeFont}px ${fontMono}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pinCode, pinX, midY + 0.5);

          // 1: Label
          ctx.fillStyle = '#0f172a';
          ctx.font = `600 ${dataFontSize}px ${fontSans}`;
          drawTruncatedText(ctx, entry.label || '-', colStarts[1] + 8, midY, colWidths[1] - 12, 'left');

          // 2: Unit
          ctx.fillStyle = '#64748b';
          ctx.font = `500 ${dataFontSize - 1}px ${fontMono}`;
          drawTruncatedText(ctx, entry.unit, colStarts[2] + colWidths[2] / 2, midY, colWidths[2] - 6, 'center');

          // 3..5: Numeric readings
          const readings = [
            fmtVal(d.before, entry.unit),
            fmtVal(d.after, entry.unit),
            fmtVal(d.mach, entry.unit),
          ];
          ctx.fillStyle = '#1e293b';
          ctx.font = `500 ${dataFontSize}px ${fontMono}`;
          readings.forEach((txt, idx) => {
            const ci = 3 + idx;
            drawTruncatedText(ctx, txt, colStarts[ci] + colWidths[ci] - 8, midY, colWidths[ci] - 10, 'right');
          });

          // 6..8: Deltas with red/blue color coding
          const deltas = [d.dHT, d.dMach, d.dTot];
          ctx.font = `700 ${dataFontSize}px ${fontMono}`;
          deltas.forEach((val, idx) => {
            const ci = 6 + idx;
            ctx.fillStyle =
              val === null
                ? '#94a3b8'
                : val > 0
                ? '#dc2626'
                : val < 0
                ? '#2563eb'
                : '#64748b';
            drawTruncatedText(
              ctx,
              fmtDelta(val, entry.unit),
              colStarts[ci] + colWidths[ci] - 8,
              midY,
              colWidths[ci] - 10,
              'right'
            );
          });
        });
      });
    }

    // Footer
    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 18px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('A.GEAR — 기어 가공 종합 엔지니어링 · 열처리 변화량 리포트', padX, H - 28);
    ctx.textAlign = 'right';
    ctx.font = `500 18px ${fontMono}`;
    ctx.fillText(`Page ${pageIdx + 1} / ${totalPages}`, W - padX, H - 28);

    if (pageIdx > 0) pdf.addPage('a4', 'landscape');
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
  }

  const fileName = `A.GEAR_열처리변화량_${buildSafeFileBase(gear)}_${getDateStamp()}.pdf`;
  pdf.save(fileName);
}

/**
 * Direct downloadable Widescreen 16:9 PowerPoint (.pptx) report for Heat Treatment Distortion.
 * Includes product image, annotated drawing with numbered pins, part metadata, and editable
 * grouped order tables with 변경사항.
 */
export async function exportHeatReportToPpt(
  gear: GearPart,
  shapes: ShapeAsset[],
  settings: AppSettings
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  const accentHex = (settings.accentColor || '#2563eb').replace('#', '').toUpperCase();
  const pinStyle = resolvePinStyleSettings(settings.pinStyleSettings);
  const orderGroups = buildOrderGroups(gear);
  const { productImageUrl, drawingImageUrl } = resolveGearImages(gear, shapes);

  const primaryPinned = orderGroups[0]?.items.filter(
    (it) => typeof it.entry.pinX === 'number' && typeof it.entry.pinY === 'number'
  ) || [];
  const annotatedDrawingUrl = await renderAnnotatedDrawingPng(
    drawingImageUrl,
    primaryPinned,
    pinStyle
  );
  const finalDrawingUrl = annotatedDrawingUrl || drawingImageUrl;

  const orderSlides: ExportOrderGroup[][] = [];
  if (orderGroups.length === 0) {
    orderSlides.push([]);
  } else {
    for (let i = 0; i < orderGroups.length; i += 2) {
      orderSlides.push(orderGroups.slice(i, i + 2));
    }
  }

  const specSummary = getPrimarySpecLine(gear);
  const totalSlides = orderSlides.length;

  for (let sIdx = 0; sIdx < totalSlides; sIdx++) {
    const slideOrders = orderSlides[sIdx];
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };

    // Header Bar
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.64, fill: { color: '0F172A' } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.64, w: 13.333, h: 0.05, fill: { color: accentHex } });

    slide.addText('A.GEAR', {
      x: 0.35,
      y: 0.12,
      w: 1.5,
      h: 0.4,
      fontSize: 16,
      bold: true,
      color: 'FFFFFF',
    });
    slide.addText(
      `열처리 변화량 리포트  ·  ${gear.gearName}${gear.partNumber ? ` / ${gear.partNumber}` : ''}`,
      {
        x: 1.75,
        y: 0.14,
        w: 8.6,
        h: 0.38,
        fontSize: 12,
        bold: true,
        color: 'E2E8F0',
      }
    );

    if (settings.ciLogoDataUrl && settings.showCiInHeader && settings.ciLogoDataUrl.startsWith('data:image/')) {
      slide.addImage({
        data: settings.ciLogoDataUrl,
        x: 11.4,
        y: 0.08,
        w: 0.9,
        h: 0.48,
        sizing: { type: 'contain', w: 0.9, h: 0.48 },
      });
    }

    slide.addText(`${sIdx + 1} / ${totalSlides}`, {
      x: 12.35,
      y: 0.16,
      w: 0.75,
      h: 0.34,
      fontSize: 10,
      color: '94A3B8',
      align: 'right',
    });

    // Left Panel: Part Info + Product Image + Annotated Square Drawing
    const leftX = 0.3;
    const leftY = 0.85;
    const leftW = 3.15;
    const leftH = 6.25;

    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX,
      y: leftY,
      w: leftW,
      h: leftH,
      fill: { color: 'FFFFFF' },
      line: { color: 'CBD5E1', pt: 0.75 },
      rectRadius: 0.08,
    });

    slide.addText(`부품정보  (오더 ${orderGroups.length}건)`, {
      x: leftX + 0.12,
      y: leftY + 0.08,
      w: leftW - 0.24,
      h: 0.28,
      fontSize: 10,
      bold: true,
      color: '0F172A',
    });

    // Product image box
    const prodBoxSize = 0.95;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX + 0.12,
      y: leftY + 0.42,
      w: prodBoxSize,
      h: prodBoxSize,
      fill: { color: 'F8FAFC' },
      line: { color: 'CBD5E1', pt: 0.5 },
      rectRadius: 0.05,
    });

    if (productImageUrl && productImageUrl.startsWith('data:image/')) {
      slide.addImage({
        data: productImageUrl,
        x: leftX + 0.15,
        y: leftY + 0.45,
        w: prodBoxSize - 0.06,
        h: prodBoxSize - 0.06,
        sizing: { type: 'contain', w: prodBoxSize - 0.06, h: prodBoxSize - 0.06 },
      });
    } else {
      slide.addText('제품 이미지\n미등록', {
        x: leftX + 0.12,
        y: leftY + 0.42,
        w: prodBoxSize,
        h: prodBoxSize,
        fontSize: 7.5,
        color: '94A3B8',
        align: 'center',
        valign: 'middle',
      });
    }

    // Part text metadata next to product image
    const metaLines: PptxGenJS.TextProps[] = [
      { text: gear.gearName || '-', options: { bold: true, fontSize: 10.5, color: '0F172A', breakLine: true } },
    ];
    if (gear.partNumber) {
      metaLines.push({
        text: gear.partNumber,
        options: { fontSize: 8.5, color: '475569', fontFace: 'Consolas', breakLine: true },
      });
    }
    metaLines.push({
      text: `${gear.project} · ${gear.moduleName}`,
      options: { fontSize: 8, color: '64748B', breakLine: true },
    });
    if (specSummary) {
      metaLines.push({
        text: specSummary,
        options: { fontSize: 7.5, color: '334155', fontFace: 'Consolas' },
      });
    }

    slide.addText(metaLines, {
      x: leftX + 0.12 + prodBoxSize + 0.1,
      y: leftY + 0.42,
      w: leftW - prodBoxSize - 0.32,
      h: 1.15,
      valign: 'top',
      margin: 0,
    });

    // Drawing section header
    slide.addText(
      `측정 위치 도면 (핀 ${primaryPinned.length}/${orderGroups[0]?.items.length || 0})`,
      {
        x: leftX + 0.12,
        y: leftY + 1.68,
        w: leftW - 0.24,
        h: 0.24,
        fontSize: 9,
        bold: true,
        color: '334155',
      }
    );

    const drawSize = 2.91;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX + 0.12,
      y: leftY + 1.98,
      w: drawSize,
      h: drawSize,
      fill: { color: 'F8FAFC' },
      line: { color: 'CBD5E1', pt: 0.5 },
      rectRadius: 0.05,
    });

    if (finalDrawingUrl && finalDrawingUrl.startsWith('data:image/')) {
      slide.addImage({
        data: finalDrawingUrl,
        x: leftX + 0.15,
        y: leftY + 2.01,
        w: drawSize - 0.06,
        h: drawSize - 0.06,
        sizing: { type: 'contain', w: drawSize - 0.06, h: drawSize - 0.06 },
      });
    } else {
      slide.addText('등록된 도면 이미지 없음', {
        x: leftX + 0.12,
        y: leftY + 1.98,
        w: drawSize,
        h: drawSize,
        fontSize: 9,
        color: '94A3B8',
        align: 'center',
        valign: 'middle',
      });
    }

    // Right Area: 1 or 2 Order Cards Side-by-Side
    const rightX = leftX + leftW + 0.2;
    const rightW = 13.333 - rightX - 0.3;

    if (slideOrders.length === 0) {
      slide.addText('등록된 열처리 변화량 오더 데이터가 없습니다.', {
        x: rightX,
        y: leftY,
        w: rightW,
        h: leftH,
        fontSize: 13,
        color: '64748B',
        align: 'center',
        valign: 'middle',
      });
    } else {
      const colGap = 0.16;
      const cardW = slideOrders.length === 1 ? rightW : (rightW - colGap) / 2;

      slideOrders.forEach((grp, gIdx) => {
        const cx = rightX + gIdx * (cardW + colGap);
        const headerH = grp.changeNote ? 0.54 : 0.36;

        // Order Header Banner
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx,
          y: leftY,
          w: cardW,
          h: headerH,
          fill: { color: 'F1F5F9' },
          line: { color: 'CBD5E1', pt: 0.75 },
          rectRadius: 0.04,
        });

        slide.addText(
          [
            { text: grp.batchNo, options: { bold: true, fontSize: 10.5, color: '0F172A' } },
            { text: `   (${grp.items.length}개 항목)`, options: { fontSize: 8.5, color: '64748B' } },
            ...(grp.changeNote
              ? [
                  { text: '', options: { breakLine: true } },
                  { text: '변경사항: ', options: { bold: true, fontSize: 8.5, color: '475569' } },
                  { text: grp.changeNote, options: { fontSize: 8.5, color: '1E293B' } },
                ]
              : []),
          ],
          {
            x: cx + 0.1,
            y: leftY + 0.04,
            w: cardW - 0.2,
            h: headerH - 0.06,
            valign: 'middle',
            margin: 0,
          }
        );

        const colW = [
          cardW * 0.065, // 핀
          cardW * 0.245, // 항목
          cardW * 0.065, // 단위
          cardW * 0.11, // 전
          cardW * 0.11, // 후
          cardW * 0.11, // 가공
          cardW * 0.098, // ΔHT
          cardW * 0.098, // Δ가공
          cardW * 0.099, // Δ총합
        ];

        const tblRows: PptxGenJS.TableRow[] = [
          [
            { text: '핀', options: { bold: true, align: 'center', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: '측정 항목', options: { bold: true, align: 'left', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: '단위', options: { bold: true, align: 'center', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: '전', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: '후', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: '가공', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: 'ΔHT', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: 'Δ가공', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
            { text: 'Δ총합', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: '334155' } },
          ],
          ...grp.items.slice(0, 22).map(({ entry, pinCode }, idx) => {
            const d = computeDeltas(entry);
            const rowFill = idx % 2 === 1 ? { color: 'F8FAFC' } : undefined;
            const deltaColor = (v: number | null) =>
              v === null ? '94A3B8' : v > 0 ? 'DC2626' : v < 0 ? '2563EB' : '64748B';

            const pinTextColor = entry.pinAlert
              ? pinStyle.alertColor.replace('#', '').toUpperCase()
              : pinStyle.badgeBg.replace('#', '').toUpperCase();
            return [
              { text: pinCode, options: { align: 'center' as const, bold: true, fill: rowFill, color: pinTextColor } },
              { text: entry.label || '-', options: { align: 'left' as const, fill: rowFill, color: '0F172A' } },
              { text: entry.unit, options: { align: 'center' as const, fill: rowFill, color: '64748B' } },
              { text: fmtVal(d.before, entry.unit), options: { align: 'right' as const, fill: rowFill, color: '1E293B' } },
              { text: fmtVal(d.after, entry.unit), options: { align: 'right' as const, fill: rowFill, color: '1E293B' } },
              { text: fmtVal(d.mach, entry.unit), options: { align: 'right' as const, fill: rowFill, color: '1E293B' } },
              {
                text: fmtDelta(d.dHT, entry.unit),
                options: { align: 'right' as const, bold: true, fill: rowFill, color: deltaColor(d.dHT) },
              },
              {
                text: fmtDelta(d.dMach, entry.unit),
                options: { align: 'right' as const, bold: true, fill: rowFill, color: deltaColor(d.dMach) },
              },
              {
                text: fmtDelta(d.dTot, entry.unit),
                options: { align: 'right' as const, bold: true, fill: rowFill, color: deltaColor(d.dTot) },
              },
            ];
          }),
        ];

        const fontSize = slideOrders.length === 2 ? (grp.items.length > 14 ? 7.2 : 8) : 9;
        const rowH = Math.min(0.29, Math.max(0.21, (leftH - headerH - 0.15) / (tblRows.length + 0.5)));

        slide.addTable(tblRows, {
          x: cx,
          y: leftY + headerH + 0.08,
          w: cardW,
          colW,
          rowH,
          fontSize,
          border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
          valign: 'middle',
          margin: [0.02, 0.04, 0.02, 0.04],
        });
      });
    }

    // Footer
    slide.addText(`A.GEAR — 열처리 변화량 리포트 · ${formatDateDisplay()}`, {
      x: 0.3,
      y: 7.18,
      w: 8,
      h: 0.24,
      fontSize: 8,
      color: '94A3B8',
    });
    slide.addText(`Slide ${sIdx + 1} / ${totalSlides}`, {
      x: 11.4,
      y: 7.18,
      w: 1.63,
      h: 0.24,
      fontSize: 8,
      color: '94A3B8',
      align: 'right',
    });
  }

  const fileName = `A.GEAR_열처리변화량_${buildSafeFileBase(gear)}_${getDateStamp()}.pptx`;
  await pptx.writeFile({ fileName });
}
