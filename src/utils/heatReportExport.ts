import { jsPDF } from 'jspdf';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import { AppSettings, GearPart, HeatTreatmentEntry, PinStyleSettings, ShapeAsset } from '../types/gear';
import { calculateGearMetrics } from './gearMath';
import { formatIORoleLabel, getPartGearElements, hasIOInfo } from './gearPartHelpers';
import { hasPinLeaderCoords, resolvePinStyleSettings } from './pinStyle';

export interface HeatReportExportOptions {
  /** Currently selected order key (used to prioritize pins on the left drawing) */
  selectedOrderKey?: string | null;
  /** Optional captured PNG data URL of the live 오더별 분석 view when exported from that tab */
  analysisImageDataUrl?: string | null;
}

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

function resolveLiveAccentColor(explicit?: string): string {
  if (explicit && /^#[0-9a-fA-F]{6}$/.test(explicit.trim())) {
    return explicit.trim();
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const computed = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--agear-accent')
      .trim();
    if (/^#[0-9a-fA-F]{6}$/.test(computed)) {
      return computed;
    }
  }
  return '#1e3a5f';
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

function resolvePinnedItems(
  orderGroups: ExportOrderGroup[],
  selectedOrderKey?: string | null
): { pinned: ExportOrderItem[]; totalCount: number } {
  const activeGroup =
    (selectedOrderKey !== undefined && selectedOrderKey !== null
      ? orderGroups.find((g) => g.key === selectedOrderKey)
      : undefined) || orderGroups[0];
  if (!activeGroup) return { pinned: [], totalCount: 0 };
  const pinned = activeGroup.items.filter(
    (it) => typeof it.entry.pinX === 'number' && typeof it.entry.pinY === 'number'
  );
  return { pinned, totalCount: activeGroup.items.length };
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

function getToleranceThreshold(gear: GearPart, unit: 'mm' | 'μm'): number | null {
  const raw = unit === 'mm' ? gear.heatDeltaToleranceMm : gear.heatDeltaToleranceUm;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
}

function isDeltaExceeded(
  val: number | null,
  gear: GearPart,
  unit: 'mm' | 'μm'
): boolean {
  if (val === null || !Number.isFinite(val)) return false;
  const threshold = getToleranceThreshold(gear, unit);
  if (threshold === null) return false;
  return Math.abs(val) > threshold + 1e-9;
}

function resolveDeltaVisual(
  val: number | null,
  gear: GearPart,
  unit: 'mm' | 'μm'
): { color: string; exceeded: boolean } {
  if (val === null || !Number.isFinite(val)) {
    return { color: '#94a3b8', exceeded: false };
  }
  const threshold = getToleranceThreshold(gear, unit);
  if (threshold !== null) {
    const exceeded = Math.abs(val) > threshold + 1e-9;
    return {
      color: exceeded ? '#dc2626' : '#475569',
      exceeded,
    };
  }
  if (val > 0) return { color: '#e11d48', exceeded: false };
  if (val < 0) return { color: '#2563eb', exceeded: false };
  return { color: '#64748b', exceeded: false };
}

function formatToleranceLabel(gear: GearPart): string {
  const mm =
    typeof gear.heatDeltaToleranceMm === 'number' &&
    Number.isFinite(gear.heatDeltaToleranceMm) &&
    gear.heatDeltaToleranceMm > 0
      ? `${gear.heatDeltaToleranceMm} mm`
      : null;
  const um =
    typeof gear.heatDeltaToleranceUm === 'number' &&
    Number.isFinite(gear.heatDeltaToleranceUm) &&
    gear.heatDeltaToleranceUm > 0
      ? `${gear.heatDeltaToleranceUm} μm`
      : null;
  if (!mm && !um) return '';
  return `허용치 |Δ| ${[mm, um].filter(Boolean).join(' / ')}`;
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

function formatPartHeading(gear: GearPart): string {
  if (gear.partNumber) {
    return `${gear.partNumber}  |  ${gear.gearName}`;
  }
  return gear.gearName || '-';
}

/**
 * Direct downloadable Landscape A4 PDF report for Heat Treatment Distortion.
 * Reproduces the on-screen Heat Treatment workspace faithfully:
 * part-number-first top bar, left panel (부품정보 + 제품 이미지 + 핀/지시선 도면),
 * right panel side-by-side order sheets with screen-matching accent header & all 10 columns
 * (No., 측정 항목, 단위, 요구도, 열처리전, 열처리후, 가공후, ΔHT, Δ가공, Δ총합) + tolerance highlight.
 */
export async function exportHeatReportToPdf(
  gear: GearPart,
  shapes: ShapeAsset[],
  settings: Partial<AppSettings> = {},
  options: HeatReportExportOptions = {}
): Promise<void> {
  const accent = resolveLiveAccentColor(settings.accentColor);
  const pinStyle = resolvePinStyleSettings(settings.pinStyleSettings);
  const orderGroups = buildOrderGroups(gear);
  const { productImageUrl, drawingImageUrl } = resolveGearImages(gear, shapes);
  const { pinned: primaryPinned, totalCount: primaryTotalCount } = resolvePinnedItems(
    orderGroups,
    options.selectedOrderKey
  );

  const annotatedDrawingUrl = await renderAnnotatedDrawingPng(
    drawingImageUrl,
    primaryPinned,
    pinStyle
  );

  const [productImg, drawingImg, ciImg, analysisImg] = await Promise.all([
    loadImage(productImageUrl),
    loadImage(annotatedDrawingUrl || drawingImageUrl),
    settings.ciLogoDataUrl && settings.showCiInHeader
      ? loadImage(settings.ciLogoDataUrl)
      : Promise.resolve(null),
    options.analysisImageDataUrl ? loadImage(options.analysisImageDataUrl) : Promise.resolve(null),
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
  const toleranceLabel = formatToleranceLabel(gear);
  const partHeading = formatPartHeading(gear);

  const totalPages = orderPages.length + (analysisImg ? 1 : 0);

  const drawHeaderAndFooter = (
    ctx: CanvasRenderingContext2D,
    pageNum: number,
    subtitle: string
  ) => {
    const headerH = 104;
    // White subtle canvas background matching the workspace
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);

    // Top Header Bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, headerH, W, 8);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 36px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('A.GEAR', 48, 52);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 24px ${fontSans}`;
    ctx.fillText(`|  ${subtitle}`, 216, 52);

    const rightEdge = ciImg ? W - 250 : W - 48;
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 27px ${fontSans}`;
    drawTruncatedText(ctx, partHeading, rightEdge, 42, 1080, 'right');

    const subMeta = [
      toleranceLabel || null,
      formatDateDisplay(),
      `Page ${pageNum} / ${totalPages}`,
    ]
      .filter(Boolean)
      .join('   ·   ');
    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 19px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(subMeta, rightEdge, 78);

    if (ciImg) {
      drawImageContained(ctx, ciImg, W - 224, 16, 176, 72);
    }

    // Footer
    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 18px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('A.GEAR — 기어 가공 종합 엔지니어링 · 열처리 변화량', 48, H - 26);
    ctx.textAlign = 'right';
    ctx.font = `500 18px ${fontMono}`;
    ctx.fillText(`Page ${pageNum} / ${totalPages}`, W - 48, H - 26);
  };

  for (let pageIdx = 0; pageIdx < orderPages.length; pageIdx++) {
    const pageOrders = orderPages[pageIdx];
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    drawHeaderAndFooter(ctx, pageIdx + 1, '열처리 변화량');

    // Screen-style top white part bar
    const padX = 44;
    const partBarTop = 130;
    const partBarH = 74;
    drawRoundedRect(ctx, padX, partBarTop, W - padX * 2, partBarH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    // Part number + Part name box on left (matches white selector box on screen)
    const selBoxX = padX + 16;
    const selBoxY = partBarTop + 11;
    const selBoxH = partBarH - 22;
    const selBoxW = 780;
    drawRoundedRect(ctx, selBoxX, selBoxY, selBoxW, selBoxH, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    let textCursorX = selBoxX + 20;
    ctx.textBaseline = 'middle';
    if (gear.partNumber) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 22px ${fontMono}`;
      ctx.textAlign = 'left';
      ctx.fillText(gear.partNumber, textCursorX, partBarTop + partBarH / 2);
      textCursorX += ctx.measureText(gear.partNumber).width + 18;
      ctx.beginPath();
      ctx.moveTo(textCursorX, selBoxY + 12);
      ctx.lineTo(textCursorX, selBoxY + selBoxH - 12);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
      textCursorX += 18;
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 28px ${fontSans}`;
    drawTruncatedText(
      ctx,
      gear.gearName || '-',
      textCursorX,
      partBarTop + partBarH / 2,
      selBoxX + selBoxW - textCursorX - 18,
      'left'
    );

    // Tolerance pill on the right of the white bar (matching screen's 허용치 |Δ|)
    if (toleranceLabel) {
      ctx.font = `700 20px ${fontMono}`;
      const badgeW = Math.min(460, ctx.measureText(toleranceLabel).width + 40);
      const badgeX = W - padX - 16 - badgeW;
      const badgeY = partBarTop + 15;
      const badgeH = partBarH - 30;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.fillText(toleranceLabel, badgeX + badgeW / 2, partBarTop + partBarH / 2);
    }

    // Main workspace container (white card with left panel + right order tables, matching screen)
    const contentTop = partBarTop + partBarH + 18;
    const contentBottom = H - 54;
    const contentH = contentBottom - contentTop;

    drawRoundedRect(ctx, padX, contentTop, W - padX * 2, contentH, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Left Panel inside workspace card
    const leftW = 520;
    // Vertical divider between left panel and right tables
    ctx.beginPath();
    ctx.moveTo(padX + leftW, contentTop);
    ctx.lineTo(padX + leftW, contentBottom);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Left Panel Header (부품정보)
    ctx.save();
    ctx.beginPath();
    ctx.rect(padX + 1, contentTop + 1, leftW - 2, 56);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(padX, contentTop + 57);
    ctx.lineTo(padX + leftW, contentTop + 57);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('부품정보', padX + 22, contentTop + 29);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 19px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`오더 ${orderGroups.length}건`, padX + leftW - 22, contentTop + 29);

    // Product Image + Part Metadata Row
    const infoTop = contentTop + 74;
    const prodBoxSize = 128;
    const prodX = padX + 20;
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
      ctx.font = `600 17px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('제품 이미지', prodX + prodBoxSize / 2, infoTop + prodBoxSize / 2 - 11);
      ctx.fillText('미등록', prodX + prodBoxSize / 2, infoTop + prodBoxSize / 2 + 13);
    }

    const metaX = prodX + prodBoxSize + 16;
    const metaW = padX + leftW - metaX - 18;
    ctx.textBaseline = 'top';

    // Rounded pill box for 부품명 / 부품번호 (matching screen Row 2)
    drawRoundedRect(ctx, metaX, infoTop, metaW, 44, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 20px ${fontSans}`;
    ctx.textBaseline = 'middle';
    drawTruncatedText(
      ctx,
      gear.partNumber ? `${gear.gearName} / ${gear.partNumber}` : gear.gearName || '-',
      metaX + 12,
      infoTop + 22,
      metaW - 24,
      'left'
    );

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748b';
    ctx.font = `500 18px ${fontSans}`;
    drawTruncatedText(ctx, `${gear.project} · ${gear.moduleName}`, metaX + 4, infoTop + 56, metaW - 8, 'left');

    if (specSummary) {
      ctx.fillStyle = '#334155';
      ctx.font = `500 16.5px ${fontMono}`;
      drawTruncatedText(ctx, specSummary, metaX + 4, infoTop + 86, metaW - 8, 'left');
    }

    if (ioSummary) {
      ctx.fillStyle = '#64748b';
      ctx.font = `500 16px ${fontSans}`;
      drawTruncatedText(ctx, ioSummary, padX + 20, infoTop + prodBoxSize + 12, leftW - 40, 'left');
    }

    // Square Drawing Box
    const drawTitleY = infoTop + prodBoxSize + (ioSummary ? 48 : 24);
    ctx.beginPath();
    ctx.moveTo(padX, drawTitleY - 10);
    ctx.lineTo(padX + leftW, drawTitleY - 10);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `700 19px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('측정 위치 도면', padX + 20, drawTitleY + 4);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 17px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`핀 ${primaryPinned.length}/${primaryTotalCount}`, padX + leftW - 20, drawTitleY + 6);

    const drawBoxTop = drawTitleY + 38;
    const drawSize = Math.min(leftW - 40, contentBottom - drawBoxTop - 22);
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
      ctx.font = `600 20px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('등록된 도면 이미지 없음', drawBoxX + drawSize / 2, drawBoxTop + drawSize / 2);
    }

    // Right Panel: 1 or 2 Order Cards Side-by-Side (matching screen 입력 시트)
    const rightX = padX + leftW;
    const rightW = W - padX - rightX;

    // Right top tab strip (입력 시트 + 허용치)
    const rightTabH = 57;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(rightX + 1, contentTop + 1, rightW - 2, rightTabH - 1);
    ctx.beginPath();
    ctx.moveTo(rightX, contentTop + rightTabH);
    ctx.lineTo(rightX + rightW, contentTop + rightTabH);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Active tab pill matching screen
    drawRoundedRect(ctx, rightX + 18, contentTop + 10, 146, 36, 8);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 18px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('입력 시트', rightX + 18 + 73, contentTop + 28);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 17px ${fontMono}`;
    ctx.textAlign = 'right';
    const orderRangeLabel =
      pageOrders.length > 0
        ? `표시 오더: ${pageOrders.map((o) => o.batchNo).join('  /  ')}`
        : '등록된 오더 없음';
    drawTruncatedText(ctx, orderRangeLabel, rightX + rightW - 22, contentTop + 29, rightW - 220, 'right');

    const ordersTop = contentTop + rightTabH;
    const ordersH = contentBottom - ordersTop;

    if (pageOrders.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = `600 26px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('등록된 열처리 변화량 오더 데이터가 없습니다.', rightX + rightW / 2, ordersTop + ordersH / 2);
    } else {
      const colCount = pageOrders.length;
      const cardW = rightW / colCount;

      pageOrders.forEach((grp, gIdx) => {
        const cx = rightX + gIdx * cardW;
        if (gIdx > 0) {
          ctx.beginPath();
          ctx.moveTo(cx, ordersTop);
          ctx.lineTo(cx, contentBottom);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Order Header Bar matching screen (오더번호 pill + 변경사항 box)
        const ordHdrH = 66;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx + 1, ordersTop + 1, cardW - 2, ordHdrH - 1);

        // 오더번호 box
        const batchBoxX = cx + 14;
        const batchBoxY = ordersTop + 13;
        const batchBoxW = colCount === 2 ? 156 : 210;
        const batchBoxH = 40;
        drawRoundedRect(ctx, batchBoxX, batchBoxY, batchBoxW, batchBoxH, 8);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${colCount === 2 ? 18 : 20}px ${fontSans}`;
        ctx.textBaseline = 'middle';
        drawTruncatedText(ctx, grp.batchNo, batchBoxX + 12, batchBoxY + batchBoxH / 2, batchBoxW - 24, 'left');

        // 변경사항 box
        const noteBoxX = batchBoxX + batchBoxW + 10;
        const countBadgeW = 92;
        const noteBoxW = Math.max(80, cardW - (noteBoxX - cx) - countBadgeW - 24);
        drawRoundedRect(ctx, noteBoxX, batchBoxY, noteBoxW, batchBoxH, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = grp.changeNote ? '#1e293b' : '#94a3b8';
        ctx.font = `500 ${colCount === 2 ? 16 : 18}px ${fontSans}`;
        drawTruncatedText(
          ctx,
          grp.changeNote || '변경사항 없음',
          noteBoxX + 12,
          batchBoxY + batchBoxH / 2,
          noteBoxW - 24,
          'left'
        );

        // Item count label
        ctx.fillStyle = '#64748b';
        ctx.font = `600 16px ${fontMono}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${grp.items.length}항목`, cx + cardW - 14, batchBoxY + batchBoxH / 2);

        // Table layout (10 exact screen columns!)
        const tblTop = ordersTop + ordHdrH;
        const thH = 44;
        const maxRowsArea = contentBottom - (tblTop + thH) - 10;
        const rowCount = Math.max(1, grp.items.length);
        const rowH = Math.max(28, Math.min(52, Math.floor(maxRowsArea / rowCount)));

        const colSpec = [
          { label: 'No.', frac: 0.055, align: 'center' as CanvasTextAlign },
          { label: '측정 항목', frac: 0.215, align: 'left' as CanvasTextAlign },
          { label: '단위', frac: 0.055, align: 'center' as CanvasTextAlign },
          { label: '요구도', frac: 0.115, align: 'center' as CanvasTextAlign },
          { label: '열처리전', frac: 0.098, align: 'right' as CanvasTextAlign },
          { label: '열처리후', frac: 0.098, align: 'right' as CanvasTextAlign },
          { label: '가공후', frac: 0.098, align: 'right' as CanvasTextAlign },
          { label: 'ΔHT', frac: 0.088, align: 'right' as CanvasTextAlign },
          { label: 'Δ가공', frac: 0.089, align: 'right' as CanvasTextAlign },
          { label: 'Δ총합', frac: 0.089, align: 'right' as CanvasTextAlign },
        ];

        const colWidths = colSpec.map((c) => c.frac * cardW);
        const colStarts: number[] = [];
        let acc = cx;
        colWidths.forEach((cw) => {
          colStarts.push(acc);
          acc += cw;
        });

        // Screen-matching colored table header (.agear-sheet-thead)
        ctx.fillStyle = accent;
        ctx.fillRect(cx + 1, tblTop, cardW - 2, thH);

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${colCount === 2 ? 14.5 : 17.5}px ${fontSans}`;
        ctx.textBaseline = 'middle';
        colSpec.forEach((col, ci) => {
          const cellX = colStarts[ci];
          const cw = colWidths[ci];
          if (ci > 0) {
            ctx.beginPath();
            ctx.moveTo(cellX, tblTop + 6);
            ctx.lineTo(cellX, tblTop + thH - 6);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          drawTruncatedText(ctx, col.label, cellX + cw / 2, tblTop + thH / 2, cw - 8, 'center');
        });

        // Data Rows
        const dataFontSize =
          colCount === 2
            ? Math.min(15, Math.max(12, rowH - 16))
            : Math.min(18, Math.max(14, rowH - 15));

        grp.items.forEach(({ entry, pinCode }, rIdx) => {
          const ry = tblTop + thH + rIdx * rowH;
          if (ry + rowH > contentBottom - 2) return;

          if (rIdx % 2 === 1) {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(cx + 1, ry, cardW - 2, rowH);
          }

          const d = computeDeltas(entry);
          const midY = ry + rowH / 2;

          // Subtle rose cell highlight on tolerance-exceeded delta cells
          const deltas = [d.dHT, d.dMach, d.dTot];
          deltas.forEach((val, idx) => {
            const ci = 7 + idx;
            const visual = resolveDeltaVisual(val, gear, entry.unit);
            if (visual.exceeded) {
              ctx.fillStyle = '#fff1f2';
              ctx.fillRect(colStarts[ci] + 0.5, ry + 0.5, colWidths[ci] - 1, rowH - 1);
            }
          });

          // Vertical light gridlines matching screen table
          for (let ci = 1; ci < colStarts.length; ci++) {
            ctx.beginPath();
            ctx.moveTo(colStarts[ci], ry);
            ctx.lineTo(colStarts[ci], ry + rowH);
            ctx.strokeStyle = '#f1f5f9';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          // Bottom row border
          ctx.beginPath();
          ctx.moveTo(cx, ry + rowH);
          ctx.lineTo(cx + cardW, ry + rowH);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          ctx.stroke();

          // 0: No. / Pin badge
          const pinX = colStarts[0] + colWidths[0] / 2;
          const isPinned = typeof entry.pinX === 'number' && typeof entry.pinY === 'number';
          const isAlert = entry.pinAlert === true;
          const badgeR = Math.min(12.5, rowH * 0.34);
          const badgeBg = isAlert
            ? pinStyle.alertColor
            : isPinned
              ? pinStyle.badgeBg
              : '#e2e8f0';
          const badgeFg = isAlert
            ? '#ffffff'
            : isPinned
              ? pinStyle.badgeText
              : '#334155';

          if (pinStyle.badgeShape === 'diamond' && pinCode.length < 3) {
            ctx.beginPath();
            ctx.moveTo(pinX, midY - badgeR * 1.08);
            ctx.lineTo(pinX + badgeR * 1.08, midY);
            ctx.lineTo(pinX, midY + badgeR * 1.08);
            ctx.lineTo(pinX - badgeR * 1.08, midY);
            ctx.closePath();
            ctx.fillStyle = badgeBg;
            ctx.fill();
          } else if (
            pinCode.length >= 3 ||
            pinStyle.badgeShape === 'square' ||
            pinStyle.badgeShape === 'rounded'
          ) {
            const pillW =
              pinCode.length >= 3
                ? Math.min(colWidths[0] - 4, Math.max(badgeR * 2 + 4, pinCode.length * 6.5 + 8))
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
          const badgeFont =
            pinCode.length >= 3 ? Math.max(9.5, dataFontSize - 3) : Math.max(10.5, dataFontSize - 2);
          ctx.font = `700 ${badgeFont}px ${fontMono}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pinCode, pinX, midY + 0.5);

          // 1: 측정 항목
          ctx.fillStyle = '#0f172a';
          ctx.font = `600 ${dataFontSize}px ${fontSans}`;
          drawTruncatedText(ctx, entry.label || '-', colStarts[1] + 7, midY, colWidths[1] - 10, 'left');

          // 2: 단위
          ctx.fillStyle = '#64748b';
          ctx.font = `500 ${Math.max(11, dataFontSize - 1)}px ${fontMono}`;
          drawTruncatedText(
            ctx,
            entry.unit,
            colStarts[2] + colWidths[2] / 2,
            midY,
            colWidths[2] - 4,
            'center'
          );

          // 3: 요구도
          const reqText = (entry.requiredSpec || '').trim() || '-';
          ctx.fillStyle = reqText === '-' ? '#94a3b8' : '#334155';
          ctx.font = `500 ${Math.max(11, dataFontSize - 0.5)}px ${fontSans}`;
          drawTruncatedText(
            ctx,
            reqText,
            colStarts[3] + colWidths[3] / 2,
            midY,
            colWidths[3] - 6,
            'center'
          );

          // 4..6: 열처리전, 열처리후, 가공후
          const readings = [
            fmtVal(d.before, entry.unit),
            fmtVal(d.after, entry.unit),
            fmtVal(d.mach, entry.unit),
          ];
          ctx.fillStyle = '#1e293b';
          ctx.font = `500 ${dataFontSize}px ${fontMono}`;
          readings.forEach((txt, idx) => {
            const ci = 4 + idx;
            drawTruncatedText(
              ctx,
              txt,
              colStarts[ci] + colWidths[ci] - 6,
              midY,
              colWidths[ci] - 8,
              'right'
            );
          });

          // 7..9: ΔHT, Δ가공, Δ총합
          deltas.forEach((val, idx) => {
            const ci = 7 + idx;
            const visual = resolveDeltaVisual(val, gear, entry.unit);
            ctx.fillStyle = visual.color;
            ctx.font = `${visual.exceeded ? 800 : 700} ${dataFontSize}px ${fontMono}`;
            drawTruncatedText(
              ctx,
              fmtDelta(val, entry.unit),
              colStarts[ci] + colWidths[ci] - 6,
              midY,
              colWidths[ci] - 8,
              'right'
            );
          });
        });
      });
    }

    if (pageIdx > 0) pdf.addPage('a4', 'landscape');
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
  }

  // Optional live-captured 오더별 분석 page when exported from analysis tab
  if (analysisImg) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawHeaderAndFooter(ctx, totalPages, '열처리 변화량 · 오더별 분석');
      const padX = 44;
      const boxTop = 132;
      const boxH = H - boxTop - 54;
      const boxW = W - padX * 2;
      drawRoundedRect(ctx, padX, boxTop, boxW, boxH, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();
      drawImageContained(ctx, analysisImg, padX + 18, boxTop + 18, boxW - 36, boxH - 36);

      pdf.addPage('a4', 'landscape');
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210, undefined, 'FAST');
    }
  }

  const fileName = `A.GEAR_열처리변화량_${buildSafeFileBase(gear)}_${getDateStamp()}.pdf`;
  pdf.save(fileName);
}

/**
 * Direct downloadable Widescreen 16:9 PowerPoint (.pptx) report for Heat Treatment Distortion.
 * Faithfully reproduces the on-screen workspace with editable native tables (all 10 columns,
 * screen-matching accent header, tolerance-exceeded highlight), product image, and annotated drawing.
 */
export async function exportHeatReportToPpt(
  gear: GearPart,
  shapes: ShapeAsset[],
  settings: Partial<AppSettings> = {},
  options: HeatReportExportOptions = {}
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  const accentColor = resolveLiveAccentColor(settings.accentColor);
  const accentHex = accentColor.replace('#', '').toUpperCase();
  const pinStyle = resolvePinStyleSettings(settings.pinStyleSettings);
  const orderGroups = buildOrderGroups(gear);
  const { productImageUrl, drawingImageUrl } = resolveGearImages(gear, shapes);
  const { pinned: primaryPinned, totalCount: primaryTotalCount } = resolvePinnedItems(
    orderGroups,
    options.selectedOrderKey
  );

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
  const ioSummary = hasIOInfo(gear.ioInfo) ? formatIORoleLabel(gear.ioInfo) : '';
  const toleranceLabel = formatToleranceLabel(gear);
  const partHeading = formatPartHeading(gear);
  const hasAnalysisSlide = Boolean(
    options.analysisImageDataUrl && options.analysisImageDataUrl.startsWith('data:image/')
  );
  const totalSlides = orderSlides.length + (hasAnalysisSlide ? 1 : 0);

  const addSlideChrome = (slide: PptxGenJS.Slide, slideNum: number, subtitle: string) => {
    slide.background = { color: 'F8FAFC' };

    // Top Header Bar
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.6, fill: { color: '0F172A' } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.6, w: 13.333, h: 0.045, fill: { color: accentHex } });

    slide.addText('A.GEAR', {
      x: 0.3,
      y: 0.11,
      w: 1.4,
      h: 0.38,
      fontSize: 15,
      bold: true,
      color: 'FFFFFF',
    });
    slide.addText(`${subtitle}  ·  ${partHeading}`, {
      x: 1.65,
      y: 0.13,
      w: 9.2,
      h: 0.36,
      fontSize: 11.5,
      bold: true,
      color: 'E2E8F0',
    });

    if (
      settings.ciLogoDataUrl &&
      settings.showCiInHeader &&
      settings.ciLogoDataUrl.startsWith('data:image/')
    ) {
      slide.addImage({
        data: settings.ciLogoDataUrl,
        x: 11.35,
        y: 0.07,
        w: 0.9,
        h: 0.46,
        sizing: { type: 'contain', w: 0.9, h: 0.46 },
      });
    }

    slide.addText(`${slideNum} / ${totalSlides}`, {
      x: 12.3,
      y: 0.15,
      w: 0.75,
      h: 0.32,
      fontSize: 9.5,
      color: '94A3B8',
      align: 'right',
    });

    // Footer
    slide.addText(`A.GEAR — 열처리 변화량 리포트 · ${formatDateDisplay()}`, {
      x: 0.28,
      y: 7.2,
      w: 8,
      h: 0.22,
      fontSize: 7.5,
      color: '94A3B8',
    });
    slide.addText(`Slide ${slideNum} / ${totalSlides}`, {
      x: 11.4,
      y: 7.2,
      w: 1.65,
      h: 0.22,
      fontSize: 7.5,
      color: '94A3B8',
      align: 'right',
    });
  };

  for (let sIdx = 0; sIdx < orderSlides.length; sIdx++) {
    const slideOrders = orderSlides[sIdx];
    const slide = pptx.addSlide();
    addSlideChrome(slide, sIdx + 1, '열처리 변화량');

    // Screen-style top white part bar
    const barY = 0.74;
    const barH = 0.44;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.28,
      y: barY,
      w: 12.773,
      h: barH,
      fill: { color: 'FFFFFF' },
      line: { color: 'E2E8F0', pt: 0.75 },
      rectRadius: 0.06,
    });

    const barTitleRuns: PptxGenJS.TextProps[] = [];
    if (gear.partNumber) {
      barTitleRuns.push({
        text: `${gear.partNumber}`,
        options: { fontSize: 10.5, bold: true, color: '475569', fontFace: 'Consolas' },
      });
      barTitleRuns.push({
        text: '  |  ',
        options: { fontSize: 10.5, color: 'CBD5E1' },
      });
    }
    barTitleRuns.push({
      text: gear.gearName || '-',
      options: { fontSize: 13, bold: true, color: '0F172A' },
    });

    slide.addText(barTitleRuns, {
      x: 0.42,
      y: barY + 0.04,
      w: 8.6,
      h: barH - 0.08,
      valign: 'middle',
      margin: 0,
    });

    if (toleranceLabel) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 9.75,
        y: barY + 0.07,
        w: 3.16,
        h: barH - 0.14,
        fill: { color: 'F8FAFC' },
        line: { color: 'CBD5E1', pt: 0.5 },
        rectRadius: 0.05,
      });
      slide.addText(toleranceLabel, {
        x: 9.8,
        y: barY + 0.07,
        w: 3.06,
        h: barH - 0.14,
        fontSize: 8.5,
        bold: true,
        color: '334155',
        fontFace: 'Consolas',
        align: 'center',
        valign: 'middle',
      });
    }

    // Left Panel: Part Info + Product Image + Annotated Square Drawing
    const leftX = 0.28;
    const leftY = 1.28;
    const leftW = 3.05;
    const leftH = 5.84;

    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX,
      y: leftY,
      w: leftW,
      h: leftH,
      fill: { color: 'FFFFFF' },
      line: { color: 'CBD5E1', pt: 0.75 },
      rectRadius: 0.07,
    });

    slide.addText(`부품정보  (오더 ${orderGroups.length}건)`, {
      x: leftX + 0.12,
      y: leftY + 0.07,
      w: leftW - 0.24,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: '0F172A',
    });

    // Product image box
    const prodBoxSize = 0.88;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX + 0.12,
      y: leftY + 0.38,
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
        y: leftY + 0.41,
        w: prodBoxSize - 0.06,
        h: prodBoxSize - 0.06,
        sizing: { type: 'contain', w: prodBoxSize - 0.06, h: prodBoxSize - 0.06 },
      });
    } else {
      slide.addText('제품 이미지\n미등록', {
        x: leftX + 0.12,
        y: leftY + 0.38,
        w: prodBoxSize,
        h: prodBoxSize,
        fontSize: 7,
        color: '94A3B8',
        align: 'center',
        valign: 'middle',
      });
    }

    // Part text metadata next to product image
    const metaLines: PptxGenJS.TextProps[] = [
      {
        text: gear.gearName || '-',
        options: { bold: true, fontSize: 10, color: '0F172A', breakLine: true },
      },
    ];
    if (gear.partNumber) {
      metaLines.push({
        text: gear.partNumber,
        options: { fontSize: 8, color: '475569', fontFace: 'Consolas', breakLine: true },
      });
    }
    metaLines.push({
      text: `${gear.project} · ${gear.moduleName}`,
      options: { fontSize: 7.5, color: '64748B', breakLine: true },
    });
    if (specSummary) {
      metaLines.push({
        text: specSummary,
        options: { fontSize: 7.2, color: '334155', fontFace: 'Consolas', breakLine: Boolean(ioSummary) },
      });
    }
    if (ioSummary) {
      metaLines.push({
        text: ioSummary,
        options: { fontSize: 7, color: '64748B' },
      });
    }

    slide.addText(metaLines, {
      x: leftX + 0.12 + prodBoxSize + 0.08,
      y: leftY + 0.38,
      w: leftW - prodBoxSize - 0.28,
      h: 1.15,
      valign: 'top',
      margin: 0,
    });

    // Drawing section header
    slide.addText(`측정 위치 도면 (핀 ${primaryPinned.length}/${primaryTotalCount})`, {
      x: leftX + 0.12,
      y: leftY + 1.56,
      w: leftW - 0.24,
      h: 0.22,
      fontSize: 8.5,
      bold: true,
      color: '334155',
    });

    const drawSize = 2.81;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: leftX + 0.12,
      y: leftY + 1.84,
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
        y: leftY + 1.87,
        w: drawSize - 0.06,
        h: drawSize - 0.06,
        sizing: { type: 'contain', w: drawSize - 0.06, h: drawSize - 0.06 },
      });
    } else {
      slide.addText('등록된 도면 이미지 없음', {
        x: leftX + 0.12,
        y: leftY + 1.84,
        w: drawSize,
        h: drawSize,
        fontSize: 8.5,
        color: '94A3B8',
        align: 'center',
        valign: 'middle',
      });
    }

    // Right Area: 1 or 2 Order Cards Side-by-Side
    const rightX = leftX + leftW + 0.16;
    const rightW = 13.333 - rightX - 0.28;

    if (slideOrders.length === 0) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: rightX,
        y: leftY,
        w: rightW,
        h: leftH,
        fill: { color: 'FFFFFF' },
        line: { color: 'CBD5E1', pt: 0.75 },
        rectRadius: 0.07,
      });
      slide.addText('등록된 열처리 변화량 오더 데이터가 없습니다.', {
        x: rightX,
        y: leftY,
        w: rightW,
        h: leftH,
        fontSize: 12,
        color: '64748B',
        align: 'center',
        valign: 'middle',
      });
    } else {
      const colGap = 0.14;
      const cardW = slideOrders.length === 1 ? rightW : (rightW - colGap) / 2;

      slideOrders.forEach((grp, gIdx) => {
        const cx = rightX + gIdx * (cardW + colGap);
        const headerH = grp.changeNote ? 0.5 : 0.34;

        // Order Header Banner matching screen
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx,
          y: leftY,
          w: cardW,
          h: headerH,
          fill: { color: 'FFFFFF' },
          line: { color: 'CBD5E1', pt: 0.75 },
          rectRadius: 0.04,
        });

        slide.addText(
          [
            { text: grp.batchNo, options: { bold: true, fontSize: 10, color: '0F172A' } },
            { text: `   (${grp.items.length}항목)`, options: { fontSize: 8, color: '64748B' } },
            ...(grp.changeNote
              ? [
                  { text: '', options: { breakLine: true } },
                  { text: '변경사항: ', options: { bold: true, fontSize: 8, color: '475569' } },
                  { text: grp.changeNote, options: { fontSize: 8, color: '1E293B' } },
                ]
              : []),
          ],
          {
            x: cx + 0.1,
            y: leftY + 0.03,
            w: cardW - 0.2,
            h: headerH - 0.05,
            valign: 'middle',
            margin: 0,
          }
        );

        // 10 exact on-screen columns
        const colW = [
          cardW * 0.058, // No.
          cardW * 0.207, // 측정 항목
          cardW * 0.056, // 단위
          cardW * 0.114, // 요구도
          cardW * 0.098, // 열처리전
          cardW * 0.098, // 열처리후
          cardW * 0.098, // 가공후
          cardW * 0.09, // ΔHT
          cardW * 0.09, // Δ가공
          cardW * 0.091, // Δ총합
        ];

        const headStyle = {
          bold: true,
          align: 'center' as const,
          fill: { color: accentHex },
          color: 'FFFFFF',
        };

        const tblRows: PptxGenJS.TableRow[] = [
          [
            { text: 'No.', options: headStyle },
            { text: '측정 항목', options: headStyle },
            { text: '단위', options: headStyle },
            { text: '요구도', options: headStyle },
            { text: '열처리전', options: headStyle },
            { text: '열처리후', options: headStyle },
            { text: '가공후', options: headStyle },
            { text: 'ΔHT', options: headStyle },
            { text: 'Δ가공', options: headStyle },
            { text: 'Δ총합', options: headStyle },
          ],
          ...grp.items.slice(0, 22).map(({ entry, pinCode }, idx) => {
            const d = computeDeltas(entry);
            const rowFill = idx % 2 === 1 ? { color: 'F8FAFC' } : { color: 'FFFFFF' };
            const pinTextColor = entry.pinAlert
              ? pinStyle.alertColor.replace('#', '').toUpperCase()
              : pinStyle.badgeBg.replace('#', '').toUpperCase();

            const dHTVis = resolveDeltaVisual(d.dHT, gear, entry.unit);
            const dMachVis = resolveDeltaVisual(d.dMach, gear, entry.unit);
            const dTotVis = resolveDeltaVisual(d.dTot, gear, entry.unit);

            return [
              {
                text: pinCode,
                options: { align: 'center' as const, bold: true, fill: rowFill, color: pinTextColor },
              },
              {
                text: entry.label || '-',
                options: { align: 'left' as const, fill: rowFill, color: '0F172A' },
              },
              {
                text: entry.unit,
                options: { align: 'center' as const, fill: rowFill, color: '64748B' },
              },
              {
                text: (entry.requiredSpec || '').trim() || '-',
                options: {
                  align: 'center' as const,
                  fill: rowFill,
                  color: (entry.requiredSpec || '').trim() ? '334155' : '94A3B8',
                },
              },
              {
                text: fmtVal(d.before, entry.unit),
                options: { align: 'right' as const, fill: rowFill, color: '1E293B' },
              },
              {
                text: fmtVal(d.after, entry.unit),
                options: { align: 'right' as const, fill: rowFill, color: '1E293B' },
              },
              {
                text: fmtVal(d.mach, entry.unit),
                options: { align: 'right' as const, fill: rowFill, color: '1E293B' },
              },
              {
                text: fmtDelta(d.dHT, entry.unit),
                options: {
                  align: 'right' as const,
                  bold: true,
                  fill: dHTVis.exceeded ? { color: 'FFF1F2' } : rowFill,
                  color: dHTVis.color.replace('#', '').toUpperCase(),
                },
              },
              {
                text: fmtDelta(d.dMach, entry.unit),
                options: {
                  align: 'right' as const,
                  bold: true,
                  fill: dMachVis.exceeded ? { color: 'FFF1F2' } : rowFill,
                  color: dMachVis.color.replace('#', '').toUpperCase(),
                },
              },
              {
                text: fmtDelta(d.dTot, entry.unit),
                options: {
                  align: 'right' as const,
                  bold: true,
                  fill: dTotVis.exceeded ? { color: 'FFF1F2' } : rowFill,
                  color: dTotVis.color.replace('#', '').toUpperCase(),
                },
              },
            ];
          }),
        ];

        const fontSize = slideOrders.length === 2 ? (grp.items.length > 14 ? 6.8 : 7.5) : 8.5;
        const rowH = Math.min(
          0.28,
          Math.max(0.2, (leftH - headerH - 0.14) / (tblRows.length + 0.4))
        );

        slide.addTable(tblRows, {
          x: cx,
          y: leftY + headerH + 0.06,
          w: cardW,
          colW,
          rowH,
          fontSize,
          border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
          valign: 'middle',
          margin: [0.02, 0.03, 0.02, 0.03],
        });
      });
    }
  }

  // Optional live-captured 오더별 분석 slide when exported from analysis tab
  if (hasAnalysisSlide && options.analysisImageDataUrl) {
    const slide = pptx.addSlide();
    addSlideChrome(slide, totalSlides, '열처리 변화량 · 오더별 분석');
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.28,
      y: 0.78,
      w: 12.773,
      h: 6.32,
      fill: { color: 'FFFFFF' },
      line: { color: 'CBD5E1', pt: 0.75 },
      rectRadius: 0.07,
    });
    slide.addImage({
      data: options.analysisImageDataUrl,
      x: 0.38,
      y: 0.88,
      w: 12.573,
      h: 6.12,
      sizing: { type: 'contain', w: 12.573, h: 6.12 },
    });
  }

  const fileName = `A.GEAR_열처리변화량_${buildSafeFileBase(gear)}_${getDateStamp()}.pptx`;
  await pptx.writeFile({ fileName });
}

/**
 * Direct downloadable Excel (.xlsx) workbook for Heat Treatment Distortion.
 * Builds 3 screen-faithful sheets with live Excel delta formulas:
 * 1. 열처리변화량_화면 — Part summary + side-by-side 10-column order sheets matching the screen
 * 2. 오더별_비교분석 — Cross-order delta comparison matrix with Avg/Min/Max/Range stats
 * 3. 전체데이터_목록 — Normalized flat table with tolerance evaluation & pin coordinates
 */
export function exportHeatReportToExcel(
  gear: GearPart,
  _shapes?: ShapeAsset[],
  _settings?: Partial<AppSettings>
): void {
  const wb = XLSX.utils.book_new();
  const orderGroups = buildOrderGroups(gear);
  const specSummary = getPrimarySpecLine(gear);
  const ioSummary = hasIOInfo(gear.ioInfo) ? formatIORoleLabel(gear.ioInfo) : '-';
  const toleranceLabel = formatToleranceLabel(gear) || '미설정';

  // =========================================================================
  // Sheet 1: 열처리변화량_화면 (Side-by-side layout matching the screen + live formulas)
  // =========================================================================
  const maxItems = orderGroups.reduce((mx, g) => Math.max(mx, g.items.length), 0);
  const ORDER_COLS = 10; // No., 측정 항목, 단위, 요구도, 열처리전, 열처리후, 가공후, ΔHT, Δ가공, Δ총합
  const GAP_COLS = 1;
  const totalCols = Math.max(
    ORDER_COLS,
    orderGroups.length > 0 ? orderGroups.length * (ORDER_COLS + GAP_COLS) - GAP_COLS : ORDER_COLS
  );

  const grid: Array<Array<string | number | null>> = [];
  const makeRow = () => Array<string | number | null>(totalCols).fill('');

  // Row 0: Title banner
  const r0 = makeRow();
  r0[0] = `A.GEAR 열처리 변화량 리포트 — ${formatPartHeading(gear)}`;
  grid.push(r0);

  // Row 1: Part metadata line 1
  const r1 = makeRow();
  r1[0] = '부품번호';
  r1[1] = gear.partNumber || '-';
  r1[2] = '부품명';
  r1[3] = gear.gearName || '-';
  r1[4] = '사업 / 모듈';
  r1[5] = `${gear.project || '-'} · ${gear.moduleName || '-'}`;
  r1[7] = '허용치 |Δ|';
  r1[8] = toleranceLabel;
  grid.push(r1);

  // Row 2: Part metadata line 2
  const r2 = makeRow();
  r2[0] = '기어 제원';
  r2[1] = specSummary || '-';
  r2[4] = 'I/O 구분';
  r2[5] = ioSummary;
  r2[7] = '오더 / 출력일';
  r2[8] = `${orderGroups.length}건 · ${formatDateDisplay()}`;
  grid.push(r2);

  // Row 3: Blank spacer
  grid.push(makeRow());

  // Row 4: Side-by-side Order headers (오더번호 + 변경사항)
  const rOrderHeader = makeRow();
  // Row 5: Side-by-side Column headers (10 exact screen columns per order)
  const rColHeader = makeRow();

  const merges: XLSX.Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(totalCols - 1, 9) } },
    { s: { r: 1, c: 5 }, e: { r: 1, c: 6 } },
    { s: { r: 1, c: 8 }, e: { r: 1, c: 9 } },
    { s: { r: 2, c: 1 }, e: { r: 2, c: 3 } },
    { s: { r: 2, c: 5 }, e: { r: 2, c: 6 } },
    { s: { r: 2, c: 8 }, e: { r: 2, c: 9 } },
  ];

  const colHeaders = [
    'No.',
    '측정 항목',
    '단위',
    '요구도',
    '열처리전',
    '열처리후',
    '가공후',
    'ΔHT',
    'Δ가공',
    'Δ총합',
  ];

  const effectiveGroups: ExportOrderGroup[] =
    orderGroups.length > 0
      ? orderGroups
      : [{ key: '', batchNo: '오더 1', changeNote: '', items: [] }];

  effectiveGroups.forEach((grp, gIdx) => {
    const baseC = gIdx * (ORDER_COLS + GAP_COLS);
    rOrderHeader[baseC] = `오더: ${grp.batchNo}`;
    rOrderHeader[baseC + 2] = grp.changeNote ? `변경사항: ${grp.changeNote}` : '변경사항: -';
    merges.push({ s: { r: 4, c: baseC }, e: { r: 4, c: baseC + 1 } });
    merges.push({ s: { r: 4, c: baseC + 2 }, e: { r: 4, c: baseC + ORDER_COLS - 1 } });

    colHeaders.forEach((label, offset) => {
      rColHeader[baseC + offset] = label;
    });
  });

  grid.push(rOrderHeader);
  grid.push(rColHeader);

  // Rows 6..: Data rows side-by-side
  const dataStartRowIdx = 6; // 0-based (Excel Row 7)
  for (let rIdx = 0; rIdx < Math.max(1, maxItems); rIdx++) {
    const row = makeRow();
    effectiveGroups.forEach((grp, gIdx) => {
      const item = grp.items[rIdx];
      if (!item) return;
      const baseC = gIdx * (ORDER_COLS + GAP_COLS);
      const d = computeDeltas(item.entry);
      row[baseC + 0] = item.pinCode;
      row[baseC + 1] = item.entry.label || '-';
      row[baseC + 2] = item.entry.unit;
      row[baseC + 3] = (item.entry.requiredSpec || '').trim() || '-';
      row[baseC + 4] = d.before !== null ? d.before : '';
      row[baseC + 5] = d.after !== null ? d.after : '';
      row[baseC + 6] = d.mach !== null ? d.mach : '';
      row[baseC + 7] = d.dHT !== null ? Number(d.dHT.toFixed(4)) : '';
      row[baseC + 8] = d.dMach !== null ? Number(d.dMach.toFixed(4)) : '';
      row[baseC + 9] = d.dTot !== null ? Number(d.dTot.toFixed(4)) : '';
    });
    grid.push(row);
  }

  const wsMain = XLSX.utils.aoa_to_sheet(grid);
  wsMain['!merges'] = merges;

  // Attach live Excel formulas & number formats for every side-by-side order block
  effectiveGroups.forEach((grp, gIdx) => {
    const baseC = gIdx * (ORDER_COLS + GAP_COLS);
    const colBefore = XLSX.utils.encode_col(baseC + 4);
    const colAfter = XLSX.utils.encode_col(baseC + 5);
    const colMach = XLSX.utils.encode_col(baseC + 6);

    grp.items.forEach(({ entry }, rIdx) => {
      const sheetRow = dataStartRowIdx + rIdx;
      const excelRow = sheetRow + 1;
      const d = computeDeltas(entry);
      const numFmt = entry.unit === 'mm' ? '0.000' : '0.0';
      const deltaFmt = entry.unit === 'mm' ? '+0.000;-0.000;0.000' : '+0.0;-0.0;0.0';

      // Format numeric inputs
      [4, 5, 6].forEach((offset) => {
        const ref = XLSX.utils.encode_cell({ r: sheetRow, c: baseC + offset });
        if (wsMain[ref] && typeof wsMain[ref].v === 'number') {
          wsMain[ref].z = numFmt;
        }
      });

      // Live formulas for ΔHT, Δ가공, Δ총합
      const refDHT = XLSX.utils.encode_cell({ r: sheetRow, c: baseC + 7 });
      wsMain[refDHT] = {
        t: 'n',
        f: `IF(AND(ISNUMBER(${colAfter}${excelRow}),ISNUMBER(${colBefore}${excelRow})),${colAfter}${excelRow}-${colBefore}${excelRow},"")`,
        ...(d.dHT !== null ? { v: Number(d.dHT.toFixed(4)) } : {}),
        z: deltaFmt,
      };

      const refDMach = XLSX.utils.encode_cell({ r: sheetRow, c: baseC + 8 });
      wsMain[refDMach] = {
        t: 'n',
        f: `IF(AND(ISNUMBER(${colMach}${excelRow}),ISNUMBER(${colAfter}${excelRow})),${colMach}${excelRow}-${colAfter}${excelRow},"")`,
        ...(d.dMach !== null ? { v: Number(d.dMach.toFixed(4)) } : {}),
        z: deltaFmt,
      };

      const refDTot = XLSX.utils.encode_cell({ r: sheetRow, c: baseC + 9 });
      wsMain[refDTot] = {
        t: 'n',
        f: `IF(AND(ISNUMBER(${colMach}${excelRow}),ISNUMBER(${colBefore}${excelRow})),${colMach}${excelRow}-${colBefore}${excelRow},"")`,
        ...(d.dTot !== null ? { v: Number(d.dTot.toFixed(4)) } : {}),
        z: deltaFmt,
      };
    });
  });

  // Set clean column widths matching the screen proportions
  const mainColWidths: XLSX.ColInfo[] = [];
  for (let gIdx = 0; gIdx < effectiveGroups.length; gIdx++) {
    if (gIdx > 0) mainColWidths.push({ wch: 3 }); // Spacer column between orders
    mainColWidths.push(
      { wch: 7 },  // No.
      { wch: 20 }, // 측정 항목
      { wch: 6 },  // 단위
      { wch: 13 }, // 요구도
      { wch: 11 }, // 열처리전
      { wch: 11 }, // 열처리후
      { wch: 11 }, // 가공후
      { wch: 10 }, // ΔHT
      { wch: 10 }, // Δ가공
      { wch: 10 }  // Δ총합
    );
  }
  wsMain['!cols'] = mainColWidths;
  XLSX.utils.book_append_sheet(wb, wsMain, '열처리변화량_화면');

  // =========================================================================
  // Sheet 2: 오더별_비교분석 (Cross-order delta matrix + statistics)
  // =========================================================================
  interface AlignedItemKey {
    key: string;
    pinCode: string;
    label: string;
    unit: 'mm' | 'μm';
    requiredSpec: string;
  }
  const alignedKeys: AlignedItemKey[] = [];
  const alignedKeySet = new Set<string>();
  orderGroups.forEach((grp) => {
    grp.items.forEach(({ entry, pinCode }) => {
      const k = `${(entry.label || '').trim() || pinCode}__${entry.unit}`;
      if (!alignedKeySet.has(k)) {
        alignedKeySet.add(k);
        alignedKeys.push({
          key: k,
          pinCode,
          label: entry.label || '-',
          unit: entry.unit,
          requiredSpec: (entry.requiredSpec || '').trim() || '-',
        });
      }
    });
  });

  const analysisRows: Array<Array<string | number>> = [
    [`${formatPartHeading(gear)} — 오더별 열처리 변화량 비교 분석`, '', '', '', `허용치 |Δ|: ${toleranceLabel}`],
    [],
    [
      'No.',
      '측정 항목',
      '단위',
      '요구도',
      ...orderGroups.flatMap((g) => [`${g.batchNo} ΔHT`, `${g.batchNo} Δ가공`, `${g.batchNo} Δ총합`]),
      'ΔHT 평균',
      'ΔHT 최소',
      'ΔHT 최대',
      'ΔHT 편차',
      'Δ총합 평균',
      '허용치 초과건수',
    ],
  ];

  alignedKeys.forEach((item) => {
    const dhtVals: number[] = [];
    const dtotVals: number[] = [];
    let exceededCount = 0;

    const orderCells: Array<string | number> = [];
    orderGroups.forEach((grp) => {
      const match = grp.items.find(
        (it) => `${(it.entry.label || '').trim() || it.pinCode}__${it.entry.unit}` === item.key
      );
      if (!match) {
        orderCells.push('', '', '');
        return;
      }
      const d = computeDeltas(match.entry);
      const dec = item.unit === 'mm' ? 3 : 1;
      orderCells.push(
        d.dHT !== null ? Number(d.dHT.toFixed(dec)) : '',
        d.dMach !== null ? Number(d.dMach.toFixed(dec)) : '',
        d.dTot !== null ? Number(d.dTot.toFixed(dec)) : ''
      );
      if (d.dHT !== null) {
        dhtVals.push(d.dHT);
        if (isDeltaExceeded(d.dHT, gear, item.unit)) exceededCount++;
      }
      if (d.dMach !== null && isDeltaExceeded(d.dMach, gear, item.unit)) exceededCount++;
      if (d.dTot !== null) {
        dtotVals.push(d.dTot);
        if (isDeltaExceeded(d.dTot, gear, item.unit)) exceededCount++;
      }
    });

    const dec = item.unit === 'mm' ? 3 : 1;
    const avg = (arr: number[]) =>
      arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(dec)) : '';
    const min = dhtVals.length > 0 ? Number(Math.min(...dhtVals).toFixed(dec)) : '';
    const max = dhtVals.length > 0 ? Number(Math.max(...dhtVals).toFixed(dec)) : '';
    const range =
      dhtVals.length > 1
        ? Number((Math.max(...dhtVals) - Math.min(...dhtVals)).toFixed(dec))
        : dhtVals.length === 1
          ? 0
          : '';

    analysisRows.push([
      item.pinCode,
      item.label,
      item.unit,
      item.requiredSpec,
      ...orderCells,
      avg(dhtVals),
      min,
      max,
      range,
      avg(dtotVals),
      exceededCount,
    ]);
  });

  const wsAnalysis = XLSX.utils.aoa_to_sheet(analysisRows);
  wsAnalysis['!cols'] = [
    { wch: 7 },
    { wch: 22 },
    { wch: 6 },
    { wch: 13 },
    ...orderGroups.flatMap(() => [{ wch: 12 }, { wch: 12 }, { wch: 12 }]),
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAnalysis, '오더별_비교분석');

  // =========================================================================
  // Sheet 3: 전체데이터_목록 (Normalized flat log with tolerance status)
  // =========================================================================
  const flatRows: Array<Array<string | number>> = [
    [
      '오더번호',
      '변경사항',
      'No.',
      '측정 항목',
      '단위',
      '요구도',
      '열처리전',
      '열처리후',
      '가공후',
      'ΔHT',
      'Δ가공',
      'Δ총합',
      '허용치 기준',
      '허용치 판정',
      '핀 X(%)',
      '핀 Y(%)',
    ],
  ];

  orderGroups.forEach((grp) => {
    grp.items.forEach(({ entry, pinCode }) => {
      const d = computeDeltas(entry);
      const dec = entry.unit === 'mm' ? 3 : 1;
      const threshold = getToleranceThreshold(gear, entry.unit);
      const anyExceeded =
        isDeltaExceeded(d.dHT, gear, entry.unit) ||
        isDeltaExceeded(d.dMach, gear, entry.unit) ||
        isDeltaExceeded(d.dTot, gear, entry.unit);
      const hasAnyDelta = d.dHT !== null || d.dMach !== null || d.dTot !== null;
      const judge =
        threshold === null || !hasAnyDelta ? '-' : anyExceeded ? '초과' : '정상';

      flatRows.push([
        grp.batchNo,
        grp.changeNote || '',
        pinCode,
        entry.label || '-',
        entry.unit,
        (entry.requiredSpec || '').trim() || '',
        d.before !== null ? Number(d.before.toFixed(dec)) : '',
        d.after !== null ? Number(d.after.toFixed(dec)) : '',
        d.mach !== null ? Number(d.mach.toFixed(dec)) : '',
        d.dHT !== null ? Number(d.dHT.toFixed(dec)) : '',
        d.dMach !== null ? Number(d.dMach.toFixed(dec)) : '',
        d.dTot !== null ? Number(d.dTot.toFixed(dec)) : '',
        threshold !== null ? `±${threshold} ${entry.unit}` : '-',
        judge,
        typeof entry.pinX === 'number' ? Number(entry.pinX.toFixed(1)) : '',
        typeof entry.pinY === 'number' ? Number(entry.pinY.toFixed(1)) : '',
      ]);
    });
  });

  const wsFlat = XLSX.utils.aoa_to_sheet(flatRows);
  wsFlat['!cols'] = [
    { wch: 14 },
    { wch: 24 },
    { wch: 7 },
    { wch: 20 },
    { wch: 6 },
    { wch: 13 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 9 },
    { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, wsFlat, '전체데이터_목록');

  const fileName = `A.GEAR_열처리변화량_${buildSafeFileBase(gear)}_${getDateStamp()}.xlsx`;
  XLSX.writeFile(wb, fileName);
}
