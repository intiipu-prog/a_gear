Command exited with code 0.

Command output:
import { domToCanvas } from 'modern-screenshot';
import { jsPDF } from 'jspdf';
import PptxGenJS from 'pptxgenjs';
import { AppSettings, NoteItem } from '../types/gear';
import { getNoteSlidePages, getSlideDimensions, sanitizeSlideHtml } from './htmlSlideUtils';
import { resolveSlideTheme } from './slideTheme';

export type ExportOrientation = 'auto' | 'landscape' | 'portrait';
export type ExportPageFit = 'auto' | 'single' | 'multi';
export type ExportBackgroundMode = 'screen' | 'white';

export interface ExportEnvironmentSettings {
  orientation: ExportOrientation;
  pageFit: ExportPageFit;
  includeHeader: boolean;
  backgroundMode: ExportBackgroundMode;
  scale: 1.5 | 2 | 2.5;
}

const EXPORT_ENV_STORAGE_KEY = 'agear_export_env_v1';

export const DEFAULT_EXPORT_ENV_SETTINGS: ExportEnvironmentSettings = {
  orientation: 'auto',
  pageFit: 'auto',
  includeHeader: true,
  backgroundMode: 'screen',
  scale: 2,
};

export function getExportEnvironmentSettings(): ExportEnvironmentSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_EXPORT_ENV_SETTINGS };
  try {
    const raw = window.localStorage.getItem(EXPORT_ENV_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EXPORT_ENV_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ExportEnvironmentSettings>;
    return {
      orientation:
        parsed.orientation === 'landscape' ||
        parsed.orientation === 'portrait' ||
        parsed.orientation === 'auto'
          ? parsed.orientation
          : DEFAULT_EXPORT_ENV_SETTINGS.orientation,
      pageFit:
        parsed.pageFit === 'single' || parsed.pageFit === 'multi' || parsed.pageFit === 'auto'
          ? parsed.pageFit
          : DEFAULT_EXPORT_ENV_SETTINGS.pageFit,
      includeHeader:
        typeof parsed.includeHeader === 'boolean'
          ? parsed.includeHeader
          : DEFAULT_EXPORT_ENV_SETTINGS.includeHeader,
      backgroundMode:
        parsed.backgroundMode === 'white' || parsed.backgroundMode === 'screen'
          ? parsed.backgroundMode
          : DEFAULT_EXPORT_ENV_SETTINGS.backgroundMode,
      scale:
        parsed.scale === 1.5 || parsed.scale === 2 || parsed.scale === 2.5
          ? parsed.scale
          : DEFAULT_EXPORT_ENV_SETTINGS.scale,
    };
  } catch {
    return { ...DEFAULT_EXPORT_ENV_SETTINGS };
  }
}

export function saveExportEnvironmentSettings(
  next: Partial<ExportEnvironmentSettings>
): ExportEnvironmentSettings {
  const merged: ExportEnvironmentSettings = {
    ...getExportEnvironmentSettings(),
    ...next,
  };
  try {
    window.localStorage.setItem(EXPORT_ENV_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore quota errors
  }
  return merged;
}

function getDateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getReadableDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 80) || 'A.GEAR_export'
  );
}

function nextFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
      } else {
        window.requestAnimationFrame(step);
      }
    };
    window.requestAnimationFrame(step);
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function resolveScreenBackgroundColor(env: ExportEnvironmentSettings): string {
  if (env.backgroundMode === 'white') return '#ffffff';
  const isDark = document.documentElement.classList.contains('dark');
  return isDark ? '#020617' : '#f8fafc';
}

function findExportTargetElement(targetElement?: HTMLElement | null): HTMLElement {
  if (targetElement) return targetElement;
  const byId = document.getElementById('agear-export-root');
  if (byId) return byId;
  const mainEl = document.querySelector('main');
  if (mainEl instanceof HTMLElement) return mainEl;
  return document.body;
}

/**
 * Syncs live form input/select/textarea states into DOM attributes before cloning
 * so modern-screenshot renders every typed value identically to the live screen.
 */
function syncFormStateAttributes(root: HTMLElement): () => void {
  const restoreCallbacks: Array<() => void> = [];

  root.querySelectorAll('input').forEach((input) => {
    const type = (input.getAttribute('type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      const prevChecked = input.hasAttribute('checked');
      if (input.checked) {
        input.setAttribute('checked', 'checked');
      } else {
        input.removeAttribute('checked');
      }
      restoreCallbacks.push(() => {
        if (prevChecked) input.setAttribute('checked', 'checked');
        else input.removeAttribute('checked');
      });
    } else {
      const prevVal = input.getAttribute('value');
      input.setAttribute('value', input.value);
      restoreCallbacks.push(() => {
        if (prevVal === null) input.removeAttribute('value');
        else input.setAttribute('value', prevVal);
      });
    }
  });

  root.querySelectorAll('textarea').forEach((ta) => {
    const prevText = ta.textContent;
    ta.textContent = ta.value;
    restoreCallbacks.push(() => {
      ta.textContent = prevText;
    });
  });

  root.querySelectorAll('select').forEach((sel) => {
    const prevSelected = Array.from(sel.options).map((o) => o.hasAttribute('selected'));
    Array.from(sel.options).forEach((o, idx) => {
      if (idx === sel.selectedIndex) o.setAttribute('selected', 'selected');
      else o.removeAttribute('selected');
    });
    restoreCallbacks.push(() => {
      Array.from(sel.options).forEach((o, idx) => {
        if (prevSelected[idx]) o.setAttribute('selected', 'selected');
        else o.removeAttribute('selected');
      });
    });
  });

  return () => {
    restoreCallbacks.forEach((fn) => fn());
  };
}

/**
 * Captures the live DOM element in its exact rendered format (Tailwind v4 oklch,
 * Korean webfonts, inline SVGs, 2D/WebGL canvases, form values, and card layouts).
 */
export async function captureElementToCanvas(
  element: HTMLElement,
  env: ExportEnvironmentSettings = getExportEnvironmentSettings()
): Promise<HTMLCanvasElement> {
  // Wait for dropdowns/popovers to unmount before capturing
  await nextFrames(2);

  const htmlEl = document.documentElement;
  const wasDark = htmlEl.classList.contains('dark');
  const forceWhite = env.backgroundMode === 'white';

  if (forceWhite && wasDark) {
    htmlEl.classList.remove('dark');
    await nextFrames(2);
  }

  const restoreForms = syncFormStateAttributes(element);
  const stickyRestores: Array<() => void> = [];
  element.querySelectorAll<HTMLElement>('*').forEach((node) => {
    const pos = window.getComputedStyle(node).position;
    if (pos === 'sticky') {
      const prevPos = node.style.position;
      node.style.position = 'static';
      stickyRestores.push(() => {
        node.style.position = prevPos;
      });
    }
  });
  const bgColor = resolveScreenBackgroundColor(env);

  const filterFn = (node: Node): boolean => {
    if (node instanceof HTMLElement) {
      if (node.dataset?.exportIgnore === 'true') return false;
      if (node.classList.contains('print-only')) return false;
    }
    return true;
  };

  try {
    const commonOptions = {
      scale: env.scale,
      backgroundColor: bgColor,
      filter: filterFn,
      features: {
        restoreScrollPosition: true,
        fixSvgXmlDecode: true,
        removeAbnormalAttributes: true,
      },
      maximumCanvasSize: 16384,
      timeout: 20000,
    };

    try {
      return await domToCanvas(element, commonOptions);
    } catch {
      // Fallback if external webfont CSS fetch fails due to CORS/network
      return await domToCanvas(element, {
        ...commonOptions,
        font: false,
      });
    }
  } finally {
    stickyRestores.forEach((fn) => fn());
    restoreForms();
    if (forceWhite && wasDark) {
      htmlEl.classList.add('dark');
    }
  }
}

interface PageFrameMetrics {
  shortSide: number;
  isPortrait: boolean;
  marginX: number;
  accentBarH: number;
  headerH: number;
  footerH: number;
  padY: number;
  availW: number;
  availH: number;
}

/**
 * Computes consistent physical A4 page header/footer/margin metrics for both
 * landscape (2338×1654) and portrait (1654×2338, e.g. 768px tablet export).
 * Anchoring headerH/footerH to the short A4 side prevents oversized portrait headers
 * that otherwise clip/truncate titles at 768px viewport width.
 */
function getPageFrameMetrics(
  pageW: number,
  pageH: number,
  includeHeader: boolean
): PageFrameMetrics {
  const shortSide = Math.min(pageW, pageH);
  const isPortrait = pageH > pageW;
  const marginX = Math.round(pageW * 0.022);
  const accentBarH = Math.max(5, Math.round(shortSide * 0.004));
  const headerH = includeHeader
    ? Math.round(shortSide * (isPortrait ? 0.062 : 0.056))
    : Math.round(shortSide * 0.02);
  const footerH = includeHeader ? Math.round(shortSide * 0.032) : Math.round(shortSide * 0.02);
  const padY = Math.round(shortSide * 0.012);
  const availW = pageW - marginX * 2;
  const availH = pageH - headerH - footerH - padY * 2;
  return { shortSide, isPortrait, marginX, accentBarH, headerH, footerH, padY, availW, availH };
}

function fitTextWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 6 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * Composites a captured canvas (or a vertical slice of it) onto a formatted page canvas
 * with optional A.GEAR header bar (CI logo, title, date) and page number footer.
 */
async function composeFormattedPageCanvas(params: {
  sourceCanvas: HTMLCanvasElement;
  srcY: number;
  srcH: number;
  pageW: number;
  pageH: number;
  bgColor: string;
  accentColor: string;
  includeHeader: boolean;
  title: string;
  subtitle?: string;
  ciLogoDataUrl?: string;
  pageIndex: number;
  totalPages: number;
  fitMode: 'contain' | 'top-fit';
}): Promise<HTMLCanvasElement> {
  const {
    sourceCanvas,
    srcY,
    srcH,
    pageW,
    pageH,
    bgColor,
    accentColor,
    includeHeader,
    title,
    subtitle,
    ciLogoDataUrl,
    pageIndex,
    totalPages,
    fitMode,
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d')!;

  const isDarkBg = bgColor === '#020617' || bgColor === '#0f172a';
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, pageW, pageH);

  const { isPortrait, marginX, accentBarH, headerH, footerH, padY, availW, availH } =
    getPageFrameMetrics(pageW, pageH, includeHeader);

  if (includeHeader) {
    // Top accent bar
    ctx.fillStyle = accentColor || '#2563eb';
    ctx.fillRect(0, 0, pageW, accentBarH);

    // Header bar background
    ctx.fillStyle = isDarkBg ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, accentBarH, pageW, Math.max(1, headerH - accentBarH));

    // Subtle divider line
    ctx.fillStyle = isDarkBg ? '#1e293b' : '#e2e8f0';
    ctx.fillRect(0, headerH - 1, pageW, 1);

    const headerBodyH = Math.max(1, headerH - accentBarH - 1);
    const headerMidY = accentBarH + Math.round(headerBodyH / 2);

    let textStartX = marginX;
    if (ciLogoDataUrl) {
      const logoImg = await loadImage(ciLogoDataUrl);
      if (logoImg && logoImg.naturalWidth > 0) {
        const logoH = Math.round(headerBodyH * 0.6);
        const logoW = Math.min(
          Math.round(logoH * (logoImg.naturalWidth / logoImg.naturalHeight)),
          Math.round(pageW * 0.09)
        );
        ctx.drawImage(logoImg, marginX, accentBarH + Math.round((headerBodyH - logoH) / 2), logoW, logoH);
        textStartX = marginX + logoW + Math.round(pageW * 0.01);
      }
    }

    // Set middle baseline BEFORE drawing right-aligned date/page metadata so it never clips upward
    ctx.textBaseline = 'middle';

    const dateFontPx = Math.max(16, Math.round(headerH * (isPortrait ? 0.21 : 0.25)));
    ctx.font = `600 ${dateFontPx}px "JetBrains Mono", "Noto Sans KR", monospace`;
    ctx.fillStyle = isDarkBg ? '#94a3b8' : '#475569';
    ctx.textAlign = 'right';
    const rightHeaderText = `${getReadableDate()}  ·  ${pageIndex + 1} / ${totalPages}`;
    const rightHeaderW = ctx.measureText(rightHeaderText).width;
    ctx.fillText(rightHeaderText, pageW - marginX, headerMidY);
    ctx.textAlign = 'left';

    const maxTitleW = Math.max(200, pageW - textStartX - marginX - rightHeaderW - 28);
    const primaryHeaderText = `A.GEAR  |  ${title}`;
    const fullHeaderText = subtitle ? `${primaryHeaderText}  —  ${subtitle}` : primaryHeaderText;

    const baseTitleFontPx = Math.max(20, Math.round(headerH * (isPortrait ? 0.27 : 0.33)));
    const minSingleLineFontPx = isPortrait ? 20 : 18;
    let chosenFontPx = baseTitleFontPx;
    ctx.font = `700 ${chosenFontPx}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;

    while (chosenFontPx > minSingleLineFontPx && ctx.measureText(fullHeaderText).width > maxTitleW) {
      chosenFontPx -= 1;
      ctx.font = `700 ${chosenFontPx}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(textStartX, accentBarH, maxTitleW, headerBodyH);
    ctx.clip();

    if (subtitle && ctx.measureText(fullHeaderText).width > maxTitleW) {
      // Portrait / narrow-width fallback: render title and subtitle cleanly on 2 lines without clipping
      const line1FontPx = Math.max(17, Math.min(23, Math.round(headerBodyH * 0.27)));
      const line2FontPx = Math.max(15, Math.min(19, Math.round(headerBodyH * 0.22)));
      const line1Y = accentBarH + Math.round(headerBodyH * 0.33);
      const line2Y = accentBarH + Math.round(headerBodyH * 0.72);

      let l1Size = line1FontPx;
      ctx.font = `700 ${l1Size}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
      while (l1Size > 15 && ctx.measureText(primaryHeaderText).width > maxTitleW) {
        l1Size -= 1;
        ctx.font = `700 ${l1Size}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
      }
      ctx.fillStyle = isDarkBg ? '#f8fafc' : '#0f172a';
      ctx.fillText(fitTextWithEllipsis(ctx, primaryHeaderText, maxTitleW), textStartX, line1Y);

      let l2Size = line2FontPx;
      ctx.font = `600 ${l2Size}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
      while (l2Size > 13 && ctx.measureText(subtitle).width > maxTitleW) {
        l2Size -= 1;
        ctx.font = `600 ${l2Size}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
      }
      ctx.fillStyle = isDarkBg ? '#cbd5e1' : '#475569';
      ctx.fillText(fitTextWithEllipsis(ctx, subtitle, maxTitleW), textStartX, line2Y);
    } else {
      ctx.fillStyle = isDarkBg ? '#f8fafc' : '#0f172a';
      ctx.fillText(fitTextWithEllipsis(ctx, fullHeaderText, maxTitleW), textStartX, headerMidY);
    }

    ctx.restore();

    // Footer divider & page number
    ctx.fillStyle = isDarkBg ? '#1e293b' : '#e2e8f0';
    ctx.fillRect(marginX, pageH - footerH, pageW - marginX * 2, 1);

    const footFontPx = Math.max(14, Math.round(footerH * 0.42));
    ctx.font = `500 ${footFontPx}px "Plus Jakarta Sans", "Noto Sans KR", sans-serif`;
    ctx.fillStyle = isDarkBg ? '#94a3b8' : '#64748b';
    ctx.textBaseline = 'middle';
    ctx.fillText('A.GEAR Engineering Report', marginX, pageH - Math.round(footerH / 2));

    ctx.textAlign = 'right';
    ctx.font = `600 ${footFontPx}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${pageIndex + 1} / ${totalPages}`,
      pageW - marginX,
      pageH - Math.round(footerH / 2)
    );
    ctx.textAlign = 'left';
  }

  // Draw captured screen slice inside content rect
  const availX = marginX;
  const availY = headerH + padY;

  const scaleX = availW / sourceCanvas.width;
  const scaleY = availH / Math.max(1, srcH);
  const drawScale = Math.min(scaleX, scaleY);

  const drawW = Math.round(sourceCanvas.width * drawScale);
  const drawH = Math.round(srcH * drawScale);
  const drawX = availX + Math.round((availW - drawW) / 2);
  const drawY =
    fitMode === 'contain' ? availY + Math.round((availH - drawH) / 2) : availY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sourceCanvas,
    0,
    srcY,
    sourceCanvas.width,
    srcH,
    drawX,
    drawY,
    drawW,
    drawH
  );

  return canvas;
}

export interface ScreenExportOptions {
  title: string;
  subtitle?: string;
  settings: AppSettings;
  targetElement?: HTMLElement | null;
  fileNamePrefix?: string;
}

interface BreakAnalysis {
  sectionBreaks: number[];
  rowBreaks: number[];
  atomicSpans: Array<{ top: number; bottom: number }>;
}

function collectBlockBreakCandidates(
  target: HTMLElement,
  sourceCanvasHeight: number
): BreakAnalysis {
  const targetRect = target.getBoundingClientRect();
  const domHeight = Math.max(1, target.scrollHeight || targetRect.height);
  const ratio = sourceCanvasHeight / domHeight;
  const sectionSet = new Set<number>();
  const rowSet = new Set<number>();
  const atomicSpans: Array<{ top: number; bottom: number }> = [];

  const sectionNodes = target.querySelectorAll<HTMLElement>(
    '[data-export-panel], [data-export-block], section, table, .rounded-2xl, .rounded-xl'
  );
  sectionNodes.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.height < 24) return;
    const topPx = Math.round((rect.top - targetRect.top) * ratio);
    const botPx = Math.round((rect.bottom - targetRect.top) * ratio);
    if (topPx > 24 && topPx < sourceCanvasHeight - 24) sectionSet.add(topPx);
    if (botPx > 24 && botPx < sourceCanvasHeight - 24) sectionSet.add(botPx);
  });

  const rowNodes = target.querySelectorAll<HTMLElement>(
    'tr, [data-export-row], .divide-y > div, .excel-nav-row, thead, h2, h3'
  );
  rowNodes.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.height < 14 || rect.height > 180) return;
    const topPx = Math.round((rect.top - targetRect.top) * ratio);
    const botPx = Math.round((rect.bottom - targetRect.top) * ratio);
    if (topPx > 16 && topPx < sourceCanvasHeight - 16) rowSet.add(topPx);
    if (botPx > 16 && botPx < sourceCanvasHeight - 16) rowSet.add(botPx);
    if (botPx > topPx && topPx >= 0 && botPx <= sourceCanvasHeight) {
      atomicSpans.push({ top: topPx, bottom: botPx });
    }
  });

  return {
    sectionBreaks: Array.from(sectionSet).sort((a, b) => a - b),
    rowBreaks: Array.from(new Set([...rowSet, ...sectionSet])).sort((a, b) => a - b),
    atomicSpans,
  };
}

function findLowestBreakInRange(breaks: number[], minY: number, maxY: number): number | null {
  for (let i = breaks.length - 1; i >= 0; i -= 1) {
    const y = breaks[i];
    if (y <= maxY && y >= minY) return y;
  }
  return null;
}

function findNearestBreak(breaks: number[], targetY: number, minY: number, maxY: number): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < breaks.length; i += 1) {
    const y = breaks[i];
    if (y < minY || y > maxY) continue;
    const d = Math.abs(y - targetY);
    if (d < bestDist) {
      bestDist = d;
      best = y;
    }
  }
  return best;
}

function avoidAtomicCut(
  y: number,
  cursor: number,
  atomicSpans: Array<{ top: number; bottom: number }>
): number {
  let safeY = y;
  for (let i = 0; i < atomicSpans.length; i += 1) {
    const span = atomicSpans[i];
    // If the cut lands strictly inside an atomic row, step up to its top boundary
    if (span.top < safeY - 4 && span.bottom > safeY + 4 && span.top > cursor + 40) {
      safeY = span.top;
    }
  }
  return safeY;
}

function computeSmartPageSlices(
  sourceHeight: number,
  maxSliceH: number,
  pageFit: ExportPageFit,
  analysis: BreakAnalysis
): Array<{ y: number; h: number }> {
  // Single-page mode OR auto mode when content fits cleanly without shrinking text (<1.06x)
  const useSinglePage =
    pageFit === 'single' || (pageFit === 'auto' && sourceHeight <= maxSliceH * 1.06);

  if (useSinglePage) {
    return [{ y: 0, h: sourceHeight }];
  }

  const slices: Array<{ y: number; h: number }> = [];
  let cursor = 0;

  while (cursor < sourceHeight) {
    const remaining = sourceHeight - cursor;
    // Absorb tiny trailing slivers (<= 14% of page height) to avoid near-empty orphan last pages
    if (remaining <= maxSliceH * 1.14) {
      slices.push({ y: cursor, h: remaining });
      break;
    }

    // If remaining fits neatly onto 2 balanced pages (e.g. 1.15x..1.72x of a page),
    // split near the midpoint at a clean section/row boundary so neither page has a large empty gap.
    if (remaining <= maxSliceH * 1.72) {
      const idealMid = cursor + Math.round(remaining * 0.54);
      const minMid = cursor + Math.floor(maxSliceH * 0.58);
      const maxMid = Math.min(cursor + maxSliceH, sourceHeight - Math.floor(maxSliceH * 0.36));
      const balancedBreak =
        findNearestBreak(analysis.sectionBreaks, idealMid, minMid, maxMid) ??
        findNearestBreak(analysis.rowBreaks, idealMid, minMid, maxMid);
      if (balancedBreak !== null) {
        const safeMid = avoidAtomicCut(balancedBreak, cursor, analysis.atomicSpans);
        const h1 = Math.max(1, safeMid - cursor);
        if (sourceHeight - (cursor + h1) <= maxSliceH * 1.08) {
          slices.push({ y: cursor, h: h1 });
          slices.push({ y: cursor + h1, h: sourceHeight - (cursor + h1) });
          break;
        }
      }
    }

    const idealEnd = cursor + maxSliceH;
    // Prefer whole-section break ONLY if page is at least 78% full (prevents 35% blank gaps!)
    const sectionSnapped = findLowestBreakInRange(
      analysis.sectionBreaks,
      cursor + Math.floor(maxSliceH * 0.78),
      idealEnd
    );
    // Otherwise break cleanly between table/grid rows at 70%..100% fill
    const rowSnapped =
      sectionSnapped ??
      findLowestBreakInRange(
        analysis.rowBreaks,
        cursor + Math.floor(maxSliceH * 0.7),
        idealEnd
      );

    let snappedEnd = rowSnapped ?? idealEnd;
    snappedEnd = avoidAtomicCut(snappedEnd, cursor, analysis.atomicSpans);

    // Safety guard against zero progress
    if (snappedEnd <= cursor + 40) {
      snappedEnd = Math.min(sourceHeight, idealEnd);
    }

    const h = Math.max(1, snappedEnd - cursor);
    slices.push({ y: cursor, h });
    cursor += h;
  }

  return slices;
}

/**
 * Composes 1 or 2 captured panel canvases side-by-side onto a single unified canvas
 * so multi-column desktop workspaces export at print-readable >=8.5-10pt scale.
 */
function combineSideBySideCanvases(
  canvases: HTMLCanvasElement[],
  bgColor: string,
  gapPx: number
): HTMLCanvasElement {
  if (canvases.length === 1) return canvases[0];
  const totalW = canvases.reduce((sum, c) => sum + c.width, 0) + gapPx * (canvases.length - 1);
  const maxH = canvases.reduce((m, c) => Math.max(m, c.height), 1);
  const combined = document.createElement('canvas');
  combined.width = totalW;
  combined.height = maxH;
  const ctx = combined.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, totalW, maxH);
  let x = 0;
  for (const c of canvases) {
    ctx.drawImage(c, x, 0);
    x += c.width + gapPx;
  }
  return combined;
}

/**
 * Exports the current screen (or target DOM node) directly to PDF (.pdf).
 * - On wide desktop viewports with `[data-export-panel]` sections (e.g. 1440px Gear Design),
 *   auto/multi mode paginates by panel groups so printed body text stays >= 8.5-10pt.
 * - On narrower/single-column viewports (e.g. 768px), uses balanced row/section-aware slicing
 *   so tables don't split mid-row and pages avoid oversized bottom gaps.
 */
export async function exportScreenToPdf(opts: ScreenExportOptions): Promise<void> {
  const env = getExportEnvironmentSettings();
  const target = findExportTargetElement(opts.targetElement);
  const bgColor = resolveScreenBackgroundColor(env);
  const targetRect = target.getBoundingClientRect();
  const domWidth = Math.max(1, targetRect.width || target.scrollWidth);

  // Detect modular panels (e.g. Gear Design 4 panels + viewport) for readable multi-page PDF at wide viewports
  const visiblePanels = Array.from(
    target.querySelectorAll<HTMLElement>('[data-export-panel]')
  ).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 80 && r.height > 80;
  });

  const usePanelPagination =
    env.pageFit !== 'single' && visiblePanels.length >= 2 && domWidth >= 900;

  if (usePanelPagination) {
    const orientation: 'landscape' | 'portrait' =
      env.orientation === 'auto' ? 'landscape' : env.orientation;
    const pageW = orientation === 'landscape' ? 2338 : 1654;
    const pageH = orientation === 'landscape' ? 1654 : 2338;
    const { availW, availH } = getPageFrameMetrics(pageW, pageH, env.includeHeader);

    // Printable width in pt: landscape ~805pt, portrait ~569pt.
    // Keep combined CSS width <= maxCombinedCssW so 12px CSS text stays >= ~8.5-9.5pt.
    const maxCombinedCssW = orientation === 'landscape' ? 1120 : 760;

    const capturedPanels: Array<{
      canvas: HTMLCanvasElement;
      cssW: number;
      wide: boolean;
    }> = [];
    for (const panelEl of visiblePanels) {
      const rect = panelEl.getBoundingClientRect();
      const canvas = await captureElementToCanvas(panelEl, env);
      capturedPanels.push({
        canvas,
        cssW: rect.width,
        wide: panelEl.dataset.exportPanelWide === 'true',
      });
    }

    // Group panels into pages (2 side-by-side when combined CSS width keeps >= 8.5-9pt print scale)
    const pageCanvases: HTMLCanvasElement[] = [];
    let idx = 0;
    while (idx < capturedPanels.length) {
      const current = capturedPanels[idx];
      const next = capturedPanels[idx + 1];
      const canPair =
        orientation === 'landscape' &&
        next !== undefined &&
        !current.wide &&
        !next.wide &&
        current.cssW + next.cssW <= maxCombinedCssW;

      if (canPair) {
        const gapPx = Math.round(20 * env.scale);
        pageCanvases.push(combineSideBySideCanvases([current.canvas, next.canvas], bgColor, gapPx));
        idx += 2;
      } else {
        pageCanvases.push(current.canvas);
        idx += 1;
      }
    }

    // Split any individual tall panel canvas if it exceeds 1.12x printable height
    const finalPages: Array<{ canvas: HTMLCanvasElement; y: number; h: number; single: boolean }> = [];
    for (const pCanvas of pageCanvases) {
      const sliceSrcH = Math.max(1, Math.floor((availH / availW) * pCanvas.width));
      if (pCanvas.height <= sliceSrcH * 1.12) {
        finalPages.push({ canvas: pCanvas, y: 0, h: pCanvas.height, single: true });
      } else {
        let cursor = 0;
        while (cursor < pCanvas.height) {
          const rem = pCanvas.height - cursor;
          if (rem <= sliceSrcH * 1.14) {
            finalPages.push({ canvas: pCanvas, y: cursor, h: rem, single: false });
            break;
          }
          finalPages.push({ canvas: pCanvas, y: cursor, h: sliceSrcH, single: false });
          cursor += sliceSrcH;
        }
      }
    }

    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pdfW = orientation === 'landscape' ? 297 : 210;
    const pdfH = orientation === 'landscape' ? 210 : 297;

    for (let i = 0; i < finalPages.length; i += 1) {
      if (i > 0) pdf.addPage('a4', orientation);
      const item = finalPages[i];
      const pageCanvas = await composeFormattedPageCanvas({
        sourceCanvas: item.canvas,
        srcY: item.y,
        srcH: item.h,
        pageW,
        pageH,
        bgColor,
        accentColor: opts.settings.accentColor,
        includeHeader: env.includeHeader,
        title: opts.title,
        subtitle: opts.subtitle,
        ciLogoDataUrl: opts.settings.showCiInHeader ? opts.settings.ciLogoDataUrl : undefined,
        pageIndex: i,
        totalPages: finalPages.length,
        fitMode: item.single ? 'contain' : 'top-fit',
      });

      const dataUrl = pageCanvas.toDataURL('image/png');
      pdf.addImage(dataUrl, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
    }

    const baseName = sanitizeFileName(
      opts.fileNamePrefix || `A.GEAR_${opts.title}${opts.subtitle ? `_${opts.subtitle}` : ''}`
    );
    pdf.save(`${baseName}_${getDateStamp()}.pdf`);
    return;
  }

  const sourceCanvas = await captureElementToCanvas(target, env);

  const aspect = sourceCanvas.width / Math.max(1, sourceCanvas.height);
  // Wide desktop viewports (>= 900px) always default to A4 landscape so text never shrinks to ~5pt
  const orientation: 'landscape' | 'portrait' =
    env.orientation === 'auto'
      ? domWidth >= 900 || aspect >= 0.92
        ? 'landscape'
        : 'portrait'
      : env.orientation;

  // High-DPI A4 page canvas pixels (~200 DPI)
  const pageW = orientation === 'landscape' ? 2338 : 1654;
  const pageH = orientation === 'landscape' ? 1654 : 2338;
  const { availW, availH } = getPageFrameMetrics(pageW, pageH, env.includeHeader);

  // Height of one full-width slice in sourceCanvas pixels
  const sliceSrcH = Math.max(1, Math.floor((availH / availW) * sourceCanvas.width));
  const breakAnalysis = collectBlockBreakCandidates(target, sourceCanvas.height);
  const slices = computeSmartPageSlices(
    sourceCanvas.height,
    sliceSrcH,
    env.pageFit,
    breakAnalysis
  );
  const useSinglePage = slices.length === 1;

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const pdfW = orientation === 'landscape' ? 297 : 210;
  const pdfH = orientation === 'landscape' ? 210 : 297;

  for (let i = 0; i < slices.length; i += 1) {
    if (i > 0) pdf.addPage('a4', orientation);
    const pageCanvas = await composeFormattedPageCanvas({
      sourceCanvas,
      srcY: slices[i].y,
      srcH: slices[i].h,
      pageW,
      pageH,
      bgColor,
      accentColor: opts.settings.accentColor,
      includeHeader: env.includeHeader,
      title: opts.title,
      subtitle: opts.subtitle,
      ciLogoDataUrl: opts.settings.showCiInHeader ? opts.settings.ciLogoDataUrl : undefined,
      pageIndex: i,
      totalPages: slices.length,
      fitMode: useSinglePage ? 'contain' : 'top-fit',
    });

    const dataUrl = pageCanvas.toDataURL('image/png');
    pdf.addImage(dataUrl, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  }

  const baseName = sanitizeFileName(
    opts.fileNamePrefix || `A.GEAR_${opts.title}${opts.subtitle ? `_${opts.subtitle}` : ''}`
  );
  pdf.save(`${baseName}_${getDateStamp()}.pdf`);
}

/**
 * Exports the current screen (or target DOM node) directly to PPT (.pptx)
 * in the exact same visual format as shown on screen (16:9 widescreen slides).
 */
export async function exportScreenToPpt(opts: ScreenExportOptions): Promise<void> {
  const env = getExportEnvironmentSettings();
  const target = findExportTargetElement(opts.targetElement);
  const sourceCanvas = await captureElementToCanvas(target, env);

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'A.GEAR';
  pptx.subject = opts.title;

  const slideW = 13.333;
  const slideH = 7.5;
  const bgColor = resolveScreenBackgroundColor(env);
  const bgHex = bgColor.replace('#', '');
  const isDarkBg = bgColor === '#020617' || bgColor === '#0f172a';
  const accentHex = (opts.settings.accentColor || '#2563eb').replace('#', '');

  const marginX = 0.25;
  const topY = env.includeHeader ? 0.62 : 0.18;
  const bottomMargin = env.includeHeader ? 0.34 : 0.18;
  const availW = slideW - marginX * 2;
  const availH = slideH - topY - bottomMargin;

  // Height of one full-width slide slice in sourceCanvas pixels
  const sliceSrcH = Math.max(1, Math.floor((availH / availW) * sourceCanvas.width));
  const useSingleSlide =
    env.pageFit === 'single' ||
    (env.pageFit === 'auto' && sourceCanvas.height <= sliceSrcH * 1.42);

  const slices: Array<{ y: number; h: number }> = [];
  if (useSingleSlide) {
    slices.push({ y: 0, h: sourceCanvas.height });
  } else {
    let cursor = 0;
    while (cursor < sourceCanvas.height) {
      const h = Math.min(sliceSrcH, sourceCanvas.height - cursor);
      slices.push({ y: cursor, h });
      cursor += h;
    }
  }

  for (let i = 0; i < slices.length; i += 1) {
    const slide = pptx.addSlide();
    slide.background = { color: bgHex };

    if (env.includeHeader) {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: slideW,
        h: 0.05,
        fill: { color: accentHex },
        line: { color: accentHex, width: 0 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0.05,
        w: slideW,
        h: 0.48,
        fill: { color: isDarkBg ? '0F172A' : 'FFFFFF' },
        line: { color: isDarkBg ? '1E293B' : 'E2E8F0', width: 0.5 },
      });

      let titleX = marginX;
      if (opts.settings.showCiInHeader && opts.settings.ciLogoDataUrl) {
        try {
          slide.addImage({
            data: opts.settings.ciLogoDataUrl,
            x: marginX,
            y: 0.11,
            w: 0.72,
            h: 0.36,
            sizing: { type: 'contain', w: 0.72, h: 0.36 },
          });
          titleX = marginX + 0.82;
        } catch {
          // ignore invalid CI logo data
        }
      }

      const headerLabel = opts.subtitle
        ? `A.GEAR  |  ${opts.title} — ${opts.subtitle}`
        : `A.GEAR  |  ${opts.title}`;
      slide.addText(headerLabel, {
        x: titleX,
        y: 0.1,
        w: 9.8,
        h: 0.38,
        fontSize: 12,
        bold: true,
        color: isDarkBg ? 'F8FAFC' : '0F172A',
        fontFace: 'Malgun Gothic',
        valign: 'middle',
      });

      slide.addText(`${getReadableDate()}  (${i + 1}/${slices.length})`, {
        x: 10.7,
        y: 0.1,
        w: 2.38,
        h: 0.38,
        fontSize: 9.5,
        color: isDarkBg ? '94A3B8' : '64748B',
        align: 'right',
        valign: 'middle',
      });
    }

    // Slice sourceCanvas onto a dedicated slice canvas
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = sourceCanvas.width;
    sliceCanvas.height = slices[i].h;
    const sCtx = sliceCanvas.getContext('2d')!;
    sCtx.fillStyle = bgColor;
    sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    sCtx.drawImage(
      sourceCanvas,
      0,
      slices[i].y,
      sourceCanvas.width,
      slices[i].h,
      0,
      0,
      sourceCanvas.width,
      slices[i].h
    );

    const imgData = sliceCanvas.toDataURL('image/png');
    const ratio = sliceCanvas.width / Math.max(1, sliceCanvas.height);
    let drawW = availW;
    let drawH = drawW / ratio;
    if (drawH > availH) {
      drawH = availH;
      drawW = drawH * ratio;
    }
    const drawX = marginX + (availW - drawW) / 2;
    const drawY = useSingleSlide ? topY + (availH - drawH) / 2 : topY;

    slide.addImage({
      data: imgData,
      x: drawX,
      y: drawY,
      w: drawW,
      h: drawH,
    });
  }

  const baseName = sanitizeFileName(
    opts.fileNamePrefix || `A.GEAR_${opts.title}${opts.subtitle ? `_${opts.subtitle}` : ''}`
  );
  await pptx.writeFile({ fileName: `${baseName}_${getDateStamp()}.pptx` });
}

/**
 * Exports the current screen as a self-contained HTML report matching the exact
 * on-screen visual layout and configured with matching print styles.
 */
export async function exportScreenToHtmlReport(opts: ScreenExportOptions): Promise<void> {
  const env = getExportEnvironmentSettings();
  const target = findExportTargetElement(opts.targetElement);
  const sourceCanvas = await captureElementToCanvas(target, env);

  const imgDataUrl = sourceCanvas.toDataURL('image/png');
  const aspect = sourceCanvas.width / Math.max(1, sourceCanvas.height);
  const orientation: 'landscape' | 'portrait' =
    env.orientation === 'auto' ? (aspect >= 0.92 ? 'landscape' : 'portrait') : env.orientation;
  const bgColor = resolveScreenBackgroundColor(env);
  const isDarkBg = bgColor === '#020617' || bgColor === '#0f172a';
  const accent = opts.settings.accentColor || '#2563eb';

  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const heading = opts.subtitle ? `${opts.title} — ${opts.subtitle}` : opts.title;

  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>A.GEAR | ${esc(heading)}</title>
<style>
  @page { size: A4 ${orientation}; margin: 8mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: ${bgColor};
    color: ${isDarkBg ? '#f8fafc' : '#0f172a'};
    font-family: -apple-system, BlinkMacSystemFont, "Malgun Gothic", "Noto Sans KR", sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .topbar {
    border-top: 4px solid ${accent};
    background: ${isDarkBg ? '#0f172a' : '#ffffff'};
    border-bottom: 1px solid ${isDarkBg ? '#1e293b' : '#e2e8f0'};
    padding: 10px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 14px; }
  .brand img { height: 24px; width: auto; object-fit: contain; }
  .meta { font-size: 12px; color: ${isDarkBg ? '#94a3b8' : '#64748b'}; display: flex; align-items: center; gap: 12px; }
  .print-btn {
    border: 1px solid ${isDarkBg ? '#334155' : '#cbd5e1'};
    background: ${accent};
    color: #fff;
    padding: 5px 12px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .sheet {
    max-width: 1580px;
    margin: 16px auto;
    padding: 0 16px 24px;
    text-align: center;
  }
  .sheet img {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 0 auto;
    border-radius: 8px;
  }
  @media print {
    .no-print { display: none !important; }
    .sheet { margin: 0; padding: 8px 0 0; max-width: none; }
    .sheet img { border-radius: 0; max-height: calc(100vh - 54px); width: auto; max-width: 100%; object-fit: contain; }
  }
</style>
</head>
<body>
  ${
    env.includeHeader
      ? `<header class="topbar">
    <div class="brand">
      ${
        opts.settings.showCiInHeader && opts.settings.ciLogoDataUrl
          ? `<img src="${opts.settings.ciLogoDataUrl}" alt="CI" />`
          : ''
      }
      <span>A.GEAR | ${esc(heading)}</span>
    </div>
    <div class="meta">
      <span>${getReadableDate()}</span>
      <button type="button" class="print-btn no-print" onclick="window.print()">인쇄 / PDF 저장</button>
    </div>
  </header>`
      : ''
  }
  <main class="sheet">
    <img src="${imgDataUrl}" alt="${esc(heading)}" />
  </main>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const baseName = sanitizeFileName(
    opts.fileNamePrefix || `A.GEAR_${opts.title}${opts.subtitle ? `_${opts.subtitle}` : ''}`
  );
  a.href = url;
  a.download = `${baseName}_${getDateStamp()}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports a single BASIC/MFG NoteItem (all of its HTML slide pages) directly to PDF
 * in the exact on-screen slide layout without relying on window.print().
 */
export async function exportSingleNoteToPdf(item: NoteItem, settings: AppSettings): Promise<void> {
  const slideSize = item.slideSize || settings.slideSettings?.defaultSlideSize || '16:9';
  const dim = getSlideDimensions(slideSize);
  const pages = getNoteSlidePages(item);
  const theme = resolveSlideTheme(settings);

  // Offscreen host container matching exact screen slide styling
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${dim.canvasW}px`;
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  const pageWidthMm = slideSize === '4:3' ? 260 : 297;
  const pageHeightMm = slideSize === '4:3' ? 195 : 167.06;

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageWidthMm, pageHeightMm],
    compress: true,
  });

  try {
    for (let i = 0; i < pages.length; i += 1) {
      const page = pages[i];
      host.innerHTML = '';

      const slideEl = document.createElement('div');
      slideEl.style.width = `${dim.canvasW}px`;
      slideEl.style.height = `${dim.canvasH}px`;
      slideEl.style.position = 'relative';
      slideEl.style.overflow = 'hidden';
      slideEl.style.backgroundColor = theme.backgroundColor || '#ffffff';
      slideEl.style.display = 'flex';
      slideEl.style.flexDirection = 'column';
      slideEl.style.fontFamily =
        "'Plus Jakarta Sans', 'Noto Sans KR', -apple-system, BlinkMacSystemFont, sans-serif";

      if (theme.showAccentBar) {
        const bar = document.createElement('div');
        bar.style.height = '5px';
        bar.style.width = '100%';
        bar.style.backgroundColor = settings.accentColor || '#2563eb';
        bar.style.flexShrink = '0';
        slideEl.appendChild(bar);
      }

      if (theme.showHeaderBar) {
        const hdr = document.createElement('div');
        hdr.style.display = 'flex';
        hdr.style.alignItems = 'center';
        hdr.style.justifyContent = 'space-between';
        hdr.style.padding = '12px 28px';
        hdr.style.backgroundColor = theme.headerBgColor || '#0f172a';
        hdr.style.color = theme.headerTextColor || '#ffffff';
        hdr.style.flexShrink = '0';

        const left = document.createElement('div');
        left.style.fontSize = '15px';
        left.style.fontWeight = '700';
        left.textContent = page.title ? `${item.title} — ${page.title}` : item.title;
        hdr.appendChild(left);

        const right = document.createElement('div');
        right.style.fontSize = '12px';
        right.style.opacity = '0.8';
        right.textContent = `${i + 1} / ${pages.length}`;
        hdr.appendChild(right);

        slideEl.appendChild(hdr);
      }

      const body = document.createElement('div');
      body.className = 'agear-slide-html';
      body.style.flex = '1';
      body.style.padding = '22px 28px';
      body.style.overflow = 'hidden';
      body.innerHTML = sanitizeSlideHtml(page.html || '');
      slideEl.appendChild(body);

      if (theme.showFooter) {
        const ftr = document.createElement('div');
        ftr.style.padding = '8px 28px';
        ftr.style.fontSize = '11px';
        ftr.style.color = '#64748b';
        ftr.style.borderTop = '1px solid #e2e8f0';
        ftr.style.display = 'flex';
        ftr.style.justifyContent = 'space-between';
        ftr.style.flexShrink = '0';
        ftr.innerHTML = `<span>${theme.footerText || 'A.GEAR Engineering'}</span><span>${item.updatedAt || getReadableDate()}</span>`;
        slideEl.appendChild(ftr);
      }

      host.appendChild(slideEl);
      await nextFrames(2);

      let canvas: HTMLCanvasElement;
      try {
        canvas = await domToCanvas(slideEl, {
          scale: 2,
          backgroundColor: theme.backgroundColor || '#ffffff',
          timeout: 15000,
        });
      } catch {
        canvas = await domToCanvas(slideEl, {
          scale: 2,
          backgroundColor: theme.backgroundColor || '#ffffff',
          font: false,
          timeout: 15000,
        });
      }

      if (i > 0) pdf.addPage([pageWidthMm, pageHeightMm], 'landscape');
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pageWidthMm, pageHeightMm, undefined, 'FAST');
    }

    const baseName = sanitizeFileName(`A.GEAR_${item.title}`);
    pdf.save(`${baseName}_${getDateStamp()}.pdf`);
  } finally {
    if (host.parentNode) host.parentNode.removeChild(host);
  }
}
